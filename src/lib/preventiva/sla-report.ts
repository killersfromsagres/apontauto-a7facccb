import { previousBusinessDay } from "./business-days";
import {
  partitionPreventives,
  isFirstHalfSla,
  preventiveSlaDate,
  assertNoPreventiveTeamConflicts,
} from "./sla-partition";
import { EQUIPES_ORDEM, EQUIPE_COLOR, type Equipe, type TriagedOS } from "./triage";

export interface SlaDeadlineReportResult {
  blob: Blob;
  filename: string;
  total: number;
  pointingTotal: number;
  prioritized: number;
  duplicatesRemoved: number;
  byTeam: Array<{ equipe: Equipe; total: number }>;
}

/** Sem referência, seleciona dias 01–15; a tela sempre informa o mês escolhido. */
export function slaDeadlineRows(items: TriagedOS[], referenceDate?: Date) {
  if (referenceDate) return partitionPreventives(items, referenceDate).priority;
  return items.filter(
    (item) => !String(item.tipo).toUpperCase().includes("CORRET") && isFirstHalfSla(item),
  );
}
const shortTeam = (team: Equipe) => team.replace("CLIMATIZAÇÃO E ", "");
const excelDate = (date: Date) =>
  new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
const navy = "FF0B1F33",
  ink = "FF162231",
  border = "FFDCE4EC";

