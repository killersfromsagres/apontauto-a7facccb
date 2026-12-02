import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import { prepareMonthlyPreventivePlan } from "./monthly-preventive-plan";
import { generateWeeklyProgramacao } from "./weekly-exporter";
import { polishWeeklyProgramacao } from "./weekly-export-polish";
import { generateSlaDeadlineReport } from "./sla-report";

function file(name: string, teams: Array<[string, string, string]>) {
  const rows: unknown[][] = [
    ["OS", "Nome OS", "Ativo", "Prédio", "Andar", "Local", "Equipamento", "Termino SLA"],
  ];
  teams.forEach(([id, service, building]) => {
    for (let index = 0; index < 7; index++)
      rows.push([
        `${id}-${index}`,
        service,
        `DEM-${id}-${index}`,
        building,
        "Térreo",
        "Sala",
        "Equipamento",
        index === 0 ? "15/12/2026" : "16/12/2026",
      ]);
  });
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), "Dados");
  return new File([XLSX.write(workbook, { type: "array", bookType: "xlsx" })], name);
}
const files = () => [
  file("Civil.xlsx", [
    ["C", "Inspeção civil", "A160"],
    ["H", "Inspeção de torneiras", "A160"],
    ["K", "Inspeção de fechaduras", "A160"],
  ]),
  file("Refrigeração.xlsx", [
    ["R1", "Inspeção de ar condicionado", "A160"],
    ["R2", "Inspeção de ar condicionado", "A220"],
    ["R3", "Inspeção de ar condicionado", "D270"],
  ]),
  file("Elétrica.xlsx", [["E", "Inspeção elétrica", "A160"]]),
];
describe("Regra única usada pela tela Programação", () => {
  it("reconcilia cópias completas de arquivos sem contar as mesmas OS como preventivas perdidas", async () => {
    const input = files(),
      repeated = new File([input[2]], "Civil repetida.xlsx");
    const plan = await prepareMonthlyPreventivePlan({
      files: [...input, repeated],
      startDate: new Date(2026, 11, 1),
    });
    expect(plan.audit).toMatchObject({
      imported: 56,
      unique: 49,
      duplicates: 7,
      priority: 7,
      scheduled: 42,
      pending: 0,
      excluded: 0,
    });
    expect(plan.audit.duplicateFiles).toEqual([
      { first: "Elétrica.xlsx", duplicate: "Civil repetida.xlsx", count: 7 },
    ]);
    expect(
      plan.audit.byTeam.reduce((sum, row) => sum + row.priority + row.scheduled + row.pending, 0),
    ).toBe(49);
  });
  it("separa até o dia 15 e distribui TODAS as demais OS nas cinco semanas das sete equipes", async () => {
    const plan = await prepareMonthlyPreventivePlan({
      files: files(),
      startDate: new Date(2026, 11, 1),
    });
    expect(plan.partition.priority).toHaveLength(7);
    expect(plan.partition.regular).toHaveLength(42);
    expect(plan.schedules.size).toBe(7);
    const ids: string[] = [];
    for (const schedule of plan.schedules.values()) {
      expect(schedule.buckets).toHaveLength(5);
      expect(schedule.buckets.every((b) => b.os.length > 0)).toBe(true);
      expect(schedule.scheduledPreventivas).toBe(6);
      expect(schedule.overflowPreventivas).toHaveLength(0);
      expect(schedule.slaManagedPreventivas).toBe(0);
      ids.push(...schedule.buckets.flatMap((b) => b.os.map((r) => r.os)));
    }
    expect(ids).toHaveLength(42);
    expect(new Set(ids).size).toBe(42);
    expect(plan.partition.priority.some((r) => ids.includes(r.os))).toBe(false);
  });
  it("o XLSX final contém as preventivas e a lista prioritária não se repete na programação", async () => {
    const plan = await prepareMonthlyPreventivePlan({
      files: files(),
      startDate: new Date(2026, 11, 1),
    });
    const schedule = plan.schedules.get("ELÉTRICA")!;
    const blob = await polishWeeklyProgramacao(
      await generateWeeklyProgramacao({
        titulo: "Demarchi",
        week: plan.weeks[4],
        bucketsPorEquipe: new Map([["ELÉTRICA", schedule.buckets[4]]]),
        cargasPorEquipe: new Map([["ELÉTRICA", schedule.loadsByWeek[4]]]),
        ativoIndex: plan.read.ativoIndex,
        slaSeparationOnly: true,
      }),
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob.arrayBuffer());
    const ids: string[] = [];
    wb.getWorksheet("PROGRAMAÇÃO")!.eachRow((row) => {
      if (row.getCell(6).text === "Preventiva") ids.push(row.getCell(1).text);
    });
    expect(ids).toEqual(schedule.buckets[4].os.map((r) => r.os));
    expect(ids.length).toBeGreaterThan(0);
    expect(wb.getWorksheet("SLA APONTAMENTO")!.getCell("F5").text).toBe("Programação semanal");
    const report = await generateSlaDeadlineReport(plan.items, new Date(2026, 11, 1));
    expect(report.total).toBe(7);
    const priority = new ExcelJS.Workbook();
    await priority.xlsx.load(await report.blob.arrayBuffer());
    expect(priority.getWorksheet("ELÉTRICA")!.getCell("A6").text).toBe("E-0");
    expect(ids).not.toContain("E-0");
  });
  it("a ordem das três planilhas não altera os conjuntos separados e programados", async () => {
    const a = await prepareMonthlyPreventivePlan({
      files: files(),
      startDate: new Date(2026, 11, 1),
    });
    const b = await prepareMonthlyPreventivePlan({
      files: files().reverse(),
      startDate: new Date(2026, 11, 1),
    });
    expect(a.partition.priority.map((r) => r.os).sort()).toEqual(
      b.partition.priority.map((r) => r.os).sort(),
    );
    for (const [team, schedule] of a.schedules)
      expect(schedule.buckets.map((b) => b.os.map((r) => r.os))).toEqual(
        b.schedules.get(team)!.buckets.map((b) => b.os.map((r) => r.os)),
      );
  });
});
