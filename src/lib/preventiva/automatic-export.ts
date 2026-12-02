import {
  AUTOMATIC_TEAMS,
  type AutomaticPreventivePlan,
  type AutomaticTeam,
} from "./automatic-plan";
import { maintenanceDate } from "./maintenance-date";

export const automaticTeamLabel = (team: AutomaticTeam) => team.replace("CLIMATIZAÇÃO E ", "");
const dateValue = (value: unknown) => {
  const date = maintenanceDate(value);
  return date
    ? new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
    : String(value || "");
};
export async function generateAutomaticMonthlyWorkbook(
  plan: AutomaticPreventivePlan,
): Promise<Blob> {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  wb.creator = "Manutenção Demarchi";
  wb.title = "Programação automática de preventivas";
  const navy = "FF102639",
    teal = "FF136B78";
  function sheet(name: string, title: string, headers: string[], widths: number[]) {
    const ws = wb.addWorksheet(name, {
      views: [{ state: "frozen", ySplit: 5, showGridLines: false }],
    });
    ws.columns = widths.map((width) => ({ width }));
    ws.mergeCells(1, 1, 2, headers.length);
    ws.getCell(1, 1).value = title;
    ws.getCell(1, 1).font = { name: "Aptos", size: 16, bold: true, color: { argb: "FFFFFFFF" } };
    ws.getCell(1, 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: navy } };
    ws.getCell(1, 1).alignment = { vertical: "middle", wrapText: true };
    ws.mergeCells(3, 1, 3, headers.length);
    ws.getCell(3, 1).value =
      `${plan.from.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })} • Manutenção Demarchi • Preventivas`;
    ws.getRow(3).height = 22;
    ws.getRow(5).values = headers;
    ws.getRow(5).height = 30;
    ws.getRow(5).eachCell((cell) => {
      cell.font = { name: "Aptos", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: teal } };
      cell.alignment = { vertical: "middle", wrapText: true };
    });
    return ws;
  }
  function row(ws: import("exceljs").Worksheet, values: unknown[]) {
    const added = ws.addRow(values);
    const lines = Math.max(
      1,
      ...values.map((value, index) => {
        const text = value instanceof Date ? "dd/mm/yyyy" : String(value ?? "");
        const width = Math.max(8, (ws.getColumn(index + 1).width ?? 20) * 1.1);
        return text
          .split("\n")
          .reduce((sum, part) => sum + Math.max(1, Math.ceil(part.length / width)), 0);
      }),
    );
    added.height = Math.min(150, Math.max(28, lines * 14 + 10));
    added.eachCell({ includeEmpty: true }, (cell) => {
      cell.font = { name: "Aptos", size: 10, color: { argb: "FF1E293B" } };
      cell.alignment = { vertical: "middle", wrapText: true };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: added.number % 2 ? "FFF3F6F9" : "FFFFFFFF" },
      };
    });
    return added;
  }
  const summary = sheet(
    "RESUMO",
    "PROGRAMAÇÃO AUTOMÁTICA",
    ["Equipe", "SLA até dia 15", "Programadas", "Pendentes", "Total"],
    [38, 19, 19, 19, 19],
  );
  for (const team of AUTOMATIC_TEAMS) {
    const s = plan.schedules.get(team)!;
    const priority = plan.partition.priority.filter((r) => r.equipe === team).length;
    row(summary, [
      automaticTeamLabel(team),
      priority,
      s.scheduledPreventivas,
      s.overflowPreventivas.length,
      priority + s.scheduledPreventivas + s.overflowPreventivas.length,
    ]);
  }
  row(summary, []);
  row(summary, ["CONFERÊNCIA", "Quantidade", "Observação"]);
  row(summary, ["Linhas importadas", plan.totals.input]);
  row(summary, ["Cópias repetidas", plan.totals.duplicates]);
  row(summary, ["Revisar importação", plan.totals.review]);
  row(summary, ["Concluídas / corretivas excluídas", plan.totals.excluded]);
  row(summary, ["SLA prioritário", "Arquivo separado; não se repete nas abas de programação."]);
  if (!plan.complete)
    row(summary, [
      "REVISÃO NECESSÁRIA",
      "Confira pendências, linhas não classificadas e erros de leitura antes da execução.",
    ]);
  row(summary, []);
  row(summary, ["ARQUIVOS DE ORIGEM", "Linhas", "Conteúdo identificado"]);
  for (const source of plan.sources)
    row(summary, [
      source.name,
      source.rows,
      source.error || source.teams.map(automaticTeamLabel).join(", "),
    ]);
  const written = new Set<string>();
  for (const team of AUTOMATIC_TEAMS) {
    const ws = sheet(
      automaticTeamLabel(team),
      automaticTeamLabel(team),
      [
        "Data programada",
        "Semana",
        "OS",
        "Prédio",
        "Andar",
        "Local",
        "Ativo",
        "Equipamento",
        "Serviço",
        "Término SLA",
      ],
      [19, 12, 18, 17, 17, 32, 25, 32, 65, 19],
    );
    const schedule = plan.schedules.get(team)!;
    for (const bucket of schedule.buckets)
      for (const item of bucket.os) {
        if (written.has(item.os)) throw new Error(`OS ${item.os} repetida na exportação.`);
        written.add(item.os);
        row(ws, [
          dateValue(item.raw.programacaoDataAgendada),
          bucket.week.isoWeek,
          item.os,
          item.predio,
          item.andar,
          item.local,
          item.ativo,
          item.equipamento,
          item.nomeOS,
          dateValue(item.terminoSLA),
        ]);
      }
    if (!schedule.scheduledPreventivas) {
      row(ws, [
        "Nenhuma preventiva na programação mensal desta equipe. Consulte também o arquivo de SLA até dia 15.",
      ]);
      ws.mergeCells("A6:J6");
      ws.getRow(6).height = 30;
    }
    ws.getColumn(1).numFmt = "dd/mm/yyyy";
    ws.getColumn(10).numFmt = "dd/mm/yyyy";
  }
  const pending = [...plan.schedules.values()].flatMap((s) => s.overflowPreventivas);
  if (pending.length) {
    const ws = sheet(
      "PENDENTES",
      "PENDENTES DE CAPACIDADE",
      ["OS", "Equipe", "Prédio", "Local", "Serviço", "Término SLA", "Motivo"],
      [18, 30, 18, 32, 60, 19, 50],
    );
    for (const item of pending)
      row(ws, [
        item.os,
        item.equipe,
        item.predio,
        item.local,
        item.nomeOS,
        dateValue(item.terminoSLA),
        "Capacidade mensal insuficiente; OS preservada.",
      ]);
    ws.getColumn(6).numFmt = "dd/mm/yyyy";
  }
  const review = plan.lines.filter((line) => line.destination === "revisar");
  if (review.length || plan.sources.some((s) => s.error)) {
    const ws = sheet(
      "REVISAR",
      "REVISAR IMPORTAÇÃO",
      ["Arquivo", "Aba", "Linha", "OS", "Serviço", "Motivo"],
      [35, 20, 12, 18, 60, 65],
    );
    for (const line of review)
      row(ws, [line.file, line.sheet, line.row, line.os, line.name, line.reason]);
    for (const source of plan.sources.filter((s) => s.error))
      row(ws, [source.name, "", "", "", "", source.error]);
  }
  if (written.size !== plan.totals.scheduled)
    throw new Error("A contagem de OS exportadas não corresponde à programação.");
  for (const ws of wb.worksheets) {
    if (ws !== summary)
      ws.autoFilter = {
        from: { row: 5, column: 1 },
        to: { row: Math.max(5, ws.rowCount), column: ws.columnCount },
      };
    ws.pageSetup = {
      orientation: "landscape",
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      printTitlesRow: "1:5",
      margins: { left: 0.25, right: 0.25, top: 0.35, bottom: 0.35, header: 0.15, footer: 0.15 },
    };
    ws.headerFooter.oddFooter = "&LManutenção Demarchi&C&P / &N";
  }
  return new Blob([await wb.xlsx.writeBuffer()], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
export function automaticImportLedgerCsv(plan: AutomaticPreventivePlan): Blob {
  const quote = (value: unknown) =>
    '"' +
    String(value ?? "")
      .replace(/^[=+@\-\t\r]/, (m) => "'" + m)
      .replaceAll('"', '""') +
    '"';
  const rows: unknown[][] = [
    ["Arquivo", "Aba", "Linha", "OS", "Serviço", "Equipe", "Destino", "Motivo", "Dados de origem"],
  ];
  for (const line of plan.lines)
    rows.push([
      line.file,
      line.sheet,
      line.row,
      line.os,
      line.name,
      line.team || "",
      line.destination,
      line.reason,
      JSON.stringify(line.raw),
    ]);
  for (const source of plan.sources.filter((s) => s.error))
    rows.push([source.name, "", "", "", "", "", "arquivo_nao_lido", source.error]);
  return new Blob(["\ufeff" + rows.map((row) => row.map(quote).join(";")).join("\r\n")], {
    type: "text/csv;charset=utf-8",
  });
}
