// Sub-triagem por equipe a partir das RawRow lidas do reader.

import type { RawRow } from "./reader";

export type Equipe =
  | "CHAVEIRO"
  | "CIVIL"
  | "CLIMATIZAÇÃO E REFRIGERAÇÃO 1"
  | "CLIMATIZAÇÃO E REFRIGERAÇÃO 2"
  | "CLIMATIZAÇÃO E REFRIGERAÇÃO 3"
  | "ELÉTRICA"
  | "HIDRÁULICA"
  | "CORRETIVA";

export const EQUIPES_ORDEM: Equipe[] = [
  "CHAVEIRO",
  "CIVIL",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 1",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 2",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 3",
  "ELÉTRICA",
  "HIDRÁULICA",
  "CORRETIVA",
];

export const EQUIPE_COLOR: Record<Equipe, string> = {
  CHAVEIRO: "#5B5CE2",
  CIVIL: "#0B8F55",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 1": "#1597D5",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 2": "#168B75",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 3": "#B65C72",
  ELÉTRICA: "#35B8C4",
  HIDRÁULICA: "#E29A16",
  CORRETIVA: "#E11D48",
};

const HIDRAULICA_KEYWORDS = [
  "caixa pluvial",
  "caixas pluviais",
  "fluente",
  "fluentes",
  "canaleta",
  "canaletas",
  "tubulação",
  "tubulacao",
  "tubulações",
  "tubulacoes",
  "grelha",
  "grelhas",
  "ralo",
  "ralos",
  "boca de lobo",
  "bocas de lobo",
  "caixa d'água",
  "caixas d'água",
  "caixa de água",
  "caixa de gordura",
  "caixas de gordura",
];

export const REFRIG_1 = ["A160", "A170", "ADC", "AMBULATÓRIO", "AMBULATORIO", "B203"];
export const REFRIG_2 = [
  "A220",
  "B115",
  "B290",
  "C110",
  "C120",
  "C340",
  "C380",
  "C45",
  "C46",
  "C49",
  "C65",
  "C70",
  "D240",
  "D246",
];
export const REFRIG_3 = [
  "D270",
  "D295",
  "D345",
  "D55",
  "E105",
  "E125",
  "E130",
  "E171",
  "E200",
  "E310",
  "E35",
  "E70",
  "E80",
  "F30",
  "FUNDAÇÃO ECO+",
  "FUNDACAO ECO+",
  "Z210",
  "Z310",
  "Z500",
];

const norm = (v: unknown) =>
  String(v ?? "")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

function isCalhaPreventiva(row: RawRow): boolean {
  const bag = norm(`${row.nomeOS} ${row.descricao}`);
  return /\bCALHAS?\b/.test(bag);
}

function isHidraulica(row: RawRow): boolean {
  const sourceCategory = Object.entries(row.raw || {}).find(
    ([key]) => norm(key).replace(/[^A-Z]/g, "") === "CATEGORIA",
  )?.[1];
  if (norm(sourceCategory).includes("HIDR")) return true;
  const bag = norm(`${row.nomeOS} ${row.descricao}`);
  return (
    HIDRAULICA_KEYWORDS.some((k) => bag.includes(norm(k))) ||
    /TORNEIR|DESCARGA|MICTORIO|LAVATORIO|SIFAO|VASO SANITARIO/.test(bag)
  );
}

function refrigTeamForPredio(predio: string): Equipe {
  const p = norm(predio);
  const match = (arr: string[]) =>
    arr.some(
      (x) => norm(x) === p || (p.startsWith(norm(x)) && !/[A-Z0-9]/.test(p.charAt(norm(x).length))),
    );
  if (match(REFRIG_1)) return "CLIMATIZAÇÃO E REFRIGERAÇÃO 1";
  if (match(REFRIG_2)) return "CLIMATIZAÇÃO E REFRIGERAÇÃO 2";
  if (match(REFRIG_3)) return "CLIMATIZAÇÃO E REFRIGERAÇÃO 3";
  return "CLIMATIZAÇÃO E REFRIGERAÇÃO 1";
}

