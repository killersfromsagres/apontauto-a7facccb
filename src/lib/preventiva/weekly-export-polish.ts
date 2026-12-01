const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

const COLORS = {
  white: "FFFFFFFF",
  stripe: "FFF7FAFC",
  text: "FF162231",
  border: "FFDDE5EC",
  borderStrong: "FFB9C7D3",
  navy: "FF0B1F33",
  navySoft: "FF17324D",
  teal: "FF0F6B78",
  gold: "FFC99A3D",
  correctiveBg: "FFDC2626",
  correctiveText: "FFFFFFFF",
  correctiveBorder: "FFB91C1C",
} as const;

const BRAND_ASSETS = {
  sherwin: "/branding/sherwin-williams-demarchi.png",
  gps: "/branding/grupo-gps.png",
} as const;

const TEAM_OS_STYLE: Record<string, { bg: string; fg: string }> = {
  ELETRICA: { bg: "FF35B8C4", fg: "FF0B1F33" },
  CIVIL: { bg: "FF0B8F55", fg: "FFFFFFFF" },
  CHAVEIRO: { bg: "FF5B5CE2", fg: "FFFFFFFF" },
  "CLIMATIZACAO E REFRIGERACAO 1": { bg: "FF1597D5", fg: "FFFFFFFF" },
  "CLIMATIZACAO E REFRIGERACAO 2": { bg: "FF168B75", fg: "FFFFFFFF" },
  "CLIMATIZACAO E REFRIGERACAO 3": { bg: "FFB65C72", fg: "FFFFFFFF" },
  HIDRAULICA: { bg: "FFE29A16", fg: "FF0B1F33" },
};

const DAY_NAMES = [
  "SEGUNDA-FEIRA",
  "TERÇA-FEIRA",
  "QUARTA-FEIRA",
  "QUINTA-FEIRA",
  "SEXTA-FEIRA",
] as const;

const CCH_TEAM_ORDER = ["CIVIL", "HIDRÁULICA", "CHAVEIRO"] as const;
const REFRIG_TEAM_ORDER = [
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 1",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 2",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 3",
] as const;
const ELECTRICAL_TEAM = "ELÉTRICA" as const;

const BASE_DATA_ROW_HEIGHT_PT = 40;
const MAX_DATA_ROW_HEIGHT_PT = 160;

const COL = {
  os: 1,
  nome: 2,
  predio: 3,
  andar: 4,
  espaco: 5,
  atividade: 6,
  sla: 7,
  equipe: 8,
  ativo: 9,
  equipamento: 10,
} as const;

interface RowSnapshot {
  values: unknown[];
  styles: unknown[];
  height?: number;
}

interface SourceDaySection {
  dayIndex: number;
  band: RowSnapshot;
  bandText: string;
  header: RowSnapshot;
  rows: RowSnapshot[];
}

interface DaySection {
  band: import("exceljs").Row;
  header: import("exceljs").Row;
  rows: import("exceljs").Row[];
}

function normalize(value: unknown) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim()
    .toUpperCase();
}

function cloneStyle(style: unknown) {
  return JSON.parse(JSON.stringify(style ?? {}));
}

function captureRow(row: import("exceljs").Row, maxColumn = COL.equipamento): RowSnapshot {
  const values: unknown[] = [];
  const styles: unknown[] = [];
  for (let column = 1; column <= maxColumn; column += 1) {
    const cell = row.getCell(column);
    values.push(cell.value);
    styles.push(cloneStyle(cell.style));
  }
  return { values, styles, height: row.height };
}

function applySnapshot(
  row: import("exceljs").Row,
  snapshot: RowSnapshot,
  maxColumn = COL.equipamento,
) {
  for (let column = 1; column <= maxColumn; column += 1) {
    const cell = row.getCell(column);
    cell.value = snapshot.values[column - 1] as never;
    cell.style = cloneStyle(snapshot.styles[column - 1]) as import("exceljs").Style;
  }
  if (snapshot.height) row.height = snapshot.height;
}

function isDataRow(row: import("exceljs").Row) {
  const activity = normalize(row.getCell(COL.atividade).text);
  return activity === "CORRETIVA" || activity === "PREVENTIVA";
}

function isCorrectiveRow(row: import("exceljs").Row) {
  return normalize(row.getCell(COL.atividade).text) === "CORRETIVA";
}

