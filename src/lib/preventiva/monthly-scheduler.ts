import { businessDaysUntil, isoDate, previousBusinessDay } from "./business-days";
import {
  classifyPriority,
  comparePriority,
  isBackorderCorrective,
} from "@/lib/corretiva/priority-classifier";
import type { WeekBucket, WeekInfo } from "./capacity";
import {
  designateCorrectiveTeam,
  canonicalCorrectiveTeam,
} from "@/lib/corretiva/designation-engine";
import { REFRIG_1, REFRIG_2, REFRIG_3, type Equipe, type TriagedOS } from "./triage";
import { preventiveSlaDate } from "./sla-partition";

export const META_MINUTOS_DIA = 9 * 60;
export const CORRETIVAS_MINIMAS_DIA = 2;

export const MINUTOS_PADRAO_POR_EQUIPE: Record<Equipe, 30 | 60> = {
  CHAVEIRO: 30,
  CIVIL: 30,
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 1": 60,
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 2": 60,
  "CLIMATIZAÇÃO E REFRIGERAÇÃO 3": 60,
  ELÉTRICA: 30,
  HIDRÁULICA: 60,
  CORRETIVA: 60,
};

export interface CorrectiveProblem {
  gravidade?: "observacao" | "falha" | "critico" | string | null;
  status_gestor?: "pendente" | "aprovado" | "rejeitado" | "concluido" | string | null;
}

export interface CorrectiveSourceRow {
  id?: string;
  numero_os?: string | null;
  nome_os?: string | null;
  tipo?: string | null;
  ativo?: string | null;
  equipamento?: string | null;
  solicitante?: string | null;
  predio?: string | null;
  andar?: string | null;
  local?: string | null;
  equipe?: string | null;
  equipe_manual?: string | null;
  status?: string | null;
  data_criacao?: string | null;
  data_programada?: string | null;
  data_sla?: string | null;
  tipo_importacao?: string | null;
  programacao_status?: "disponivel" | "em_programacao" | "reprogramacao_pendente" | string | null;
  programacao_tentativas?: number | null;
  programacao_periodo_inicio?: string | null;
  programacao_periodo_fim?: string | null;
  programacao_dia_indice?: number | null;
  programacao_equipe?: string | null;
  programacao_nao_realizada_motivo?: string | null;
  programacao_nao_realizada_observacao?: string | null;
  programacao_retorno_fila_em?: string | null;
  corretiva_problemas?: CorrectiveProblem[] | null;
}

export interface CorrectiveMappingResult {
  items: TriagedOS[];
  unassigned: CorrectiveSourceRow[];
  backorders: number;
  critical: number;
}

export interface DailyTeamLoad {
  date: Date;
  dateKey: string;
  dayIndex: number;
  preventiveCount: number;
  correctiveCount: number;
  scheduledMinutes: number;
  remainingMinutes: number;
  targetMinutes: number;
  correctiveDeficit: number;
  /** Quantidade máxima de corretivas que ainda cabe no dia sem ultrapassar 09:00. */
  correctiveCapacity?: number;
}

export interface TeamMonthlySchedule {
  buckets: WeekBucket[];
  loadsByWeek: DailyTeamLoad[][];
  overflowPreventivas: TriagedOS[];
  overflowCorretivas: TriagedOS[];
  scheduledPreventivas: number;
  scheduledCorretivas: number;
  slaManagedPreventivas: number;
  slaOnTimePreventivas: number;
  slaAtRiskPreventivas: TriagedOS[];
  preventiveDaysCovered: number;
  preventiveDaysWithoutWork: string[];
}

const norm = (value: unknown) =>
  String(value ?? "")
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

function sameBuilding(predio: string, buildings: string[]): boolean {
  const normalized = norm(predio);
  return buildings.some((candidate) => {
    const target = norm(candidate);
    return (
      normalized === target ||
      (normalized.startsWith(target) && !/[A-Z0-9]/.test(normalized.charAt(target.length)))
    );
  });
}

