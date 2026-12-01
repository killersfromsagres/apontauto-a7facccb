import { isoWeekNumber, weeksBetween, type WeekInfo } from "./capacity";
import {
  partitionPreventives,
  isFirstHalfSla,
  normalizeOsKey,
  preventiveSlaDate,
} from "./sla-partition";
export { normalizeOsKey } from "./sla-partition";
import { EQUIPES_ORDEM, type Equipe, type TriagedOS } from "./triage";

export interface SlaConsolidatedRow {
  item: TriagedOS;
  equipe: Equipe;
  week: WeekInfo;
  weekIndex: number;
  normalWeekIndex: number;
  slaPrioritized: boolean;
  movedBySla: boolean;
}

export interface SlaConsolidatedPlan {
  weeks: WeekInfo[];
  rows: SlaConsolidatedRow[];
  duplicatesRemoved: number;
  prioritizedCount: number;
}

/** A antecipação é exclusiva das preventivas com SLA de 01 a 15 do mês escolhido. */
export function slaPriorityWeekIndex(
  item: TriagedOS,
  weeks: WeekInfo[],
  referenceDate: Date,
): number | null {
  const sla = preventiveSlaDate(item);
  if (!sla || !weeks.length || !isFirstHalfSla(item, referenceDate)) return null;

  const isoWeek = isoWeekNumber(sla);
  // O recorte possui semanas consecutivas e, dentro de um único mês, não há
  // repetição do mesmo número ISO. Comparar somente o número evita erro em
  // meses que atravessam a virada do ano (ex.: semana 1 iniciando em dezembro).
  const slaWeekIndex = weeks.findIndex((week) => week.isoWeek === isoWeek);

  if (slaWeekIndex < 0) return 0;
  return Math.max(0, slaWeekIndex - 1);
}

function compareText(a: unknown, b: unknown): number {
  return String(a ?? "").localeCompare(String(b ?? ""), "pt-BR", {
    numeric: true,
    sensitivity: "base",
  });
}

function sortRows(rows: SlaConsolidatedRow[]): SlaConsolidatedRow[] {
  return [...rows].sort((a, b) => {
    const teamOrder = EQUIPES_ORDEM.indexOf(a.equipe) - EQUIPES_ORDEM.indexOf(b.equipe);
    if (teamOrder !== 0) return teamOrder;
    if (a.weekIndex !== b.weekIndex) return a.weekIndex - b.weekIndex;

    const slaA = preventiveSlaDate(a.item)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const slaB = preventiveSlaDate(b.item)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    if (slaA !== slaB) return slaA - slaB;

    return (
      compareText(a.item.predio, b.item.predio) ||
      compareText(a.item.andar, b.item.andar) ||
      compareText(a.item.local, b.item.local) ||
      compareText(a.item.os, b.item.os)
    );
  });
}

export function buildSlaConsolidatedPlan(
  inputItems: TriagedOS[],
  referenceDate: Date,
  minutesPerTeam: Partial<Record<Equipe, 30 | 60>> = {},
): SlaConsolidatedPlan {
  const monthStart = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
  const monthEnd = new Date(referenceDate.getFullYear(), referenceDate.getMonth() + 1, 0);
  const weeks = weeksBetween(monthStart, monthEnd);
  const partition = partitionPreventives(inputItems, referenceDate);
  const rows = partition.priority.map((item): SlaConsolidatedRow => {
    const weekIndex = slaPriorityWeekIndex(item, weeks, monthStart) ?? 0;
    return {
      item,
      equipe: item.equipe,
      week: weeks[weekIndex],
      weekIndex,
      normalWeekIndex: weekIndex,
      slaPrioritized: true,
      movedBySla: false,
    };
  });

  const sortedRows = sortRows(rows);
  return {
    weeks,
    rows: sortedRows,
    duplicatesRemoved: partition.duplicatesRemoved,
    prioritizedCount: sortedRows.filter((row) => row.slaPrioritized).length,
  };
}