function isCorrectiveSnapshot(snapshot: RowSnapshot) {
  return normalize(snapshot.values[COL.atividade - 1]) === "CORRETIVA";
}

function snapshotTeam(snapshot: RowSnapshot) {
  return String(snapshot.values[COL.equipe - 1] ?? "").trim();
}

function visualLineCount(value: string, charsPerLine: number) {
  if (!value.trim()) return 1;
  return value
    .split(/\r?\n/)
    .reduce(
      (total, part) =>
        total + Math.max(1, Math.ceil(Math.max(1, part.trim().length) / charsPerLine)),
      0,
    );
}

function intelligentDataRowHeight(row: import("exceljs").Row) {
  const nomeLines = visualLineCount(row.getCell(COL.nome).text, 48);
  const espacoLines = visualLineCount(row.getCell(COL.espaco).text, 32);
  const ativoLines = visualLineCount(row.getCell(COL.ativo).text, 26);
  const equipamentoLines = visualLineCount(row.getCell(COL.equipamento).text, 38);
  const equipeLines = visualLineCount(row.getCell(COL.equipe).text, 24);
  const descriptionHeight = 12 + nomeLines * 14;
  const secondaryHeight =
    12 + Math.max(espacoLines, ativoLines, equipamentoLines, equipeLines) * 14;

  return Math.min(
    MAX_DATA_ROW_HEIGHT_PT,
    Math.max(BASE_DATA_ROW_HEIGHT_PT, descriptionHeight, secondaryHeight),
  );
}

function canonicalKnownTeam(value: string): string | undefined {
  const normalized = normalize(value);
  const known = [...CCH_TEAM_ORDER, ...REFRIG_TEAM_ORDER, ELECTRICAL_TEAM];
  return known.find((team) => normalize(team) === normalized);
}

function summaryTeams(workbook: import("exceljs").Workbook) {
  const summary = workbook.getWorksheet("RESUMO");
  if (!summary) return [];
  const teams = new Set<string>();
  summary.eachRow({ includeEmpty: false }, (row) => {
    const team = canonicalKnownTeam(row.getCell(1).text.trim());
    if (team) teams.add(team);
  });
  return [...teams];
}

function resolveTeamOrder(
  workbook: import("exceljs").Workbook,
  sections: SourceDaySection[],
): string[] | undefined {
  const teams = new Set<string>(summaryTeams(workbook));
  sections.forEach((section) =>
    section.rows.forEach((row) => {
      const team = canonicalKnownTeam(snapshotTeam(row));
      if (team) teams.add(team);
    }),
  );

  const preferred = [...CCH_TEAM_ORDER, ...REFRIG_TEAM_ORDER, ELECTRICAL_TEAM];
  // Nenhuma equipe pode desaparecer ao reorganizar uma planilha mista.
  const allTeams = new Set(
    sections.flatMap((section) => section.rows.map(snapshotTeam)).filter(Boolean),
  );
  return [
    ...preferred.filter((team) => allTeams.has(team) || teams.has(team)),
    ...[...allTeams].filter(
      (team) => !preferred.some((known) => normalize(known) === normalize(team)),
    ),
  ];
}

function fullTeamFromPrintSheet(sheet: import("exceljs").Worksheet) {
  for (let rowNumber = 3; rowNumber <= Math.min(sheet.rowCount, 20); rowNumber += 1) {
    const team = sheet.getRow(rowNumber).getCell(COL.equipe).text.trim();
    if (team && isDataRow(sheet.getRow(rowNumber))) return team.toUpperCase();
  }

  const normalized = normalize(sheet.name.replace(/^IMP\s+/i, ""));
  if (normalized.startsWith("REFRIG")) {
    const number = normalized.match(/(\d+)$/)?.[1];
    return `CLIMATIZAÇÃO E REFRIGERAÇÃO${number ? ` ${number}` : ""}`;
  }
  if (normalized === "ELETRICA") return "ELÉTRICA";
  if (normalized === "HIDRAULICA") return "HIDRÁULICA";
  if (normalized === "CORRETIVA") return "CORRETIVA";
  return normalized || "EQUIPE";
}

