import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ProgramacaoExportRow } from "./programacao-excel-workbook";
import { generateProgramacaoExcel, prepareProgramacaoExcel } from "./programacao-excel";
import { downloadBlob } from "@/lib/download";
vi.mock("@/lib/download", () => ({ downloadBlob: vi.fn() }));
class FakeWorker {
  static current: FakeWorker;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminate = vi.fn();
  postMessage = vi.fn();
  constructor() {
    FakeWorker.current = this;
  }
  emit(data: unknown) {
    this.onmessage?.({ data } as MessageEvent);
  }
}
beforeEach(() => {
  vi.stubGlobal("Worker", FakeWorker);
  vi.clearAllMocks();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
describe("Exportação em segundo plano", () => {
  it("envia toda a coleção e baixa somente após o worker concluir, com progresso e encerramento", async () => {
    const rows = [{ id: "a" }, { id: "b" }] as ProgramacaoExportRow[],
      progress = vi.fn();
    const promise = generateProgramacaoExcel(rows, "Todas as equipes", "operacional", {
      onProgress: progress,
    });
    const worker = FakeWorker.current;
    expect(worker.postMessage).toHaveBeenCalledWith({
      rows,
      equipeFiltro: "Todas as equipes",
      aba: "operacional",
    });
    expect(downloadBlob).not.toHaveBeenCalled();
    worker.emit({ type: "progress", message: "Compactando" });
    expect(progress).toHaveBeenCalledWith("Compactando");
    worker.emit({
      type: "success",
      buffer: new ArrayBuffer(4),
      filename: "chamados.xlsx",
      exported: 2,
      excludedCompleted: 0,
    });
    await expect(promise).resolves.toEqual({ exported: 2, excludedCompleted: 0 });
    expect(downloadBlob).toHaveBeenCalledWith(expect.any(Blob), "chamados.xlsx");
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
  it.each(["error", "crash", "messageerror"])(
    "libera recursos e não baixa arquivo incompleto após %s",
    async (failure) => {
      const promise = generateProgramacaoExcel([], "Todas", "corretiva");
      const rejection = expect(promise).rejects.toThrow();
      const worker = FakeWorker.current;
      if (failure === "error") worker.emit({ type: "error", message: "Falha de montagem" });
      if (failure === "crash") worker.onerror?.();
      if (failure === "messageerror") worker.onmessageerror?.();
      await rejection;
      expect(downloadBlob).not.toHaveBeenCalled();
      expect(worker.terminate).toHaveBeenCalledOnce();
    },
  );
  it("encerra processamento sem resposta após o tempo limite", async () => {
    vi.useFakeTimers();
    const promise = generateProgramacaoExcel([], "Todas", "corretiva");
    const rejection = expect(promise).rejects.toThrow("tempo de espera");
    await vi.advanceTimersByTimeAsync(180000);
    await rejection;
    expect(FakeWorker.current.terminate).toHaveBeenCalledOnce();
  });
});

it("prepara um blob reutilizável para o botão de download, sem iniciar uma transferência escondida", async () => {
  const promise = prepareProgramacaoExcel([], "Todas as Equipes", "corretiva");
  FakeWorker.current.emit({
    type: "success",
    buffer: new Uint8Array([1, 2, 3]).buffer,
    filename: "nova.xlsx",
    exported: 582,
    excludedCompleted: 0,
  });
  const result = await promise;
  expect(result.exported).toBe(582);
  expect(result.filename).toBe("nova.xlsx");
  expect([...new Uint8Array(await result.blob.arrayBuffer())]).toEqual([1, 2, 3]);
  expect(downloadBlob).not.toHaveBeenCalled();
});
it("cancela a montagem imediatamente e encerra o worker", async () => {
  const controller = new AbortController();
  const promise = prepareProgramacaoExcel([], "Todas", "corretiva", { signal: controller.signal });
  const rejection = expect(promise).rejects.toMatchObject({ name: "AbortError" });
  controller.abort();
  await rejection;
  expect(FakeWorker.current.terminate).toHaveBeenCalledOnce();
  expect(downloadBlob).not.toHaveBeenCalled();
});