function refrigeracaoTeam(predio: string): Equipe {
  if (sameBuilding(predio, REFRIG_2)) return "CLIMATIZAÇÃO E REFRIGERAÇÃO 2";
  if (sameBuilding(predio, REFRIG_3)) return "CLIMATIZAÇÃO E REFRIGERAÇÃO 3";
  if (sameBuilding(predio, REFRIG_1)) return "CLIMATIZAÇÃO E REFRIGERAÇÃO 1";
  return "CLIMATIZAÇÃO E REFRIGERAÇÃO 1";
}

export function resolveCorrectiveTeam(row: CorrectiveSourceRow): Equipe | null {
  // A programação relê tecnicamente cada corretiva em vez de confiar apenas na
  // equipe gravada. Assim, uma classificação antiga incorreta não continua
  // contaminando a programação semanal.
  const decision = designateCorrectiveTeam({
    nome_os: row.nome_os,
    equipamento: row.equipamento,
    ativo: row.ativo,
    local: row.local,
    predio: row.predio,
    andar: row.andar,
    solicitante: row.solicitante,
    equipe: row.equipe,
  });

  const selected = row.equipe_manual ? canonicalCorrectiveTeam(row.equipe_manual) : decision.equipe;
  switch (selected) {
    case "Chaveiro":
      return "CHAVEIRO";
    case "Hidráulica":
      return "HIDRÁULICA";
    case "Elétrica":
      return "ELÉTRICA";
    case "Refrigeração":
      return refrigeracaoTeam(row.predio ?? "");
    case "Civil":
    case "Pintura":
      return "CIVIL";
    default:
      return null;
  }
}

function validDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dateOnly) {
    return new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3]), 12);
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function problemSeverity(row: CorrectiveSourceRow): 0 | 1 | 2 {
  const activeProblems = (row.corretiva_problemas ?? []).filter(
    (problem) => !["rejeitado", "concluido"].includes(norm(problem.status_gestor).toLowerCase()),
  );
  if (activeProblems.some((problem) => norm(problem.gravidade) === "CRITICO")) return 0;
  if (activeProblems.some((problem) => norm(problem.gravidade) === "FALHA")) return 1;
  return 2;
}

function hydraulicOperationalUrgency(row: CorrectiveSourceRow, equipe: Equipe): number {
  if (equipe !== "HIDRÁULICA") return 0;
  const text = norm(
    `${row.nome_os ?? ""} ${row.tipo ?? ""} ${row.ativo ?? ""} ${row.equipamento ?? ""} ${row.predio ?? ""} ${row.andar ?? ""} ${row.local ?? ""}`,
  );
  let score = 0;
  if (/ENTUP|DESENTUP|ESGOTO/.test(text)) score += 100;
  if (/BANHEIRO|SANITARIO|VASO|MICTORIO/.test(text)) score += 70;
  if (/COZINHA/.test(text)) score += 55;
  if (/\bC70\b/.test(text)) score += 45;
  if (/VAZAMENTO|ROMPIMENTO|ALAGAMENTO/.test(text)) score += 35;
  if (/PIA|TORNEIRA|RALO/.test(text)) score += 20;
  return score;
}

function dueDate(row: CorrectiveSourceRow): Date | null {
  return validDate(row.data_sla) ?? validDate(row.data_programada);
}

export function isCorrectiveBackorder(row: CorrectiveSourceRow, _referenceDate: Date): boolean {
  return isBackorderCorrective(row);
}

function priorityLabel(row: CorrectiveSourceRow, referenceDate: Date): string {
  const priority = classifyPriority(row, referenceDate);
  const parts = [`${priority.level} · ${priority.score}`];
  if (priority.isBackorder) parts.push("Backorder");
  return parts.join(" • ");
}

export function sortCorrectiveRows(
  rows: CorrectiveSourceRow[],
  referenceDate: Date,
): CorrectiveSourceRow[] {
  return [...rows].sort((a, b) => {
    const priorityOrder = comparePriority(
      classifyPriority(a, referenceDate),
      classifyPriority(b, referenceDate),
    );
    if (priorityOrder !== 0) return priorityOrder;

    const dueA = dueDate(a)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const dueB = dueDate(b)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    if (dueA !== dueB) return dueA - dueB;

    const createdA = validDate(a.data_criacao)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    const createdB = validDate(b.data_criacao)?.getTime() ?? Number.MAX_SAFE_INTEGER;
    return createdA - createdB;
  });
}

