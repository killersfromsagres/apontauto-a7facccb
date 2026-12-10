import { lazy, memo, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { currentRating, loadRatings, useOpsRole } from "./operations-api";
import { portalLoginIdentity, isClientPortalIdentity } from "./portal-login";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  XCircle,
  LogOut,
  MapPin,
  ClipboardPlus,
  Send,
  Eye,
  EyeOff,
  UserRound,
  Wrench,
  CalendarDays,
  Layers3,
  LockKeyhole,
  Loader2,
  ShieldCheck,
  Pencil,
  Building2,
  Droplets,
  Zap,
  FileText,
  MessageSquare,
  AlertCircle,
  Search,
  ChevronRight,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PulsarPulseLogo } from "@/components/pulsar-pulse-logo";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { displayClientId, isClientId } from "../../../supabase/functions/_shared/demarchi-login";
import { createTicket } from "./api";
import {
  PRIORITIES,
  TEAMS,
  teamLabel,
  type Team,
  compareTickets,
  groupClientTickets,
  locationIndex,
  type ClientTicketGroup,
  locationText,
  protocol,
  type Priority,
  type DemTicket,
} from "./domain";
import { useDemarchi } from "./use-demarchi";
import { AssetPicker, dateLabel, Field, PriorityBadge, StatusBadge } from "./components/shared";
import { ClientPasswordGate } from "./components/client-password-gate";
import { InactiveAccessNotice } from "./components/inactive-access-notice";
import { ClientCallWaves } from "./components/client-call-waves";
import { ClientFilterWaves } from "./components/client-filter-waves";
import { AdminAccessLoading } from "./components/admin-access-loading";
import "./demarchi.css";
import "./demarchi-premium.css";
import "./client-experience.css";

const TicketDetail = lazy(() => import("./components/ticket-detail").then(m => ({ default: m.TicketDetail })));
const ClientAssetPicker = memo(AssetPicker);
const OperationsWorkspace = lazy(() => import("./operations-portal").then(m => ({default:m.OperationsWorkspace})));

/** Keep the operation label and its pin centered on the same axis as the original logo. */
const ClientBrand = memo(function ClientBrand({ login = false }: { login?: boolean }) {
  return (
    <div className={`dem-client-brand-lockup ${login ? "dem-access-brand" : "dem-facilities-brand-name"}`}>
      <PulsarPulseLogo className={login ? "dem-access-logo" : "dem-facilities-wordmark"} />
      <small className="dem-operation-location">
        <MapPin size={13} strokeWidth={1.8} aria-hidden="true" />
        <span>Sherwin-Williams - Demarchi</span>
      </small>
    </div>
  );
});

