import { readPreventivaFiles, type RawRow, type AtivoIndexEntry } from "./reader";
import { triage, REFRIG_1, REFRIG_2, REFRIG_3, type Equipe, type TriagedOS } from "./triage";
import { partitionPreventives, normalizeOsKey } from "./sla-partition";
import {
  scheduleTeamMonth,
  MINUTOS_PADRAO_POR_EQUIPE,
  type TeamMonthlySchedule,
} from "./monthly-scheduler";
import { workingWeeksBetween } from "./capacity";
import { maintenanceDate } from "./maintenance-date";

export const AUTOMATIC_TEAMS = [
  "CIVIL",
  "HIDRÁULICA",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 1",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 2",
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 3",
  "ELÉTRICA",
] as const;
export type AutomaticTeam = (typeof AUTOMATIC_TEAMS)[number];
export type LineDestination =
  "programada" | "sla_prioritario" | "capacidade" | "revisar" | "duplicada" | "excluida";
export interface ImportLine {
  key: string;
  fileIndex: number;
  file: string;
  sheet: string;
  row: number;
  os: string;
  name: string;
  destination: LineDestination;
  reason: string;
  team?: AutomaticTeam;
  item?: RawRow;
  raw: Record<string, unknown>;
  canAssignTeam?: boolean;
}
export interface AutomaticSource {
  name: string;
  rows: number;
  teams: AutomaticTeam[];
  warnings: string[];
  error?: string;
}
const norm = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .trim();
function knownRefrigeration(row: RawRow): AutomaticTeam | undefined {
  const explicit = Object.entries(row.raw)
    .filter(([key]) => /EQUIPE|CATEGORIA/.test(norm(key)))
    .map(([, value]) => norm(value))
    .join(" ");
  const match = explicit.match(
    /(?:REFRIGERACAO|REFRIG|CLIMATIZACAO)\s*(?:E\s+REFRIGERACAO\s*)?([123])\b/,
  );
  if (match) return `CLIMATIZAÇÃO E REFRIGERAÇÃO ${match[1]}` as AutomaticTeam;
  const building = norm(row.predio).replace(/^(?:PREDIO|BLOCO|EDIFICIO)\s+/, "");
  const matches = (list: string[]) =>
    list.some(
      (b) =>
        building === norm(b) ||
        (building.startsWith(norm(b)) && !/[A-Z0-9]/.test(building.charAt(norm(b).length))),
    );
  if (matches(REFRIG_1)) return AUTOMATIC_TEAMS[2];
  if (matches(REFRIG_2)) return AUTOMATIC_TEAMS[3];
  if (matches(REFRIG_3)) return AUTOMATIC_TEAMS[4];
}
function isExcluded(row: RawRow) {
  if (/CORRET/.test(norm(row.tipo))) return "Registro corretivo; este fluxo programa preventivas.";
  if (/^(CONCLUID[AO]|ENCERRAD[AO]|CANCELAD[AO]|FINALIZAD[AO])\b/.test(norm(row.status)))
    return "OS concluída ou cancelada na origem.";
  return "";
}
export async function buildAutomaticPreventivePlan(options: {
  files: File[];
  month: Date;
  minutes?: Partial<Record<AutomaticTeam, 30 | 60>>;
  fallbackTeams?: Partial<Record<number, AutomaticTeam>>;
}) {
  if (
    Number.isNaN(options.month.getTime()) ||
    options.month.getFullYear() < 1900 ||
    options.month.getFullYear() > 2200
  )
    throw new Error("Selecione um mês válido entre 1900 e 2200.");
  const from = new Date(options.month.getFullYear(), options.month.getMonth(), 1);
  const until = new Date(from.getFullYear(), from.getMonth() + 1, 0),
    weeks = workingWeeksBetween(from, until);
  const lines: ImportLine[] = [],
    sources: AutomaticSource[] = [],
    candidates: TriagedOS[] = [],
    ativoIndex = new Map<string, AtivoIndexEntry>();
  const lineForItem = new Map<TriagedOS, ImportLine>();
  for (const [fileIndex, file] of options.files.entries()) {
    const source: AutomaticSource = { name: file.name, rows: 0, teams: [], warnings: [] };
    sources.push(source);
    try {
      const read = await readPreventivaFiles([file], { allowFilenameFallback: false });
      source.warnings.push(
        ...read.warnings,
        ...read.alerts.map(
          (a) => `O nome sugere ${a.esperado}, mas o conteúdo foi identificado como ${a.real}.`,
        ),
      );
      read.ativoIndex.forEach((entry, key) => {
        if (!ativoIndex.has(key)) ativoIndex.set(key, entry);
      });
      const addLine = (row: RawRow | undefined, raw: Record<string, unknown>) => {
        const line: ImportLine = {
          key: `${fileIndex}:${raw.__sourceSheet}:${raw.__sourceRow}`,
          fileIndex,
          file: file.name,
          sheet: String(raw.__sourceSheet || ""),
          row: Number(raw.__sourceRow || 0),
          os: row?.os || "",
          name:
            row?.nomeOS ||
            String(
              Object.entries(raw).find(([key]) => /^(NOME.*OS|DESCRICAO)$/.test(norm(key)))?.[1] ||
                "",
            ),
          raw,
          destination: "revisar",
          reason: "Número de OS ausente.",
          item: row,
        };
        lines.push(line);
        source.rows++;
        return line;
      };
      for (const rejected of read.rejectedRows) addLine(undefined, rejected.raw);
      for (const row of read.rows) {
        const line = addLine(row, row.raw),
          excluded = isExcluded(row);
        if (excluded) {
          line.destination = "excluida";
          line.reason = excluded;
          continue;
        }
        if (/^(TOTAL|TOTAL GERAL|SUBTOTAL|RESUMO)$/.test(norm(row.os))) {
          line.reason = "Linha de resumo sem identificador de OS válido.";
          continue;
        }
        if (!maintenanceDate(row.terminoSLA)) {
          line.reason =
            "Término SLA ausente ou inválido; corrija a data para aplicar a separação até dia 15.";
          continue;
        }
        let team: AutomaticTeam | undefined;
        if (row.categoria === "CLIMATIZAÇÃO E REFRIGERAÇÃO") team = knownRefrigeration(row);
        else if (row.categoria === "CIVIL" || row.categoria === "ELÉTRICA") {
          const inferred = triage([row])[0]?.equipe;
          team = (inferred === "CHAVEIRO" ? "CIVIL" : inferred) as AutomaticTeam | undefined;
        }
        team ||= options.fallbackTeams?.[fileIndex];
        if (!team) {
          line.canAssignTeam = true;
          line.reason =
            row.categoria === "CLIMATIZAÇÃO E REFRIGERAÇÃO"
              ? "Prédio sem vínculo com Refrigeração 1, 2 ou 3."
              : "Especialidade não identificada pelo conteúdo.";
          continue;
        }
        line.team = team;
        line.reason = "";
        const item = { ...row, equipe: team };
        candidates.push(item);
        lineForItem.set(item, line);
        if (!source.teams.includes(team)) source.teams.push(team);
      }
    } catch (error) {
      source.error = error instanceof Error ? error.message : "Não foi possível ler este arquivo.";
    }
  }
  // Uma OS com equipes divergentes fica para revisão, sem escolha silenciosa por ordem de upload.
  const grouped = new Map<string, TriagedOS[]>();
  for (const item of candidates) {
    const key = normalizeOsKey(item.os);
    grouped.set(key, [...(grouped.get(key) || []), item]);
  }
  const eligible: TriagedOS[] = [];
  for (const items of grouped.values()) {
    if (new Set(items.map((item) => item.equipe)).size > 1) {
      for (const item of items)
        lineForItem.get(item)!.reason =
          "Mesmo número de OS com equipes divergentes entre arquivos.";
    } else eligible.push(...items);
  }
  const partition = partitionPreventives(eligible, from);
  const selected = new Map(
    [...partition.priority, ...partition.regular].map((item) => [item.os, item]),
  );
  const primary = new Map<string, ImportLine>();
  for (const item of eligible) {
    const key = normalizeOsKey(item.os),
      chosen = selected.get(key)!;
    const line = lineForItem.get(item)!;
    if (chosen.raw === item.raw && !primary.has(key)) primary.set(key, line);
    else {
      line.destination = "duplicada";
      line.reason = `Cópia da OS ${key}; contabilizada uma única vez.`;
    }
  }
  const schedules = new Map<AutomaticTeam, TeamMonthlySchedule>();
  for (const team of AUTOMATIC_TEAMS)
    schedules.set(
      team,
      scheduleTeamMonth({
        equipe: team,
        preventivas: partition.regular.filter((item) => item.equipe === team),
        corretivas: [],
        weeks,
        from,
        until,
        minutosPorOS: options.minutes?.[team] ?? MINUTOS_PADRAO_POR_EQUIPE[team],
        reserveCorrectiveSlots: false,
        balanceWeeks: true,
        respectSla: false,
      }),
    );
  for (const item of partition.priority) {
    const line = primary.get(item.os)!;
    line.destination = "sla_prioritario";
    line.reason = "SLA até o dia 15 do mês, incluindo vencidas.";
  }
  for (const schedule of schedules.values()) {
    for (const item of schedule.buckets.flatMap((b) => b.os)) {
      const line = primary.get(item.os)!;
      line.destination = "programada";
      line.reason = String(item.raw.programacaoDataAgendada);
    }
    for (const item of schedule.overflowPreventivas) {
      const line = primary.get(item.os)!;
      line.destination = "capacidade";
      line.reason = "Capacidade mensal insuficiente; OS preservada para reprogramação.";
    }
  }
  const count = (destination: LineDestination) =>
    lines.filter((line) => line.destination === destination).length;
  const totals = {
    input: lines.length,
    scheduled: count("programada"),
    priority: count("sla_prioritario"),
    pending: count("capacidade"),
    review: count("revisar"),
    duplicates: count("duplicada"),
    excluded: count("excluida"),
  };
  if (
    Object.values(totals)
      .slice(1)
      .reduce((a, b) => a + b, 0) !== totals.input
  )
    throw new Error("A conferência das linhas de entrada não fechou. Nenhum arquivo foi liberado.");
  const outputIds = [
    ...partition.priority,
    ...[...schedules.values()].flatMap((s) => [
      ...s.buckets.flatMap((b) => b.os),
      ...s.overflowPreventivas,
    ]),
  ].map((item) => item.os);
  if (
    new Set(outputIds).size !== outputIds.length ||
    outputIds.length !== totals.scheduled + totals.priority + totals.pending
  )
    throw new Error("A conferência encontrou OS perdida ou duplicada nas saídas.");
  return {
    from,
    until,
    weeks,
    lines,
    sources,
    items: [...partition.priority, ...partition.regular],
    partition,
    schedules,
    ativoIndex,
    totals,
    complete:
      options.files.length > 0 &&
      !sources.some((s) => s.error) &&
      totals.review === 0 &&
      totals.pending === 0,
    minutes: { ...MINUTOS_PADRAO_POR_EQUIPE, ...options.minutes },
  };
}
export type AutomaticPreventivePlan = Awaited<ReturnType<typeof buildAutomaticPreventivePlan>>;
