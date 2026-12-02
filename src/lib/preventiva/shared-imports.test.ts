import { describe, it, expect } from "vitest";
import { createImportSyncGuard, downloadSharedPreventiveImport } from "./shared-imports";

describe("Sincronização das planilhas mensais", () => {
  it("ao substituir o mesmo caminho, lê os bytes da nova versão em vez do cache antigo", async () => {
    const path = "shared/ELETRICA.xlsx";
    const oldDate = "2026-12-01T10:00:00Z",
      newDate = "2026-12-02T10:00:00Z";
    const cache = new Map([
      [path, new Blob(["antiga"])],
      [`${path}?${oldDate}`, new Blob(["antiga"])],
      [`${path}?${newDate}`, new Blob(["planilha atualizada"])],
    ]);
    const storage = {
      async download(path: string, options: { cacheNonce: string }, params: { cache: "no-store" }) {
        expect(params.cache).toBe("no-store");
        return {
          data: cache.get(`${path}?${options.cacheNonce}`) ?? cache.get(path)!,
          error: null,
        };
      },
    };
    const row = { filename: "mensal.xlsx", storage_path: path, updated_at: newDate, file_size: 19 };
    const file = await downloadSharedPreventiveImport(storage, row);
    expect(await file.text()).toBe("planilha atualizada");
    expect(file.lastModified).toBe(new Date(newDate).getTime());
  });
  it("recusa bytes diferentes da versão informada em vez de programar conteúdo antigo", async () => {
    const storage = {
      async download() {
        return { data: new Blob(["antiga"]), error: null };
      },
    };
    await expect(
      downloadSharedPreventiveImport(storage, {
        filename: "Civil.xlsx",
        storage_path: "shared/CCH.xlsx",
        updated_at: "2026-12-02",
        file_size: 100,
      }),
    ).rejects.toThrow("não corresponde à versão importada");
  });
  it("um carregamento iniciado antes do upload não pode substituir o arquivo novo", () => {
    const guard = createImportSyncGuard(),
      old = guard.beginLoad()!;
    expect(guard.isCurrent(old)).toBe(true);
    expect(guard.beginWrite()).toBe(true);
    expect(guard.beginWrite()).toBe(false);
    expect(guard.beginLoad()).toBeNull();
    expect(guard.isCurrent(old)).toBe(false);
    guard.endWrite();
    const next = guard.beginLoad()!;
    expect(guard.isCurrent(next)).toBe(true);
    expect(guard.isCurrent(old)).toBe(false);
  });
  it("descarta uma resposta de sincronização que chegou fora de ordem", () => {
    const guard = createImportSyncGuard(),
      first = guard.beginLoad()!,
      last = guard.beginLoad()!;
    expect(guard.isCurrent(first)).toBe(false);
    expect(guard.isCurrent(last)).toBe(true);
  });
});