export function ClientPortal() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const qc = useQueryClient();
  const [inactiveLogin, setInactiveLogin] = useState(false);
  // Pause decorative CSS animation clocks when this document is not visible.
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => root.classList.toggle("dem-client-page-hidden", document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      root.classList.remove("dem-client-page-hidden");
    };
  }, []);
  const [loginId, setLoginId] = useState(""),
    [password, setPassword] = useState(""),
    [logging, setLogging] = useState(false),
    [adminAttempt, setAdminAttempt] = useState(false),
    [showPassword, setShowPassword] = useState(false),
    [loginError, setLoginError] = useState("");
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  async function login(e: React.FormEvent) {
    e.preventDefault();
    if (logging) return;
    setLoginError("");
    setInactiveLogin(false);
    setLogging(true);
    try {
      const email = portalLoginIdentity(loginId);
      // Show the dedicated animation only after explicit submission, not on typing.
      setAdminAttempt(email === "admin@apontauto.local");
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (data.session) setSession(data.session);
      setPassword("");
    } catch (e: any) {
      // Only an explicit Auth ban gets the inactive-access presentation.
      // Invalid credentials and connectivity errors keep the existing login messages.
      if (/banned|user_banned/i.test(`${e.message} ${e.code || ""}`)) {
        setPassword("");
        setShowPassword(false);
        setInactiveLogin(true);
        return;
      }
      const message = /invalid login/i.test(e.message)
          ? "ID ou senha inválidos. Confira os dados e tente novamente."
          : /Informe um ID/.test(e.message)
            ? e.message
            : "Não foi possível entrar. Confira sua conexão e tente novamente.";
      setLoginError(message);
    } finally {
      setAdminAttempt(false);
      setLogging(false);
    }
  }
  const portalEmail = session?.user.email || "";
  const managementSession = !!session && !isClientPortalIdentity(portalEmail, session.user.app_metadata);
  const managementRole = useOpsRole(managementSession ? session?.user.id : null);
  const authorizedRole = managementRole.data === "owner" || managementRole.data === "manager" ? managementRole.data : null;
  async function logout() {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      qc.removeQueries({ queryKey: ["demarchi"] });
      setLoginId("");
      setPassword("");
      setShowPassword(false);
      setLoginError("");
    } catch {
      toast.error("Não foi possível sair. Tente novamente.");
    }
  }
  async function returnToLogin() {
    const identity = session?.user.email?.split("@")[0] || "";
    const { error } = await supabase.auth.signOut({ scope: "global" });
    if (error) throw error;
    qc.removeQueries({ queryKey: ["demarchi"] });
    setLoginId(isClientId(identity) ? displayClientId(identity) : loginId);
    setPassword("");
    setShowPassword(false);
    setLoginError("");
  }
  if (!session && adminAttempt && logging) return <AdminAccessLoading stage="credentials" />;
  if (session === undefined)
    return (
      <main className="dem-app dem-client dem-client-auth">
        <div className="dem-loading" role="status">
          Carregando seu acesso…
        </div>
      </main>
    );
  if (session && managementSession) {
    // The URL remains /cliente. Load management UI only after a fresh server-side role check.
    if (managementRole.isFetchedAfterMount && !managementRole.isError && authorizedRole) {
      return <Suspense fallback={<AdminAccessLoading stage="workspace" role={authorizedRole} />}>
        <OperationsWorkspace key={session.user.id} uid={session.user.id} role={authorizedRole} logout={logout} />
      </Suspense>;
    }
    if (!managementRole.isError && (!managementRole.isFetchedAfterMount || managementRole.isPending)) return <AdminAccessLoading stage="permissions" />;
    return <main className="dem-app dem-client dem-client-auth"><section className="dem-access-shell"><div className="dem-access-card">
      <ClientBrand login />
      {managementRole.isError ? <><h1>Não foi possível verificar o acesso</h1><p role="alert">Tente novamente para consultar suas permissões.</p><button type="button" className="dem-access-submit" onClick={() => void managementRole.refetch()}>Tentar novamente</button><button type="button" className="dem-back" onClick={() => void logout()}>Voltar ao login</button></> :
        <><h1>Acesso não autorizado</h1><p>Esta conta não possui autorização para este ambiente.</p><button type="button" className="dem-access-submit" onClick={() => void logout()}>Voltar ao login</button></>}
    </div></section></main>;
  }
  if (!session && inactiveLogin) return (
    <main className="dem-app dem-client dem-client-signed-in dem-client-inactive-view">
      <header className="dem-client-header">
        <div className="dem-brand">
          <ClientBrand />
        </div>
      </header>
      <InactiveAccessNotice onReturn={() => {
        setInactiveLogin(false);
        setLoginError("");
        setPassword("");
      }} />
    </main>
  );
  return (
    <main className={`dem-app dem-client${!session ? " dem-client-auth" : " dem-client-signed-in"}`}>
      {session ? (
        <ClientPasswordGate key={session.user.id} onRelogin={returnToLogin}>
          <AuthenticatedClientPortal session={session} onLogout={logout} />
        </ClientPasswordGate>
      ) : (
        <section className="dem-access-shell" aria-labelledby="dem-access-title">
          <div className="dem-access-card">
            <header className="dem-access-heading">
              <ClientBrand login />
              <h1 id="dem-access-title">Bem-vindo de volta.</h1>
              <p className="dem-access-subtitle">
                <strong>Central de Serviços e Manutenção</strong>
                <span>Acesse a central de manutenção com seu ID ou login autorizado.</span>
              </p>
            </header>
            <form className="dem-access-form" onSubmit={login}>
              <label className="dem-access-field" htmlFor="dem-client-id">
                <span className="dem-client-field-label">ID de acesso ou login</span>
                <div className="dem-access-input">
                  <UserRound size={22} aria-hidden="true" />
                  <i className="dem-input-divider" aria-hidden="true" />
                  <input
                    id="dem-client-id"
                    name="username"
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    maxLength={254}
                    value={loginId}
                    onChange={(e) => {
                      setLoginId(e.target.value);
                      setLoginError("");
                    }}
                    placeholder="Ex.: Sherwin0123"
                    aria-invalid={!!loginError}
                    aria-describedby={loginError ? "dem-login-error" : undefined}
                  />
                </div>
              </label>
              <label className="dem-access-field" htmlFor="dem-client-password">
                <span className="dem-client-field-label">Senha</span>
                <div className="dem-access-input">
                  <LockKeyhole size={22} aria-hidden="true" />
                  <i className="dem-input-divider" aria-hidden="true" />
                  <input
                    id="dem-client-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setLoginError("");
                    }}
                    placeholder="Digite sua senha"
                    aria-invalid={!!loginError}
                  />
                  <button
                    type="button"
                    className="dem-access-reveal"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
              {loginError && (
                <p className="dem-access-error" id="dem-login-error" role="alert">
                  {loginError}
                </p>
              )}
              <button type="submit" className="dem-access-submit" disabled={logging}>
                {logging ? (
                  <>
                    <Loader2 size={18} className="dem-access-spinner" aria-hidden />
                    Entrando…
                  </>
                ) : (
                  <>
                    Entrar
                    <ArrowRight size={18} aria-hidden />
                  </>
                )}
              </button>
            </form>
            <div className="dem-access-legal">
              <a href="/privacidade">Política de Privacidade</a>
              <a href="/termos">Termos de Uso</a>
            </div>
          </div>
        </section>
      )}
    </main>
  );
}

