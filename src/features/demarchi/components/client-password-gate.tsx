import { useEffect, useRef, useState, type ReactNode, type FormEvent } from "react";
import { Check, Eye, EyeOff, Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PulsarPulseLogo } from "@/components/pulsar-pulse-logo";
import { isValidClientNewPassword } from "../../../../supabase/functions/_shared/demarchi-login";

type Phase = "checking" | "required" | "relogin" | "ready" | "error" | "success";

export function ClientPasswordGate({ children, onRelogin }: { children: ReactNode; onRelogin: () => Promise<void> }) {
  const [phase, setPhase] = useState<Phase>("checking");
  const [attempt, setAttempt] = useState(0);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const relogin = useRef(onRelogin);
  useEffect(() => { relogin.current = onRelogin; }, [onRelogin]);

  useEffect(() => {
    let active = true;
    setPhase("checking");
    void supabase.rpc("dem_client_password_status").then(({ data, error: rpcError }) => {
      if (!active) return;
      setPhase(!rpcError && (data === "required" || data === "relogin" || data === "ready") ? data : "error");
    }).catch(() => { if (active) setPhase("error"); });
    return () => { active = false; };
  }, [attempt]);

  // Recheck a previously opened portal when returning to it or periodically while visible.
  // The database remains the enforcement boundary, including before this UI check.
  useEffect(() => {
    if (phase !== "ready") return;
    let active = true;
    let checking = false;
    async function verify() {
      if (!active || checking || document.visibilityState !== "visible") return;
      checking = true;
      try {
        const { data, error: rpcError } = await supabase.rpc("dem_client_password_status");
        if (active && !rpcError && (data === "required" || data === "relogin")) setPhase(data);
      } catch {
        // A transient offline state must not falsely report a password reset.
      } finally { checking = false; }
    }
    const check = () => { void verify(); };
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    const timer = window.setInterval(check, 30000);
    return () => {
      active = false;
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
      window.clearInterval(timer);
    };
  }, [phase]);

  async function exit() {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    try { await relogin.current(); }
    catch { setError("Não foi possível encerrar a sessão. Tente novamente."); }
    finally { inFlight.current = false; setBusy(false); }
  }

  useEffect(() => {
    if (phase !== "success") return;
    const timer = window.setTimeout(() => { void exit(); }, 2200);
    return () => window.clearTimeout(timer);
    // Only start the confirmation timer once for this successful change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (inFlight.current) return;
    if (!isValidClientNewPassword(password)) {
      setError("Use no mínimo 6 caracteres, até 72 bytes, e uma senha diferente da temporária.");
      return;
    }
    if (password !== confirm) { setError("As senhas não conferem."); return; }
    inFlight.current = true;
    setBusy(true);
    setError("");
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;
      setPassword("");
      setConfirm("");
      setVisible(false);
      setPhase("success");
    } catch {
      setError("Não foi possível atualizar a senha. Verifique a conexão ou saia e entre novamente.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (phase === "ready") return <>{children}</>;

  if (phase === "checking") return (
    <section className="dem-password-gate dem-verification-gate" aria-labelledby="dem-verification-title">
      <div className="dem-verification-card" role="status" aria-live="polite" aria-atomic="true" aria-busy="true">
        <PulsarPulseLogo className="dem-verification-logo" />
        <div className="dem-verification-divider" aria-hidden="true" />
        <div className="dem-verification-emblem" aria-hidden="true">
          <ShieldCheck size={36} strokeWidth={1.45} />
          <span className="dem-verification-orbit" />
        </div>
        <p className="dem-verification-kicker">Autenticação segura</p>
        <h1 id="dem-verification-title">Verificando acesso</h1>
        <p className="dem-verification-copy">Validando sua sessão para acessar o portal.</p>
        <div className="dem-verification-track" aria-hidden="true"><span /></div>
        <div className="dem-verification-footer">
          <LockKeyhole size={12} strokeWidth={1.7} aria-hidden="true" />
          <span>Portal do cliente</span>
        </div>
      </div>
    </section>
  );

  return (
    <section className="dem-password-gate" aria-labelledby="dem-password-title">
      <div className="dem-password-card">
        <PulsarPulseLogo className="dem-password-logo" />
        {phase === "success" ? (
          <div className="dem-password-success" role="status">
            <div className="dem-password-check"><Check size={34} strokeWidth={2} aria-hidden /></div>
            <h1 id="dem-password-title">Senha atualizada!</h1>
            <p>Entre novamente com seu ID e sua nova senha.</p>
            <button type="button" className="dem-password-primary" disabled={busy} onClick={() => void exit()}>{busy ? "Encerrando sessão…" : "Voltar ao login"}</button>
          </div>
        ) : phase === "required" ? (
          <>
            <div className="dem-password-icon dem-password-icon--shield"><ShieldCheck size={36} strokeWidth={1.65} aria-hidden /></div>
            <p className="dem-password-kicker">Atualização obrigatória · Segurança</p>
            <h1 id="dem-password-title">Crie sua nova senha</h1>
            <p className="dem-password-copy">Substitua a senha temporária para liberar seu portal.</p>
            <form onSubmit={save} className="dem-password-form" noValidate>
              <label htmlFor="dem-first-password">Nova senha</label>
              <div className="dem-password-input">
                <LockKeyhole size={18} aria-hidden />
                <input id="dem-first-password" minLength={6} aria-describedby="dem-password-hint" type={visible ? "text" : "password"} autoComplete="new-password" value={password} onChange={(e) => { setPassword(e.target.value); setError(""); }} required disabled={busy} placeholder="Sua senha pessoal" />
                <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? "Ocultar senhas" : "Mostrar senhas"} aria-pressed={visible}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
              </div>
              <label htmlFor="dem-first-confirm">Confirme a nova senha</label>
              <div className="dem-password-input">
                <LockKeyhole size={18} aria-hidden />
                <input id="dem-first-confirm" type={visible ? "text" : "password"} autoComplete="new-password" value={confirm} onChange={(e) => { setConfirm(e.target.value); setError(""); }} required disabled={busy} placeholder="Repita a senha" />
              </div>
              <p id="dem-password-hint" className="dem-password-hint">Mínimo de 6 caracteres. Use números, letras ou símbolos, como preferir. Não repita a senha temporária.</p>
              <button type="submit" className="dem-password-primary" disabled={busy}>{busy ? <Loader2 size={18} className="dem-access-spinner" aria-hidden /> : <ShieldCheck size={18} aria-hidden />}{busy ? "Atualizando…" : "Atualizar senha"}</button>
            </form>
            <button type="button" className="dem-password-secondary" disabled={busy} onClick={() => void exit()}>Sair e voltar ao login</button>
          </>
        ) : (
          <>
            <div className="dem-password-icon"><ShieldCheck size={24} aria-hidden /></div>
            <h1 id="dem-password-title">{phase === "relogin" ? "Entre novamente" : "Não foi possível verificar seu acesso"}</h1>
            <p className="dem-password-copy">{phase === "relogin" ? "Use a nova senha para continuar." : "O portal permanece bloqueado até a verificação."}</p>
            {phase === "error" && <button type="button" className="dem-password-primary" onClick={() => setAttempt((n) => n + 1)}>Tentar novamente</button>}
            <button type="button" className="dem-password-secondary" disabled={busy} onClick={() => void exit()}>Voltar ao login</button>
          </>
        )}
        {error && <p className="dem-password-error" role="alert">{error}</p>}
      </div>
    </section>
  );
}
