import type { ProgramacaoExportRow } from "./programacao-excel-workbook";
export type ExcelExportRequest = {
  rows: ProgramacaoExportRow[];
  equipeFiltro: string;
  aba: "corretiva" | "preventiva" | "backorder" | "operacional";
};
export type ExcelExportResponse =
  | { type: "progress"; message: string }
  | {
      type: "success";
      buffer: ArrayBuffer;
      filename: string;
      exported: number;
      excludedCompleted: number;
    }
  | { type: "error"; message: string };
