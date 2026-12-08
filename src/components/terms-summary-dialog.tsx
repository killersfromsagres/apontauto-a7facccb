import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { KeyRound, FileCheck2, Database, ShieldAlert, LockKeyhole, Scale, ArrowUpRight, ShieldCheck } from "lucide-react";
import { TERMS_VERSION, PRIVACY_VERSION } from "@/lib/auth/terms";

const BLOCKS = [
  {
    icon: KeyRound,
    title: "Acesso individual",
    text: "Use somente sua conta e os módulos autorizados. Não compartilhe senhas ou sessões; encerre o acesso em dispositivos compartilhados.",
  },
  {
    icon: FileCheck2,
    title: "Registros e confidencialidade",
    text: "Registre informações verdadeiras. Anexe somente arquivos necessários e autorizados, sem expor dados sensíveis ou informações industriais sigilosas.",
  },
  {
    icon: Database,
    title: "Dados e finalidade",
    text: "Dados de conta, registros operacionais e logs podem ser tratados para manutenção, suporte e auditoria. Fornecedores técnicos necessários podem participar desse tratamento.",
  },
  {
    icon: ShieldAlert,
    title: "Segurança e incidentes",
    text: "Respeite as permissões e comunique suspeitas de acesso indevido à administração. O sistema não substitui procedimentos de emergência ou validações técnicas.",
  },
  {
    icon: LockKeyhole,
    title: "Privacidade e LGPD",
    text: "Você pode solicitar acesso, correção e outros direitos previstos em lei pelo canal de privacidade da organização ou pela página de contato. A retenção e a eliminação dependem da base legal aplicável.",
  },
  {
    icon: Scale,
    title: "Aceite e responsabilidades",
    text: "O aceite refere-se às condições de uso e à ciência da política de privacidade; não é consentimento genérico para outros tratamentos nem renúncia a direitos legais.",
  },
];

export function TermsSummaryDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="pulsar-terms-dialog">
        <header className="pulsar-terms-header">
          <div className="pulsar-terms-heading-icon"><ShieldCheck size={23} strokeWidth={1.65} aria-hidden /></div>
          <div className="min-w-0">
            <p className="pulsar-terms-eyebrow">Pulsar One · Uso responsável</p>
            <DialogTitle className="pulsar-terms-title">Termos e privacidade</DialogTitle>
            <DialogDescription className="pulsar-terms-version">
              Termos v{TERMS_VERSION} · Privacidade v{PRIVACY_VERSION}
            </DialogDescription>
          </div>
        </header>
        <div className="pulsar-terms-scroll" tabIndex={0} role="region" aria-label="Resumo das condições de uso">
          <p className="pulsar-terms-intro">Conheça as condições essenciais para utilizar a plataforma. Este resumo não substitui os documentos completos.</p>
          <ul className="pulsar-terms-list">
            {BLOCKS.map(({ icon: Icon, title, text }) => (
              <li key={title}>
                <Icon size={18} strokeWidth={1.7} aria-hidden />
                <div className="min-w-0">
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ul>
          <p className="pulsar-terms-note">O aceite é solicitado no login, separadamente deste resumo. Fechar esta janela não significa aceitar os termos.</p>
        </div>
        <footer className="pulsar-terms-footer">
          <div className="pulsar-terms-links" aria-label="Documentos completos">
            <a href="/termos" target="_blank" rel="noopener noreferrer">Termos completos <ArrowUpRight size={13} aria-hidden /></a>
            <a href="/privacidade" target="_blank" rel="noopener noreferrer">Política de Privacidade <ArrowUpRight size={13} aria-hidden /></a>
            <a href="/contato" target="_blank" rel="noopener noreferrer">Contato <ArrowUpRight size={13} aria-hidden /></a>
          </div>
          <Button type="button" className="pulsar-terms-close" onClick={() => onOpenChange(false)}>Voltar ao login</Button>
        </footer>
      </DialogContent>
    </Dialog>
  );
}
