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
  if (!date || date.getDate() > SLA_PRIORITY_LAST_DAY) return false;
  return (
    !referenceDate ||
    (date.getFullYear() === referenceDate.getFullYear() &&
      date.getMonth() === referenceDate.getMonth())
  );
}

/** Uma única partição alimenta a programação e o arquivo de apontamento. */
export function partitionPreventives(items: readonly TriagedOS[], referenceDate: Date) {
  const unique = new Map<string, TriagedOS>();
  let duplicatesRemoved = 0;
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
  };
}
