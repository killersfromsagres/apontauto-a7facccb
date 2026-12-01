import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({
  items: [] as any[],
  persist: vi.fn(),
  remove: vi.fn(),
  update: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: "operator" } } } }) },
  },
}));
vi.mock("./db", () => ({
  outboxAll: async () => state.items,
  outboxRemove: state.remove,
  outboxUpdate: state.update,
  blobGet: vi.fn(),
  blobDelete: vi.fn(),
}));
vi.mock("./reclassificar-equipe", () => ({ persistManualTeam: state.persist }));
vi.mock("../imgbb-post", () => ({ postImgbbForm: vi.fn() }));
import { syncPending } from "./sync";
const pending = () => ({
  id: "team-1",
  kind: "status",
  osId: "os-1",
  numeroOs: "001",
  payload: { equipe: "Civil" },
  createdAt: 1,
  attempts: 0,
  userId: "operator",
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("navigator", { onLine: true });
  state.persist.mockResolvedValue({ equipe: "Civil", equipe_manual: "Civil" });
  state.update.mockResolvedValue(undefined);
  state.remove.mockResolvedValue(undefined);
  state.items = [pending()];
});
describe("Fila offline de reclassificação", () => {
  it("envia uma escolha legada pela gravação confirmada antes de remover da fila", async () => {
    expect(await syncPending()).toEqual({ sent: 1, failed: 0, skipped: 0 });
    expect(state.persist).toHaveBeenCalledWith("os-1", "Civil", { equipe: "Civil" });
    expect(state.remove).toHaveBeenCalledWith("team-1");
  });
  it("retém uma escolha não confirmada e bloqueia operações posteriores da mesma OS", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    state.persist.mockRejectedValue(
      new Error("O banco retornou uma equipe diferente da selecionada."),
    );
    state.items.push({ ...pending(), id: "team-2", createdAt: 2, payload: { equipe: "Elétrica" } });
    expect(await syncPending()).toEqual({ sent: 0, failed: 1, skipped: 1 });
    expect(state.remove).not.toHaveBeenCalled();
    expect(state.persist).toHaveBeenCalledTimes(1);
    expect(state.update).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "team-1",
        attempts: 1,
        lastError: expect.stringContaining("equipe diferente"),
      }),
    );
    log.mockRestore();
  });
  it("não sincroniza a fila de outro usuário", async () => {
    state.items = [{ ...pending(), userId: "another-operator" }];
    expect(await syncPending()).toEqual({ sent: 0, failed: 0, skipped: 1 });
    expect(state.persist).not.toHaveBeenCalled();
    expect(state.remove).not.toHaveBeenCalled();
  });
});