function extractWeekNumber(workbook: import("exceljs").Workbook) {
  const candidates: string[] = [];
  const program = workbook.getWorksheet("PROGRAMAÇÃO");
  if (program) candidates.push(program.getCell("A1").text);
  const summary = workbook.getWorksheet("RESUMO");
  if (summary) {
    candidates.push(summary.getCell("A1").text);
    candidates.push(summary.getCell("A2").text);
  }
  workbook.worksheets
    .filter((sheet) => sheet.name.startsWith("IMP "))
    .forEach((sheet) => candidates.push(sheet.getCell("A1").text));

  for (const candidate of candidates) {
    const match = candidate.match(/\bSEMANA\s*(\d{1,2})\b/i);
    if (match?.[1]) return Number(match[1]);
  }
  return null;
}

function weekLabel(weekNumber: number | null) {
  return weekNumber ? `SEMANA ${weekNumber}` : "SEMANA";
}

function readSourceDaySections(sheet: import("exceljs").Worksheet): SourceDaySection[] {
  const sections: SourceDaySection[] = [];
  let band: import("exceljs").Row | undefined;
  let header: import("exceljs").Row | undefined;
  let rows: import("exceljs").Row[] = [];
  let dayIndex = -1;

  const flush = () => {
    if (!band || !header || dayIndex < 0) return;
    sections.push({
      dayIndex,
      band: captureRow(band),
      bandText: band.getCell(1).text,
      header: captureRow(header),
      rows: rows.filter(isDataRow).map((row) => captureRow(row)),
    });
  };

  sheet.eachRow({ includeEmpty: false }, (row) => {
    if (row.number === 1) return;
    const first = row.getCell(1).text.trim();
    const matchedDay = DAY_NAMES.findIndex((day) => first.startsWith(day));
    if (matchedDay >= 0) {
      flush();
      band = row;
      header = undefined;
      rows = [];
      dayIndex = matchedDay;
      return;
    }
    if (!band) return;
    if (!header && normalize(row.getCell(COL.atividade).text) === "ATIVIDADE") {
      header = row;
      return;
    }
    if (header) rows.push(row);
  });

  flush();
  const byDay = new Map<number, SourceDaySection>();
  for (const section of sections) {
    const previous = byDay.get(section.dayIndex);
    if (previous) previous.rows.push(...section.rows);
    else byDay.set(section.dayIndex, { ...section, rows: [...section.rows] });
  }
  return [...byDay.values()].sort((a, b) => a.dayIndex - b.dayIndex);
}

function unmergeAll(sheet: import("exceljs").Worksheet) {
  const merges = [...((sheet.model as unknown as { merges?: string[] }).merges ?? [])];
  merges.forEach((range) => {
    try {
      sheet.unMergeCells(range);
    } catch {
      // Já desfeito.
    }
  });
}

