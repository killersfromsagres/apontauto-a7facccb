import { describe, expect, it } from "vitest";
import { preventive } from "./__tests__/fixtures";
import { weeksBetween, workingWeeksBetween } from "./capacity";
import { scheduleTeamMonth } from "./monthly-scheduler";
import type { Equipe } from "./triage";
import ExcelJS from "exceljs";
import { generateWeeklyProgramacao } from "./weekly-exporter";
import { polishWeeklyProgramacao } from "./weekly-export-polish";

const from = new Date(2026, 11, 1),
  until = new Date(2026, 11, 31);
const weeks = weeksBetween(from, until);
const teams: Equipe[] = [
  "CIVIL",
  "CHAVEIRO",
  "HIDRÁULICA",
  "ELÉTRICA",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 1",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 2",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 3",
];
function plan(equipe: Equipe, count: number, sla = "", balanceWeeks = true) {
  return scheduleTeamMonth({
    equipe,
    preventivas: Array.from({ length: count }, (_, i) => preventive(`P-${i}`, sla, { equipe })),
    corretivas: [],
    weeks,
    from,
    until,
    minutosPorOS: equipe === "CIVIL" || equipe === "ELÉTRICA" || equipe === "CHAVEIRO" ? 30 : 60,
    reserveCorrectiveSlots: true,
    respectSla: true,
    balanceWeeks,
  });
}
describe("Distribuição mensal por semana", () => {
  it.each(["2026-12-18", "2026-12-25"])(
    "quando o atraso é inevitável na última semana, preserva o prazo %s por troca",
    (earlySla) => {
      const result = scheduleTeamMonth({
        equipe: "CIVIL",
        preventivas: [
          ...["A", "B", "C", "D"].map((predio) => preventive(predio, "2026-12-28", { predio })),
          preventive("Z-CURTO", earlySla, { predio: "Z" }),
        ],
        corretivas: [],
        weeks,
        from,
        until,
        minutosPorOS: 30,
        respectSla: true,
        balanceWeeks: true,
      });
      expect(result.buckets.every((b) => b.os.length === 1)).toBe(true);
      expect(result.slaAtRiskPreventivas).toHaveLength(1);
      expect(result.slaAtRiskPreventivas[0].terminoSLA).toBe("2026-12-28");
      const early = result.buckets.flatMap((b) => b.os).find((r) => r.os === "Z-CURTO")!;
      expect(early.raw.programacaoSLARisco).toBe(false);
    },
  );
  it("preserva no Excel a execução, o SLA original e a indicação de revisão após formatar", async () => {
    const result = plan("ELÉTRICA", 5, "2026-12-28");
    const blob = await polishWeeklyProgramacao(
      await generateWeeklyProgramacao({
        titulo: "Demarchi",
        week: weeks[4],
        bucketsPorEquipe: new Map([["ELÉTRICA", result.buckets[4]]]),
        cargasPorEquipe: new Map([["ELÉTRICA", result.loadsByWeek[4]]]),
        ativoIndex: new Map(),
      }),
    );
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const review = workbook.getWorksheet("SLA APONTAMENTO")!;
    expect(review.getCell("B5").text).toBe("28/12/2026");
    expect(review.getCell("D5").text).toBe("28/12/2026");
    expect(review.getCell("E5").text).toBe("24/12/2026");
    expect(review.getCell("F5").text).toContain("REVISAR");
    expect(review.getCell("F5").fill).toMatchObject({
      type: "pattern",
      fgColor: { argb: "FFFFE8E8" },
    });
    expect(review.pageSetup.printArea).toBe("A1:F5");
    const rows: string[] = [];
    workbook.getWorksheet("PROGRAMAÇÃO")!.eachRow((row) => {
      if (row.getCell(6).text === "Preventiva") rows.push(row.getCell(1).text);
    });
    expect(rows).toEqual(result.buckets[4].os.map((item) => item.os));
  });
  it.each(Array.from({ length: 12 }, (_, month) => month))(
    "cobre as semanas úteis do mês %i em todas as equipes, incluindo limites de mês/ano",
    (month) => {
      const from = new Date(2027, month, 1),
        until = new Date(2027, month + 1, 0);
      const weeks = workingWeeksBetween(from, until);
      for (const equipe of teams) {
        const result = scheduleTeamMonth({
          equipe,
          preventivas: Array.from({ length: weeks.length }, (_, i) =>
            preventive(`${month}-${i}`, "", { equipe }),
          ),
          corretivas: [],
          weeks,
          from,
          until,
          minutosPorOS: 60,
          reserveCorrectiveSlots: true,
          respectSla: true,
          balanceWeeks: true,
        });
        expect(result.buckets.map((b) => b.os.length)).toEqual(weeks.map(() => 1));
        expect(result.loadsByWeek.every((loads) => loads.length > 0)).toBe(true);
        expect(
          result.loadsByWeek.flat().every((load) => load.date >= from && load.date <= until),
        ).toBe(true);
      }
    },
  );
  it("não gera a semana anterior quando o mês começa no sábado", () => {
    const weeks = workingWeeksBetween(new Date(2027, 4, 1), new Date(2027, 4, 31));
    expect(weeks[0].monday.getDate()).toBe(3);
    expect(weeks[0].monday.getMonth()).toBe(4);
    expect(workingWeeksBetween(new Date(2026, 11, 25), new Date(2026, 11, 27))).toEqual([]);
  });
  it.each(teams)(
    "distribui cinco OS em cinco semanas para %s, sem duplicar nem ultrapassar capacidade",
    (team) => {
      const result = plan(team, 5);
      expect(result.buckets.map((b) => b.os.length)).toEqual([1, 1, 1, 1, 1]);
      expect(new Set(result.buckets.flatMap((b) => b.os.map((r) => r.os))).size).toBe(5);
      expect(
        result.loadsByWeek
          .flat()
          .every((l) => l.scheduledMinutes <= l.targetMinutes && l.correctiveCapacity === 2),
      ).toBe(true);
    },
  );
  it("divide o volume proporcionalmente aos dias úteis, incluindo a última semana parcial", () => {
    const result = plan("ELÉTRICA", 191);
    const counts = result.buckets.map((b) => b.os.length);
    const days = result.loadsByWeek.map((l) => l.length);
    const totalDays = days.reduce((a, b) => a + b, 0);
    counts.forEach((count, i) =>
      expect(Math.abs(count - (191 * days[i]) / totalDays)).toBeLessThanOrEqual(1),
    );
    expect(counts.reduce((a, b) => a + b, 0)).toBe(191);
    expect(result.preventiveDaysWithoutWork).toEqual([]);
  });
  it("mantém todas as semanas e explicita os prazos incompatíveis em vez de esvaziar o fim do mês", () => {
    const result = plan("ELÉTRICA", 191, "2026-12-28");
    expect(result.buckets.every((b) => b.os.length > 0)).toBe(true);
    expect(result.slaAtRiskPreventivas.length).toBe(result.buckets[4].os.length);
    expect(result.slaManagedPreventivas).toBe(
      result.slaOnTimePreventivas + result.slaAtRiskPreventivas.length,
    );
    expect(result.buckets[4].os.every((r) => r.raw.programacaoSLARisco)).toBe(true);
    const strict = plan("ELÉTRICA", 191, "2026-12-28", false);
    expect(strict.slaAtRiskPreventivas).toHaveLength(0);
    expect(strict.buckets[4].os).toHaveLength(0);
  });
  it("usa trocas entre semanas para atender aos prazos sem perder a cobertura", () => {
    const result = scheduleTeamMonth({
      equipe: "CIVIL",
      preventivas: [
        preventive("A-LONGO", "2027-01-05", { predio: "A100" }),
        preventive("Z-CURTO", "2026-12-05", { predio: "Z100" }),
        preventive("B-LONGO", "2027-01-05", { predio: "B100" }),
        preventive("C-LONGO", "2027-01-05", { predio: "C100" }),
        preventive("D-LONGO", "2027-01-05", { predio: "D100" }),
      ],
      corretivas: [],
      weeks,
      from,
      until,
      minutosPorOS: 30,
      reserveCorrectiveSlots: true,
      respectSla: true,
      balanceWeeks: true,
    });
    expect(result.buckets.map((b) => b.os.length)).toEqual([1, 1, 1, 1, 1]);
    expect(result.slaAtRiskPreventivas).toHaveLength(0);
    expect(result.buckets[0].os[0].os).toBe("Z-CURTO");
  });
  it("com poucas OS ocupa semanas espaçadas; com zero não inventa atividades", () => {
    expect(plan("CIVIL", 3).buckets.map((b) => b.os.length)).toEqual([1, 0, 1, 0, 1]);
    expect(plan("CIVIL", 0).scheduledPreventivas).toBe(0);
  });
  it("preserva as pendências de capacidade sem duplicá-las na programação", () => {
    const result = plan("HIDRÁULICA", 200);
    const ids = [...result.buckets.flatMap((b) => b.os), ...result.overflowPreventivas].map(
      (r) => r.os,
    );
    expect(ids).toHaveLength(200);
    expect(new Set(ids).size).toBe(200);
    expect(result.buckets.every((b) => b.os.length > 0)).toBe(true);
    expect(result.loadsByWeek.flat().every((l) => l.preventiveCount <= 7)).toBe(true);
  });
});
