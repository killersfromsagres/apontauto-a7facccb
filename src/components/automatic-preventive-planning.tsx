import { useEffect, useRef, useState } from "react";
import { Upload, Download, Loader2, X, AlertTriangle, CheckCircle2 } from "lucide-react";
import { PageShell } from "./page-shell";
import { Button } from "./ui/button";
import { supabase } from "@/integrations/supabase/client";
import { downloadBlob } from "@/lib/download";
import {
  AUTOMATIC_TEAMS,
  buildAutomaticPreventivePlan,
  type AutomaticPreventivePlan,
  type AutomaticTeam,
} from "@/lib/preventiva/automatic-plan";
import {
  automaticTeamLabel,
  automaticImportLedgerCsv,
  generateAutomaticMonthlyWorkbook,
} from "@/lib/preventiva/automatic-export";
import {
  AUTOMATIC_IMPORT_BUCKET,
  loadAutomaticImportFiles,
  saveAutomaticImportFiles,
  mergeAutomaticImportFiles,
} from "@/lib/preventiva/automatic-imports";
import { downloadSharedPreventiveImport } from "@/lib/preventiva/shared-imports";
import { MINUTOS_PADRAO_POR_EQUIPE } from "@/lib/preventiva/monthly-scheduler";
import { generateSlaDeadlineReport } from "@/lib/preventiva/sla-report";
import { generateWeeklyProgramacao } from "@/lib/preventiva/weekly-exporter";
import { polishWeeklyProgramacao } from "@/lib/preventiva/weekly-export-polish";
import {
  listHistorico,
  getHistoricoBlob,
  saveHistorico,
  type HistoricoItem,
} from "@/lib/preventiva/history";

const panel = "rounded-xl border border-border bg-card p-4 sm:p-5";
const control =
  "h-10 rounded-lg border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring";
const message = (e: unknown) =>
  e instanceof Error
    ? e.message
    : typeof e === "object" && e && "message" in e
      ? String(e.message)
      : "Não foi possível concluir esta etapa.";
const initialMonth = () => {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0");
};
function asDate(value: string) {
  const [year, month] = value.split("-").map(Number);
  return new Date(year, month - 1, 1);
}

