import { ArrowLeft, Loader2 } from "lucide-react";

/** Visual presentation only. Authentication and profile access checks remain upstream. */
export function InactiveAccessNotice({ onReturn, busy = false }: {
  onReturn: () => void;
  busy?: boolean;
}) {
  return (
    <div className="dem-client-container dem-inactive-container">
      <section className="dem-inactive-panel" aria-labelledby="dem-inactive-title">
        <span className="dem-inactive-light" aria-hidden="true" />
        <div className="dem-inactive-emblem" aria-hidden="true">
          <svg viewBox="0 0 100 112" fill="none" focusable="false">
            <path className="dem-inactive-shield-shadow" d="M50 5C64 17 79 22 94 26V54C94 78 76 96 50 107C24 96 6 78 6 54V26C21 22 36 17 50 5Z" />
            <path className="dem-inactive-shield-outer" d="M50 5C64 17 79 22 94 26V54C94 78 76 96 50 107C24 96 6 78 6 54V26C21 22 36 17 50 5Z" />
            <path className="dem-inactive-shield-inner" d="M50 14C61 23 74 28 86 32V54C86 73 72 88 50 98C28 88 14 73 14 54V32C26 28 39 23 50 14Z" />
            <path className="dem-inactive-lock" d="M36 49V39a14 14 0 0 1 28 0v10" />
            <rect className="dem-inactive-lock-body" x="30" y="49" width="40" height="32" rx="6" />
            <circle cx="50" cy="61" r="3" fill="#ffe4e5" />
            <path d="M50 64V71" stroke="#ffe4e5" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
        <div className="dem-inactive-copy" role="alert">
          <span className="dem-inactive-kicker"><span aria-hidden="true" /> Controle de acesso</span>
          <h2 id="dem-inactive-title">Acesso inativo</h2>
          <span className="dem-inactive-rule" aria-hidden="true" />
          <p>Fale com a administração para reativar seu cadastro.</p>
        </div>
        <button type="button" className="dem-inactive-return" disabled={busy} onClick={onReturn}>
          {busy ? <Loader2 size={16} className="dem-access-spinner" aria-hidden="true" /> : <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />}
          {busy ? "Saindo…" : "Voltar ao login"}
        </button>
      </section>
    </div>
  );
}
