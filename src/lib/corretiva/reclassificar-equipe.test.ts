import { beforeEach, describe, expect, it, vi } from "vitest";
const db = vi.hoisted(() => ({
  from: vi.fn(),
  update: vi.fn(),
  eq: vi.fn(),
  select: vi.fn(),
  maybeSingle: vi.fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: db.from } }));
import { manualTeamPatch, persistManualTeam } from "./reclassificar-equipe";

describe("Reclassificação manual de equipe", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.from.mockReturnValue(db);
    db.update.mockReturnValue(db);
    db.eq.mockReturnValue(db);
    db.select.mockReturnValue(db);
    db.maybeSingle.mockResolvedValue({
      data: {
        id: "os-1",
        equipe: "Civil",
        equipe_manual: "Civil",
        updated_at: "2026-12-01T12:00:00Z",
      },
      error: null,
    });
  });
  it("grava a escolha e sua prioridade manual na mesma atualização", async () => {
    const result = await persistManualTeam("os-1", " Civil ");
    expect(db.update).toHaveBeenCalledWith(
      expect.objectContaining({ equipe: "Civil", equipe_manual: "Civil" }),
    );
    expect(db.eq).toHaveBeenCalledWith("id", "os-1");
    expect(result.equipe).toBe("Civil");
  });
  it("preserva o restante de uma operação offline antiga e adiciona a equipe manual", async () => {
    await persistManualTeam("os-1", "Civil", {
      equipe: "Civil",
      status: "em_andamento",
      equipe_manual: "Elétrica",
    });
    expect(db.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: "em_andamento", equipe: "Civil", equipe_manual: "Civil" }),
    );
  });
  it("não confirma sucesso quando o banco ou uma regra devolve outra equipe", async () => {
    db.maybeSingle.mockResolvedValue({
      data: { equipe: "Elétrica", equipe_manual: "Civil" },
      error: null,
    });
    await expect(persistManualTeam("os-1", "Civil")).rejects.toThrow("equipe diferente");
  });
  it("não confirma sucesso se a preferência manual não foi salva", async () => {
    db.maybeSingle.mockResolvedValue({
      data: { equipe: "Civil", equipe_manual: null },
      error: null,
    });
    await expect(persistManualTeam("os-1", "Civil")).rejects.toThrow("equipe diferente");
  });
  it("mantém o erro de permissão e não confirma atualizações sem linha retornada", async () => {
    db.maybeSingle.mockResolvedValue({
      data: null,
      error: { code: "42501", message: "Sem permissão" },
    });
    await expect(persistManualTeam("os-1", "Civil")).rejects.toMatchObject({ code: "42501" });
    db.maybeSingle.mockResolvedValue({ data: null, error: null });
    await expect(persistManualTeam("os-1", "Civil")).rejects.toThrow("não confirmou");
  });
  it("rejeita valores vazios antes de acessar o banco", async () => {
    expect(() => manualTeamPatch(" ")).toThrow("equipe válida");
    expect(() => manualTeamPatch("a".repeat(121))).toThrow("equipe válida");
    expect(db.from).not.toHaveBeenCalled();
  });
});
