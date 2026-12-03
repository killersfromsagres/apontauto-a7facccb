import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listCorrectiveOrders, loadRequestedPartOsIds } from "./list-orders";
import { fetchAllTeamOrdersForExport } from "./order-tab";
function client(rows: Record<string, unknown>[], failurePage = -1) {
  let calls = 0;
  const query = {
    select: vi.fn().mockReturnThis(),
    or: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    abortSignal: vi.fn().mockReturnThis(),
    range: vi.fn(async (from: number, to: number) => ({
      data: rows.slice(from, to + 1),
      error: calls++ === failurePage ? new Error("Conexão interrompida") : null,
    })),
  };
  return { client: { from: vi.fn(() => query) } as unknown as SupabaseClient, query };
}
describe("Leitura completa para busca e exportação", () => {
  it("carrega mais de mil OS e inclui o último solicitante, sem truncar a exportação", async () => {
    const rows = Array.from({ length: 1207 }, (_, i) => ({
      id: String(i),
      solicitante: i === 1206 ? "Solicitante final" : "Pessoa",
      tipo_importacao: i % 2 ? null : "corretiva",
    }));
    const fixture = client(rows),
      result = await listCorrectiveOrders(fixture.client);
    expect(result).toHaveLength(1207);
    expect(result.at(-1)?.solicitante).toBe("Solicitante final");
    expect(fixture.query.or).toHaveBeenCalledWith(
      "tipo_importacao.is.null,tipo_importacao.neq.backorder_mensal",
    );
    expect(fixture.query.order).toHaveBeenCalledWith("id", { ascending: true });
  });
  it("falha integralmente se uma página falhar em vez de liberar Excel incompleto", async () => {
    const fixture = client(
      Array.from({ length: 1100 }, (_, id) => ({ id })),
      1,
    );
    await expect(listCorrectiveOrders(fixture.client)).rejects.toThrow("Conexão interrompida");
  });
  it("consulta todas as peças mesmo com mais de mil solicitações para o lote", async () => {
    const fixture = client([
      ...Array.from({ length: 1100 }, () => ({ os_id: "os1" })),
      { os_id: "os2" },
    ]);
    expect([
      ...(await loadRequestedPartOsIds(fixture.client, [{ id: "os1" }, { id: "os2" }])),
    ]).toEqual(["os1", "os2"]);
  });
});

it("Excel Todas as Equipes inclui novos registros da consulta seguinte, sem filtro por tipo exato ou limite de mil", async () => {
  const rows = Array.from({ length: 1207 }, (_, i) => ({
    id: String(i),
    tipo: i % 3 === 0 ? null : i % 3 === 1 ? "Corretiva" : "corretiva",
    equipe: i % 2 ? "Elétrica" : "Civil",
  }));
  const fixture = client(rows);
  const first = await fetchAllTeamOrdersForExport(fixture.client, "corretiva");
  expect(first.rows).toHaveLength(1207);
  rows.push({ id: "novo", tipo: "corretiva", equipe: "Refrigeração" });
  const second = await fetchAllTeamOrdersForExport(fixture.client, "corretiva");
  expect(second.rows).toHaveLength(1208);
  expect(second.rows.at(-1)?.id).toBe("novo");
  expect(fixture.query.or).not.toHaveBeenCalled();
});
it("permite cancelar a consulta antes de iniciá-la", async () => {
  const fixture = client([]),
    controller = new AbortController();
  controller.abort();
  await expect(
    listCorrectiveOrders(fixture.client, { signal: controller.signal }),
  ).rejects.toMatchObject({ name: "AbortError" });
  expect(fixture.query.range).not.toHaveBeenCalled();
});
