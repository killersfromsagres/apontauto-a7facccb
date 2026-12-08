import { useId } from "react";
import { ArrowLeft, Loader2 } from "lucide-react";

/** Visual presentation only. Authentication and profile access checks remain upstream. */
export function InactiveAccessNotice({ onReturn, busy = false }: {
  onReturn: () => void;
  busy?: boolean;
}) {
  return (
    <div className="dem-client-container dem-inactive-container">
      <section className="dem-inactive-panel" aria-labelledby="dem-inactive-title">
        <RubySecurityEmblem />
        <div className="dem-inactive-copy" role="alert">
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

const SHIELD = "M50 7C63 17 79 23 92 27V53C92 77 75 94 50 105C25 94 8 77 8 53V27C21 23 37 17 50 7Z";
const INNER_SHIELD = "M50 15C63 24 74 28 84 33V53C84 72 70 87 50 96C30 87 16 72 16 53V33C26 28 37 24 50 15Z";
const SHACKLE = "M36 49V38a14 14 0 0 1 28 0v11";

function RubySecurityEmblem() {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (name: string) => `dem-ruby-${uid}-${name}`;
  const paint = (name: string) => `url(#${id(name)})`;
  return (
    <div className="dem-inactive-emblem" aria-hidden="true">
      <svg viewBox="0 0 100 112" fill="none" focusable="false">
        <defs>
          <linearGradient id={id("rim")} x1="8" y1="8" x2="88" y2="105" gradientUnits="userSpaceOnUse">
            <stop stopColor="#fff0f2" />
            <stop offset=".19" stopColor="#ff9ca9" />
            <stop offset=".43" stopColor="#f04c61" />
            <stop offset=".69" stopColor="#8c142d" />
            <stop offset="1" stopColor="#ff8796" />
          </linearGradient>
          <linearGradient id={id("ruby")} x1="17" y1="13" x2="73" y2="107" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ff8192" stopOpacity=".56" />
            <stop offset=".36" stopColor="#c52843" stopOpacity=".36" />
            <stop offset=".67" stopColor="#780e2b" stopOpacity=".52" />
            <stop offset="1" stopColor="#e33e55" stopOpacity=".43" />
          </linearGradient>
          <linearGradient id={id("lock")} x1="30" y1="47" x2="70" y2="81" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ff4a4a" />
            <stop offset=".30" stopColor="#f10c26" />
            <stop offset=".72" stopColor="#b00018" />
            <stop offset="1" stopColor="#f52b39" />
          </linearGradient>
          <linearGradient id={id("lockRim")} x1="30" y1="25" x2="70" y2="81" gradientUnits="userSpaceOnUse">
            <stop stopColor="#ffb5b8" />
            <stop offset=".28" stopColor="#ff535e" />
            <stop offset=".60" stopColor="#da001d" />
            <stop offset="1" stopColor="#ff686e" />
          </linearGradient>
          <linearGradient id={id("shine")}>
            <stop stopColor="#fff" stopOpacity="0" />
            <stop offset=".36" stopColor="#ff97aa" stopOpacity=".10" />
            <stop offset=".5" stopColor="#fff4f5" stopOpacity=".85" />
            <stop offset=".59" stopColor="#ffb8c4" stopOpacity=".25" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <linearGradient id={id("bevel")} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="#fff5f6" stopOpacity=".48" />
            <stop offset="1" stopColor="#ffc5cd" stopOpacity="0" />
          </linearGradient>
          <clipPath id={id("clip")}><path d={SHIELD} /></clipPath>
        </defs>
        <path d={SHIELD} fill="#740f28" opacity=".25" transform="translate(0 2)" />
        <path d={SHIELD} fill={paint("ruby")} stroke={paint("rim")} strokeWidth="2.6" strokeLinejoin="round" />
        <path d={INNER_SHIELD} stroke="#ffc0cb" strokeOpacity=".42" strokeWidth=".9" />
        <g clipPath={paint("clip")}>
          <path d="M2 9H98V38C77 28 44 47 2 53Z" fill={paint("bevel")} />
          <path d="M11 81Q49 107 90 80L94 111H6Z" fill="#fa5873" opacity=".12" />
          <path d={SHACKLE} stroke="#760018" strokeWidth="7" strokeLinecap="round" />
          <path d={SHACKLE} stroke={paint("lockRim")} strokeWidth="4.5" strokeLinecap="round" />
          <rect x="29" y="49" width="42" height="34" rx="7" fill="#590014" opacity=".45" />
          <rect x="29" y="47" width="42" height="34" rx="7" fill={paint("lock")} stroke={paint("lockRim")} strokeWidth="1.6" />
          <path d="M33 52Q50 47 67 52" stroke="#ffc4c5" strokeOpacity=".85" strokeWidth="1.2" strokeLinecap="round" />
          <path d="M50 57a4.5 4.5 0 0 0-2 8.5l-1.5 6h7l-1.5-6A4.5 4.5 0 0 0 50 57Z" fill="#590014" stroke="#ff7479" strokeWidth=".7" />
          <g className="dem-ruby-icon-beam">
            <path d="M-32 -5H8L-43 117H-83Z" fill={paint("shine")} />
            <path d="M-12 -5L-63 117" stroke="#fff4f4" strokeOpacity=".8" strokeWidth="1.5" />
          </g>
        </g>
        <path className="dem-ruby-icon-trace" d={SHIELD} pathLength="100" stroke="#fff0f3" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    </div>
  );
}
