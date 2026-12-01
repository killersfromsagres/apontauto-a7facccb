import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { readPreventivaFiles } from "./reader";
import { triage } from "./triage";
import { partitionPreventives, assertNoPreventiveTeamConflicts } from "./sla-partition";
function file(sheets: Record<string, unknown[][]>, date1904 = false) {
  const wb = XLSX.utils.book_new();
  wb.Workbook = { WBProps: { date1904 } };
  for (const [name, rows] of Object.entries(sheets))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), name);
  return new File([XLSX.write(wb, { type: "array", bookType: "xlsx" })], "mensal.xlsx");
}
describe("Leitura mensal de preventivas", () => {
  it("reconhece o modelo sem Categoria e não deixa cópias em Civil absorverem as OS elétricas", async () => {
    const source = file({
      Sheet1: [
        ["OS", "Nome OS", "Ativo", "Prédio", "Andar", "Local", "Equipamento", "Termino SLA"],
        [
          101,
          "ROTINA DE INSPEÇÃO ELÉTRICA - MENSAL",
          "DEM-01",
          "B100",
          "Térreo",
          "Sala",
          "",
          46384.25,
        ],
        [
          102,
          "ROTINA DE INSPEÇÃO DE PORTÕES - MENSAL",
          "DEM-02",
          "B100",
          "Térreo",
          "Entrada",
          "PORTÃO COM BOTOEIRA",
          46384.25,
        ],
        [
          103,
          "ROTINA DE INSPEÇÃO DE LUMINÁRIAS DE EMERGÊNCIA",
          "DEM-03",
          "B100",
          "Térreo",
          "Sala",
          "",
          46371.25,
        ],
      ],
    });
    const files = [
      new File([source], "CIVIL - HIDRAULICA.xlsx"),
      new File([source], "ELETRICA DEZEMBRO.xlsx"),
    ];
    for (const ordered of [files, [...files].reverse()]) {
      const read = await readPreventivaFiles(ordered);
      expect(read.porCategoria["ELÉTRICA"]).toBe(6);
      const partition = partitionPreventives(triage(read.rows), new Date(2026, 11, 1));
      expect(partition.duplicatesRemoved).toBe(3);
      expect(partition.regular.map((row) => row.os).sort()).toEqual(["101", "102"]);
      expect(partition.regular.every((row) => row.equipe === "ELÉTRICA")).toBe(true);
      expect(partition.priority.map((row) => row.os)).toEqual(["103"]);
      expect(() => assertNoPreventiveTeamConflicts(partition)).not.toThrow();
    }
  });
  it("preserva uma Categoria explícita mesmo que a descrição mencione outra especialidade", async () => {
    const read = await readPreventivaFiles([
      file({
        Dados: [
          ["OS", "Nome OS", "Categoria", "Termino SLA"],
          [1, "Reparo civil na sala elétrica", "Civil", "28/12/2026"],
          [2, "Limpeza da sala elétrica", "Limpeza", "28/12/2026"],
        ],
      }),
    ]);
    expect(read.rows.map((row) => row.categoria)).toEqual(["CIVIL", "LIMPEZA"]);
  });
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