function AuthenticatedClientPortal({ session, onLogout }: { session: Session; onLogout: () => Promise<void> }) {
  const data = useDemarchi();
  const [leaving, setLeaving] = useState(false);
  // Use only the record that belongs to the current authenticated account.
  const me = data.me.data?.user_id === session.user.id ? data.me.data : null;
  const meta = session.user.user_metadata;
  const metadataName = typeof meta?.full_name === "string" ? meta.full_name.trim() : typeof meta?.name === "string" ? meta.name.trim() : "";
  const name = me?.name?.trim() || metadataName || (data.me.isPending ? "Carregando perfil…" : "Conta autenticada");
  const email = session.user.email || "";
  const localId = email.toLowerCase().endsWith("@cliente.demarchi.local") ? email.split("@")[0] : "";
  const login = me?.login_id ? displayClientId(me.login_id) : isClientId(localId) ? displayClientId(localId) : me?.kind === "tecnico" ? email : "ID não disponível";
  async function leave() {
    if (leaving) return;
    setLeaving(true);
    try { await onLogout(); } finally { setLeaving(false); }
  }
  return (
    <>
      <header className="dem-client-header">
        <div className="dem-brand">
          <ClientBrand />
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="dem-profile-trigger" aria-label="Menu do usuário" title="Menu do usuário">
              <UserRound size={31} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={12} className="dem-profile-menu">
            <div className="dem-profile-menu-identity">
              <strong>{name}</strong><small>{login}</small>
            </div>
            <DropdownMenuItem disabled={leaving} onSelect={() => void leave()} className="dem-profile-menu-item">
              <LogOut size={17} aria-hidden="true" /> {leaving ? "Saindo…" : "Sair da conta"}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <ClientWorkspace data={data} onLeave={leave} leaving={leaving} />
    </>
  );
}

