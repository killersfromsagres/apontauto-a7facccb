import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { readPreventivaFiles } from "./reader";
import { triage } from "./triage";
function file(sheets: Record<string, unknown[][]>, date1904 = false) {
  const wb = XLSX.utils.book_new();
  wb.Workbook = { WBProps: { date1904 } };
  for (const [name, rows] of Object.entries(sheets))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  return new File([XLSX.write(wb, { type: "array", bookType: "xlsx" })], "mensal.xlsx");
}
describe("Leitura mensal de preventivas", () => {
  it("localiza cabeçalho abaixo do título, aceita quebras de linha e lê todas as abas de dados", async () => {
    const read = await readPreventivaFiles([
      file({
        RESUMO: [["Relatório mensal"], ["Total", 2]],
        Civil: [
          ["Manutenção mensal"],
          [],
          ["Nº OS", "Nome da OS", "Categoria", "Prédio", "Término\nSLA"],
          [1001, "Inspecionar torneiras", "Hidráulica", "A160", "15/12/2026"],
        ],
        Eletrica: [
          ["OS", "NOME OS", "CATEGORIA", "PRÉDIO", "TÉRMINO SLA"],
          [1002, "Inspecionar lâmpadas", "Elétrica", "B200", "16/12/2026"],
        ],
      }),
    ]);
    expect(read.rows.map((r) => [r.os, r.nomeOS, r.terminoSLA])).toEqual([
      ["1001", "Inspecionar torneiras", "2026-12-15"],
      ["1002", "Inspecionar lâmpadas", "2026-12-16"],
    ]);
    expect(
      triage(read.rows)
        .map((r) => r.equipe)
        .sort(),
    ).toEqual(["ELÉTRICA", "HIDRÁULICA"].sort());
  });
  it("não troca dia e mês nem normaliza datas impossíveis para outro mês", async () => {
    const read = await readPreventivaFiles([
      file({
        PREVENTIVAS: [
          ["OS", "NOME OS", "CATEGORIA", "TÉRMINO SLA"],
          ["1", "Teste", "Civil", "04/12/2026"],
          ["2", "Teste", "Civil", "31/02/2026"],
        ],
      }),
    ]);
    expect(read.rows[0].terminoSLA).toBe("2026-12-04");
    expect(read.rows[1].terminoSLATs).toBe(Number.MAX_SAFE_INTEGER);
    expect(read.warnings).toHaveLength(1);
  });
  it("respeita os calendários Excel 1900 e 1904", async () => {
    for (const [serial, date1904] of [
      [46371, false],
      [44909, true],
    ] as const) {
      const read = await readPreventivaFiles([
        file(
          {
            PREVENTIVAS: [
              ["OS", "NOME OS", "CATEGORIA", "TERMINO SLA"],
              ["1", "Teste", "Civil", serial],
            ],
          },
          date1904,
        ),
      ]);
      expect(read.rows[0].terminoSLA).toBe("2026-12-15");
    }
  });
  it("não usa outra coluna como equipamento quando a coluna Equipamento existe e está vazia", async () => {
    const read = await readPreventivaFiles([
      file({
        PREVENTIVAS: [
          ["OS", "NOME OS", "CATEGORIA", "PRÉDIO", "EQUIPAMENTO", "STATUS", "SOLICITANTE"],
          ["1", "Inspeção", "Refrigeração", "A160", "", "Aberta", "Pessoa"],
        ],
      }),
    ]);
    expect(read.rows[0].equipamento).toBe("");
  });
  it("explica arquivos sem uma tabela mensal reconhecível", async () => {
    await expect(readPreventivaFiles([file({ RESUMO: [["Total", 2]] })])).rejects.toThrow(
      "não foi encontrada uma tabela mensal",
    );
  });
});