function rebuildProgramSheetByTeam(
  workbook: import("exceljs").Workbook,
  sheet: import("exceljs").Worksheet,
  weekNumber: number | null,
  sourceSections?: SourceDaySection[],
  onlyTeam?: string,
) {
  const sections = sourceSections ?? readSourceDaySections(sheet);
  if (sections.length === 0) return;
  const teamOrder = onlyTeam ? [onlyTeam] : resolveTeamOrder(workbook, sections);
  if (!teamOrder?.length) return;

  const originalViews = sheet.views;
  const originalPageSetup = { ...sheet.pageSetup };
  const originalFooter = sheet.headerFooter.oddFooter;
  const columnWidths = Array.from(
    { length: COL.equipamento },
    (_, index) => sheet.getColumn(index + 1).width,
  );

  unmergeAll(sheet);
  if (sheet.rowCount > 0) sheet.spliceRows(1, sheet.rowCount);
  columnWidths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
  sheet.views = originalViews;
  sheet.pageSetup = originalPageSetup;
  sheet.headerFooter.oddFooter = originalFooter;

  sheet.mergeCells(1, 1, 1, COL.equipamento);
  const title = sheet.getCell(1, 1);
  title.value = `PROGRAMAÇÃO SEMANAL • ${weekLabel(weekNumber)} •`;
  title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navy } };
  title.font = {
    name: "Aptos ExtraBold",
    bold: true,
    size: 16,
    color: { argb: COLORS.white },
  };
  title.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  title.border = { bottom: { style: "medium", color: { argb: COLORS.gold } } };
  sheet.getRow(1).height = 48;

  let rowIndex = 2;
  for (const team of teamOrder) {
    for (const source of sections) {
      const teamRows = source.rows.filter(
        (row) => normalize(snapshotTeam(row)) === normalize(team),
      );
      const preventiveRows = teamRows.filter((row) => !isCorrectiveSnapshot(row));
      const correctiveRows = teamRows.filter(isCorrectiveSnapshot);
      // Defesa adicional para o arquivo final: nenhuma corretiva pode aparecer
      // antes das preventivas do mesmo dia/equipe.
      const orderedRows = [...preventiveRows, ...correctiveRows];
      const bandParts = source.bandText.split(" • ");
      const dayAndDate = bandParts.slice(0, 2).join(" • ");

      sheet.mergeCells(rowIndex, 1, rowIndex, COL.equipamento);
      const bandCell = sheet.getCell(rowIndex, 1);
      bandCell.value = `${dayAndDate} • ${team.toUpperCase()} • ${orderedRows.length} OS (${correctiveRows.length} CORRETIVAS)`;
      bandCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.teal } };
      bandCell.font = {
        name: "Aptos ExtraBold",
        bold: true,
        size: 12.5,
        color: { argb: COLORS.white },
      };
      bandCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
      bandCell.border = {
        top: { style: "medium", color: { argb: COLORS.gold } },
        bottom: { style: "thin", color: { argb: COLORS.borderStrong } },
      };
      sheet.getRow(rowIndex).height = 32;
      rowIndex += 1;

      const header = sheet.getRow(rowIndex);
      applySnapshot(header, source.header);
      for (let column = 1; column <= COL.equipamento; column += 1) {
        const cell = header.getCell(column);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navySoft } };
        cell.font = {
          ...(cell.font ?? {}),
          name: "Aptos ExtraBold",
          bold: true,
          size: 10,
          color: { argb: COLORS.white },
        };
        cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        cell.border = {
          top: { style: "thin", color: { argb: COLORS.borderStrong } },
          bottom: { style: "thin", color: { argb: COLORS.borderStrong } },
          left: { style: "thin", color: { argb: COLORS.borderStrong } },
          right: { style: "thin", color: { argb: COLORS.borderStrong } },
        };
      }
      header.height = 35;
      rowIndex += 1;

      if (orderedRows.length === 0) {
        sheet.mergeCells(rowIndex, 1, rowIndex, COL.equipamento);
        const empty = sheet.getCell(rowIndex, 1);
        empty.value = `Nenhuma OS de ${team.toUpperCase()} programada para este dia.`;
        empty.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.stripe } };
        empty.font = {
          name: "Aptos SemiBold",
          bold: true,
          size: 12,
          color: { argb: COLORS.text },
        };
        empty.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
        empty.border = {
          top: { style: "thin", color: { argb: COLORS.border } },
          bottom: { style: "thin", color: { argb: COLORS.border } },
        };
        sheet.getRow(rowIndex).height = 120;
        rowIndex += 1;
        continue;
      }

      orderedRows.forEach((snapshot) => {
        applySnapshot(sheet.getRow(rowIndex), snapshot);
        rowIndex += 1;
      });
    }
  }
}

function normalizeDataRowVisual(row: import("exceljs").Row) {
  const base = row.number % 2 === 0 ? COLORS.white : COLORS.stripe;
  for (let column = 1; column <= COL.equipamento; column += 1) {
    const cell = row.getCell(column);
    const minimumSize = [COL.nome, COL.espaco, COL.equipamento].includes(column as 2 | 5 | 10)
      ? 11
      : 10;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: base } };
    cell.font = {
      ...(cell.font ?? {}),
      name: "Aptos",
      size: minimumSize,
      color: { argb: COLORS.text },
    };
    cell.alignment = {
      ...(cell.alignment ?? {}),
      vertical: "middle",
      wrapText: true,
    };
    cell.border = {
      top: { style: "thin", color: { argb: COLORS.border } },
      bottom: { style: "thin", color: { argb: COLORS.border } },
      left: { style: "thin", color: { argb: COLORS.border } },
      right: { style: "thin", color: { argb: COLORS.border } },
    };
  }

  row.getCell(COL.os).font = {
    ...(row.getCell(COL.os).font ?? {}),
    size: 10,
  };
  row.getCell(COL.nome).font = {
    ...(row.getCell(COL.nome).font ?? {}),
    size: 11,
  };
  row.getCell(COL.ativo).font = {
    ...(row.getCell(COL.ativo).font ?? {}),
    size: 10,
  };

  for (const column of [COL.espaco, COL.ativo, COL.equipamento]) {
    const cell = row.getCell(column);
    cell.alignment = {
      ...(cell.alignment ?? {}),
      horizontal: "center",
      vertical: "middle",
      wrapText: true,
    };
  }

  // Altura dinâmica para todas as OS: a coluna Nome pode ter descrições longas
  // tanto em preventivas quanto em corretivas.
  row.height = intelligentDataRowHeight(row);

  row.getCell(COL.sla).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: base },
  };

  if (isCorrectiveRow(row)) {
    for (const column of [COL.os, COL.atividade]) {
      const cell = row.getCell(column);
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.correctiveBg } };
      cell.font = {
        ...(cell.font ?? {}),
        name: "Aptos ExtraBold",
        bold: true,
        color: { argb: COLORS.correctiveText },
      };
      cell.border = {
        top: { style: "thin", color: { argb: COLORS.correctiveBorder } },
        bottom: { style: "thin", color: { argb: COLORS.correctiveBorder } },
        left: { style: "thin", color: { argb: COLORS.correctiveBorder } },
        right: { style: "thin", color: { argb: COLORS.correctiveBorder } },
      };
    }
    return;
  }

  const teamKey = normalize(row.getCell(COL.equipe).text);
  const teamStyle = TEAM_OS_STYLE[teamKey];
  if (teamStyle) {
    const osCell = row.getCell(COL.os);
    osCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: teamStyle.bg } };
    osCell.font = {
      ...(osCell.font ?? {}),
      name: "Aptos ExtraBold",
      bold: true,
      color: { argb: teamStyle.fg },
    };
  }
}

