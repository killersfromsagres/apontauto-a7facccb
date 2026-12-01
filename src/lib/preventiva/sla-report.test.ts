import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { generateSlaDeadlineReport, slaDeadlineRows } from "./sla-report";
import { preventive } from "./__tests__/fixtures";

describe("Arquivo exclusivo de SLA 01 a 15", () => {
  it("contém apenas preventivas prioritárias do mês, uma vez por OS, com datas e equipe corretas", async () => {
    const reference = new Date(2026, 11, 1);
    const rows = [
      preventive("C-1", "2026-12-01"),
      preventive("H-15", "2026-12-15", { equipe: "HIDRÁULICA" }),
      preventive("H-15", "2026-12-15", { equipe: "HIDRÁULICA" }),
      preventive("E-16", "2026-12-16", { equipe: "ELÉTRICA" }),
      preventive("M-10", "2027-01-10"),
      preventive("F-05", "2026-12-05", { status: "Concluída" }),
    ];
    expect(slaDeadlineRows(rows, reference).map((r) => r.os)).toEqual(["C-1", "H-15"]);
    const report = await generateSlaDeadlineReport(rows, reference);
    expect(report.total).toBe(2);
    expect(report.pointingTotal).toBe(2);
    expect(report.duplicatesRemoved).toBe(1);
    expect(report.filename).toContain("TERMINO SLA 01 A 15 2026-12");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await report.blob.arrayBuffer());
    expect(wb.worksheets.map((s) => s.name)).toEqual(["RESUMO", "CIVIL", "HIDRÁULICA"]);
    const ids = wb.worksheets
      .filter((s) => s.name !== "RESUMO")
      .flatMap((s) =>
        Array.from({ length: s.rowCount - 5 }, (_, i) => s.getRow(6 + i).getCell(1).text),
      );
    expect(ids).toEqual(["C-1", "H-15"]);
    expect(wb.getWorksheet("HIDRÁULICA")!.getCell("B6").value).toEqual(
      new Date("2026-12-15T00:00:00Z"),
    );
    expect(wb.getWorksheet("HIDRÁULICA")!.getCell("C6").value).toEqual(
      new Date("2026-12-14T00:00:00Z"),
    );
    expect(wb.getWorksheet("CIVIL")!.getCell("C6").value).toEqual(new Date("2026-11-30T00:00:00Z"));
    expect(wb.getWorksheet("RESUMO")!.getCell("A3").text).toContain("retiradas da programação");
  });
  it("gera um resumo explicativo sem criar listas vazias quando não há prioridades", async () => {
    const report = await generateSlaDeadlineReport(
      [preventive("N", "2026-12-16")],
      new Date(2026, 11, 1),
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await report.blob.arrayBuffer());
    expect(report.total).toBe(0);
    expect(wb.worksheets.map((s) => s.name)).toEqual(["RESUMO"]);
  });
});
