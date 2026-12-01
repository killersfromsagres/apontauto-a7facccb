import * as XLSX from "xlsx";
import { readPreventivaFiles } from "./reader";
import { triage } from "./triage";
import { generateSlaDeadlineReport } from "./sla-report";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { preventive } from "./__tests__/fixtures";
import { partitionPreventives } from "./sla-partition";
import { scheduleTeamMonth, preventiveExecutionDeadline } from "./monthly-scheduler";
import { weeksBetween, type WeekBucket } from "./capacity";
import { generateWeeklyProgramacao } from "./weekly-exporter";
import { polishWeeklyProgramacao } from "./weekly-export-polish";
import type { Equipe } from "./triage";
async function open(blob: Blob) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await blob.arrayBuffer());
  return wb;
}
function data(sheet: ExcelJS.Worksheet) {
  const rows: string[][] = [];
  sheet.eachRow((row) => {
    if (["Preventiva", "Corretiva"].includes(row.getCell(6).text))
      rows.push(Array.from({ length: 10 }, (_, i) => row.getCell(i + 1).text));
  });
  return rows;
}

describe("Programação mensal e XLSX final", () => {
  it("conserva todas as preventivas entre lista prioritária, programação e pendências sem interseção", async () => {
    const from = new Date(2026, 11, 1),
      until = new Date(2026, 11, 2),
      weeks = weeksBetween(from, until);
    const input = [
      preventive("P01", "2026-12-01"),
      preventive("P15", "2026-12-15"),
      ...Array.from({ length: 5 }, (_, i) => preventive(String(100 + i), "2026-12-31")),
      preventive("100.0", "2026-12-31"),
    ];
    const partition = partitionPreventives(input, from);
    expect(partition.duplicatesRemoved).toBe(1);
    expect(partition.priority.map((r) => r.os)).toEqual(["P01", "P15"]);
    const schedule = scheduleTeamMonth({
      equipe: "CIVIL",
      preventivas: partition.regular,
      corretivas: [],
      weeks,
      from,
      until,
      minutosPorOS: 60,
      targetMinutes: 180,
      reserveCorrectiveSlots: true,
      respectSla: true,
    });
    const all = weeks.flatMap((week, index) => schedule.buckets[index].os);
    const accounted = [...partition.priority, ...all, ...schedule.overflowPreventivas].map(
      (item) => item.os,
    );
    expect(new Set(accounted).size).toBe(partition.uniqueCount);
    expect(all.some((item) => partition.priority.some((p) => p.os === item.os))).toBe(false);
    const blob = await generateWeeklyProgramacao({
      titulo: "Demarchi",
      week: weeks[0],
      bucketsPorEquipe: new Map([["CIVIL", schedule.buckets[0]]]),
      cargasPorEquipe: new Map([["CIVIL", schedule.loadsByWeek[0]]]),
      ativoIndex: new Map(),
      overflowPreventivas: schedule.overflowPreventivas,
    });
    const wb = await open(await polishWeeklyProgramacao(blob));
    expect(data(wb.getWorksheet("PROGRAMAÇÃO")!).length).toBe(all.length);
    expect(wb.getWorksheet("PENDENTES DE CAPACIDADE")!.rowCount - 1).toBe(
      schedule.overflowPreventivas.length,
    );
  });
  it("formatação mantém todas as equipes, campos e datas; repetir a formatação não duplica os blocos", async () => {
    const week = weeksBetween(new Date(2026, 11, 7), new Date(2026, 11, 11))[0];
    const teams: Equipe[] = [
      "CIVIL",
      "CHAVEIRO",
      "HIDRÁULICA",
      "CLIMATIZAÇÃO E REFRIGERAÇÃO 1",
      "ELÉTRICA",
    ];
    const buckets = new Map(
      teams.map((team, i) => {
        const p = preventive(`P${i}`, "2026-12-28", {
          equipe: team,
          nomeOS: "Descrição longa ".repeat(18),
          equipamento: `Equipamento ${i}`,
        });
        const c = preventive(`C${i}`, "2026-12-28", {
          equipe: team,
          tipo: "Corretiva",
          raw: { programacaoTipo: "corretiva" },
        });
        return [team, { week, os: [p, c], porDia: [[p], [c], [], [], []] }] as [Equipe, WeekBucket];
      }),
    );
    const raw = await generateWeeklyProgramacao({
      titulo: "Demarchi",
      week,
      bucketsPorEquipe: buckets,
      ativoIndex: new Map(),
    });
    const before = data((await open(raw)).getWorksheet("PROGRAMAÇÃO")!);
    expect(
      before
        .filter((row) => row[5] === "Preventiva")
        .map((row) => row[9])
        .sort(),
    ).toEqual(teams.map((_, index) => `Equipamento ${index}`).sort());
    const polished = await polishWeeklyProgramacao(raw);
    const wb = await open(polished);
    const program = wb.getWorksheet("PROGRAMAÇÃO")!;
    expect(data(program).sort()).toEqual(before.sort());
    program.eachRow((row) => {
      if (["Preventiva", "Corretiva"].includes(row.getCell(6).text)) {
        expect(row.getCell(2).font.size).toBeLessThanOrEqual(12);
        expect(row.height).toBeLessThanOrEqual(160);
      }
    });
    const twice = await open(await polishWeeklyProgramacao(polished));
    expect(data(twice.getWorksheet("PROGRAMAÇÃO")!).sort()).toEqual(before.sort());
    expect(twice.getWorksheet("PROGRAMAÇÃO")!.rowCount).toBe(program.rowCount);
    const imp = wb.getWorksheet("IMP CIVIL")!;
    expect(data(imp).sort()).toEqual(before.filter((row) => row[7] === "CIVIL").sort());
    expect(imp.getCell("A2").text).toContain("SEGUNDA-FEIRA");
    expect(imp.getCell("A2").text).toContain("07/12/2026");
    expect(imp.getCell("A4").text).toBe("P0");
    expect(imp.getCell("A5").text).toContain("08/12/2026");
    expect(imp.getCell("A7").text).toBe("C0");
    expect(program.pageSetup.orientation).toBe("landscape");
    expect(program.pageSetup.fitToWidth).toBe(1);
  });
  it("antecipa uma preventiva antes do D-1 sem ultrapassar a capacidade e sinaliza quando isso é impossível", () => {
    expect(preventiveExecutionDeadline(preventive("DATA-INVALIDA", "2026-02-31"))).toBeNull();
    const from = new Date(2026, 11, 7),
      until = new Date(2026, 11, 11),
      weeks = weeksBetween(from, until);
    const options = {
      equipe: "CIVIL" as const,
      corretivas: [],
      weeks,
      from,
      until,
      minutosPorOS: 60 as const,
      targetMinutes: 180,
      reserveCorrectiveSlots: true,
      respectSla: true,
    };
    const schedule = scheduleTeamMonth({
      ...options,
      preventivas: [
        preventive("NORMAL", "2026-12-31", { predio: "A100" }),
        preventive("URGENTE", "2026-12-08", { predio: "Z100" }),
      ],
    });
    expect(schedule.buckets[0].porDia[0].map((r) => r.os)).toEqual(["URGENTE"]);
    expect(schedule.buckets[0].porDia[1].map((r) => r.os)).toEqual(["NORMAL"]);
    expect(schedule.slaAtRiskPreventivas).toHaveLength(0);
    expect(schedule.loadsByWeek.flat().every((load) => load.scheduledMinutes <= 180)).toBe(true);
    const impossible = scheduleTeamMonth({
      ...options,
      preventivas: [preventive("U1", "2026-12-08"), preventive("U2", "2026-12-08")],
    });
    expect(impossible.slaAtRiskPreventivas).toHaveLength(1);
    expect(impossible.scheduledPreventivas + impossible.overflowPreventivas.length).toBe(2);
  });
  it("valida a cadeia de importação mensal até os dois arquivos finais", async () => {
    const source = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      source,
      XLSX.utils.aoa_to_sheet([
        ["OS", "Nome da OS", "Categoria", "Prédio", "Andar", "Local", "Término SLA"],
        [101, "Inspeção prioritária", "Civil", "A160", "Térreo", "Recepção", "15/12/2026"],
        [102, "Inspeção mensal", "Civil", "B200", "1º Andar", "Sala 1", "28/12/2026"],
        ["102.0", "Inspeção mensal", "Civil", "B200", "1º Andar", "Sala 1", "28/12/2026"],
      ]),
      "PREVENTIVAS",
    );
    const imported = await readPreventivaFiles([
      new File([XLSX.write(source, { type: "array", bookType: "xlsx" })], "mensal.xlsx"),
    ]);
    const from = new Date(2026, 11, 1),
      until = new Date(2026, 11, 4),
      weeks = weeksBetween(from, until);
    const items = triage(imported.rows),
      partition = partitionPreventives(items, from);
    expect(partition.duplicatesRemoved).toBe(1);
    const schedule = scheduleTeamMonth({
      equipe: "CIVIL",
      preventivas: partition.regular,
      corretivas: [],
      weeks,
      from,
      until,
      minutosPorOS: 30,
      reserveCorrectiveSlots: true,
      respectSla: true,
    });
    const weekly = await open(
      await polishWeeklyProgramacao(
        await generateWeeklyProgramacao({
          titulo: "Demarchi",
          week: weeks[0],
          bucketsPorEquipe: new Map([["CIVIL", schedule.buckets[0]]]),
          ativoIndex: imported.ativoIndex,
        }),
      ),
    );
    const report = await generateSlaDeadlineReport(items, from),
      sla = await open(report.blob);
    const scheduled = data(weekly.getWorksheet("PROGRAMAÇÃO")!);
    expect(scheduled.map((row) => row[0])).toEqual(["102"]);
    expect(scheduled[0].slice(1, 5)).toEqual(["Inspeção mensal", "B200", "1º Andar", "Sala 1"]);
    expect(sla.getWorksheet("CIVIL")!.getCell("A6").text).toBe("101");
    expect(scheduled.some((row) => row[0] === "101")).toBe(false);
  });
});