export interface TriagedOS extends RawRow {
  equipe: Equipe;
}

/**
 * Reclassifica as linhas em equipes finais, aplicando:
 * - Civil → separa Hidráulica por keywords; balanceia restante entre Civil/Chaveiro
 * - Climatização → Refrig 1/2/3 por prédio
 * - Elétrica → equipe única
 * - Outras categorias são ignoradas (não fazem parte da Programação Semanal)
 */
export function triage(rows: RawRow[]): TriagedOS[] {
  const out: TriagedOS[] = [];
  const civilPool: RawRow[] = [];

  // Ordena globalmente por Termino SLA
  const sorted = [...rows].sort((a, b) => a.terminoSLATs - b.terminoSLATs);

  for (const r of sorted) {
    const cat = r.categoria;

    if (cat === "CLIMATIZAÇÃO E REFRIGERAÇÃO") {
      out.push({ ...r, equipe: refrigTeamForPredio(r.predio) });
    } else if (cat === "ELÉTRICA") {
      out.push({ ...r, equipe: "ELÉTRICA" });
    } else if (cat === "CIVIL") {
      // Regra operacional: preventivas de calhas pertencem sempre à equipe Civil.
      // Somente depois disso avaliamos sinais hidráulicos.
      if (isCalhaPreventiva(r)) {
        out.push({ ...r, equipe: "CIVIL" });
      } else if (isHidraulica(r)) {
        out.push({ ...r, equipe: "HIDRÁULICA" });
      } else {
        civilPool.push(r);
      }
    } else {
      // Tenta classificar pelo nome da OS se for OUTROS ou categorias genéricas
      const bag = norm(`${r.nomeOS} ${r.descricao} ${r.arquivo}`);
      if (bag.includes("CLIMAT") || bag.includes("REFRIG") || bag.includes("AR CONDIC")) {
        out.push({ ...r, equipe: refrigTeamForPredio(r.predio) });
      } else if (bag.includes("ELETR")) {
        out.push({ ...r, equipe: "ELÉTRICA" });
      } else if (bag.includes("HIDR")) {
        // Se encontrar HIDR no nome da OS, vai direto para HIDRÁULICA
        out.push({ ...r, equipe: "HIDRÁULICA" });
      } else if (bag.includes("CIVIL") || bag.includes("PINTURA")) {
        civilPool.push(r);
      }
    }
  }

  civilPool.forEach((r) => {
    // Balanceamento entre Civil e Chaveiro baseado em palavras-chave
    const bag = norm(`${r.nomeOS} ${r.descricao}`);

    // Verificação extra de segurança para garantir que nada de hidráulica escape para chaveiro/civil
    if (isCalhaPreventiva(r)) {
      out.push({ ...r, equipe: "CIVIL" });
    } else if (isHidraulica(r) || bag.includes("HIDR")) {
      out.push({ ...r, equipe: "HIDRÁULICA" });
    } else if (bag.includes("CHAVE") || bag.includes("PORTA") || bag.includes("FECHADURA")) {
      out.push({ ...r, equipe: "CHAVEIRO" });
    } else {
      out.push({ ...r, equipe: "CIVIL" });
    }
  });

  // Ordena por Equipe → Prédio → Andar → SLA
  return out.sort((a, b) => {
    if (a.equipe !== b.equipe)
      return EQUIPES_ORDEM.indexOf(a.equipe) - EQUIPES_ORDEM.indexOf(b.equipe);

    return (
      a.predio.localeCompare(b.predio) ||
      a.andar.localeCompare(b.andar) ||
      a.terminoSLATs - b.terminoSLATs
    );
  });
}

/**
 * Dada uma equipe selecionada no menu, retorna as equipes finais que devem
 * ser incluídas no arquivo daquela seleção.
 */
export function equipesRelacionadas(selecionada: Equipe): Equipe[] {
  if (selecionada === "CIVIL" || selecionada === "CHAVEIRO" || selecionada === "HIDRÁULICA") {
    return ["CIVIL", "CHAVEIRO", "HIDRÁULICA"];
  }
  return [selecionada];
}
