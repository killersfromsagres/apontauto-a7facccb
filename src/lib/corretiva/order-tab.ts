/** A exportação e a lista usam a mesma regra; tipo vazio ou fora de caixa também é corretiva. */
export function matchesOrderTab(tipo: unknown, tab: "corretiva" | "preventiva") {
  const value = String(tipo ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
  const preventive = value.startsWith("backorder") || value.startsWith("prevent");
  return tab === "preventiva" ? preventive : !preventive;
}

import type { SupabaseClient } from "@supabase/supabase-js";
import { listCorrectiveOrders } from "./list-orders";
/** Cada clique consulta o servidor; a lista já mostrada na tela não é a fonte do arquivo. */
export async function fetchAllTeamOrdersForExport(
  client: SupabaseClient,
  tab: "corretiva" | "preventiva",
  options: { signal?: AbortSignal; onProgress?: (loaded: number) => void } = {},
) {
  const latest = await listCorrectiveOrders(client, { ...options, includeMonthlyBackorders: true });
  return { latest, rows: latest.filter((row) => matchesOrderTab(row.tipo, tab)) };
}