function readDaySections(sheet: import("exceljs").Worksheet): DaySection[] {
  const days: DaySection[] = [];
  let band: import("exceljs").Row | undefined;
  let header: import("exceljs").Row | undefined;
  let rows: import("exceljs").Row[] = [];

  const flush = () => {
    if (!band || !header) return;
    days.push({ band, header, rows: rows.filter(isDataRow) });
  };

  sheet.eachRow({ includeEmpty: false }, (row) => {
    if (row.number === 1) return;
    const first = row.getCell(1).text.trim();
    if (DAY_NAMES.some((day) => first.startsWith(day))) {
      flush();
      band = row;
      header = undefined;
      rows = [];
      return;
    }
    if (!band) return;
    if (!header && normalize(row.getCell(COL.atividade).text) === "ATIVIDADE") {
      header = row;
      return;
    }
    if (header) rows.push(row);
  });

  flush();
  return days;
}

function addSectionPageBreaks(sheet: import("exceljs").Worksheet) {
  if (sheet.name !== "PROGRAMAÇÃO" && !sheet.name.startsWith("IMP ")) return;
  const sectionRows: number[] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const first = row.getCell(1).text.trim();
    if (DAY_NAMES.some((day) => first.startsWith(day))) sectionRows.push(row.number);
  });
  (
    sheet as unknown as {
      rowBreaks: Array<{ id: number; min: number; max: number; man: number }>;
    }
  ).rowBreaks = sectionRows.slice(1).map((rowNumber) => ({
    id: rowNumber - 1,
    min: 0,
    max: COL.equipamento - 1,
    man: 1,
  }));
}

function styleTitleRow(sheet: import("exceljs").Worksheet, text: string, size = 20) {
  try {
    sheet.mergeCells("A1:J1");
  } catch {
    // Já mesclado.
  }
  const title = sheet.getCell("A1");
  title.value = text;
  title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navy } };
  title.font = {
    name: "Aptos ExtraBold",
    bold: true,
    size,
    color: { argb: COLORS.white },
  };
  title.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  title.border = { bottom: { style: "medium", color: { argb: COLORS.gold } } };
  sheet.getRow(1).height = 48;
}

