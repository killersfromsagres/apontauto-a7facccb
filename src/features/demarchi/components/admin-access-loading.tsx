import { memo,useId } from "react";
import { LockKeyhole, ShieldCheck, Loader2 } from "lucide-react";
import { PulsarPulseLogo } from "@/components/pulsar-pulse-logo";

type Stage = "credentials" | "permissions" | "workspace";
const copy = {
  credentials: {title:"Iniciando acesso administrativo", description:"Validando suas credenciais de acesso."},
  permissions: {title:"Verificando acesso seguro", description:"Conferindo as permissões da sua conta."},
  workspace: {title:"Preparando ambiente de gestão", description:"Carregando chamados, indicadores e recursos da operação."},
} as const;

export const AdminAccessLoading = memo(function AdminAccessLoading({stage,role}:{stage:Stage;role?:"owner"|"manager"}){
  const id=useId().replace(/[^a-zA-Z0-9_-]/g,"");
  const grad=id+"-shield", edge=id+"-edge", lock=id+"-lock";
  const verified=stage==="workspace"&&!!role;
  return (
    <main className="dem-app dem-client dem-client-auth dem-admin-access" aria-label="Acesso seguro">
      <section className="dem-admin-access-inner" role="status" aria-live="polite" aria-atomic="true" aria-busy="true">
        <PulsarPulseLogo className="dem-admin-access-logo"/>
        <div className="dem-admin-access-line" aria-hidden="true"/>
        <div className="dem-admin-access-emblem" aria-hidden="true">
          <span className="dem-admin-access-orbit"/>
          <span className="dem-admin-access-orbit-secondary"/>
          <svg viewBox="0 0 120 120" className="dem-admin-access-shield" fill="none" focusable="false">
            <defs>
              <linearGradient id={grad} x1="28" y1="18" x2="94" y2="106" gradientUnits="userSpaceOnUse"><stop stopColor="#78e7b0" stopOpacity=".32"/><stop offset=".48" stopColor="#1f8559" stopOpacity=".26"/><stop offset="1" stopColor="#0b4438" stopOpacity=".6"/></linearGradient>
              <linearGradient id={edge} x1="22" y1="15" x2="98" y2="107" gradientUnits="userSpaceOnUse"><stop stopColor="#d5ffe6"/><stop offset=".48" stopColor="#64e8a4"/><stop offset="1" stopColor="#25865b"/></linearGradient>
              <linearGradient id={lock} x1="44" y1="40" x2="78" y2="80" gradientUnits="userSpaceOnUse"><stop stopColor="#e3fff0"/><stop offset="1" stopColor="#62dfa0"/></linearGradient>
            </defs>
            <path d="M60 13 96 27V57C96 80 79 97 60 107 41 97 24 80 24 57V27Z" fill={`url(#${grad})`} stroke={`url(#${edge})`} strokeWidth="2.6" strokeLinejoin="round"/>
            <path d="M60 22 87 33V57C87 74 76 88 60 97 44 88 33 74 33 57V33Z" stroke="#c6ffde" strokeOpacity=".24" strokeWidth="1"/>
            <path d="M49 54V46a11 11 0 0 1 22 0v8" stroke={`url(#${lock})`} strokeWidth="3.2" strokeLinecap="round"/>
            <rect x="43" y="53" width="34" height="26" rx="6" fill="#102f29" fillOpacity=".92" stroke={`url(#${lock})`} strokeWidth="2"/>
            <circle cx="60" cy="64" r="3" fill="#d6ffe6"/>
            <path d="M60 66V72" stroke="#d6ffe6" strokeWidth="2.5" strokeLinecap="round"/>
            <path className="dem-admin-access-trace" d="M60 13 96 27V57C96 80 79 97 60 107 41 97 24 80 24 57V27Z" pathLength="100" stroke="#e2ffee" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        </div>
        <p className="dem-admin-access-kicker"><ShieldCheck size={15} aria-hidden="true"/>{verified?(role==="owner"?"Administrador autenticado":"Gestor autenticado"):"Autenticação segura"}</p>
        <h1>{copy[stage].title}</h1>
        <p className="dem-admin-access-description">{copy[stage].description}</p>
        <div className="dem-admin-access-progress" aria-hidden="true"><span/></div>
        <div className="dem-admin-access-footer"><LockKeyhole size={13} aria-hidden="true"/><span>Ambiente protegido</span><i/><Loader2 size={13} className="dem-admin-access-spinner" aria-hidden="true"/></div>
      </section>
    </main>
  );
});
