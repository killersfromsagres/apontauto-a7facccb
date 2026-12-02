import { describe, it, expect } from "vitest";
import {
  saveAutomaticImportFiles,
  loadAutomaticImportFiles,
  mergeAutomaticImportFiles,
} from "./automatic-imports";
function storage() {
  const values = new Map<string, Blob>(),
    uploads: string[] = [];
  return {
    values,
    uploads,
    async upload(path: string, file: Blob) {
      values.set(path, file);
      uploads.push(path);
      return { error: null };
    },
    async download(path: string) {
      return {
        data: values.get(path) || null,
        error: values.has(path) ? null : { status: 404, message: "not found" },
      };
    },
  };
}
describe("Arquivos do planejamento automático na nuvem", () => {
  it("reattachar o mesmo nome substitui a versão anterior sem misturar OS antigas e novas", async () => {
    const old = new File(["antiga"], "origem.xlsx"),
      other = new File(["outro"], "outra.xlsx"),
      next = new File(["nova"], "origem.xlsx");
    const merged = mergeAutomaticImportFiles([old, other], [next]);
    expect(merged).toHaveLength(2);
    expect(await merged[0].text()).toBe("nova");
    expect(merged[1]).toBe(other);
  });
  it("salva versões imutáveis e restaura nome, tamanho e bytes de todos os arquivos", async () => {
    const store = storage();
    expect(await loadAutomaticImportFiles(store)).toBeNull();
    const files = [new File(["civil"], "civil.xlsx"), new File(["refrig"], "refrigeracao.xlsx")];
    expect(await saveAutomaticImportFiles(store, files, "user")).toBe(true);
    const restored = await loadAutomaticImportFiles(store);
    expect(restored!.map((f) => f.name)).toEqual(files.map((f) => f.name));
    expect(await restored![1].text()).toBe("refrig");
    const firstPaths = store.uploads.filter((p) => p.startsWith("automatic/"));
    await saveAutomaticImportFiles(store, [new File(["nova"], "civil.xlsx")], "user");
    const lastPaths = store.uploads.filter((p) => p.startsWith("automatic/"));
    expect(new Set(lastPaths).size).toBe(3);
    expect(firstPaths.every((p) => store.values.has(p))).toBe(true);
    expect(await (await loadAutomaticImportFiles(store))![0].text()).toBe("nova");
  });
  it("uma análise/seleção antiga não publica um manifesto depois de uma nova seleção", async () => {
    const store = storage();
    expect(
      await saveAutomaticImportFiles(store, [new File(["a"], "a.xlsx")], "u", () => false),
    ).toBe(false);
    expect(store.uploads).toEqual([]);
  });
  it("a remoção de todos os anexos é preservada em vez de recuperar os arquivos legados", async () => {
    const store = storage();
    await saveAutomaticImportFiles(store, [], "u");
    expect(await loadAutomaticImportFiles(store)).toEqual([]);
  });
  it("uma falha ao gravar os arquivos não substitui o manifesto anterior", async () => {
    const store = storage();
    await saveAutomaticImportFiles(store, [new File(["ok"], "ok.xlsx")], "u");
    const original = await store.values.get("shared/automatic-manifest.json")!.text();
    const broken = {
      ...store,
      async upload() {
        return { error: new Error("offline") };
      },
    };
    await expect(
      saveAutomaticImportFiles(broken, [new File(["nova"], "nova.xlsx")], "u"),
    ).rejects.toThrow("offline");
    expect(await store.values.get("shared/automatic-manifest.json")!.text()).toBe(original);
  });
});