function prepareSheet(sheet: import("exceljs").Worksheet, weekNumber: number | null) {
  const isProgram = sheet.name === "PROGRAMAÇÃO";
  const isTeam = sheet.name.startsWith("IMP ");
  if (!isProgram && !isTeam) return;

  if (isProgram) {
    styleTitleRow(sheet, `PROGRAMAÇÃO SEMANAL • ${weekLabel(weekNumber)} •`, 16);
  } else {
    styleTitleRow(sheet, `${fullTeamFromPrintSheet(sheet)} • ${weekLabel(weekNumber)} •`, 16);
  }

  sheet.pageSetup.blackAndWhite = false;
  sheet.pageSetup.fitToPage = true;
  sheet.pageSetup.fitToWidth = 1;
  sheet.pageSetup.fitToHeight = 0;
  sheet.pageSetup.orientation = "landscape";
  sheet.pageSetup.paperSize = 9;
  sheet.pageSetup.printTitlesRow = "1:1";
  sheet.pageSetup.margins = {
    left: 0.12,
    right: 0.12,
    top: 0.16,
    bottom: 0.16,
    header: 0.08,
    footer: 0.08,
  };

  sheet.getColumn(COL.os).width = 15;
  sheet.getColumn(COL.nome).width = 52;
  sheet.getColumn(COL.predio).width = 12;
  sheet.getColumn(COL.andar).width = 12;
  sheet.getColumn(COL.espaco).width = 28;
  sheet.getColumn(COL.atividade).width = 13;
  sheet.getColumn(COL.sla).width = 15;
  sheet.getColumn(COL.equipe).width = 24;
  sheet.getColumn(COL.ativo).width = 22;
  sheet.getColumn(COL.equipamento).width = 30;
  sheet.getColumn(11).hidden = true;
  sheet.getColumn(11).width = 0;

  let firstHeaderRow = 0;
  let lastUsedRow = 1;
  sheet.eachRow({ includeEmpty: false }, (row) => {
    lastUsedRow = Math.max(lastUsedRow, row.number);
    const firstText = row.getCell(1).text.trim();
    const activityText = normalize(row.getCell(COL.atividade).text);

    if (isProgram && DAY_NAMES.some((day) => firstText.startsWith(day))) {
      row.height = Math.max(row.height || 0, 32);
      return;
    }

    if (activityText === "ATIVIDADE") {
      firstHeaderRow ||= row.number;
      row.height = Math.max(row.height || 0, 35);
      for (let column = 1; column <= COL.equipamento; column += 1) {
        const cell = row.getCell(column);
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: COLORS.navySoft } };
        cell.font = {
          ...(cell.font ?? {}),
          name: "Aptos ExtraBold",
          bold: true,
          size: 10,
          color: { argb: COLORS.white },
        };
        cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      }
      return;
    }

    if (!isDataRow(row)) return;
    normalizeDataRowVisual(row);
  });

  // Blocos diários têm cabeçalhos repetidos: um filtro global ocultaria seções.
  sheet.autoFilter = undefined;
  sheet.pageSetup.printArea = `A1:J${Math.max(lastUsedRow, sheet.rowCount)}`;
  addSectionPageBreaks(sheet);
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Falha ao carregar logo."));
    reader.readAsDataURL(blob);
  });
}

