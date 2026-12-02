export interface SharedPreventiveImport {
  filename: string;
  storage_path: string;
  updated_at: string;
  file_size?: number | null;
}

/** A mesma chave de Storage recebe novos arquivos; cada revisão precisa de URL própria. */
export async function downloadSharedPreventiveImport(
  storage: {
    download: (
      path: string,
      options: { cacheNonce: string },
      parameters: { cache: "no-store" },
    ) => PromiseLike<{ data: Blob | null; error: unknown }>;
  },
  row: SharedPreventiveImport,
): Promise<File> {
  const { data, error } = await storage.download(
    row.storage_path,
    { cacheNonce: row.updated_at },
    { cache: "no-store" },
  );
  if (error) throw error;
  if (!data) throw new Error(`${row.filename}: arquivo compartilhado não encontrado.`);
  if (row.file_size != null && Number(row.file_size) !== data.size)
    throw new Error(
      `${row.filename}: o conteúdo recebido não corresponde à versão importada. Recarregue as planilhas antes de gerar.`,
    );
  const updated = new Date(row.updated_at).getTime();
  return new File([data], row.filename, {
    type: data.type,
    lastModified: Number.isFinite(updated) ? updated : 0,
  });
}

/** Uma leitura antiga não pode substituir o arquivo recém-enviado por uma sincronização concorrente. */
export function createImportSyncGuard() {
  let revision = 0,
    request = 0,
    writing = false;
  return {
    beginLoad() {
      return writing ? null : { revision, request: ++request };
    },
    isCurrent(token: { revision: number; request: number }) {
      return !writing && token.revision === revision && token.request === request;
    },
    beginWrite() {
      if (writing) return false;
      writing = true;
      revision++;
      request++;
      return true;
    },
    endWrite() {
      writing = false;
    },
  };
}
