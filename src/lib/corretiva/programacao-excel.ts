import type { ProgramacaoExportRow } from "./programacao-excel-workbook";
import type { ExcelExportResponse } from "./programacao-excel-protocol";
import { downloadBlob } from "@/lib/download";
export type { ProgramacaoExportRow } from "./programacao-excel-workbook";

/** Montagem e compactação permanecem no worker; a interface só recebe o arquivo pronto. */
export async function generateProgramacaoExcel(
  rows: ProgramacaoExportRow[],
  equipeFiltro: string,
  aba: "corretiva" | "preventiva" | "backorder" | "operacional",
  options: { onProgress?: (message: string) => void } = {},
) {
  if (typeof Worker === "undefined")
    throw new Error(
      "Este navegador não oferece a geração de Excel em segundo plano. Abra o sistema em um navegador atualizado.",
    );
  const worker = new Worker(new URL("./programacao-excel.worker.ts", import.meta.url), {
    type: "module",
  });
  try {
    const result = await new Promise<Extract<ExcelExportResponse, { type: "success" }>>(
      (resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("A geração do Excel excedeu o tempo de espera. Tente novamente.")),
          180_000,
        );
        const finish = (action: () => void) => {
          clearTimeout(timer);
          action();
        };
        worker.onmessage = (event: MessageEvent<ExcelExportResponse>) => {
          const data = event.data;
          if (data.type === "progress") options.onProgress?.(data.message);
          else if (data.type === "success") finish(() => resolve(data));
          else if (data.type === "error") finish(() => reject(new Error(data.message)));
        };
        worker.onerror = () =>
          finish(() =>
            reject(
              new Error(
                "Não foi possível gerar o Excel em segundo plano. Recarregue a página e tente novamente.",
              ),
            ),
          );
        worker.onmessageerror = () =>
          finish(() =>
            reject(new Error("Não foi possível receber o arquivo Excel. Tente novamente.")),
          );
        try {
          worker.postMessage({ rows, equipeFiltro, aba });
        } catch (error) {
          finish(() => reject(error));
        }
      },
    );
    downloadBlob(
      new Blob([result.buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
      result.filename,
    );
    return { exported: result.exported, excludedCompleted: result.excludedCompleted };
  } finally {
    worker.terminate();
  }
}
