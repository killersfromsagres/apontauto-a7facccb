import { downloadSharedPreventiveImport } from "./shared-imports";

export const AUTOMATIC_IMPORT_BUCKET = "programacao-importacoes";
const MANIFEST = "shared/automatic-manifest.json";
export function mergeAutomaticImportFiles(current: File[], incoming: File[]): File[] {
  const next = [...current];
  for (const file of incoming) {
    const index = next.findIndex((old) => old.name === file.name);
    if (index >= 0) next[index] = file;
    else next.push(file);
  }
  return next;
}
interface Entry {
  filename: string;
  storage_path: string;
  updated_at: string;
  file_size: number;
}
interface Store {
  download: (
    path: string,
    options: { cacheNonce: string },
    parameters: { cache: "no-store" },
  ) => PromiseLike<{ data: Blob | null; error: unknown }>;
  upload: (
    path: string,
    file: Blob,
    options: { contentType: string; upsert: boolean; cacheControl: string },
  ) => PromiseLike<{ error: unknown }>;
}
function missing(error: unknown) {
  const e = error as { status?: number; statusCode?: number | string; message?: string } | null;
  return (
    e?.status === 404 ||
    Number(e?.statusCode) === 404 ||
    /not found|does not exist/i.test(e?.message || "")
  );
}
export async function loadAutomaticImportFiles(storage: Store): Promise<File[] | null> {
  const { data, error } = await storage.download(
    MANIFEST,
    { cacheNonce: String(Date.now()) },
    { cache: "no-store" },
  );
  if (error) {
    if (missing(error)) return null;
    throw error;
  }
  if (!data) return null;
  const parsed = JSON.parse(await data.text()) as { version: number; files: Entry[] };
  if (
    parsed.version !== 1 ||
    !Array.isArray(parsed.files) ||
    parsed.files.some(
      (e) =>
        typeof e.filename !== "string" ||
        !e.storage_path?.startsWith("automatic/") ||
        !e.updated_at ||
        !Number.isFinite(e.file_size),
    )
  )
    throw new Error("A lista de planilhas salvas está inválida. Anexe os arquivos originais.");
  return Promise.all(parsed.files.map((entry) => downloadSharedPreventiveImport(storage, entry)));
}
export async function saveAutomaticImportFiles(
  storage: Store,
  files: File[],
  userId: string,
  stillCurrent: () => boolean = () => true,
) {
  const entries: Entry[] = [],
    updated_at = new Date().toISOString();
  for (const file of files) {
    if (!stillCurrent()) return false;
    const storage_path = `automatic/${userId}/${crypto.randomUUID()}.xlsx`;
    const { error } = await storage.upload(storage_path, file, {
      contentType: file.type || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      upsert: false,
      cacheControl: "0",
    });
    if (error) throw error;
    entries.push({ filename: file.name, storage_path, updated_at, file_size: file.size });
  }
  if (!stillCurrent()) return false;
  const { error } = await storage.upload(
    MANIFEST,
    new Blob([JSON.stringify({ version: 1, files: entries })], { type: "application/json" }),
    { contentType: "application/json", upsert: true, cacheControl: "0" },
  );
  if (error) throw error;
  return true;
}
