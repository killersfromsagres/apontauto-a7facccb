import { describe, it, expect } from "vitest";
import * as XLSX from "xlsx";
import ExcelJS from "exceljs";
import { AUTOMATIC_TEAMS, buildAutomaticPreventivePlan } from "./automatic-plan";
import { generateAutomaticMonthlyWorkbook, automaticImportLedgerCsv } from "./automatic-export";
function file(rows: unknown[][], name = "origem.xlsx") {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([["OS", "Nome OS", "Prédio", "Termino SLA", "Categoria"], ...rows]),
    "Dados",
  );
  return new File([XLSX.write(wb, { type: "array", bookType: "xlsx" })], name);
}
const month = new Date(2026, 11, 1);
describe("Novo planejamento automático de seis equipes", () => {
  it("mantém datas inválidas e linhas de total em revisão, preservando os dados de origem", async () => {
    const p = await buildAutomaticPreventivePlan({
      files: [
        file([
          [1, "Inspeção civil", "A160", "31/02/2026", ""],
          ["TOTAL", "Resumo", "", "28/12/2026", ""],
        ]),
      ],
      month,
    });
    expect(p.totals).toMatchObject({ input: 2, review: 2, scheduled: 0 });
    expect(p.lines.every((l) => !l.canAssignTeam)).toBe(true);
    expect(await automaticImportLedgerCsv(p).text()).toContain("31/02/2026");
  });
  it("registra encerradas e corretivas como excluídas, sem consultar nem reservar a fila de chamados", async () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.aoa_to_sheet([
        ["OS", "Nome OS", "Categoria", "Termino SLA", "Status", "Tipo"],
        [1, "Inspeção elétrica", "Elétrica", "28/12/2026", "Concluída", "Preventiva"],
        [2, "Inspeção elétrica", "Elétrica", "28/12/2026", "Aberta", "Corretiva"],
        [3, "Inspeção elétrica", "Elétrica", "28/12/2026", "Aberta", "Preventiva"],
      ]),
      "Dados",
    );
    const p = await buildAutomaticPreventivePlan({
      files: [new File([XLSX.write(wb, { type: "array", bookType: "xlsx" })], "dados.xlsx")],
      month,
    });
    expect(p.totals).toMatchObject({ input: 3, excluded: 2, scheduled: 1, review: 0 });
    expect(p.lines.filter((l) => l.destination === "excluida").map((l) => l.os)).toEqual([
      "1",
      "2",
    ]);
  });
  it("programa todas as 411 OS de refrigeração fornecidas, conservando os IDs nas três equipes e no SLA", async () => {
    const rows = Array.from({ length: 411 }, (_, i) => [
      "HV-" + i,
      "Inspeção de ar-condicionado",
      ["A160", "A220", "D270"][i % 3],
      i % 7 === 0 ? "15/12/2026" : "28/12/2026",
      "",
    ]);
    const p = await buildAutomaticPreventivePlan({ files: [file(rows, "arquivo.xlsx")], month });
    expect(p.totals).toMatchObject({
      input: 411,
      priority: 59,
      scheduled: 352,
      pending: 0,
      review: 0,
      duplicates: 0,
    });
    expect(p.schedules.size).toBe(6);
    for (const team of AUTOMATIC_TEAMS.slice(2, 5))
      expect(p.schedules.get(team)!.buckets.every((b) => b.os.length > 0)).toBe(true);
    expect(new Set(p.lines.map((l) => l.os)).size).toBe(411);
    expect(p.complete).toBe(true);
  });
  it("não usa o nome Refrigeração para transformar serviços civis em climatização e reúne Chaveiro em Civil", async () => {
    const p = await buildAutomaticPreventivePlan({
      files: [
        file(
          [
            [1, "Inspeção civil", "A160", "28/12/2026", ""],
            [2, "Inspeção de fechaduras", "A160", "28/12/2026", "Civil"],
            [3, "Inspeção de torneiras", "A160", "28/12/2026", ""],
          ],
          "REFRIGERACAO.xlsx",
        ),
      ],
      month,
    });
    expect(p.schedules.get("CIVIL")!.scheduledPreventivas).toBe(2);
    expect(p.schedules.get("HIDRÁULICA")!.scheduledPreventivas).toBe(1);
    expect(
      AUTOMATIC_TEAMS.slice(2, 5).every((t) => p.schedules.get(t)!.scheduledPreventivas === 0),
    ).toBe(true);
    expect(p.schedules.has("CHAVEIRO" as any)).toBe(false);
  });
  it("mantém OS sem número, sem especialidade e sem vínculo de prédio em revisão, sem sumir com linhas", async () => {
    const p = await buildAutomaticPreventivePlan({
      files: [
        file(
          [
            ["", "Inspeção civil", "A160", "28/12/2026", ""],
            ["U", "Serviço genérico", "", "28/12/2026", ""],
            ["B", "Inspeção de fan coil", "A999", "28/12/2026", ""],
          ],
          "REFRIGERACAO.xlsx",
        ),
      ],
      month,
    });
    expect(p.totals).toMatchObject({ input: 3, review: 3, scheduled: 0 });
    expect(p.complete).toBe(false);
    expect(p.lines.map((l) => l.row)).toEqual([2, 3, 4]);
    expect(p.lines[0].raw["Nome OS"]).toBe("Inspeção civil");
    const resolved = await buildAutomaticPreventivePlan({
      files: [file([["B", "Inspeção de fan coil", "A999", "28/12/2026", ""]])],
      month,
      fallbackTeams: { 0: "CLIMATIZAÇÃO E REFRIGERAÇÃO 2" },
    });
    expect(resolved.schedules.get("CLIMATIZAÇÃO E REFRIGERAÇÃO 2")!.scheduledPreventivas).toBe(1);
  });
  it("preserva conflitos para revisão, deduplica cópias e respeita o SLA mais cedo", async () => {
    const p = await buildAutomaticPreventivePlan({
      files: [
        file(
          [
            ["D", "Inspeção elétrica", "A160", "28/12/2026", ""],
            ["X", "Inspeção civil", "A160", "28/12/2026", ""],
          ],
          "um.xlsx",
        ),
        file(
          [
            ["D", "Inspeção elétrica", "A160", "15/12/2026", ""],
            ["X", "Inspeção elétrica", "A160", "28/12/2026", ""],
          ],
          "dois.xlsx",
        ),
      ],
      month,
    });
    expect(p.totals).toMatchObject({
      input: 4,
      priority: 1,
      duplicates: 1,
      review: 2,
      scheduled: 0,
    });
    expect(p.partition.priority[0].os).toBe("D");
    expect(p.lines.filter((l) => l.os === "X").every((l) => l.destination === "revisar")).toBe(
      true,
    );
  });
  it("preserva arquivo inválido no relatório de origem e processa os demais", async () => {
    const f = file([[1, "Inspeção elétrica", "A160", "28/12/2026", ""]]);
    const p = await buildAutomaticPreventivePlan({
      files: [f, new File(["inválido"], "erro.xlsx")],
      month,
    });
    expect(p.sources[1].error).toBeTruthy();
    expect(p.totals.scheduled).toBe(1);
    expect(p.complete).toBe(false);
    expect(await automaticImportLedgerCsv(p).text()).toContain("arquivo_nao_lido");
  });
  it("exporta cada OS programada uma vez no Excel e deixa capacidade/revisão em abas próprias", async () => {
    const rows = Array.from({ length: 220 }, (_, i) => [
      "H-" + i,
      "Inspeção hidráulica",
      "A160",
      "28/12/2026",
      "",
    ]);
    const p = await buildAutomaticPreventivePlan({ files: [file(rows)], month });
    expect(p.totals.scheduled).toBe(198);
    expect(p.totals.pending).toBe(22);
    const blob = await generateAutomaticMonthlyWorkbook(p),
      wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob.arrayBuffer());
    expect(wb.worksheets.map((s) => s.name)).toEqual([
      "RESUMO",
      "CIVIL",
      "HIDRÁULICA",
      "REFRIGERAÇÃO 1",
      "REFRIGERAÇÃO 2",
      "REFRIGERAÇÃO 3",
      "ELÉTRICA",
      "PENDENTES",
    ]);
    const ids: string[] = [];
    for (const name of ["HIDRÁULICA", "PENDENTES"])
      wb.getWorksheet(name)!.eachRow((r, n) => {
        if (n > 5 && r.getCell(name === "PENDENTES" ? 1 : 3).text)
          ids.push(r.getCell(name === "PENDENTES" ? 1 : 3).text);
      });
    expect(ids).toHaveLength(220);
    expect(new Set(ids).size).toBe(220);
    expect(wb.getWorksheet("HIDRÁULICA")!.getCell("A6").value).toBeInstanceOf(Date);
  });
});
