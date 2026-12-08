import { createFileRoute, useNavigate, redirect, Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Lock,
  Eye,
  EyeOff,
  UserRound,
  ShieldCheck,
  ChevronDown,
  ArrowRight,
  Clock3,
  RefreshCw,
  LogIn,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import {
  saveLogin,
  loadLogin,
  clearCredentials,
  touchCredentials,
} from "@/lib/auth/saved-credentials";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { TermsSummaryDialog } from "@/components/terms-summary-dialog";
import { recordTermsAcceptance } from "@/lib/auth/terms";

import { PulsarPulseLogo } from "@/components/pulsar-pulse-logo";
import { AuthOperationLocation } from "@/components/auth-location-map";
const NETWORK_ERROR_MESSAGE =
  "Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.";
const AUTH_TIMEOUT_MS = 20000;

function loginToEmail(value: string) {
  const raw = value.trim().toLowerCase();
  return raw.includes("@") ? raw : `${raw}@apontauto.local`;
}

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Falha ao autenticar";
}

function isNetworkFailure(error: unknown) {
  if (error instanceof TypeError) return true;
  return /failed to fetch|networkerror|network error|network request failed|fetch failed|load failed|timeout|timed out|aborted/i.test(
    errorMessage(error),
  );
}

function delay(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

async function withTimeout<T>(promise: PromiseLike<T>, timeoutMs = AUTH_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Promise.resolve(promise),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error(NETWORK_ERROR_MESSAGE)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function signInWithRetry(email: string, password: string) {
  let lastError: unknown;

  // Do not race sign-in against an artificial client timeout. Promise.race
  // does not cancel the underlying Supabase request and could therefore show
  // "Não foi possível conectar" even when authentication completed moments
  // later. Retry only real network failures reported by fetch/Supabase.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const result = await supabase.auth.signInWithPassword({ email, password });

      if (!result.error) return result.data;
      lastError = result.error;
      if (!isNetworkFailure(result.error)) throw result.error;
    } catch (error) {
      lastError = error;
      if (!isNetworkFailure(error)) throw error;
    }

    // If a response was lost after Supabase persisted a valid session, accept
    // that local session instead of presenting a false connection failure.
    const { data: local } = await supabase.auth.getSession();
    if (local.session?.user) {
      return { user: local.session.user, session: local.session };
    }

    if (attempt < 2) await delay(650 * (attempt + 1));
  }

  throw lastError ?? new Error(NETWORK_ERROR_MESSAGE);
}

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Entrar — Pulsar One" },
      {
        name: "description",
        content: "Acesse o Sistema de Apontamento de manutenção industrial.",
      },
    ],
  }),
  beforeLoad: async () => {
    if (typeof window === "undefined") return;

    // Não faça validação remota aqui. A tela de login deve renderizar sem
    // depender da latência da rede. A sessão persistida local é suficiente
    // para decidir o redirecionamento inicial; RLS protege os dados depois.
    const { data } = await supabase.auth.getSession();
    if (data.session?.user) throw redirect({ to: data.session.user.app_metadata?.demarchi_portal ? "/cliente" : "/" });
  },
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [shake, setShake] = useState(false);
  const [askSave, setAskSave] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    email?: string;
    password?: string;
    terms?: string;
  }>({});

  // Measure the stationary scene, not the rotating card, to prevent hover jitter.
  const tilt = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const scene = event.currentTarget;
    if (scene.matches(":focus-within")) return;
    const rect = scene.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = Math.max(-1, Math.min(1, (event.clientX - rect.left) / rect.width * 2 - 1));
    const y = Math.max(-1, Math.min(1, (event.clientY - rect.top) / rect.height * 2 - 1));
    scene.style.setProperty("--pulsar-tilt-x", `${(-y * 3).toFixed(2)}deg`);
    scene.style.setProperty("--pulsar-tilt-y", `${(x * 3).toFixed(2)}deg`);
  };
  const resetTilt = (event: React.SyntheticEvent<HTMLDivElement>) => {
    event.currentTarget.style.removeProperty("--pulsar-tilt-x");
    event.currentTarget.style.removeProperty("--pulsar-tilt-y");
  };

  const pendingCreds = useRef<{ email: string } | null>(null);
  const pendingDestination = useRef<"/" | "/cliente">("/");
  const submittingRef = useRef(false);

  // Apenas pré-preenche o usuário salvo. Não há round-trip remoto nem splash
  // de "reconexão" antes da tela ficar utilizável.
  useEffect(() => {
    const saved = loadLogin();
    if (saved?.email) {
      setEmail(saved.email.replace(/@apontauto\.local$/, ""));
    }
  }, []);

  const triggerShake = () => {
    setShake(true);
    window.setTimeout(() => setShake(false), 420);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();

    const next: { email?: string; password?: string; terms?: string } = {};
    if (!email.trim()) next.email = "Informe seu usuário.";
    if (!password) next.password = "Informe sua senha.";
    if (!acceptTerms) {
      next.terms = "É necessário aceitar os Termos de Uso para continuar.";
    }
    setFieldErrors(next);

    if (Object.keys(next).length > 0) {
      triggerShake();
      return;
    }

    const loginEmail = loginToEmail(email);
    setLoading(true);
    submittingRef.current = true;

    try {
      const data = await signInWithRetry(loginEmail, password);
      pendingDestination.current = data.user?.app_metadata?.demarchi_portal ? "/cliente" : "/";

      // O aceite é uma tarefa secundária. Nunca transforma um login já
      // autenticado em falha por indisponibilidade momentânea do banco.
      if (data.user) {
        void recordTermsAcceptance(data.user.id).catch((error) => {
          console.warn("[auth] terms acceptance sync deferred", error);
        });
      }

      toast.success("Bem-vindo!");

      const saved = loadLogin();
      if (saved?.email?.toLowerCase() === loginEmail.toLowerCase()) {
        touchCredentials();
        navigate({ to: pendingDestination.current });
        return;
      }

      pendingCreds.current = { email: loginEmail };
      setAskSave(true);
    } catch (error) {
      triggerShake();
      const rawMessage = errorMessage(error);
      const invalid = /invalid login credentials/i.test(rawMessage);
      const friendly = invalid
        ? "Usuário ou senha inválidos."
        : isNetworkFailure(error) || rawMessage === NETWORK_ERROR_MESSAGE
          ? NETWORK_ERROR_MESSAGE
          : rawMessage;

      setFieldErrors({ password: friendly });
      toast.error(friendly);
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  };

  const handleSaveChoice = (save: boolean) => {
    if (save && pendingCreds.current) {
      saveLogin(pendingCreds.current.email);
      toast.success("Usuário lembrado neste dispositivo.");
    } else if (!save) {
      clearCredentials();
    }

    pendingCreds.current = null;
    setAskSave(false);
    navigate({ to: pendingDestination.current });
  };

  const forgotPassword = async () => {
    if (!email.trim()) {
      toast.info("Informe seu usuário acima para receber o link de redefinição.");
      return;
    }

    try {
      const loginEmail = loginToEmail(email);
      const { error } = await withTimeout(
        supabase.auth.resetPasswordForEmail(loginEmail, {
          redirectTo: window.location.origin,
        }),
      );
      if (error) throw error;
      toast.success("E-mail de redefinição enviado.");
    } catch (error) {
      toast.error(isNetworkFailure(error) ? NETWORK_ERROR_MESSAGE : errorMessage(error));
    }
  };

  return (
    <div className="auth-bg pulsar-auth-shell pulsar-auth-refined relative flex min-h-dvh flex-col items-center px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <header className="pulsar-auth-topbar relative z-20 w-full">
        <Link to="/cliente" className="pulsar-auth-top-portal" aria-label="Portal do cliente — abrir e acompanhar chamados">
          <LogIn size={19} strokeWidth={1.8} aria-hidden />
          <span>Portal do cliente</span>
        </Link>
      </header>
      <main className="pulsar-auth-main relative z-10 grid w-full max-w-5xl items-center gap-10 lg:grid-cols-[1.1fr_minmax(0,420px)]">
        <section className="hidden lg:block">
          <PulsarPulseLogo className="pulsar-auth-brand w-full" />
          <p className="pulsar-auth-eyebrow">Gestão integrada de manutenção</p>
          <h2 className="pulsar-auth-headline font-display">
            Planejamento e controle da manutenção,{" "}
            <span>do campo à gestão.</span>
          </h2>
          <p className="pulsar-auth-description">
            Centralize ordens de serviço, ativos, taludes, clima, frota e materiais
            em uma única plataforma. Mais visibilidade, organização e controle
            para sua operação.
          </p>
          <dl className="pulsar-auth-metrics" aria-label="Recursos da plataforma">
            {[
              { label: "Disponibilidade", value: "Operação 24/7", Icon: Clock3 },
              { label: "Segurança", value: "Acesso e auditoria", Icon: ShieldCheck },
              { label: "Sincronização", value: "Suporte offline", Icon: RefreshCw },
            ].map(({ label, value, Icon }) => (
              <div key={label} className="pulsar-auth-metric">
                <Icon size={21} strokeWidth={1.65} aria-hidden />
                <div><dt>{label}</dt><dd>{value}</dd></div>
              </div>
            ))}
          </dl>
          <AuthOperationLocation className="pulsar-auth-location-desktop" />

        </section>

        <div className="auth-card-scene pulsar-auth-tilt-scene relative mx-auto w-full max-w-md" onPointerMove={tilt} onPointerLeave={resetTilt} onFocusCapture={resetTilt}>
          <div
            aria-hidden
            className="pointer-events-none absolute -left-20 -top-20 h-64 w-64 rounded-full bg-[#4F8CFF]/10 blur-[100px]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-20 -right-20 h-64 w-64 rounded-full bg-[#52E5FF]/10 blur-[100px]"
          />

          <div className="pulsar-auth-card relative">
            <div
              className={`pulsar-auth-glass relative z-10 rounded-3xl p-6 sm:p-8 ${shake ? "auth-shake" : ""}`}
            >
              <div
                aria-hidden
                className="pointer-events-none absolute inset-0 rounded-3xl opacity-[0.04]"
                style={{
                  backgroundImage:
                    "linear-gradient(135deg, white 0.5px, transparent 0.5px), linear-gradient(45deg, white 0.5px, transparent 0.5px)",
                  backgroundSize: "30px 30px",
                }}
              />
              <div
                aria-hidden
                className="pointer-events-none absolute inset-x-8 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent"
              />

              <div className="auth-logo-in mb-8 flex flex-col items-center text-center">
                <PulsarPulseLogo className="pulsar-auth-brand-mobile w-full lg:hidden" />
                <h1 className="pulsar-auth-card-title font-display">
                  Acesso ao sistema
                </h1>
                <p className="pulsar-auth-card-kicker">
                  Portal operacional
                </p>
              </div>

              <form onSubmit={submit} className="space-y-6" noValidate>
                <div>
                  <label htmlFor="email" className="auth-field-label">
                    Usuário
                  </label>
                  <div className="auth-field">
                    <UserRound className="auth-icon" size={18} />
                    <input
                      id="email"
                      type="text"
                      value={email}
                      onChange={(event) => {
                        setEmail(event.target.value);
                        if (fieldErrors.email) {
                          setFieldErrors((previous) => ({ ...previous, email: undefined }));
                        }
                      }}
                      placeholder="usuario@empresa.com"
                      className="auth-input"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      enterKeyHint="next"
                      aria-invalid={Boolean(fieldErrors.email)}
                      aria-describedby={fieldErrors.email ? "email-error" : undefined}
                    />
                  </div>
                  {fieldErrors.email && (
                    <p id="email-error" role="alert" className="mt-1.5 pl-1 text-xs text-rose-300">
                      {fieldErrors.email}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="password" className="auth-field-label">
                    Senha
                  </label>
                  <div className="auth-field">
                    <Lock className="auth-icon" size={18} />
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        if (fieldErrors.password) {
                          setFieldErrors((previous) => ({ ...previous, password: undefined }));
                        }
                      }}
                      placeholder="••••••••"
                      className="auth-input pr-11"
                      autoComplete="current-password"
                      enterKeyHint="go"
                      aria-invalid={Boolean(fieldErrors.password)}
                      aria-describedby={fieldErrors.password ? "password-error" : undefined}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((value) => !value)}
                      className="auth-eye"
                      aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                  {fieldErrors.password && (
                    <p
                      id="password-error"
                      role="alert"
                      className="mt-1.5 pl-1 text-xs text-rose-300"
                    >
                      {fieldErrors.password}
                    </p>
                  )}
                </div>

                <div className="space-y-4 pt-1">
                  <div className="flex items-start gap-3 text-xs leading-tight text-slate-400">
                    <input
                      id="terms"
                      type="checkbox"
                      className="auth-checkbox mt-0.5 shrink-0"
                      checked={acceptTerms}
                      onChange={(event) => {
                        setAcceptTerms(event.target.checked);
                        if (event.target.checked) {
                          setFieldErrors((previous) => ({ ...previous, terms: undefined }));
                        }
                      }}
                      aria-invalid={Boolean(fieldErrors.terms)}
                      aria-describedby={fieldErrors.terms ? "terms-error" : undefined}
                    />
                    <label htmlFor="terms" className="cursor-pointer leading-relaxed">
                      Li e aceito os{" "}
                      <a
                        href="/termos"
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-white decoration-[#4F8CFF] underline-offset-2 hover:underline"
                      >
                        Termos de Uso
                      </a>{" "}
                      e a{" "}
                      <a
                        href="/privacidade"
                        target="_blank"
                        rel="noreferrer"
                        className="font-medium text-white decoration-[#4F8CFF] underline-offset-2 hover:underline"
                      >
                        Política de Privacidade
                      </a>
                      .
                    </label>
                  </div>
                  {fieldErrors.terms && (
                    <p id="terms-error" role="alert" className="pl-1 text-xs text-rose-300">
                      {fieldErrors.terms}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setTermsOpen(true)}
                      className="pulsar-auth-text-action"
                    >
                      Ver resumo dos termos
                      <ChevronDown size={14} aria-hidden />
                    </button>
                    <button
                      type="button"
                      onClick={forgotPassword}
                      className="pulsar-auth-text-action"
                    >
                      Esqueci a senha
                    </button>
                  </div>
                </div>

                <button type="submit" className="auth-btn pulsar-auth-submit" disabled={loading} aria-busy={loading}>
                  {loading ? (
                    <span className="dots inline-flex items-center justify-center text-white">
                      <span />
                      <span />
                      <span />
                    </span>
                  ) : (
                    <>
                      <LogIn size={19} aria-hidden />
                      <span>Entrar no sistema</span>
                      <ArrowRight size={18} className="pulsar-auth-submit-arrow" aria-hidden />
                    </>
                  )}
                </button>
              </form>

              <p className="pulsar-auth-trust mt-6 flex items-center justify-center gap-2">
                <ShieldCheck size={14} strokeWidth={1.6} aria-hidden />
                <span>Acesso protegido · Auditoria de operações</span>
              </p>
            </div>
          </div>
        </div>
      </main>

      <AuthOperationLocation className="pulsar-auth-location-mobile relative z-10 lg:hidden" />

      <footer className="pulsar-auth-footer relative z-10 w-full px-4 text-center">
        <p className="pulsar-auth-credit">
          <span className="pulsar-auth-credit-shine">
            Developed by Gabriel Lemos
            <span className="pulsar-auth-credit-light" aria-hidden="true">Developed by Gabriel Lemos</span>
          </span>
        </p>
        <nav className="pulsar-auth-legal mt-3 flex flex-wrap justify-center gap-x-5 gap-y-2">
          <Link to="/sobre" className="hover:text-white/70">Sobre</Link>
          <Link to="/contato" className="hover:text-white/70">Contato</Link>
          <Link to="/privacidade" className="hover:text-white/70">Privacidade</Link>
          <Link to="/termos" className="hover:text-white/70">Termos</Link>
        </nav>
      </footer>

      <AlertDialog open={askSave}>
        <AlertDialogContent onEscapeKeyDown={(event) => event.preventDefault()}>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" />
              Lembrar este usuário?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Podemos lembrar apenas o seu nome de usuário neste navegador para agilizar o próximo
              acesso. Sua senha nunca é armazenada; a sessão segura é gerenciada pelo Supabase.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => handleSaveChoice(false)}>Não</AlertDialogCancel>
            <AlertDialogAction onClick={() => handleSaveChoice(true)}>Sim</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TermsSummaryDialog open={termsOpen} onOpenChange={setTermsOpen} />
    </div>
  );
}