export async function generateSlaDeadlineReport(
  items: TriagedOS[],
  referenceDate: Date,
  _minutesPerTeam: Partial<Record<Equipe, 30 | 60>> = {},
): Promise<SlaDeadlineReportResult> {
  const { default: ExcelJS } = await import("exceljs");
  const partition = partitionPreventives(items, referenceDate);
  assertNoPreventiveTeamConflicts(partition);
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Apont Auto";
  workbook.company = "GRUPO GPS";
  workbook.title = "Preventivas prioritárias • Término SLA 01 a 15";
  workbook.created = new Date();
  const byTeam = EQUIPES_ORDEM.filter((t) => t !== "CORRETIVA").map((equipe) => ({
    equipe,
    total: partition.priority.filter((item) => item.equipe === equipe).length,
  }));
  const summary = workbook.addWorksheet("RESUMO", { views: [{ showGridLines: false }] });
  summary.columns = [{ width: 38 }, { width: 20 }, { width: 22 }, { width: 22 }];
  summary.mergeCells("A1:D2");
  summary.getCell("A1").value = "PREVENTIVAS • TÉRMINO SLA 01 A 15";
  summary.getCell("A1").font = { name: "Aptos", size: 16, bold: true, color: { argb: "FFFFFFFF" } };
  summary.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: navy } };
  summary.getCell("A1").alignment = { vertical: "middle", wrapText: true };
  summary.mergeCells("A3:D3");
  summary.getCell("A3").value =
    `Mês: ${referenceDate.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })} • ${partition.priority.length} OS únicas com SLA até dia 15 (inclui vencidas), retiradas da programação semanal.`;
  summary.getCell("A3").alignment = { wrapText: true };
  summary.getRow(3).height = 32;
  summary.addRow([]);
  summary.addRow(["Equipe", "Preventivas", "Primeiro término SLA", "Último término SLA"]);
  for (const group of byTeam.filter((t) => t.total > 0)) {
    const rows = partition.priority.filter((item) => item.equipe === group.equipe);
    summary.addRow([
      shortTeam(group.equipe),
      rows.length,
      excelDate(preventiveSlaDate(rows[0])!),
      excelDate(preventiveSlaDate(rows.at(-1)!)!),
    ]);
  }
  for (const column of [3, 4]) summary.getColumn(column).numFmt = "dd/mm/yyyy";
  summary.addRow(["TOTAL", partition.priority.length]);
  summary.addRow(["Duplicidades removidas", partition.duplicatesRemoved]);
  if (!partition.priority.length)
    summary.addRow(["Nenhuma preventiva com término SLA entre 01 e 15 neste mês."]);

  for (const group of byTeam.filter((t) => t.total > 0)) {
    const rows = partition.priority.filter((item) => item.equipe === group.equipe);
    const sheet = workbook.addWorksheet(shortTeam(group.equipe), {
      views: [{ state: "frozen", ySplit: 5, showGridLines: false }],
    });
    sheet.columns = [16, 16, 18, 13, 13, 28, 22, 55, 16, 18, 28].map((width) => ({ width }));
    sheet.mergeCells("A1:K2");
    sheet.getCell("A1").value = `${shortTeam(group.equipe)} • APONTAMENTO PRIORITÁRIO`;
    sheet.getCell("A1").font = { name: "Aptos", size: 16, bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getCell("A1").fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: `FF${EQUIPE_COLOR[group.equipe].slice(1)}` },
    };
    sheet.getCell("A1").alignment = { vertical: "middle" };
    sheet.mergeCells("A3:K3");
    sheet.getCell("A3").value =
      `${rows.length} OS • SLA até dia 15 do mês escolhido, incluindo vencidas • Estas preventivas não aparecem na programação semanal. O arquivo não registra conclusão automaticamente.`;
    sheet.getCell("A3").alignment = { wrapText: true };
    sheet.getRow(3).height = 30;
    sheet.addRow([]);
    const headers = [
      "OS",
      "Término SLA",
      "Executar até (D-1 útil)",
      "Prédio",
      "Andar",
      "Local",
      "Ativo",
      "Serviço / Nome da OS",
      "Criticidade",
      "Status",
      "Arquivo origem",
    ];
    sheet.addRow(headers);
    for (const [index, item] of rows.entries()) {
      const sla = preventiveSlaDate(item)!;
      const row = sheet.addRow([
        item.os || item.chamado,
        excelDate(sla),
        excelDate(previousBusinessDay(sla)),
        item.predio,
        item.andar,
        item.local,
        item.ativo,
        item.nomeOS || item.descricao,
        item.criticidade,
        item.status,
        item.arquivo,
      ]);
      const lines = Math.max(
        1,
        Math.ceil(String(item.nomeOS || item.descricao || "").length / 50),
        Math.ceil(String(item.local || "").length / 26),
      );
      row.height = Math.min(150, Math.max(32, 14 * lines + 12));
      row.eachCell({ includeEmpty: true }, (cell) => {
        cell.font = { name: "Aptos", size: 10, color: { argb: ink } };
        cell.alignment = { vertical: "middle", wrapText: true };
        cell.border = { bottom: { style: "hair", color: { argb: border } } };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: index % 2 ? "FFF3F6FA" : "FFFFFFFF" },
        };
      });
    }
    sheet.getColumn(2).numFmt = "dd/mm/yyyy";
    sheet.getColumn(3).numFmt = "dd/mm/yyyy";
    sheet.autoFilter = `A5:K${5 + rows.length}`;
  }
  for (const sheet of workbook.worksheets) {
    const header = sheet.getRow(5);
    header.height = 30;
    header.eachCell((cell) => {
      cell.font = { name: "Aptos", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: navy } };
      cell.alignment = { vertical: "middle", wrapText: true };
    });
    sheet.pageSetup = {
      orientation: "landscape",
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:5",
      printArea: `A1:${sheet === summary ? "D" : "K"}${sheet.rowCount}`,
      margins: { left: 0.25, right: 0.25, top: 0.3, bottom: 0.3, header: 0.1, footer: 0.1 },
    };
    sheet.headerFooter.oddFooter =
      "&LManutenção Demarchi • SLA 01 a 15&C&P / &N&RUma OS = uma ocorrência";
  }
  const buffer = await workbook.xlsx.writeBuffer();
  return {
    blob: new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    filename: `PREVENTIVAS TERMINO SLA 01 A 15 ${referenceDate.getFullYear()}-${String(referenceDate.getMonth() + 1).padStart(2, "0")}.xlsx`,
    total: partition.priority.length,
    pointingTotal: partition.priority.length,
    prioritized: partition.priority.length,
    duplicatesRemoved: partition.duplicatesRemoved,
    byTeam,
  };
}
