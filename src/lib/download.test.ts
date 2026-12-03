import { afterEach, expect, it, vi } from "vitest";
import { downloadBlob } from "./download";
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
it("mantém o endereço do arquivo disponível após click para o navegador iniciar o download", () => {
  vi.useFakeTimers();
  const click = vi.fn(),
    remove = vi.fn();
  const anchor = { href: "", download: "", click, remove };
  vi.stubGlobal("document", { createElement: () => anchor, body: { appendChild: vi.fn() } });
  const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:excel");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  downloadBlob(new Blob(["dados"]), "chamados.xlsx");
  expect(create).toHaveBeenCalledOnce();
  expect(click).toHaveBeenCalledOnce();
  expect(anchor.download).toBe("chamados.xlsx");
  expect(revoke).not.toHaveBeenCalled();
  vi.advanceTimersByTime(60000);
  expect(revoke).toHaveBeenCalledWith("blob:excel");
});