const CLIENT_TICKET_PAGE_SIZE = 9;
const TEAM_ICONS = { civil: Building2, hidraulica: Droplets, eletrica: Zap };
const CLIENT_TICKET_SECTIONS = [
  { key: "open", label: "Em aberto", Icon: Clock3, empty: "Nenhum chamado em aberto.", detail: "Novos chamados e atendimentos em andamento aparecem aqui." },
  { key: "completed", label: "Concluídos", Icon: CheckCircle2, empty: "Nenhum chamado concluído.", detail: "Os serviços finalizados ficam disponíveis para consulta." },
  { key: "canceled", label: "Cancelados", Icon: XCircle, empty: "Nenhum chamado cancelado.", detail: "Chamados cancelados ficam separados do atendimento ativo." },
] as const;

const ClientTicketCard = memo(function ClientTicketCard({ t, location, category, rating, onSelect }: { t: DemTicket; location: string; category: ClientTicketGroup; rating?: number; onSelect: (id: string) => void }) {
  return (
    <button type="button" className="dem-client-ticket" data-status={t.status} onClick={() => onSelect(t.id)}>
                  <div>
                    <small className="dem-client-os"><span>OS</span><strong>{protocol(t.number)}</strong></small>
                    <StatusBadge ticket={t} />
                  </div>
                  <h3>{t.title}</h3>
                  <p>
                    <MapPin size={15} />
                    {location || "Local não identificado"}
                  </p>
                  <div className="dem-ticket-meta">
                    <PriorityBadge value={t.priority} />
                    <span>{teamLabel(t.team)}</span>
                  </div>
                  {t.status==="concluido"&&<span className="dem-client-rating-hint">{rating ? "Validado · "+rating+"/5" : "Abra para avaliar o atendimento"}</span>}
                  <footer>
                    <CalendarDays size={19} aria-hidden="true" />
                    <span className="dem-ticket-deadline">{category === "open" ? "Prazo:" : "Prazo original:"} {dateLabel(t.deadline)}</span>
                    <span className="dem-ticket-arrow"><ArrowRight size={19} aria-hidden="true" /></span>
                  </footer>
                </button>
  );
});

