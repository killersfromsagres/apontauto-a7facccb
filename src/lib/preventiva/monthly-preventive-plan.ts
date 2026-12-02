import { readPreventivaFiles } from "./reader";
import { triage, EQUIPES_ORDEM, type Equipe } from "./triage";
import { partitionPreventives, assertNoPreventiveTeamConflicts } from "./sla-partition";
import { workingWeeksBetween } from "./capacity";
import { scheduleTeamMonth, MINUTOS_PADRAO_POR_EQUIPE } from "./monthly-scheduler";

/** Regra única da tela: SLA 01–15 separado; todas as demais OS nas semanas da equipe. */
export async function prepareMonthlyPreventivePlan(options: {
  files: File[];
  startDate: Date;
  minutes?: Partial<Record<Equipe, 30 | 60>>;
}) {
  const from = options.startDate;
  const until = new Date(from.getFullYear(), from.getMonth() + 1, 0);
  const weeks = workingWeeksBetween(from, until);
  if (!weeks.length) throw new Error("O período selecionado não contém dias úteis para programar.");
  const read = await readPreventivaFiles(options.files);
  const items = triage(read.rows);
  const recognized = new Set(items.map((item) => item.raw));
  const unsupported = read.rows.filter((item) => !recognized.has(item.raw));
  const partition = partitionPreventives(items, from);
  assertNoPreventiveTeamConflicts(partition);
  const schedules = new Map<Equipe, ReturnType<typeof scheduleTeamMonth>>();
  for (const equipe of EQUIPES_ORDEM.filter((team) => team !== "CORRETIVA")) {
    schedules.set(
      equipe,
      scheduleTeamMonth({
        equipe,
        preventivas: partition.regular.filter((item) => item.equipe === equipe),
        corretivas: [],
        weeks,
        from,
        until,
        minutosPorOS: options.minutes?.[equipe] ?? MINUTOS_PADRAO_POR_EQUIPE[equipe],
        reserveCorrectiveSlots: true,
        balanceWeeks: true,
        respectSla: false,
      }),
    );
  }
  const accounted = [...schedules.values()]
    .flatMap((schedule) => [
      ...schedule.buckets.flatMap((bucket) => bucket.os),
      ...schedule.overflowPreventivas,
    ])
    .map((item) => item.os);
  const accountedSet = new Set(accounted);
  if (
    accounted.length !== partition.regular.length ||
    accountedSet.size !== accounted.length ||
    partition.regular.some((item) => !accountedSet.has(item.os)) ||
    partition.priority.some((item) => accountedSet.has(item.os))
  )
    throw new Error(
      "Falha na conferência das preventivas: uma OS seria perdida ou duplicada. Nenhuma programação foi confirmada.",
    );
  return { read, items, unsupported, partition, schedules, weeks, until };
}
