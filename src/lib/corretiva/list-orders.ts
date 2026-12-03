import type { SupabaseClient } from "@supabase/supabase-js";
/** Todas as páginas autorizadas pela sessão/RLS, em ordem determinística. */
export async function listCorrectiveOrders(client: SupabaseClient) {
  const rows: any[] = [],
    pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client
      .from("corretiva_os")
      .select("*")
      .or("tipo_importacao.is.null,tipo_importacao.neq.backorder_mensal")
      .order("data_criacao", { ascending: false, nullsFirst: false })
      .order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < pageSize) return rows;
  }
}

/** Consulta as peças de todas as OS sem perder solicitações após o limite da API. */
export async function loadRequestedPartOsIds(client: SupabaseClient, rows: { id?: unknown }[]) {
  const ids = [...new Set(rows.map((row) => String(row.id ?? "").trim()).filter(Boolean))];
  const requested = new Set<string>(),
    pageSize = 500;
  for (let chunk = 0; chunk < ids.length; chunk += 200) {
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await client
        .from("corretiva_pecas")
        .select("os_id")
        .in("os_id", ids.slice(chunk, chunk + 200))
        .order("id")
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      for (const piece of data || []) if (piece.os_id) requested.add(String(piece.os_id));
      if (!data || data.length < pageSize) break;
    }
  }
  return requested;
}