async function imageUrlToDataUrl(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Falha ao carregar logo (${response.status}).`);
  return blobToDataUrl(await response.blob());
}

let brandImages: Promise<string[]> | undefined;
async function applyCorporateBranding(workbook: import("exceljs").Workbook) {
  if (typeof FileReader === "undefined") return;
  try {
    const [sherwinBase64, gpsBase64] = await (brandImages ??= Promise.all([
      imageUrlToDataUrl(BRAND_ASSETS.sherwin),
      imageUrlToDataUrl(BRAND_ASSETS.gps),
    ]));
    const sherwinId = workbook.addImage({ base64: sherwinBase64, extension: "png" });
    const gpsId = workbook.addImage({ base64: gpsBase64, extension: "png" });

    workbook.worksheets
      .filter((sheet) => sheet.name === "PROGRAMAÇÃO" || sheet.name.startsWith("IMP "))
      .forEach((sheet) => {
        sheet.addImage(sherwinId, {
          tl: { col: 0.08, row: 0.07 },
          ext: { width: 78, height: 42 },
        });
        sheet.addImage(gpsId, {
          tl: { col: 8.8, row: 0.08 },
          ext: { width: 92, height: 42 },
        });
      });
  } catch (error) {
    brandImages = undefined;
    console.warn("[Programacao] Logos corporativas indisponíveis; mantendo layout textual.", error);
  }
}

/**
 * Pós-processamento visual da programação semanal.
 * Mantém a lógica/dados do gerador e adequa o XLSX ao template corporativo:
 * semana no título, identidade navy/teal/gold, títulos de impressão por equipe
 * e páginas A4 horizontais com leitura confortável.
 */
export async function polishWeeklyProgramacao(blob: Blob): Promise<Blob> {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await blob.arrayBuffer());

  const dataKeys = (sheet: import("exceljs").Worksheet | undefined) => {
    const keys: string[] = [];
    sheet?.eachRow((row) => {
      if (isDataRow(row))
        keys.push(JSON.stringify(Array.from({ length: 10 }, (_, i) => row.getCell(i + 1).text)));
    });
    return keys.sort();
  };
  const originalKeys = dataKeys(workbook.getWorksheet("PROGRAMAÇÃO"));
  const originalTeamKeys = new Map(
    workbook.worksheets
      .filter((sheet) => sheet.name.startsWith("IMP "))
      .map((sheet) => [sheet.name, dataKeys(sheet)]),
  );
  const weekNumber = extractWeekNumber(workbook);
  const programSheet = workbook.getWorksheet("PROGRAMAÇÃO");
  if (programSheet) rebuildProgramSheetByTeam(workbook, programSheet, weekNumber);
  if (programSheet) {
    const sections = readSourceDaySections(programSheet);
    for (const sheet of workbook.worksheets.filter((sheet) => sheet.name.startsWith("IMP "))) {
      const team = fullTeamFromPrintSheet(sheet);
      rebuildProgramSheetByTeam(workbook, sheet, weekNumber, sections, team);
    }
  }

  workbook.worksheets.forEach((sheet) => prepareSheet(sheet, weekNumber));
  if (
    JSON.stringify(originalKeys) !== JSON.stringify(dataKeys(workbook.getWorksheet("PROGRAMAÇÃO")))
  ) {
    throw new Error(
      "A formatação alterou os dados da programação. O arquivo foi bloqueado para evitar perda ou duplicação de OS.",
    );
  }
  for (const [name, keys] of originalTeamKeys) {
    if (JSON.stringify(keys) !== JSON.stringify(dataKeys(workbook.getWorksheet(name))))
      throw new Error(
        `A formatação alterou os dados de ${name}. A exportação foi bloqueada para preservar as OS.`,
      );
  }
  await applyCorporateBranding(workbook);

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], { type: XLSX_MIME });
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function excelColor(value: unknown, fallback: string) {
  if (!value || typeof value !== "object" || !("argb" in value)) return fallback;
  const argb = String((value as { argb?: string }).argb ?? "");
  return argb.length >= 6 ? `#${argb.slice(-6)}` : fallback;
}

function renderRow(
  row: import("exceljs").Row,
  className: string,
  merged = false,
  firstOverride?: string,
) {
  const cells: string[] = [];
  for (let column = 1; column <= COL.equipamento; column += 1) {
    if (merged && column > 1) continue;
    const cell = row.getCell(column);
    const fill = cell.fill && "fgColor" in cell.fill ? cell.fill.fgColor : undefined;
    const background = excelColor(fill, "#FFFFFF");
    const color = excelColor(cell.font?.color, "#162231");
    const align =
      cell.alignment?.horizontal ??
      ([COL.nome, COL.espaco, COL.equipe, COL.ativo, COL.equipamento].includes(
        column as 2 | 5 | 8 | 9 | 10,
      )
        ? "left"
        : "center");
    const value = column === 1 && firstOverride !== undefined ? firstOverride : cell.text;
    cells.push(
      `<td${merged ? ` colspan="${COL.equipamento}"` : ""} style="background:${background};color:${color};text-align:${align};font-weight:${cell.font?.bold ? 800 : 500}">${escapeHtml(value)}</td>`,
    );
  }
  return `<tr class="${className}">${cells.join("")}</tr>`;
}

