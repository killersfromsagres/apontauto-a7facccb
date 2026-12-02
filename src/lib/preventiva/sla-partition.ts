import type { TriagedOS } from "./triage";
import { maintenanceDate, maintenanceIsoDate } from "./maintenance-date";

export const SLA_PRIORITY_LAST_DAY = 15;
export function normalizeOsKey(value: unknown): string {
  const key = String(value ?? "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  return /^\d+\.0+$/.test(key) ? key.replace(/\.0+$/, "") : key;
}
export function preventiveSlaDate(item: TriagedOS): Date | null {
  const parsed = maintenanceDate(item.terminoSLA);
  if (parsed) return parsed;
  // Não transformar uma data explícita inválida em outra data por fallback.
  if (String(item.terminoSLA ?? "").trim()) return null;
  const ts = Number(item.terminoSLATs);
  return Number.isFinite(ts) && ts > 0 && ts < 8640000000000000
    ? maintenanceDate(new Date(ts))
    : null;
}
export function isFirstHalfSla(item: TriagedOS, referenceDate?: Date): boolean {
  const date = preventiveSlaDate(item);
  if (!date) return false;
  if (!referenceDate) return date.getDate() <= SLA_PRIORITY_LAST_DAY;
  // Vencimentos anteriores ao mês também precisam de apontamento prioritário.
  const cutoff = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    SLA_PRIORITY_LAST_DAY,
    23,
    59,
    59,
    999,
  );
  return date <= cutoff;
}

/** Uma única partição alimenta a programação e o arquivo de apontamento. */
export function partitionPreventives(items: readonly TriagedOS[], referenceDate: Date) {
  const unique = new Map<string, TriagedOS>();
  let duplicatesRemoved = 0;
  const teamConflicts = new Map<string, Set<string>>();
  const closed: TriagedOS[] = [],
    importedCorrectives: TriagedOS[] = [];
  for (const [index, item] of items.entries()) {
    const type = String(item.tipo ?? "").toUpperCase();
    if (type.includes("CORRET") || item.raw?.programacaoTipo === "corretiva") {
      importedCorrectives.push(item);
      continue;
    }
    const status = String(item.status ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .trim();
    if (/^(CONCLUID[AO]|FINALIZAD[AO]|ENCERRAD[AO]|CANCELAD[AO])(?:\b|_)/.test(status)) {
      closed.push(item);
      continue;
    }
    const key = normalizeOsKey(item.os || item.chamado) || `__SEM_OS__${index}`;
    const old = unique.get(key);
    if (old) {
      duplicatesRemoved++;
      if (old.equipe !== item.equipe) {
        const sources = teamConflicts.get(key) ?? new Set<string>();
        sources.add(`${old.arquivo} (${old.equipe})`);
        sources.add(`${item.arquivo} (${item.equipe})`);
        teamConflicts.set(key, sources);
      }
      // A cópia com prazo mais cedo evita perder um vencimento prioritário.
      const oldDate = preventiveSlaDate(old),
        newDate = preventiveSlaDate(item);
      if (newDate && (!oldDate || newDate < oldDate)) unique.set(key, { ...item, os: key });
    } else unique.set(key, { ...item, os: key.startsWith("__SEM_OS__") ? item.os : key });
  }
  const priority: TriagedOS[] = [],
    regular: TriagedOS[] = [],
    invalidSla: TriagedOS[] = [];
  for (const item of unique.values()) {
    if (item.terminoSLA && !preventiveSlaDate(item)) invalidSla.push(item);
    (isFirstHalfSla(item, referenceDate) ? priority : regular).push(item);
  }
  priority.sort(
    (a, b) =>
      maintenanceIsoDate(preventiveSlaDate(a)!).localeCompare(
        maintenanceIsoDate(preventiveSlaDate(b)!),
      ) || a.os.localeCompare(b.os, "pt-BR", { numeric: true }),
  );
  return {
    priority,
    regular,
    duplicatesRemoved,
    invalidSla,
    closed,
    importedCorrectives,
    uniqueCount: unique.size,
    teamConflicts: [...teamConflicts].map(([os, sources]) => ({ os, sources: [...sources] })),
  };
}

export function assertNoPreventiveTeamConflicts(
  partition: ReturnType<typeof partitionPreventives>,
) {
  if (!partition.teamConflicts.length) return;
  const details = partition.teamConflicts
    .slice(0, 5)
    .map(({ os, sources }) => `OS ${os}: ${sources.join(" / ")}`)
    .join("; ");
  throw new Error(
    `Há ${partition.teamConflicts.length} OS repetida(s) com equipes conflitantes entre as planilhas. Corrija a categoria ou o arquivo de origem antes de gerar; nenhuma nova corretiva foi reservada. ${details}`,
  );
}
