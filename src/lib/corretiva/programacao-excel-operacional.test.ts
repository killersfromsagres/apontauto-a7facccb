import { describe, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import {
  buildProgramacaoWorkbook,
  createProgramacaoExcelFile,
  type ProgramacaoExportRow,
} from "./programacao-excel-workbook";

const base = (patch: Partial<ProgramacaoExportRow>): ProgramacaoExportRow => ({
  id: crypto.randomUUID(),
  numero_os: "OS-1",
  nome_os: "Atividade teste",
  predio: "A220",
  andar: "1",
  local: "Sala",
  tipo: "Corretiva",
  equipe: "Civil",
  data_sla: null,
  data_programada: null,
  inicio: null,
  fim: null,
  ativo: "AT-01",
  equipamento: "Equipamento",
  patrimonio: null,
  status: "aberta",
  updated_at: "2026-10-22T10:00:00Z",
  solicitante: "Solicitante",
  data_criacao: "2026-10-22T10:00:00Z",
  ...patch,
});

describe("Excel operacional de corretivas", () => {
  it("mantém abas por equipe e informa situação, peça e programação", () => {
    const rows: ProgramacaoExportRow[] = [
      base({
        numero_os: "100",
        equipe: "Civil",
        situacao_exportacao: "PENDENTE",
        peca_solicitada: true,
        esta_na_programacao: false,
      }),
      base({
        numero_os: "101",
        equipe: "Elétrica",
        situacao_exportacao: "PROGRAMADO",
        peca_solicitada: false,
        esta_na_programacao: true,
        programacao_dia: "Segunda-feira",
        programacao_periodo: "20/10/2026 a 24/10/2026",
      }),
      base({
        numero_os: "102",
        equipe: "Civil",
        situacao_exportacao: "BACKORDER",
        peca_solicitada: true,
        esta_na_programacao: true,
        programacao_dia: "Terça-feira",
      }),
      base({
        numero_os: "103",
        equipe: "Civil",
        status: "cancelada",
        situacao_exportacao: "PENDENTE",
      }),
    ];

    const workbook = buildProgramacaoWorkbook(
      rows,
      "Todas as equipes",
      "operacional",
      new Date("2026-10-22T12:00:00Z"),
    );
    const general = workbook.getWorksheet("Programação Geral");
    expect(general).toBeTruthy();
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual(
      expect.arrayContaining(["Programação Geral", "Equipe · Civil", "Equipe · Elétrica"]),
    );

    const headers = general!.getRow(2).values as unknown[];
    expect(headers).toEqual(
      expect.arrayContaining([
        "Situação",
        "Peça solicitada?",
        "Está na programação?",
        "Programação",
      ]),
    );

    expect(general!.getCell("B3").value).toBe("PENDENTE");
    expect(general!.getCell("J3").value).toBe("SIM");
    expect(general!.getCell("K3").value).toBe("NÃO");
    expect(general!.getCell("B4").value).toBe("PROGRAMADO");
    expect(general!.getCell("K4").value).toBe("SIM");
    expect(String(general!.getCell("L4").value)).toContain("Segunda-feira");
    expect(general!.getCell("B5").value).toBe("BACKORDER");
    expect(general!.rowCount).toBe(5);
  });
});

describe("Arquivo Excel completo", () => {
  it("conserva mais de mil OS e todas as equipes no arquivo final, além da paginação visual", async () => {
    const teams = [
      "Civil",
      "Hidráulica",
      "Refrigeração 1",
      "Refrigeração 2",
      "Refrigeração 3",
      "Elétrica",
    ];
    const rows = Array.from({ length: 1207 }, (_, i) =>
      base({
        numero_os: String(i + 1),
        equipe: teams[i % 6],
        status: i % 11 === 0 ? "concluida" : "aberta",
      }),
    );
    const result = await createProgramacaoExcelFile(rows, "Todas as equipes", "operacional");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(result.buffer);
    const expected = rows.filter((r) => r.status === "aberta");
    expect(result.exported).toBe(expected.length);
    expect(result.excludedCompleted).toBe(rows.length - expected.length);
    const general = workbook.getWorksheet("Programação Geral")!;
    expect(general.rowCount - 2).toBe(expected.length);
    const numbers = Array.from(
      { length: general.rowCount - 2 },
      (_, i) => general.getCell(i + 3, 1).value,
    );
    expect(numbers).toEqual(expected.map((r) => r.numero_os));
    for (const team of teams)
      expect(workbook.getWorksheet("Equipe · " + team)!.rowCount - 2).toBe(
        expected.filter((r) => r.equipe === team).length,
      );
  });
  it("preserva as duas logos de Backorders sem depender de FileReader no worker", async () => {
    const png = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jXioAAAAASUVORK5CYII=",
      ),
      (c) => c.charCodeAt(0),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(png, { headers: { "Content-Type": "image/png" } })),
    );
    try {
      const result = await createProgramacaoExcelFile(
        [base({ status: "aberta" })],
        "Todas",
        "backorder",
      );
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(result.buffer);
      expect(workbook.worksheets.every((s) => s.getImages().length === 2)).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
