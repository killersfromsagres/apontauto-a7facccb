/** Índice local: normaliza uma vez por carga, sem misturar palavras de campos diferentes. */
export const CORRECTIVE_SEARCH_FIELDS = {
  todos: "Todos os campos",
  solicitante: "Solicitante",
  predio: "Prédio",
  numero_os: "Número da OS",
  nome_os: "Descrição",
  local: "Local / andar",
} as const;
export type CorrectiveSearchField = keyof typeof CORRECTIVE_SEARCH_FIELDS;

type SearchRow = Partial<
  Record<
    | "numero_os"
    | "solicitante"
    | "nome_os"
    | "ativo"
    | "patrimonio"
    | "local"
    | "predio"
    | "andar"
    | "equipe"
    | "status"
    | "equipamento",
    unknown
  >
>;
const normalize = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const words = (value: unknown) => normalize(value).split(" ").filter(Boolean);
const buildingCode = (value: string) => {
  const code = value.replace(/^(?:predio|bloco|edificio)\s+/, "").trim();
  const match = code.match(/^([a-z]{1,3})\s*(\d+)([a-z]?)$/);
  return match ? `${match[1]}${Number(match[2])}${match[3]}` : null;
};
export function indexCorrectiveSearch(row: SearchRow) {
  const fields = Object.fromEntries(
    Object.entries(row)
      .filter(([key]) =>
        [
          "numero_os",
          "solicitante",
          "nome_os",
          "ativo",
          "patrimonio",
          "local",
          "predio",
          "andar",
          "equipe",
          "status",
          "equipamento",
        ].includes(key),
      )
      .map(([key, value]) => [key, words(value)]),
  ) as Record<string, string[]>;
  const building = normalize(row.predio);
  // Prédios como "A160 - Administrativo" também têm um código exato, independente da legenda.
  const code = building.match(
    /^(?:(?:predio|bloco|edificio)\s+)?([a-z]{1,3})\s*(\d+)([a-z]?)(?:\s|$)/,
  );
  return { fields, buildingCode: code ? `${code[1]}${Number(code[2])}${code[3]}` : null };
}
export function compileCorrectiveSearch(rawQuery: string, field: CorrectiveSearchField = "todos") {
  const query = normalize(rawQuery),
    terms = words(rawQuery),
    code = buildingCode(query);
  const numeric = /^\d+$/.test(query) ? String(Number(query)) : null;
  const osQuery = query.replace(/^(?:os|chamado)\s*(?=\d)/, "").replace(/\s+/g, "");
  const explicitOs = /^(?:os|chamado)\s*\d/.test(query);
  const matchesOs = (index: ReturnType<typeof indexCorrectiveSearch>) => {
    const values = index.fields.numero_os || [];
    return (
      values
        .join("")
        .replace(/^os(?=\d)/, "")
        .startsWith(osQuery) || values.some((value) => value.startsWith(osQuery))
    );
  };
  return (index: ReturnType<typeof indexCorrectiveSearch>) => {
    if (!terms.length) return true;
    if (field === "numero_os" || (field === "todos" && explicitOs)) return matchesOs(index);
    // Um código de prédio na busca geral não deve encontrar o código no ativo ou na descrição.
    if (code && (field === "todos" || field === "predio")) return index.buildingCode === code;
    if (field === "predio" && numeric)
      return index.buildingCode?.replace(/^[a-z]+/, "") === numeric;
    const matchesWords = (values: string[]) =>
      terms.every((term) =>
        values.some((value) => (/\d/.test(term) ? value === term : value.startsWith(term))),
      );
    if (field === "local")
      return matchesWords([...(index.fields.local || []), ...(index.fields.andar || [])]);
    if (field !== "todos") return matchesWords(index.fields[field] || []);
    // Nome completo deve corresponder a um mesmo campo; João na descrição e Silva no
    // solicitante não formam uma pessoa chamada João Silva.
    return (numeric !== null && matchesOs(index)) || Object.values(index.fields).some(matchesWords);
  };
}