export async function printWeeklyProgramacaoColor(blob: Blob): Promise<void> {
  const printWindow = window.open("", "_blank");
  if (!printWindow) throw new Error("O navegador bloqueou a janela de impressão.");

  printWindow.opener = null;
  printWindow.document.write(
    "<p style='font-family:Arial;padding:24px'>Preparando impressão por equipe e semana...</p>",
  );

  try {
    const { default: ExcelJS } = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const sheet = workbook.getWorksheet("PROGRAMAÇÃO");
    if (!sheet) throw new Error("A aba PROGRAMAÇÃO não foi encontrada.");

    const weekNumber = extractWeekNumber(workbook);
    const titleRow = sheet.getRow(1);
    const days = readDaySections(sheet);
    const sections = days.map((day, index) => {
      const orderedRows = [
        ...day.rows.filter((row) => !isCorrectiveRow(row)),
        ...day.rows.filter(isCorrectiveRow),
      ];
      const preventiveCount = orderedRows.filter((row) => !isCorrectiveRow(row)).length;
      const correctiveCount = orderedRows.filter(isCorrectiveRow).length;
      const bandParts = day.band.getCell(1).text.split(" • ");
      const dayLabel = bandParts.slice(0, 2).join(" • ");
      const team =
        day.rows[0]?.getCell(COL.equipe).text.trim().toUpperCase() ||
        bandParts[2]?.trim().toUpperCase() ||
        "EQUIPE";
      const pageTitle = `${team} • ${weekLabel(weekNumber)} •`;
      const bandLabel = `${dayLabel} • ${preventiveCount} PREVENTIVAS • ${correctiveCount} CORRETIVAS`;
      const rowCount = Math.max(orderedRows.length, 1);
      const bodyFont = rowCount >= 18 ? 6.4 : rowCount >= 14 ? 6.8 : 7.3;
      const body = orderedRows.length
        ? orderedRows
            .map((row) =>
              renderRow(
                row,
                `data-row ${isCorrectiveRow(row) ? "corrective-row" : "preventive-row"}`,
              ),
            )
            .join("")
        : `<tr class="empty-row"><td colspan="${COL.equipamento}">Nenhuma OS programada para ${escapeHtml(team)} neste dia.</td></tr>`;

      return `<section class="day-sheet${index === days.length - 1 ? " last-day" : ""}" style="--row-count:${rowCount};--body-font:${bodyFont}pt"><table>
        <thead>
          ${renderRow(titleRow, "title-row", true, pageTitle)}
          ${renderRow(day.band, "day-band", true, bandLabel)}
          ${renderRow(day.header, "column-header")}
        </thead>
        <tbody>${body}</tbody>
      </table></section>`;
    });

    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Programação semanal</title><style>
      @page { size: A4 landscape; margin: 5mm; }
      * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; color-adjust: exact !important; }
      html, body { margin: 0; background: #fff; font-family: Arial, Helvetica, sans-serif; color: #162231; }
      .day-sheet { break-before: page; page-break-before: always; break-after: page; page-break-after: always; }
      .day-sheet:first-child { break-before: auto; page-break-before: auto; }
      .day-sheet.last-day { break-after: auto; page-break-after: auto; }
      table { width: 100%; border-collapse: collapse; table-layout: fixed; }
      thead { display: table-header-group; }
      tbody { display: table-row-group; }
      tr { break-inside: avoid; page-break-inside: avoid; }
      td {
        border: 1px solid #DDE5EC;
        padding: 2.4px 3px;
        font-size: var(--body-font);
        line-height: 1.28;
        vertical-align: middle;
        overflow-wrap: break-word;
        word-break: normal;
        white-space: normal;
      }
      .title-row td { padding: 4px; font-size: 11.5pt; line-height: 1.15; }
      .day-band td { padding: 3.5px 5px; font-size: 8.5pt; line-height: 1.18; }
      .column-header td { padding: 3px 2.5px; font-size: 7pt; line-height: 1.15; }
      .data-row td:nth-child(2), .data-row td:nth-child(5), .data-row td:nth-child(10) {
        font-size: calc(var(--body-font) + .2pt);
        line-height: 1.3;
      }
      .corrective-row td { white-space: normal; overflow-wrap: break-word; }
      .empty-row td { text-align: center; font-size: 10pt; font-weight: 700; background: #F7FAFC; padding: 10px; }
      td:nth-child(1){width:6%} td:nth-child(2){width:28%} td:nth-child(3){width:7%} td:nth-child(4){width:6%}
      td:nth-child(5){width:12%} td:nth-child(6){width:7%} td:nth-child(7){width:7%} td:nth-child(8){width:10%}
      td:nth-child(9){width:8%} td:nth-child(10){width:9%}
      @media print {
        .day-sheet { break-before: page !important; page-break-before: always !important; }
        .day-sheet:first-child { break-before: auto !important; page-break-before: auto !important; }
      }
    </style></head><body>${sections.join("")}</body></html>`;

    printWindow.document.open();
    printWindow.document.write(html);
    printWindow.document.close();
    await printWindow.document.fonts?.ready;
    printWindow.focus();
    // Pequeno atraso apenas para o navegador concluir layout/paginação.
    printWindow.setTimeout(() => printWindow.print(), 450);
  } catch (error) {
    printWindow.close();
    throw error;
  }
}
