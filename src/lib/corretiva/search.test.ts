import { describe, expect, it } from "vitest";
import { compileCorrectiveSearch, indexCorrectiveSearch } from "./search";
const matches = (
  query: string,
  row: Parameters<typeof indexCorrectiveSearch>[0],
  field: Parameters<typeof compileCorrectiveSearch>[1] = "todos",
) => compileCorrectiveSearch(query, field)(indexCorrectiveSearch(row));
describe("Busca precisa das corretivas", () => {
  it("encontra solicitante sem acentos, com espaços e por partes do nome", () => {
    expect(matches("  JOAO   silv ", { solicitante: "João da Silva" }, "solicitante")).toBe(true);
    expect(
      matches("ana", { solicitante: "Mariana Souza", nome_os: "Trocar banana" }, "solicitante"),
    ).toBe(false);
    expect(matches("ana", { solicitante: "Ana-Maria" })).toBe(true);
  });
  it("não monta um nome juntando palavras de pessoas e da descrição", () => {
    expect(
      matches("João Silva", { solicitante: "Maria Silva", nome_os: "Solicitação de João" }),
    ).toBe(false);
    expect(matches("João Silva", { solicitante: "João da Silva" })).toBe(true);
    expect(matches("João", { solicitante: "Maria", nome_os: "Sala do João" }, "solicitante")).toBe(
      false,
    );
  });
  it.each(["A160", "a 160", "A-160", "Prédio A160", "Bloco A160"])(
    "reconhece o prédio %s sem confundir outros códigos",
    (query) => {
      expect(matches(query, { predio: "A160 - Administrativo" })).toBe(true);
      expect(matches(query, { predio: "A1600" })).toBe(false);
      expect(matches(query, { predio: "B160", ativo: "A160", nome_os: "Entregar em A160" })).toBe(
        false,
      );
    },
  );
  it("busca número do prédio apenas no prédio e não confunde A16 com A160", () => {
    expect(matches("160", { predio: "Prédio A160", numero_os: "999" }, "predio")).toBe(true);
    expect(matches("160", { predio: "B203", numero_os: "160" }, "predio")).toBe(false);
    expect(matches("A16", { predio: "A160" })).toBe(false);
    expect(matches("Prédio A 0160", { predio: "A160" }, "predio")).toBe(true);
  });
  it("aceita OS completa, prefixo numérico e rótulo OS sem tratar como prédio", () => {
    for (const query of ["1905", "OS 1905", "OS-1905"])
      expect(matches(query, { numero_os: "1905123", predio: "A160" })).toBe(true);
    expect(matches("1905", { numero_os: "119051", predio: "A160" }, "numero_os")).toBe(false);
  });
  it("encontra o número parcial de uma OS com prefixo", () => {
    expect(matches("00001", { numero_os: "DEM-OS-000010" }, "numero_os")).toBe(true);
  });
  it("preserva busca de descrições, locais, andar e valores nulos", () => {
    expect(matches("lâmp", { nome_os: "Trocar lâmpada" })).toBe(true);
    expect(matches("sala terreo", { local: "Sala técnica", andar: "Térreo" }, "local")).toBe(true);
    expect(matches("", { solicitante: null })).toBe(true);
    expect(matches("joao", { solicitante: null })).toBe(false);
  });
});