export function AutomaticPreventivePlanning() {
  const [files, setFiles] = useState<File[]>([]),
    [month, setMonth] = useState(initialMonth);
  const [minutes, setMinutes] =
    useState<Partial<Record<AutomaticTeam, 30 | 60>>>(MINUTOS_PADRAO_POR_EQUIPE);
  const [fallback, setFallback] = useState<Partial<Record<number, AutomaticTeam>>>({});
  const [plan, setPlan] = useState<AutomaticPreventivePlan | null>(null),
    [monthly, setMonthly] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [cloud, setCloud] = useState("Carregando arquivos salvos…"),
    [downloadId, setDownloadId] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoricoItem[]>([]);
  const input = useRef<HTMLInputElement>(null),
    revision = useRef(0),
    fileRevision = useRef(0),
    persist = useRef<Promise<unknown>>(Promise.resolve());
  const refreshHistory = () =>
    listHistorico()
      .then(setHistory)
      .catch(() => {});
  useEffect(() => {
    let cancelled = false;
    const version = fileRevision.current;
    void refreshHistory();
    void (async () => {
      try {
        let saved = await loadAutomaticImportFiles(supabase.storage.from(AUTOMATIC_IMPORT_BUCKET));
        if (saved === null) {
          const { data, error } = await (supabase as any)
            .from("programacao_importacoes")
            .select("filename,storage_path,updated_at,file_size")
            .order("slot");
          if (error) throw error;
          saved = await Promise.all(
            (data || []).map((row: any) =>
              downloadSharedPreventiveImport(supabase.storage.from(AUTOMATIC_IMPORT_BUCKET), row),
            ),
          );
        }
        if (cancelled || version !== fileRevision.current) return;
        setFiles(saved);
        setCloud(
          saved.length ? "Arquivos compartilhados carregados." : "Anexe as planilhas para começar.",
        );
      } catch (e) {
        if (!cancelled && version === fileRevision.current)
          setCloud(
            "Não foi possível recuperar os arquivos salvos. Anexe os originais para montar localmente. " +
              message(e),
          );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  function replaceFiles(next: File[]) {
    const version = ++fileRevision.current;
    revision.current++;
    setFiles(next);
    setPlan(null);
    setMonthly(null);
    setBusy(!!next.length);
    setFallback({});
    setCloud("Salvando arquivos compartilhados…");
    persist.current = persist.current
      .catch(() => {})
      .then(async () => {
        if (version !== fileRevision.current) return;
        try {
          const { data, error } = await supabase.auth.getSession();
          if (error) throw error;
          const user = data.session?.user?.id;
          if (!user) throw new Error("Sessão não encontrada para salvar na nuvem.");
          const saved = await saveAutomaticImportFiles(
            supabase.storage.from(AUTOMATIC_IMPORT_BUCKET),
            next,
            user,
            () => version === fileRevision.current,
          );
          if (saved && version === fileRevision.current)
            setCloud("Arquivos salvos e compartilhados com os usuários autorizados.");
        } catch (e) {
          if (version === fileRevision.current)
            setCloud(
              "Arquivos disponíveis neste navegador. O envio à nuvem não foi concluído: " +
                message(e),
            );
        }
      });
  }
  function attach(selected: File[]) {
    const valid = selected.filter((f) => /\.xlsx?$/i.test(f.name)),
      next = mergeAutomaticImportFiles(files, valid);
    if (valid.length) replaceFiles(next);
    setNotice(
      valid.length !== selected.length ? "Foram aceitos apenas arquivos Excel .xlsx e .xls." : "",
    );
  }
  useEffect(() => {
    const job = ++revision.current;
    setPlan(null);
    setMonthly(null);
    setError("");
    if (!files.length) {
      setBusy(false);
      return;
    }
    setBusy(true);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const result = await buildAutomaticPreventivePlan({
            files,
            month: asDate(month),
            minutes,
            fallbackTeams: fallback,
          });
          if (job !== revision.current) return;
          setPlan(result);
          const blob = await generateAutomaticMonthlyWorkbook(result);
          if (job === revision.current) setMonthly(blob);
        } catch (e) {
          if (job === revision.current) setError(message(e));
        } finally {
          if (job === revision.current) setBusy(false);
        }
      })();
    }, 180);
    return () => {
      clearTimeout(timer);
      if (revision.current === job) revision.current++;
    };
  }, [files, month, minutes, fallback]);
  async function download(id: string, action: () => Promise<void>) {
    if (downloadId) return;
    setDownloadId(id);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(message(e));
    } finally {
      setDownloadId(null);
    }
  }
  async function weekly(index: number) {
    if (!plan) return;
    const job = revision.current,
      week = plan.weeks[index];
    const raw = await generateWeeklyProgramacao({
      titulo: "Manutenção Demarchi",
      week,
      bucketsPorEquipe: new Map(
        AUTOMATIC_TEAMS.map((t) => [t, plan.schedules.get(t)!.buckets[index]]),
      ),
      cargasPorEquipe: new Map(
        AUTOMATIC_TEAMS.map((t) => [t, plan.schedules.get(t)!.loadsByWeek[index]]),
      ),
      minutosPorEquipe: plan.minutes,
      ativoIndex: plan.ativoIndex,
      slaSeparationOnly: true,
      overflowPreventivas:
        index === plan.weeks.length - 1
          ? [...plan.schedules.values()].flatMap((s) => s.overflowPreventivas)
          : [],
    });
    const blob = await polishWeeklyProgramacao(raw);
    if (job !== revision.current)
      throw new Error("Os arquivos foram alterados. Aguarde a nova programação.");
    const filename = "PREVENTIVAS " + month + " SEMANA " + week.isoWeek + ".xlsx";
    downloadBlob(blob, filename);
    const count = AUTOMATIC_TEAMS.reduce(
      (sum, t) => sum + plan.schedules.get(t)!.buckets[index].os.length,
      0,
    );
    try {
      await saveHistorico({
        id: "AUTO-" + crypto.randomUUID(),
        filename,
        week: week.isoWeek,
        slot: "AUTO_PREVENTIVAS",
        slotLabel: "Preventivas · seis equipes",
        totalOS: count,
        titulo: "Manutenção Demarchi",
        createdAt: Date.now(),
        blob,
        periodStart: week.monday.toLocaleDateString("sv-SE"),
        periodEnd: week.friday.toLocaleDateString("sv-SE"),
        preventiveCount: count,
        correctiveCount: 0,
      });
      await refreshHistory();
    } catch {
      setNotice(
        "O arquivo foi baixado. Não foi possível salvar esta versão no histórico compartilhado.",
      );
    }
  }
  const active = plan
    ? AUTOMATIC_TEAMS.filter(
        (t) =>
          plan.partition.priority.some((r) => r.equipe === t) ||
          plan.schedules.get(t)!.scheduledPreventivas ||
          plan.schedules.get(t)!.overflowPreventivas.length,
      )
    : [];
  return (
    <PageShell
      title="Programação de preventivas"
      description="Anexe as planilhas. O sistema identifica as equipes, separa o SLA e monta o mês automaticamente."
    >
      <div className="space-y-5">
        <section className={panel}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold">1. Planilhas de origem</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Civil, Hidráulica, Refrigeração 1, 2 e 3 e Elétrica. Anexe vários arquivos de uma
                vez.
              </p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              Mês
              <input
                type="month"
                aria-label="Mês da programação"
                className={control}
                value={month}
                onChange={(e) => {
                  if (e.target.value) {
                    revision.current++;
                    setBusy(!!files.length);
                    setMonth(e.target.value);
                  }
                }}
              />
            </label>
          </div>
          <button
            type="button"
            onClick={() => input.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              attach(Array.from(e.dataTransfer.files));
            }}
            className="mt-4 flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed border-border bg-muted/20 px-5 py-7 text-center transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Upload className="h-5 w-5" />
            <span className="font-medium">Anexar planilhas de preventivas</span>
            <span className="text-sm text-muted-foreground">
              Clique ou arraste arquivos Excel. O cálculo é automático.
            </span>
          </button>
          <input
            ref={input}
            type="file"
            accept=".xlsx,.xls"
            multiple
            className="hidden"
            aria-label="Anexar planilhas Excel"
            onChange={(e) => {
              attach(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
          <p className="mt-2 text-xs text-muted-foreground" role="status">
            {cloud}
          </p>
          <div className="mt-3 divide-y divide-border">
            {files.map((file, index) => {
              const source = plan?.sources[index],
                review = plan?.lines.some(
                  (l) => l.fileIndex === index && l.destination === "revisar" && l.canAssignTeam,
                );
              return (
                <div
                  key={file.name + "-" + index}
                  className="flex items-start justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-medium">{file.name}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {source
                        ? source.rows +
                          " linhas · " +
                          (source.teams.map(automaticTeamLabel).join(", ") ||
                            "Equipe não identificada")
                        : Math.ceil(file.size / 1024) + " KB · aguardando leitura"}
                    </p>
                    {source?.error && (
                      <p className="mt-1 text-sm text-destructive">{source.error}</p>
                    )}
                    {source?.warnings.map((w, i) => (
                      <p key={i} className="mt-1 text-xs text-amber-700 dark:text-amber-300">
                        {w}
                      </p>
                    ))}
                    {review && (
                      <label className="mt-2 block text-xs">
                        Equipe para as linhas ainda não identificadas
                        <select
                          className={control + " mt-1 block max-w-full"}
                          value={fallback[index] || ""}
                          onChange={(e) => {
                            revision.current++;
                            setBusy(true);
                            setFallback((old) => ({
                              ...old,
                              [index]: e.target.value as AutomaticTeam,
                            }));
                          }}
                        >
                          <option value="">Manter em revisão</option>
                          {AUTOMATIC_TEAMS.map((t) => (
                            <option key={t} value={t}>
                              {automaticTeamLabel(t)}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={"Remover " + file.name}
                    onClick={() => replaceFiles(files.filter((_, i) => i !== index))}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              );
            })}
          </div>
          <details className="mt-3 border-t border-border pt-3">
            <summary className="cursor-pointer text-sm">Tempos por OS e capacidade</summary>
            <p className="mt-2 text-xs text-muted-foreground">
              09:00 por dia útil e equipe. O excedente fica em Pendentes; nenhuma OS é descartada
              para caber no calendário.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {AUTOMATIC_TEAMS.map((t) => (
                <label key={t} className="text-xs">
                  {automaticTeamLabel(t)}
                  <select
                    className={control + " mt-1 w-full"}
                    value={minutes[t]}
                    onChange={(e) => {
                      revision.current++;
                      setBusy(true);
                      setMinutes((old) => ({ ...old, [t]: Number(e.target.value) as 30 | 60 }));
                    }}
                  >
                    <option value={30}>30 minutos</option>
                    <option value={60}>60 minutos</option>
                  </select>
                </label>
              ))}
            </div>
          </details>
        </section>
        {busy && (
          <div className={panel + " flex items-center gap-3"} role="status">
            <Loader2 className="h-5 w-5 animate-spin" />
            <span>Lendo as OS e preparando os arquivos…</span>
          </div>
        )}
        {error && (
          <div
            role="alert"
            className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm"
          >
            {error}
          </div>
        )}
        {notice && (
          <p role="status" className="text-sm text-muted-foreground">
            {notice}
          </p>
        )}
        {plan && (
          <>
            <section className={panel}>
              <div className="flex items-start gap-3">
                {plan.complete ? (
                  <CheckCircle2 className="mt-0.5 h-5 w-5 text-emerald-600" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-5 w-5 text-amber-600" />
                )}
                <div>
                  <h3 className="font-semibold">2. Conferência das OS</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {active.length} equipes com OS identificadas.{" "}
                    {plan.complete
                      ? "Todas as linhas recebidas foram contabilizadas."
                      : "Há itens para revisão. Eles estão preservados nos arquivos de conferência."}
                  </p>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
                {[
                  ["Lidas", plan.totals.input],
                  ["Programadas", plan.totals.scheduled],
                  ["SLA até dia 15", plan.totals.priority],
                  ["Capacidade", plan.totals.pending],
                  ["Revisar", plan.totals.review],
                  ["Repetidas", plan.totals.duplicates],
                  ["Encerradas / corretivas", plan.totals.excluded],
                ].map(([label, value]) => (
                  <div key={label} className="rounded-lg bg-muted/30 p-3">
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
                  </div>
                ))}
              </div>
              {plan.totals.duplicates > 0 && (
                <p className="mt-3 text-sm text-amber-700 dark:text-amber-300">
                  {plan.totals.duplicates} cópias da mesma OS foram identificadas. Cada OS aparece
                  uma única vez nas saídas; o CSV informa quais linhas eram cópias.
                </p>
              )}
              {AUTOMATIC_TEAMS.some((t) => !active.includes(t)) && (
                <p className="mt-3 text-sm text-muted-foreground">
                  Sem OS identificadas nos dados recebidos:{" "}
                  {AUTOMATIC_TEAMS.filter((t) => !active.includes(t))
                    .map(automaticTeamLabel)
                    .join(", ")}
                  .
                </p>
              )}
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="py-2 pr-4">Equipe</th>
                      <th className="px-2">Até dia 15*</th>
                      {plan.weeks.map((w) => (
                        <th key={w.monday.toISOString()} className="whitespace-nowrap px-2">
                          S{w.isoWeek}
                        </th>
                      ))}
                      <th className="px-2">Pendentes</th>
                      <th className="px-2">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {AUTOMATIC_TEAMS.map((t) => {
                      const s = plan.schedules.get(t)!,
                        priority = plan.partition.priority.filter((r) => r.equipe === t).length;
                      return (
                        <tr key={t} className="border-b border-border/50">
                          <td className="whitespace-nowrap py-3 pr-4 font-medium">
                            {automaticTeamLabel(t)}
                          </td>
                          <td className="px-2 tabular-nums">{priority}</td>
                          {s.buckets.map((b, i) => (
                            <td key={i} className="px-2 tabular-nums">
                              {b.os.length}
                            </td>
                          ))}
                          <td className="px-2 tabular-nums">{s.overflowPreventivas.length}</td>
                          <td className="px-2 font-medium tabular-nums">
                            {priority + s.scheduledPreventivas + s.overflowPreventivas.length}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs leading-5 text-muted-foreground">
                * O arquivo de SLA até dia 15 inclui vencidas de meses anteriores e fica separado da
                programação. Datas originais preservadas. Com menos OS do que semanas, o sistema
                informa a falta de volume e não cria cópias.
              </p>
              {plan.totals.review > 0 && (
                <details open className="mt-4">
                  <summary className="cursor-pointer text-sm font-medium">
                    Linhas que precisam de revisão
                  </summary>
                  <div className="mt-2 max-h-64 overflow-auto">
                    {plan.lines
                      .filter((l) => l.destination === "revisar")
                      .map((l) => (
                        <p key={l.key} className="border-b py-2 text-xs">
                          {l.file} · {l.sheet} · linha {l.row} · OS {l.os || "ausente"}: {l.reason}
                        </p>
                      ))}
                  </div>
                </details>
              )}
            </section>
            <section className={panel}>
              <h3 className="font-semibold">3. Arquivos da programação</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                O Excel mensal tem uma aba por equipe. As semanas têm abas de impressão por equipe.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button
                  disabled={!monthly || busy || !!downloadId}
                  onClick={() => {
                    if (monthly)
                      downloadBlob(monthly, "PROGRAMACAO PREVENTIVAS " + month + ".xlsx");
                  }}
                >
                  <Download className="mr-2 h-4 w-4" />
                  Baixar programação mensal
                </Button>
                <Button
                  variant="outline"
                  disabled={busy || !!downloadId}
                  onClick={() =>
                    void download("sla", async () => {
                      const job = revision.current;
                      const r = await generateSlaDeadlineReport(plan.items, plan.from);
                      if (job === revision.current) downloadBlob(r.blob, r.filename);
                    })
                  }
                >
                  SLA até dia 15 ({plan.totals.priority})
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() =>
                    downloadBlob(
                      automaticImportLedgerCsv(plan),
                      "CONFERENCIA IMPORTACAO " + month + ".csv",
                    )
                  }
                >
                  Conferência de todas as linhas
                </Button>
              </div>
              <div className="mt-4 divide-y divide-border">
                {plan.weeks.map((w, i) => {
                  const total = AUTOMATIC_TEAMS.reduce(
                    (sum, t) => sum + plan.schedules.get(t)!.buckets[i].os.length,
                    0,
                  );
                  return (
                    <div
                      key={w.isoWeek}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div>
                        <p className="text-sm font-medium">
                          Semana {w.isoWeek} · {w.monday.toLocaleDateString("pt-BR")} a{" "}
                          {w.friday.toLocaleDateString("pt-BR")}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {total} preventivas ·{" "}
                          {total
                            ? "abas de impressão por equipe"
                            : "sem OS programadas nesta semana"}
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        disabled={busy || !!downloadId || !total}
                        onClick={() => void download("week-" + i, () => weekly(i))}
                      >
                        {downloadId === "week-" + i && (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        )}
                        Baixar semana
                      </Button>
                    </div>
                  );
                })}
              </div>
            </section>
          </>
        )}
        {history.length > 0 && (
          <details className={panel}>
            <summary className="cursor-pointer text-sm font-medium">
              Histórico de arquivos ({history.length})
            </summary>
            <div className="mt-3 max-h-80 overflow-auto divide-y">
              {history.map((item) => (
                <div key={item.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="text-sm">{item.filename}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!downloadId}
                    onClick={() =>
                      void download(item.id, async () =>
                        downloadBlob(await getHistoricoBlob(item), item.filename),
                      )
                    }
                  >
                    Baixar
                  </Button>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </PageShell>
  );
}
