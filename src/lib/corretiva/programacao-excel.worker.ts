/// <reference lib="webworker" />
import { createProgramacaoExcelFile } from "./programacao-excel-workbook";
import type { ExcelExportRequest, ExcelExportResponse } from "./programacao-excel-protocol";
const context = self as unknown as DedicatedWorkerGlobalScope;
context.onmessage = async (event: MessageEvent<ExcelExportRequest>) => {
  try {
    const { rows, equipeFiltro, aba } = event.data;
    const result = await createProgramacaoExcelFile(rows, equipeFiltro, aba, (message) => {
      context.postMessage({ type: "progress", message } satisfies ExcelExportResponse);
    });
    context.postMessage({ type: "success", ...result } satisfies ExcelExportResponse, [
      result.buffer,
    ]);
  } catch (error) {
    context.postMessage({
      type: "error",
      message: error instanceof Error ? error.message : "Não foi possível montar a planilha Excel.",
    } satisfies ExcelExportResponse);
  }
};