function naturalText(value: unknown): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .trim();
}

function compareNatural(a: unknown, b: unknown): number {
  return naturalText(a).localeCompare(naturalText(b), "pt-BR", {
    numeric: true,
    sensitivity: "base",
  });
}

function canonicalLocationText(value: unknown): string {
  return naturalText(value)
    .toUpperCase()
    .replace(/[º°ª]/g, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildingSortKey(value: unknown): [number, string] {
  const normalized = canonicalLocationText(value).replace(/^(?:PREDIO|BLOCO|EDIFICIO)\s+/, "");
  if (!normalized) return [2, ""];
  return [/^[A-Z]/.test(normalized) ? 0 : 1, normalized];
}

function compareBuildings(a: unknown, b: unknown): number {
  const left = buildingSortKey(a);
  const right = buildingSortKey(b);
  return left[0] - right[0] || compareNatural(left[1], right[1]);
}

function floorSortKey(value: unknown): [number, number, string] {
  const normalized = canonicalLocationText(value);
  if (!normalized) return [9, 0, ""];
  const basement =
    normalized.match(/(?:^| )(\d+) SUB ?SOLO(?: |$)/) ??
    normalized.match(/(?:^| )SUB ?SOLO (\d+)(?: |$)/) ??
    normalized.match(/^S(?:S)? ?(\d+)$/);
  if (basement) return [0, Number(basement[1]), normalized];
  if (/^(?:SUB ?SOLO|SS|S)$/.test(normalized)) return [0, 1, normalized];
  if (/\bTERREO\b/.test(normalized)) return [1, 0, normalized];
  if (/\bMEZANINO\b/.test(normalized)) return [2, 0, normalized];
  const floor =
    normalized.match(/(?:^| )(\d+) (?:ANDAR|PAVIMENTO|PAV|PISO)(?: |$)/) ??
    normalized.match(/^(\d+)$/);
  if (floor) return [3, Number(floor[1]), normalized];
  if (/\bCOBERTURA\b/.test(normalized)) return [7, 0, normalized];
  return [8, 0, normalized];
}

function compareFloors(a: unknown, b: unknown): number {
  const left = floorSortKey(a);
  const right = floorSortKey(b);
  return left[0] - right[0] || left[1] - right[1] || compareNatural(left[2], right[2]);
}

function sortByLocation(items: TriagedOS[]): TriagedOS[] {
  return [...items].sort((a, b) => {
    const buildingOrder = compareBuildings(a.predio, b.predio);
    if (buildingOrder !== 0) return buildingOrder;
    const floorOrder = compareFloors(a.andar, b.andar);
    if (floorOrder !== 0) return floorOrder;
    return (
      compareNatural(a.local, b.local) ||
      compareNatural(a.os, b.os) ||
      compareNatural(a.nomeOS, b.nomeOS)
    );
  });
}

/**
 * Data operacional máxima para execução da preventiva: D-1 útil do Término SLA.
 * Ex.: SLA 02/10/2026 (sexta) => execução até 01/10/2026 (quinta).
 * Se o SLA cair numa segunda, a execução máxima passa para a sexta anterior.
 */
export function preventiveExecutionDeadline(item: TriagedOS): Date | null {
  if (isCorrective(item)) return null;
  const sla = preventiveSlaDate(item);
  return sla ? previousBusinessDay(sla) : null;
}

/** Toda preventiva com Término SLA válido entra no controle D-1. */
export function isPreventiveSlaPriority(item: TriagedOS): boolean {
  return Boolean(preventiveExecutionDeadline(item));
}

function preventiveDeadlineTimestamp(item: TriagedOS): number {
  return preventiveExecutionDeadline(item)?.getTime() ?? Number.MAX_SAFE_INTEGER;
}

function comparePreventiveDeadlines(a: TriagedOS, b: TriagedOS): number {
  return (
    preventiveDeadlineTimestamp(a) - preventiveDeadlineTimestamp(b) ||
    (preventiveSlaDate(a)?.getTime() ?? Number.MAX_SAFE_INTEGER) -
      (preventiveSlaDate(b)?.getTime() ?? Number.MAX_SAFE_INTEGER)
  );
}

function compareDeadlineRoute(a: TriagedOS, b: TriagedOS): number {
  const deadlineOrder = comparePreventiveDeadlines(a, b);
  if (deadlineOrder !== 0) return deadlineOrder;

  const buildingOrder = compareBuildings(a.predio, b.predio);
  if (buildingOrder !== 0) return buildingOrder;

  const floorOrder = compareFloors(a.andar, b.andar);
  if (floorOrder !== 0) return floorOrder;

  return (
    compareNatural(a.local, b.local) ||
    compareNatural(a.os, b.os) ||
    compareNatural(a.nomeOS, b.nomeOS)
  );
}

/**
 * Fila de referência: SLA D-1 primeiro; em empates, rota física.
 * O agendamento final usa o deadline individual de cada OS e pode deslocar
 * uma atividade para um dia anterior somente quando a capacidade do D-1 lotar.
 */
export function buildPreventiveExecutionQueue(items: TriagedOS[]): TriagedOS[] {
  // Regra operacional da programação principal: prédio em ordem alfabética,
  // depois andar, local e OS. O Término SLA fica em relatório dedicado e não
  // quebra a rota física da equipe.
  return sortByLocation(items).map((item) => ({
    ...item,
    raw: {
      ...item.raw,
      programacaoTemSLA: Boolean(preventiveSlaDate(item)),
      programacaoSLAPrioritaria: false,
    },
  }));
}

function annotatePreventiveSchedule(
  item: TriagedOS,
  scheduledDate: Date,
  deadline: Date | null,
  atRisk: boolean,
): TriagedOS {
  return {
    ...item,
    raw: {
      ...item.raw,
      programacaoTemSLA: Boolean(deadline),
      programacaoSLAPrioritaria: false,
      programacaoSLAD1: deadline ? isoDate(deadline) : "",
      programacaoDataAgendada: isoDate(scheduledDate),
      programacaoSLARisco: atRisk,
      programacaoSLAMotivo: deadline
        ? atRisk
          ? "Execução programada após o limite D-1 útil; revisar prazo"
          : "Execução até o limite D-1 útil"
        : "",
    },
  };
}

export function mapCorrectives(
  rows: CorrectiveSourceRow[],
  referenceDate: Date,
  programmingTeam?: Equipe,
): CorrectiveMappingResult {
  const items: TriagedOS[] = [];
  const unassigned: CorrectiveSourceRow[] = [];
  let backorders = 0;
  let critical = 0;

  for (const row of sortCorrectiveRows(rows, referenceDate)) {
    const equipe = programmingTeam ?? resolveCorrectiveTeam(row);
    if (!equipe) {
      unassigned.push(row);
      continue;
    }

    const priority = classifyPriority(row, referenceDate);
    const severity = problemSeverity(row);
    const backorder = priority.isBackorder;
    if (priority.level === "CRÍTICA") critical += 1;
    if (backorder) backorders += 1;

    const due = dueDate(row);
    items.push({
      arquivo: "Programação de Corretivas",
      os: String(row.numero_os ?? row.id ?? "").trim(),
      chamado: String(row.numero_os ?? "").trim(),
      tipo: "Corretiva",
      nomeOS: row.nome_os || "Corretiva em aberto",
      descricao: row.nome_os || "",
      categoria: equipe.startsWith("CLIMAT")
        ? "CLIMATIZAÇÃO E REFRIGERAÇÃO"
        : equipe === "ELÉTRICA"
          ? "ELÉTRICA"
          : "CIVIL",
      criticidade: priorityLabel(row, referenceDate),
      unidadeNegocio: "",
      ativo: row.ativo || "",
      solicitante: row.solicitante || "Sistema",
      inicioSLA: row.data_criacao || "",
      dataLimite: row.data_sla || row.data_programada || "",
      dataPrevistaMaxima: row.data_programada || "",
      status: row.status || "aberta",
      dataStatus: "",
      site: "DEMARCHI",
      predio: row.predio || "",
      andar: row.andar || "",
      local: row.local || "",
      equipamento: row.equipamento || "",
      terminoSLA: due?.toISOString() || "",
      terminoSLATs: due?.getTime() ?? Number.MAX_SAFE_INTEGER,
      dataConclusao: "",
      raw: {
        ...row,
        programacaoTipo: "corretiva",
        programacaoBackorder: backorder,
        programacaoGravidade: severity,
        programacaoPrioridade: priority.level,
        programacaoScore: priority.score,
        programacaoUrgenciaHidraulica: hydraulicOperationalUrgency(row, equipe),
      },
      equipe,
    });
  }

  return { items, unassigned, backorders, critical };
}

export function isCorrective(item: TriagedOS): boolean {
  return norm(item.tipo).includes("CORRET") || item.raw?.programacaoTipo === "corretiva";
}

function weekIndexForDate(date: Date, weeks: WeekInfo[]): number {
  const timestamp = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  return weeks.findIndex((week) => {
    const monday = new Date(
      week.monday.getFullYear(),
      week.monday.getMonth(),
      week.monday.getDate(),
    ).getTime();
    const friday = new Date(
      week.friday.getFullYear(),
      week.friday.getMonth(),
      week.friday.getDate(),
      23,
      59,
      59,
      999,
    ).getTime();
    return timestamp >= monday && timestamp <= friday;
  });
}

function balancedQuotasForCapacities(total: number, capacities: number[]): number[] {
  const quotas = new Array(capacities.length).fill(0) as number[];
  const schedulable = Math.max(
    0,
    Math.min(
      total,
      capacities.reduce((sum, capacity) => sum + Math.max(0, capacity), 0),
    ),
  );

  for (let assigned = 0; assigned < schedulable; assigned += 1) {
    let bestDay = -1;
    let bestRatio = Number.POSITIVE_INFINITY;

    for (let day = 0; day < capacities.length; day += 1) {
      const capacity = Math.max(0, capacities[day] ?? 0);
      if (capacity <= 0 || quotas[day] >= capacity) continue;

      const ratio = quotas[day] / capacity;
      if (ratio < bestRatio) {
        bestRatio = ratio;
        bestDay = day;
      }
    }

    if (bestDay < 0) break;
    quotas[bestDay] += 1;
  }

  return quotas;
}

/** Cota por semana proporcional aos dias úteis; depois reparte a cota entre os dias. */
function weeklyPreventiveQuotas(
  total: number,
  businessDays: Date[],
  weeks: WeekInfo[],
  capacityPerDay: number,
): number[] {
  const result = businessDays.map(() => 0);
  if (total <= 0 || capacityPerDay <= 0) return result;
  const groups = weeks
    .map((_, week) =>
      businessDays
        .map((date, day) => ({ date, day }))
        .filter(({ date }) => weekIndexForDate(date, weeks) === week)
        .map(({ day }) => day),
    )
    .filter((days) => days.length > 0);
  const capacities = groups.map((days) => days.length * capacityPerDay);
  const totalCapacity = capacities.reduce((sum, capacity) => sum + capacity, 0);
  const count = Math.min(total, totalCapacity);
  const quotas = groups.map(() => 0);
  if (count < groups.length) {
    // Sem volume para todas as semanas, espaça as OS pelo período inteiro.
    for (let i = 0; i < count; i++)
      quotas[count === 1 ? 0 : Math.round((i * (groups.length - 1)) / (count - 1))] = 1;
  } else {
    quotas.fill(1);
    for (let assigned = groups.length; assigned < count; assigned++) {
      let best = -1,
        deficit = Number.NEGATIVE_INFINITY;
      capacities.forEach((capacity, week) => {
        const difference = (count * capacity) / totalCapacity - quotas[week];
        if (quotas[week] < capacity && difference > deficit) {
          best = week;
          deficit = difference;
        }
      });
      if (best >= 0) quotas[best]++;
    }
  }
  groups.forEach((days, week) => {
    const daily = balancedQuotasForCapacities(
      quotas[week],
      days.map(() => capacityPerDay),
    );
    days.forEach((day, index) => {
      result[day] = daily[index];
    });
  });
  return result;
}

function lastBusinessDayIndexOnOrBefore(businessDays: Date[], deadline: Date): number {
  const target = new Date(
    deadline.getFullYear(),
    deadline.getMonth(),
    deadline.getDate(),
    23,
    59,
    59,
    999,
  ).getTime();

  for (let index = businessDays.length - 1; index >= 0; index -= 1) {
    if (businessDays[index].getTime() <= target) return index;
  }
  return -1;
}

function firstAvailableDay(counts: number[], capacity: number, fromIndex = 0): number {
  for (let index = Math.max(0, fromIndex); index < counts.length; index += 1) {
    if (counts[index] < capacity) return index;
  }
  return -1;
}

function latestAvailableDayOnOrBefore(
  counts: number[],
  capacity: number,
  targetIndex: number,
): number {
  for (let index = Math.min(targetIndex, counts.length - 1); index >= 0; index -= 1) {
    if (counts[index] < capacity) return index;
  }
  return -1;
}

function canSchedulePreventiveOnDate(item: TriagedOS, date: Date): boolean {
  const deadline = preventiveExecutionDeadline(item);
  if (!deadline) return true;
  const scheduled = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12).getTime();
  const limit = new Date(
    deadline.getFullYear(),
    deadline.getMonth(),
    deadline.getDate(),
    23,
    59,
    59,
    999,
  ).getTime();
  return scheduled <= limit;
}

/**
 * Garante presença preventiva ao longo dos dias úteis quando há volume
 * suficiente. A redistribuição nunca move uma OS para depois do D-1 do SLA.
 */
function ensureDailyPreventiveCoverage(
  scheduledByDay: TriagedOS[][],
  businessDays: Date[],
  capacityPerDay: number,
): void {
  const totalScheduled = scheduledByDay.reduce((sum, items) => sum + items.length, 0);
  if (totalScheduled < businessDays.length) return;

  for (let targetIndex = 0; targetIndex < scheduledByDay.length; targetIndex += 1) {
    if (scheduledByDay[targetIndex].length > 0) continue;
    if (scheduledByDay[targetIndex].length >= capacityPerDay) continue;

    const targetDate = businessDays[targetIndex];
    let donorIndex = -1;
    let donorItemIndex = -1;
    let bestScore = Number.POSITIVE_INFINITY;

    for (let sourceIndex = 0; sourceIndex < scheduledByDay.length; sourceIndex += 1) {
      if (sourceIndex === targetIndex) continue;
      const source = scheduledByDay[sourceIndex];
      if (source.length <= 1) continue;

      for (let itemIndex = source.length - 1; itemIndex >= 0; itemIndex -= 1) {
        const item = source[itemIndex];
        if (Boolean(item.raw?.programacaoSLARisco)) continue;
        if (!canSchedulePreventiveOnDate(item, targetDate)) continue;

        // Preferimos trazer uma OS de um dia posterior (adiantamento seguro).
        // Em empate, escolhemos o dia mais próximo para preservar a rota mensal.
        const directionPenalty = sourceIndex > targetIndex ? 0 : 1000;
        const distance = Math.abs(sourceIndex - targetIndex);
        const slaPenalty = preventiveExecutionDeadline(item) ? 10 : 0;
        const score = directionPenalty + distance + slaPenalty;

        if (score < bestScore) {
          bestScore = score;
          donorIndex = sourceIndex;
          donorItemIndex = itemIndex;
        }
      }
    }

    if (donorIndex < 0 || donorItemIndex < 0) continue;

    const [moved] = scheduledByDay[donorIndex].splice(donorItemIndex, 1);
    const deadline = preventiveExecutionDeadline(moved);
    scheduledByDay[targetIndex].push(
      annotatePreventiveSchedule(moved, targetDate, deadline, false),
    );
  }
}

export function scheduleTeamMonth(options: {
  equipe: Equipe;
  preventivas: TriagedOS[];
  corretivas: TriagedOS[];
  weeks: WeekInfo[];
  from: Date;
  until: Date;
  minutosPorOS: 30 | 60;
  targetMinutes?: number;
  minCorrectivesPerDay?: number;
  /** Reserva capacidade para corretivas que serão anexadas pelo alocador externo. */
  reserveCorrectiveSlots?: boolean;
  /** No fluxo mensal, antecipa uma preventiva quando a rota ultrapassaria seu SLA. */
  respectSla?: boolean;
  /** Mantém cotas semanais, corrige SLA por trocas e sinaliza prazos incompatíveis. */
  balanceWeeks?: boolean;
}): TeamMonthlySchedule {
  const targetMinutes = options.targetMinutes ?? META_MINUTOS_DIA;
  const maxCorrectivesPerDay = Math.max(0, options.minCorrectivesPerDay ?? CORRETIVAS_MINIMAS_DIA);
  const capSlots = Math.max(1, Math.floor(targetMinutes / options.minutosPorOS));
  const buckets: WeekBucket[] = options.weeks.map((week) => ({
    week,
    os: [],
    porDia: [[], [], [], [], []],
  }));
  const loadsByWeek: DailyTeamLoad[][] = options.weeks.map(() => []);
  const businessDays = businessDaysUntil(options.from, options.until);

  const intendedCorrectiveReserve =
    options.reserveCorrectiveSlots || options.corretivas.length > 0
      ? Math.min(maxCorrectivesPerDay, capSlots)
      : 0;
  const preventiveCapacityPerDay = Math.max(0, capSlots - intendedCorrectiveReserve);

  // A fila é determinística e contínua: termina um prédio/andar antes de avançar
  // para o próximo. As cotas apenas dividem essa sequência entre os dias úteis.
  const orderedPreventives = buildPreventiveExecutionQueue(options.preventivas);
  if (
    options.respectSla &&
    orderedPreventives.length > businessDays.length * preventiveCapacityPerDay
  ) {
    const limit = businessDays.length * preventiveCapacityPerDay;
    const byDeadline = [...orderedPreventives].sort(compareDeadlineRoute);
    orderedPreventives.splice(
      0,
      orderedPreventives.length,
      ...sortByLocation(byDeadline.slice(0, limit)),
      ...byDeadline.slice(limit),
    );
  }
  const preventiveQuotas = options.balanceWeeks
    ? weeklyPreventiveQuotas(
        orderedPreventives.length,
        businessDays,
        options.weeks,
        preventiveCapacityPerDay,
      )
    : balancedQuotasForCapacities(
        orderedPreventives.length,
        businessDays.map(() => preventiveCapacityPerDay),
      );

  const scheduledPreventivesByDay = businessDays.map(() => [] as TriagedOS[]);
  let preventiveIndex = 0;

  preventiveQuotas.forEach((quota, dayIndex) => {
    if (quota <= 0) return;
    const date = businessDays[dayIndex];
    const slice = orderedPreventives.slice(preventiveIndex, preventiveIndex + quota);
    preventiveIndex += slice.length;

    scheduledPreventivesByDay[dayIndex] = slice.map((item) =>
      annotatePreventiveSchedule(item, date, preventiveExecutionDeadline(item), false),
    );
  });

  if (options.respectSla) {
    const beforeDeadline = (item: TriagedOS, date: Date) => {
      const deadline = preventiveExecutionDeadline(item);
      return !deadline || isoDate(date) <= isoDate(deadline);
    };
    const violations = scheduledPreventivesByDay
      .flat()
      .filter((item) => {
        const day = scheduledPreventivesByDay.findIndex((rows) => rows.includes(item));
        return !beforeDeadline(item, businessDays[day]);
      })
      .sort(compareDeadlineRoute);
    for (const item of violations) {
      const source = scheduledPreventivesByDay.findIndex((rows) => rows.includes(item));
      const sourceRows = scheduledPreventivesByDay[source];
      for (let target = source - 1; target >= 0; target--) {
        if (!beforeDeadline(item, businessDays[target])) continue;
        const targetRows = scheduledPreventivesByDay[target];
        const canMove =
          !options.balanceWeeks ||
          weekIndexForDate(businessDays[target], options.weeks) ===
            weekIndexForDate(businessDays[source], options.weeks);
        if (canMove && targetRows.length < preventiveCapacityPerDay) {
          sourceRows.splice(sourceRows.indexOf(item), 1);
          targetRows.push(item);
          break;
        }
        const swap =
          targetRows
            .map((other, index) => ({ other, index }))
            .filter(
              ({ other }) =>
                beforeDeadline(other, businessDays[source]) ||
                (options.balanceWeeks && comparePreventiveDeadlines(other, item) > 0),
            )
            .sort((a, b) => comparePreventiveDeadlines(b.other, a.other))[0]?.index ?? -1;
        if (swap >= 0) {
          const [other] = targetRows.splice(swap, 1, item);
          sourceRows.splice(sourceRows.indexOf(item), 1, other);
          break;
        }
      }
    }
    for (const [day, items] of scheduledPreventivesByDay.entries()) {
      scheduledPreventivesByDay[day] = sortByLocation(items).map((item) =>
        annotatePreventiveSchedule(
          item,
          businessDays[day],
          preventiveExecutionDeadline(item),
          !beforeDeadline(item, businessDays[day]),
        ),
      );
    }
  }

  const preventiveCountsByDay = scheduledPreventivesByDay.map((items) => items.length);

  // Corretivas internas respeitam somente a capacidade que restou depois das
  // preventivas. No fluxo normal elas são anexadas externamente e permanecem no
  // fim de cada dia.
  const corretivas = [...options.corretivas];

  const internalCorrectiveCapacities = preventiveCountsByDay.map((used) =>
    options.reserveCorrectiveSlots
      ? 0
      : Math.min(maxCorrectivesPerDay, Math.max(0, capSlots - used)),
  );
  const correctiveQuotas = balancedQuotasForCapacities(
    corretivas.length,
    internalCorrectiveCapacities,
  );
  let correctiveIndex = 0;

  businessDays.forEach((date, dayPosition) => {
    const weekIndex = weekIndexForDate(date, options.weeks);
    if (weekIndex < 0) return;
    const dow = date.getDay() - 1;
    if (dow < 0 || dow > 4) return;

    const dayPreventivas = scheduledPreventivesByDay[dayPosition] ?? [];
    const correctiveCount = correctiveQuotas[dayPosition] ?? 0;
    const dayCorretivas = corretivas.slice(correctiveIndex, correctiveIndex + correctiveCount);
    correctiveIndex += dayCorretivas.length;

    const dayItems = [...dayPreventivas, ...dayCorretivas];
    buckets[weekIndex].porDia[dow].push(...dayItems);
    buckets[weekIndex].os.push(...dayItems);

    const scheduledMinutes = dayItems.length * options.minutosPorOS;
    const availableSlotsAfterPreventives = Math.max(0, capSlots - dayPreventivas.length);
    const correctiveCapacity = Math.min(maxCorrectivesPerDay, availableSlotsAfterPreventives);

    loadsByWeek[weekIndex].push({
      date: new Date(date),
      dateKey: isoDate(date),
      dayIndex: dow,
      preventiveCount: dayPreventivas.length,
      correctiveCount: dayCorretivas.length,
      scheduledMinutes,
      remainingMinutes: Math.max(0, targetMinutes - scheduledMinutes),
      targetMinutes,
      correctiveDeficit: Math.max(0, correctiveCapacity - dayCorretivas.length),
      correctiveCapacity,
    });
  });

  const preventiveDaysWithoutWork = businessDays
    .filter((_, index) => scheduledPreventivesByDay[index].length === 0)
    .map(isoDate);

  return {
    buckets,
    loadsByWeek,
    overflowPreventivas: orderedPreventives.slice(preventiveIndex),
    overflowCorretivas: corretivas.slice(correctiveIndex),
    scheduledPreventivas: preventiveIndex,
    scheduledCorretivas: correctiveIndex,
    slaManagedPreventivas: options.respectSla
      ? scheduledPreventivesByDay.flat().filter((item) => preventiveExecutionDeadline(item)).length
      : 0,
    slaOnTimePreventivas: options.respectSla
      ? scheduledPreventivesByDay
          .flat()
          .filter((item) => preventiveExecutionDeadline(item) && !item.raw?.programacaoSLARisco)
          .length
      : 0,
    slaAtRiskPreventivas: options.respectSla
      ? scheduledPreventivesByDay.flat().filter((item) => item.raw?.programacaoSLARisco)
      : [],
    preventiveDaysCovered: businessDays.length - preventiveDaysWithoutWork.length,
    preventiveDaysWithoutWork,
  };
}

export function formatMinutes(totalMinutes: number): string {
  const minutes = Math.max(0, Math.round(totalMinutes));
  const hoursPart = Math.floor(minutes / 60);
  const minutesPart = minutes % 60;
  return `${String(hoursPart).padStart(2, "0")}:${String(minutesPart).padStart(2, "0")}`;
}
