import { useEffect, useMemo, useState } from "react";
import type { Session } from "@supabase/supabase-js";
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
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PulsarPulseLogo } from "@/components/pulsar-pulse-logo";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { clientAuthIdentity, displayClientId, isClientId } from "../../../supabase/functions/_shared/demarchi-login";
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
import { TicketDetail } from "./components/ticket-detail";
import { ClientPasswordGate } from "./components/client-password-gate";
import { InactiveAccessNotice } from "./components/inactive-access-notice";
import "./demarchi.css";
import "./demarchi-premium.css";

export function ClientPortal() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [inactiveLogin, setInactiveLogin] = useState(false);
  const [loginId, setLoginId] = useState(""),
    [password, setPassword] = useState(""),
    [logging, setLogging] = useState(false),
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
      const { error } = await supabase.auth.signInWithPassword({
        email: clientAuthIdentity(loginId),
        password,
      });
      if (error) throw error;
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
      setLogging(false);
    }
  }
  const portalEmail = session?.user.email || "";
  const usesEmailLogin = !!session?.user.app_metadata?.demarchi_portal && !portalEmail.toLowerCase().endsWith("@cliente.demarchi.local");
  async function logout() {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
      if (usesEmailLogin) { window.location.assign("/auth"); return; }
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
    if (usesEmailLogin) { window.location.assign("/auth"); return; }
    setLoginId(isClientId(identity) ? displayClientId(identity) : loginId);
    setPassword("");
    setShowPassword(false);
    setLoginError("");
  }
  if (session === undefined)
    return (
      <main className="dem-app dem-client dem-client-auth">
        <div className="dem-loading" role="status">
          Carregando seu acesso…
        </div>
      </main>
    );
  if (!session && inactiveLogin) return (
    <main className="dem-app dem-client dem-client-signed-in dem-client-inactive-view">
      <header className="dem-client-header">
        <div className="dem-brand">
          <div className="dem-facilities-brand-name">
            <PulsarPulseLogo className="dem-facilities-wordmark" />
            <small className="dem-operation-location"><MapPin size={13} strokeWidth={1.8} aria-hidden="true" /><span>Sherwin Williams - Demarchi</span></small>
          </div>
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
              <PulsarPulseLogo className="dem-access-logo" />
              <div className="dem-access-brand"><small className="dem-operation-location"><MapPin size={13} strokeWidth={1.8} aria-hidden="true" /><span>Sherwin Williams - Demarchi</span></small></div>
              <h1 id="dem-access-title">Bem-vindo de volta.</h1>
              <p className="dem-access-subtitle">
                <strong>Central de Serviços e Manutenção</strong>
                <span>Acesse sua conta para abrir e acompanhar chamados da unidade.</span>
              </p>
            </header>
            <form className="dem-access-form" onSubmit={login}>
              <label className="dem-access-field" htmlFor="dem-client-id">
                <span className="dem-visually-hidden">ID de acesso</span>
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
                    minLength={8}
                    maxLength={40}
                    pattern="[Ss][Hh][Ee][Rr][Ww][Ii][Nn][0-9]{1,33}"
                    value={loginId}
                    onChange={(e) => {
                      setLoginId(e.target.value);
                      setLoginError("");
                    }}
                    placeholder="ID de acesso"
                    aria-invalid={!!loginError}
                    aria-describedby={loginError ? "dem-login-error" : undefined}
                  />
                </div>
              </label>
              <label className="dem-access-field" htmlFor="dem-client-password">
                <span className="dem-visually-hidden">Senha</span>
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
                    placeholder="Senha"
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
          <div className="dem-facilities-brand-name">
            <PulsarPulseLogo className="dem-facilities-wordmark" />
            <small className="dem-operation-location"><MapPin size={13} strokeWidth={1.8} aria-hidden="true" /><span>Sherwin Williams - Demarchi</span></small>
          </div>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="dem-profile-trigger" aria-label="Menu do usuário" title="Menu do usuário">
              <UserRound size={22} aria-hidden="true" />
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
const CLIENT_TICKET_SECTIONS = [
  { key: "open", label: "Em aberto", Icon: Clock3, empty: "Nenhum chamado em aberto.", detail: "Novos chamados e atendimentos em andamento aparecem aqui." },
  { key: "completed", label: "Concluídos", Icon: CheckCircle2, empty: "Nenhum chamado concluído.", detail: "Os serviços finalizados ficam disponíveis para consulta." },
  { key: "canceled", label: "Cancelados", Icon: XCircle, empty: "Nenhum chamado cancelado.", detail: "Chamados cancelados ficam separados do atendimento ativo." },
] as const;

function ClientWorkspace({ data, onLeave, leaving }: { data: ReturnType<typeof useDemarchi>; onLeave: () => Promise<void>; leaving: boolean }) {
  const [category, setCategory] = useState<ClientTicketGroup>("open");
  const [visibleCount, setVisibleCount] = useState(CLIENT_TICKET_PAGE_SIZE);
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
  const assets = data.assets.data || [],
    me = data.me.data;
  const tickets = useMemo(() => (data.tickets.data || []).slice().sort(compareTickets), [data.tickets.data]);
  const locations = useMemo(() => locationIndex(data.assets.data || []), [data.assets.data]);
  const groups = useMemo(() => groupClientTickets(tickets), [tickets]);
  const active = groups.open;
  const currentSection = CLIENT_TICKET_SECTIONS.find((item) => item.key === category)!;
  const currentTickets = groups[category];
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
    if (busy) return;
    if (!asset || !assets.some((a) => a.id === asset && a.enabled)) { toast.error("Selecione uma localização válida."); setStep(1); return; }
    if (step >= 2 && (!team || title.trim().length < 3 || description.trim().length < 10)) { toast.error("Informe a equipe, o problema e uma descrição completa."); setStep(2); return; }
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    if (!team) return;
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
      setView("list");
      await data.refresh();
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  }
  if (data.assets.isPending || data.me.isPending || data.tickets.isPending)
    return (
      <div className="dem-loading" role="status">
        Preparando seus chamados…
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
    <div className="dem-client-container">
      <div className="dem-client-intro">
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
      </div>
      {success && (
        <section className="dem-success" role="status">
          <CheckCircle2 size={30} />
          <div>
            <h2>Chamado enviado. Pode deixar com a gente.</h2>
            <p>
              <strong>OS {protocol(success.number)}</strong> · Prazo até{" "}
              {dateLabel(success.deadline, true)}
            </p>
            <p>Você acompanha as atualizações nesta página.</p>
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
                <Icon size={20} strokeWidth={1.8} aria-hidden="true" />
                <span>{label}</span>
                <strong>{groups[key].length}</strong>
              </button>
            ))}
          </div>
          <section id="dem-client-filtered-tickets" className="dem-client-filter-panel" aria-label={currentSection.label}>
            <div className="dem-client-filter-heading">
              <h3>{currentSection.label}</h3>
              <span role="status">{currentTickets.length} {currentTickets.length === 1 ? "chamado" : "chamados"}</span>
            </div>
          {!currentTickets.length ? (
            <div className="dem-empty dem-client-category-empty">
              <currentSection.Icon size={30} strokeWidth={1.5} aria-hidden="true" />
              <h3>{currentSection.empty}</h3>
              <p>{currentSection.detail}</p>
            </div>
          ) : (
            <div className="dem-client-tickets">
              {currentTickets.slice(0, visibleCount).map((t) => (
                <button type="button" className="dem-client-ticket" data-status={t.status} key={t.id} onClick={() => setSelected(t.id)}>
                  <div>
                    <small className="dem-client-os"><span>OS</span><strong>{protocol(t.number)}</strong></small>
                    <StatusBadge ticket={t} />
                  </div>
                  <h3>{t.title}</h3>
                  <p>
                    <MapPin size={15} />
                    {locations.get(t.asset_id) || "Local não identificado"}
                  </p>
                  <div className="dem-ticket-meta">
                    <PriorityBadge value={t.priority} />
                    <span>{teamLabel(t.team)}</span>
                  </div>
                  <footer>
                    <CalendarDays size={19} aria-hidden="true" />
                    <span className="dem-ticket-deadline">{category === "open" ? "Prazo:" : "Prazo original:"} {dateLabel(t.deadline)}</span>
                    <span className="dem-ticket-arrow"><ArrowRight size={19} aria-hidden="true" /></span>
                  </footer>
                </button>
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
          <h2>Vamos abrir seu chamado</h2>
          <ol className="dem-steps">
            {["Onde está o problema?", "O que aconteceu?", "Conferir e enviar"].map((text, i) => (
              <li className={step === i + 1 ? "current" : step > i + 1 ? "done" : ""} key={text}>
                <span>{step > i + 1 ? "✓" : i + 1}</span>
                {text}
              </li>
            ))}
          </ol>
          <form onSubmit={submit}>
            {step === 1 && (
              <div className="dem-step-content">
                <h3>1. Escolha o local</h3>
                <p>Você pode buscar pelo nome ou selecionar prédio, andar e ambiente.</p>
                <AssetPicker assets={assets} value={asset} onChange={setAsset} />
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
                <h3>2. Identifique o serviço</h3>
                <fieldset className="dem-team-options">
                  <legend>Qual equipe deve atender?</legend>
                  {(Object.keys(TEAMS) as Team[]).map((key) => (
                    <label key={key} className={team === key ? "selected" : ""}>
                      <input type="radio" name="team" required checked={team === key} onChange={() => setTeam(key)} />
                      <span><strong>{TEAMS[key]}</strong><small>{{civil:"Pintura, portas, pisos e alvenaria",hidraulica:"Vazamentos, torneiras e instalações de água",eletrica:"Iluminação, tomadas e instalações elétricas"}[key]}</small></span>
                    </label>
                  ))}
                </fieldset>
                <Field label="Qual é o problema?">
                  <input
                    autoFocus
                    required
                    minLength={3}
                    maxLength={180}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex.: lâmpada apagada na sala de reunião"
                  />
                </Field>
                <Field
                  label="Explique com um pouco mais de detalhe"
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
                    <label className={priority === p ? "selected" : ""} key={p}>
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
                          <span>{PRIORITIES[p].days} dia(s)</span>
                        </strong>
                        <p>{PRIORITIES[p].description}</p>
                      </div>
                    </label>
                  ))}
                </fieldset>
                <small className="dem-help">
                  Os prazos são contados em dias corridos. Em risco imediato à segurança, acione
                  também a equipe de emergência da unidade.
                </small>
              </div>
            )}
            {step === 3 && (
              <div className="dem-step-content">
                <h3>3. Está tudo certo?</h3>
                <dl className="dem-review">
                  <div>
                    <dt>Solicitante</dt>
                    <dd>
                      {me.name}
                      <small>{me.email}</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Local</dt>
                    <dd>
                      {locationText(asset, assets)}
                      {reference && <small>{reference}</small>}
                    </dd>
                  </div>
                  <div>
                    <dt>Equipe de atendimento</dt><dd>{team ? TEAMS[team] : "A classificar"}</dd>
                  </div>
                  <div>
                    <dt>Problema</dt>
                    <dd>{title}</dd>
                  </div>
                  <div>
                    <dt>Descrição</dt>
                    <dd className="dem-prewrap">{description}</dd>
                  </div>
                  <div>
                    <dt>Criticidade</dt>
                    <dd>
                      <PriorityBadge value={priority} /> · até {PRIORITIES[priority].days} dia(s)
                      corridos após a abertura
                    </dd>
                  </div>
                </dl>
              </div>
            )}
            <div className="dem-wizard-footer">
              <span>Etapa {step} de 3</span>
              <button className="dem-btn" disabled={busy || (step === 1 && !asset) || (step === 2 && !team)}>
                {busy ? "Enviando…" : step === 3 ? "Enviar chamado" : "Continuar"}
                {step === 3 ? <Send size={18} /> : <ArrowRight size={18} />}
              </button>
            </div>
          </form>
        </section>
      )}
      {selected && tickets.find((t) => t.id === selected) && (
        <TicketDetail
          key={selected}
          ticket={tickets.find((t) => t.id === selected)!}
          assets={assets}
          close={() => setSelected(null)}
          refresh={data.refresh}
        />
      )}
    </div>
  );
}