function ClientWorkspace({ data, onLeave, leaving }: { data: ReturnType<typeof useDemarchi>; onLeave: () => Promise<void>; leaving: boolean }) {
  const [category, setCategory] = useState<ClientTicketGroup>("open");
  const [visibleCount, setVisibleCount] = useState(CLIENT_TICKET_PAGE_SIZE);
  const [ticketSearch, setTicketSearch] = useState("");
  const deferredSearch = useDeferredValue(ticketSearch);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const submitting = useRef(false);
  const [view, setView] = useState<"list" | "new">("list"),
    [step, setStep] = useState(1),
    [asset, setAsset] = useState(""),
    [title, setTitle] = useState(""),
    [description, setDescription] = useState(""),
    [reference, setReference] = useState(""),
    [priority, setPriority] = useState<Priority>("baixa"),
    [team, setTeam] = useState<Team | "">(""),
    [requestId, setRequestId] = useState(""),
    [busy, setBusy] = useState(false),
    [selected, setSelected] = useState<string | null>(null),
    [success, setSuccess] = useState<DemTicket | null>(null);
  const closeTicket = useCallback(() => setSelected(null), []);
  const assets = data.assets.data || [],
    me = data.me.data;
  const tickets = useMemo(() => (data.tickets.data || []).slice().sort(compareTickets), [data.tickets.data]);
  const locations = useMemo(() => locationIndex(data.assets.data || []), [data.assets.data]);
  const groups = useMemo(() => groupClientTickets(tickets), [tickets]);
  const active = groups.open;
  const ratingData = useQuery({queryKey:["demarchi","ops","ratings","client-list",me?.user_id],queryFn:()=>loadRatings(),enabled:!!me?.active&&view==="list"&&category==="completed",retry:false,refetchInterval:30000});
  const currentSection = CLIENT_TICKET_SECTIONS.find((item) => item.key === category)!;
  const searchIndex = useMemo(() => new Map(tickets.map(t => [t.id, [protocol(t.number), "OS " + protocol(t.number), t.title, locations.get(t.asset_id), teamLabel(t.team)].join(" ").toLocaleLowerCase("pt-BR")])), [tickets, locations]);
  const query = deferredSearch.trim().toLocaleLowerCase("pt-BR");
  const currentTickets = useMemo(() => query ? groups[category].filter(t => searchIndex.get(t.id)?.includes(query)) : groups[category], [groups, category, query, searchIndex]);
  const selectedTicket = useMemo(() => selected ? tickets.find(t => t.id === selected) : undefined, [selected, tickets]);
  useEffect(() => {
    if (view === "new") stepHeading.current?.focus({ preventScroll: true });
  }, [view, step]);
  function changeCategory(next: ClientTicketGroup) {
    setCategory(next);
    setVisibleCount(CLIENT_TICKET_PAGE_SIZE);
  }
  function openNew() {
    setSuccess(null);
    setView("new");
    setStep(1);
    setAsset("");
    setTitle("");
    setDescription("");
    setReference("");
    setPriority("baixa");
    setTeam("");
    setRequestId(crypto.randomUUID());
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || submitting.current) return;
    if (!asset || !assets.some((a) => a.id === asset && a.enabled)) { toast.error("Selecione uma localização válida."); setStep(1); return; }
    if (step >= 2 && (!team || title.trim().length < 3 || description.trim().length < 10)) { toast.error("Informe a equipe, o problema e uma descrição completa."); setStep(2); return; }
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    if (!team) return;
    submitting.current = true;
    setBusy(true);
    try {
      const created = await createTicket({
        title: title.trim(),
        description: description.trim(),
        asset_id: asset,
        priority,
        team,
        id: requestId,
        location_detail: reference.trim(),
      });
      setSuccess(created);
      changeCategory("open");
      setTicketSearch("");
      setView("list");
      await data.refresh();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  if (data.assets.isPending || data.me.isPending || data.tickets.isPending)
    return (
      <div className="dem-loading" role="status">
        <Loader2 size={22} className="dem-access-spinner" aria-hidden="true" /> Preparando seus chamados…
      </div>
    );
  if (data.error)
    return (
      <div className="dem-client-container">
        <div className="dem-error" role="alert">
          <h2>Não foi possível carregar o portal</h2>
          <p>{data.error.message}</p>
          <button className="dem-btn" onClick={() => void data.refresh()}>
            Tentar novamente
          </button>
        </div>
      </div>
    );
  if (!me)
    return (
      <div className="dem-client-container">
        <div className="dem-empty">
          <ShieldCheck size={32} />
          <h2>Seu acesso ao portal ainda não foi cadastrado.</h2>
          <p>Peça ao administrador para cadastrar seu ID de acesso.</p>
          <a className="dem-btn" href="/central-chamados">
            Sou administrador
          </a>
        </div>
      </div>
    );
  if (!me.active || me.removed_at)
    return <InactiveAccessNotice onReturn={() => void onLeave()} busy={leaving} />;
  return (
    <div className={`dem-client-container dem-client-workspace ${view === "new" ? "dem-client-composing" : ""}`}>
      {view === "list" && <div className="dem-client-intro">
        <div>
          <span className="dem-eyebrow">CENTRAL DE SERVIÇOS</span>
          <h1>Olá, {me.name.split(" ")[0]}.</h1>
          <p>
            {me.kind === "tecnico"
              ? "Acompanhe as atividades atribuídas a você e suas solicitações."
              : "Solicite manutenções e acompanhe seus chamados."}
          </p>
        </div>
        <span className={`dem-live ${data.connection === "SUBSCRIBED" ? "" : "dem-live-off"}`}>
          <i />
          {data.connection === "SUBSCRIBED" ? "Acompanhamento ao vivo" : "Reconectando…"}
        </span>
      </div>}
      {success && view === "list" && (
        <section className="dem-success" role="status">
          <CheckCircle2 size={30} />
          <div>
            <h2>Solicitação registrada com sucesso</h2>
            <p>
              <strong>OS {protocol(success.number)}</strong> · Prazo até{" "}
              {dateLabel(success.deadline, true)}
            </p>
            <p>Acompanhe o andamento e envie informações adicionais nos detalhes da OS.</p>
          </div>
          <button
            type="button"
            className="dem-btn dem-btn-secondary"
            onClick={() => setSelected(success.id)}
          >
            Ver chamado
          </button>
        </section>
      )}
      {view === "list" ? (
        <>
          <div className="dem-client-actions">
            <button type="button" className="dem-new-call" onClick={openNew}>
              <ClientCallWaves />
              <span className="dem-new-call-icon">
                <ClipboardPlus size={28} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <div>
                <strong>Abrir um chamado</strong>
                <small>Informe o local e o problema em poucos passos.</small>
              </div>
              <span className="dem-new-call-arrow"><ArrowRight size={24} aria-hidden="true" /></span>
            </button>
            <div className="dem-client-count">
              <span className="dem-count-icon"><Wrench size={26} aria-hidden="true" /></span>
              <strong>{active.length}</strong>
              <span className="dem-count-label">Chamados<br />em andamento</span>
            </div>
          </div>
          <div className="dem-section-title">
            <h2>
              <Layers3 size={27} aria-hidden="true" /> Meus chamados
            </h2>
            <span>{tickets.length} no total</span>
          </div>
          <div className="dem-client-ticket-search"><Search size={18} aria-hidden="true" /><input aria-label="Pesquisar meus chamados" placeholder="Buscar por OS, problema ou local" value={ticketSearch} onChange={e => { setTicketSearch(e.target.value); setVisibleCount(CLIENT_TICKET_PAGE_SIZE); }} />{ticketSearch && <button type="button" onClick={() => {setTicketSearch("");setVisibleCount(CLIENT_TICKET_PAGE_SIZE);}} aria-label="Limpar pesquisa">Limpar</button>}</div>
          <div className="dem-client-ticket-nav" role="group" aria-label="Filtrar chamados por situação">
            {CLIENT_TICKET_SECTIONS.map(({ key, label, Icon }) => (
              <button
                key={key}
                type="button"
                className="dem-ticket-filter"
                data-category={key}
                aria-pressed={category === key}
                aria-controls="dem-client-filtered-tickets"
                onClick={() => changeCategory(key)}
              >
                <ClientFilterWaves category={key} />
                <span className="dem-filter-icon"><Icon size={19} strokeWidth={1.8} aria-hidden="true" /></span>
                <span className="dem-filter-label">{label}</span>
                <strong className="dem-filter-count">{groups[key].length}</strong>
              </button>
            ))}
          </div>
          <section id="dem-client-filtered-tickets" className="dem-client-filter-panel" aria-label={currentSection.label} aria-busy={ticketSearch !== deferredSearch}>
            <div className="dem-client-filter-heading">
              <h3>{currentSection.label}</h3>
              <span role="status">{currentTickets.length} {currentTickets.length === 1 ? "chamado" : "chamados"}</span>
            </div>
          {!currentTickets.length ? (
            <div className="dem-empty dem-client-category-empty">
              <currentSection.Icon size={30} strokeWidth={1.5} aria-hidden="true" />
              <h3>{query ? "Nenhum resultado encontrado" : currentSection.empty}</h3>
              <p>{query ? "Tente outro número de OS, nome do serviço ou localização." : currentSection.detail}</p>
            </div>
          ) : (
            <div className="dem-client-tickets">
              {currentTickets.slice(0, visibleCount).map((t) => (
                <ClientTicketCard key={t.id} t={t} location={locations.get(t.asset_id) || ""} category={category} rating={currentRating(t,ratingData.data||[])?.score} onSelect={setSelected} />
              ))}
            </div>
          )}
          {currentTickets.length > visibleCount && (
            <button type="button" className="dem-client-more-tickets" onClick={() => setVisibleCount((n) => n + CLIENT_TICKET_PAGE_SIZE)}>
              Mostrar mais chamados <span>({currentTickets.length - visibleCount} restantes)</span>
            </button>
          )}
          </section>
        </>
      ) : (
        <section className="dem-wizard">
          <button
            type="button"
            className="dem-back"
            onClick={() => {
              if (busy) return;
              if (step > 1) setStep(step - 1);
              else setView("list");
            }}
          >
            <ArrowLeft size={17} />
            {step > 1 ? "Voltar" : "Meus chamados"}
          </button>
          <header className="dem-compose-heading"><span className="dem-compose-kicker">SOLICITAÇÃO DE MANUTENÇÃO</span><h2>Novo chamado</h2><p>Preencha as informações para encaminhar o atendimento à equipe responsável.</p></header>
          <ol className="dem-steps">
            {["Localização", "Serviço e urgência", "Revisão e envio"].map((text, i) => (
              <li aria-current={step === i + 1 ? "step" : undefined} className={step === i + 1 ? "current" : step > i + 1 ? "done" : ""} key={text}>
                <span>{step > i + 1 ? <CheckCircle2 size={16} aria-hidden="true" /> : i + 1}</span>
                {text}
              </li>
            ))}
          </ol>
          <form onSubmit={submit}>
            {step === 1 && (
              <div className="dem-step-content">
                <h3 ref={stepHeading} tabIndex={-1}><MapPin size={22} aria-hidden="true" /> Onde será o atendimento?</h3>
                <p>Busque uma localização cadastrada ou selecione prédio, andar e ambiente.</p>
                <ClientAssetPicker assets={assets} value={asset} onChange={setAsset} />
                <Field label="Uma referência para encontrar o local (opcional)">
                  <input
                    value={reference}
                    maxLength={500}
                    onChange={(e) => setReference(e.target.value)}
                    placeholder="Ex.: ao lado da sala de reunião, porta da direita"
                  />
                </Field>
              </div>
            )}
            {step === 2 && (
              <div className="dem-step-content">
                <h3 ref={stepHeading} tabIndex={-1}><Wrench size={22} aria-hidden="true" /> Descreva a manutenção</h3>
                <p>Selecione a equipe, descreva o problema e indique sua criticidade.</p>
                <fieldset className="dem-team-options">
                  <legend>Qual equipe deve atender?</legend>
                  {(Object.keys(TEAMS) as Team[]).map((key) => {
                    const Icon = TEAM_ICONS[key];
                    return <label key={key} className={team === key ? "selected" : ""}>
                      <Icon className="dem-team-symbol" size={23} strokeWidth={1.7} aria-hidden="true" />
                      <input type="radio" name="team" required checked={team === key} onChange={() => setTeam(key)} />
                      <span><strong>{TEAMS[key]}</strong><small>{{civil:"Pintura, portas, pisos e alvenaria",hidraulica:"Vazamentos, torneiras e instalações de água",eletrica:"Iluminação, tomadas e instalações elétricas"}[key]}</small></span>
                    </label>;
                  })}
                </fieldset>
                <Field label="Título do problema" hint="Resuma a solicitação em uma frase.">
                  <input
                    required
                    minLength={3}
                    maxLength={180}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex.: lâmpada apagada na sala de reunião"
                  />
                </Field>
                <Field
                  label="Descrição da solicitação"
                  hint="Conte o que você percebeu e desde quando acontece."
                >
                  <textarea
                    required
                    minLength={10}
                    maxLength={10000}
                    rows={5}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Ex.: duas lâmpadas não acendem desde esta manhã. A sala está em uso."
                  />
                </Field>
                <fieldset className="dem-priority-options">
                  <legend>Qual é a urgência?</legend>
                  {(Object.keys(PRIORITIES) as Priority[]).map((p) => (
                    <label data-priority={p} className={priority === p ? "selected" : ""} key={p}>
                      <input
                        type="radio"
                        name="priority"
                        value={p}
                        checked={priority === p}
                        onChange={() => setPriority(p)}
                      />
                      <div>
                        <strong>
                          {PRIORITIES[p].label}
                          <span>Até {PRIORITIES[p].days} {PRIORITIES[p].days === 1 ? "dia" : "dias"}</span>
                        </strong>
                        <p>{PRIORITIES[p].description}</p>
                      </div>
                    </label>
                  ))}
                </fieldset>
                <small className="dem-help dem-safety-note">
                  <AlertCircle size={16} aria-hidden="true" /><span>Os prazos são contados em dias corridos. Em risco imediato à segurança, acione
                  também a equipe de emergência da unidade.</span>
                </small>
              </div>
            )}
            {step === 3 && (
              <div className="dem-step-content">
                <h3 ref={stepHeading} tabIndex={-1}><ClipboardPlus size={22} aria-hidden="true" /> Confira sua solicitação</h3>
                <p>Revise os dados antes de enviar. Se precisar, volte à etapa correspondente para corrigir.</p>
                <div className="dem-review-sections">
                  <section className="dem-review-group" aria-label="Identificação e localização">
                    <header><h4>Identificação e localização</h4><button type="button" disabled={busy} onClick={() => setStep(1)}><Pencil size={15} aria-hidden="true" /> Editar local</button></header>
                    <dl className="dem-review">
                      <div><dt><UserRound size={15} aria-hidden="true" /> Solicitante</dt><dd>{me.name}{me.email && <small>{me.email}</small>}</dd></div>
                      <div><dt><MapPin size={15} aria-hidden="true" /> Local do atendimento</dt><dd>{locationText(asset, assets) || "Local selecionado"}{reference && <small>{reference}</small>}</dd></div>
                    </dl>
                  </section>
                  <section className="dem-review-group" aria-label="Detalhes do serviço">
                    <header><h4>Detalhes do serviço</h4><button type="button" disabled={busy} onClick={() => setStep(2)}><Pencil size={15} aria-hidden="true" /> Editar serviço</button></header>
                    <dl className="dem-review">
                      <div><dt><Wrench size={15} aria-hidden="true" /> Equipe responsável</dt><dd>{team ? TEAMS[team] : "A classificar"}</dd></div>
                      <div><dt><AlertCircle size={15} aria-hidden="true" /> Criticidade</dt><dd><PriorityBadge value={priority} /><small>Até {PRIORITIES[priority].days} {PRIORITIES[priority].days === 1 ? "dia corrido" : "dias corridos"} após a abertura</small></dd></div>
                      <div className="dem-review-wide"><dt><FileText size={15} aria-hidden="true" /> Problema</dt><dd>{title}</dd></div>
                      <div className="dem-review-wide"><dt><MessageSquare size={15} aria-hidden="true" /> Descrição</dt><dd className="dem-prewrap">{description}</dd></div>
                    </dl>
                  </section>
                </div>
                <p className="dem-review-confirm-note"><ShieldCheck size={18} aria-hidden="true" /> Ao enviar, sua solicitação será registrada e ficará disponível em Meus chamados.</p>
              </div>
            )}
            <div className="dem-wizard-footer">
              <div className="dem-progress-caption"><span>Etapa {step} de 3</span><span className="dem-progress-track" aria-hidden="true"><i style={{width: (step / 3 * 100) + "%"}} /></span></div>
              <button type="submit" className="dem-btn" disabled={busy || (step === 1 && !asset) || (step === 2 && !team)} aria-busy={busy}>
                {busy ? "Enviando…" : step === 3 ? "Enviar chamado" : "Continuar"}
                {busy ? <Loader2 size={18} className="dem-access-spinner" aria-hidden="true" /> : step === 3 ? <Send size={18} aria-hidden="true" /> : <ChevronRight size={18} aria-hidden="true" />}
              </button>
            </div>
          </form>
        </section>
      )}
      {selectedTicket && (
        <Suspense fallback={<div className="dem-client-detail-loading" role="status"><Loader2 size={18} className="dem-access-spinner" aria-hidden="true" /> Carregando detalhes… <button type="button" onClick={closeTicket}>Cancelar</button></div>}>
          <TicketDetail key={selectedTicket.id} ticket={selectedTicket} assets={assets} canRate={me.kind==="solicitante"} close={closeTicket} refresh={data.refresh} />
        </Suspense>
      )}
    </div>
  );
}
