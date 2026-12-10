import { useMemo, useRef, useState } from "react";
import { Award, Download, FileText, LockKeyhole, Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SignaturePad } from "@/components/corretiva/signature-pad";
import { downloadBlob } from "@/lib/download";
import { loadTickets, loadAssets, loadPeople, loadWorklogs, ticketEvents } from "../api";
import { loadRatings, loadEvidence, type Evidence } from "../operations-api";
import { certificateEligible, MAX_DOCUMENT_TICKETS, validateDocumentSelection, type DocumentKind } from "../document-model";
import { locationIndex, osLabel, matchesOsNumber, STATUSES, teamLabel, TEAMS, type DemTicket, type DemAsset, type DemPerson, type DemWorklog } from "../domain";
import { Field, StatusBadge } from "./shared";
import "./document-center.css";

export function DocumentCenter({ tickets, assets, refresh }: {
  tickets: DemTicket[]; assets: DemAsset[]; people: DemPerson[]; logs: DemWorklog[]; refresh: () => unknown;
}) {
  const [kind, setKind] = useState<DocumentKind>("report");
  const [ids, setIds] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [team, setTeam] = useState("");
  const [status, setStatus] = useState("");
  const [issuer, setIssuer] = useState("");
  const [issuerRole, setIssuerRole] = useState("Planejamento e Controle de Manutenção");
  const [recipient, setRecipient] = useState("");
  const [notes, setNotes] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [history, setHistory] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [pageSize, setPageSize] = useState(30);
  const inFlight = useRef(false);
  const locations = useMemo(() => locationIndex(assets), [assets]);
  const eligible = tickets.filter(t => !t.archived_at && (kind === "report" || certificateEligible(t)));
  const selected = eligible.filter(t => ids.includes(t.id));
  const filtered = eligible.filter(t =>
    (!team || t.team === team) && (!status || t.status === status) &&
    (matchesOsNumber(t.number, search) || [osLabel(t.number), t.title, t.requester_name, locations.get(t.asset_id)].join(" ").toLowerCase().includes(search.trim().toLowerCase()))
  ).sort((a,b) => b.number - a.number);
  function changeKind(next: DocumentKind) {
    setKind(next); setIds([]); setStatus(""); setPageSize(30); setConfirmed(false);
  }
  function toggle(id: string) {
    setConfirmed(false);
    setIds(old => old.includes(id) ? old.filter(x => x !== id) : old.length < MAX_DOCUMENT_TICKETS ? [...old,id] : old);
  }
  async function emit(e: React.FormEvent) {
    e.preventDefault();
    if (inFlight.current) return;
    if (!confirmed || !issuer.trim() || !issuerRole.trim()) { toast.error("Identifique o emissor e confirme a revisão."); return; }
    inFlight.current = true; setBusy(true);
    try {
      validateDocumentSelection(kind, selected);
      const { data: allowed, error: permissionError } = await supabase.rpc("dem_can_issue_documents");
      if (permissionError || allowed !== true) throw new Error("Emissão não autorizada.");
      const [freshTickets, freshAssets, freshPeople, freshLogs] = await Promise.all([loadTickets(),loadAssets(),loadPeople(),loadWorklogs()]);
      const fresh = selected.map(t => freshTickets.find(x => x.id === t.id && x.version === t.version));
      if (fresh.some(t => !t)) throw new Error("Uma OS mudou desde a seleção. Atualize e revise antes de emitir.");
      const finalTickets = fresh as DemTicket[];
      validateDocumentSelection(kind, finalTickets);
      const events = history ? Object.fromEntries(await Promise.all(finalTickets.map(async t => [t.id, await ticketEvents(t.id)] as const))) : {};
      const ratings=(await loadRatings()).filter(r=>finalTickets.some(t=>t.id===r.ticket_id));
      const evidence:Record<string,Evidence[]>={};let photoCount=0;
      for(const ticket of finalTickets){const photos=await loadEvidence(ticket.id);photoCount+=photos.length;if(photoCount>24)throw new Error("Este documento contém mais de 24 fotos. Divida as OS em relatórios menores.");evidence[ticket.id]=photos;}
      const id = crypto.randomUUID();
      const { buildMaintenanceDocument } = await import("../document-pdf");
      const blob = await buildMaintenanceDocument({
        id, issuedAt: new Date().toISOString(), kind, tickets: finalTickets, assets: freshAssets,
        people: freshPeople, logs: freshLogs.filter(l => finalTickets.some(t => t.id === l.ticket_id)),
        events, includeHistory: history, issuer: issuer.trim(), issuerRole: issuerRole.trim(),
        recipient: recipient.trim(), notes: notes.trim(), signature, ratings, evidence,
      });
      // No download until the server validates issuer, selected versions and status.
      const { error } = await supabase.rpc("dem_register_document", { p_id: id, p_kind: kind, p_tickets: finalTickets.map(t => ({ id: t.id, version: t.version })) });
      if (error) throw new Error(error.message);
      downloadBlob(blob, `PulsarOne_${kind === "certificate" ? "Certificado" : "Relatorio"}_${id}.pdf`);
      setConfirmed(false); toast.success("Documento registrado e download solicitado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível emitir o documento.");
      void refresh();
    } finally { inFlight.current = false; setBusy(false); }
  }
  return (
    <section className="dem-doc-center">
      <header className="dem-doc-header">
        <div><span className="dem-doc-private"><LockKeyhole size={13}/> Emissão exclusiva</span><h2>Certificados e relatórios</h2><p>Selecione ordens de serviço e gere documentos de manutenção com as marcas Pulsar One e Sherwin-Williams.</p></div>
        <ShieldCheck size={30} strokeWidth={1.5} aria-hidden="true"/>
      </header>
      <form onSubmit={emit}>
        <div className="dem-doc-layout">
          <div className="dem-doc-panel">
            <h3>01 · Tipo de documento</h3>
            <div className="dem-doc-types">
              <button type="button" disabled={busy} aria-pressed={kind === "report"} onClick={() => changeKind("report")}><FileText size={24}/><strong>Relatório de manutenção</strong><small>Qualquer situação de OS</small></button>
              <button type="button" disabled={busy} aria-pressed={kind === "certificate"} onClick={() => changeKind("certificate")}><Award size={24}/><strong>Certificado de execução</strong><small>Somente serviços concluídos</small></button>
            </div>
            <h3>02 · Selecionar OS</h3>
            <div className="dem-doc-filters">
              <label className="dem-doc-search"><Search size={17}/><input aria-label="Buscar OS" placeholder="Número, serviço ou local" value={search} onChange={e => {setSearch(e.target.value);setPageSize(30);}}/></label>
              <select aria-label="Equipe" value={team} onChange={e => {setTeam(e.target.value);setPageSize(30);}}><option value="">Todas as equipes</option>{Object.entries(TEAMS).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select>
              {kind === "report" && <select aria-label="Situação" value={status} onChange={e => {setStatus(e.target.value);setPageSize(30);}}><option value="">Todas as situações</option>{Object.entries(STATUSES).map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select>}
            </div>
            <div className="dem-doc-selection"><strong>{selected.length} de {MAX_DOCUMENT_TICKETS} OS selecionadas</strong><button type="button" disabled={busy || !filtered.length} onClick={() => {setIds(old => [...new Set([...old,...filtered.map(t => t.id)])].slice(0,MAX_DOCUMENT_TICKETS));setConfirmed(false);}}>Selecionar resultados</button><button type="button" disabled={busy || !ids.length} onClick={() => {setIds([]);setConfirmed(false);}}>Limpar</button></div>
            <div className="dem-doc-list">
              {filtered.slice(0,pageSize).map(t => <label key={t.id} className="dem-doc-ticket"><input type="checkbox" checked={ids.includes(t.id)} disabled={busy || (!ids.includes(t.id) && ids.length >= MAX_DOCUMENT_TICKETS)} onChange={() => toggle(t.id)}/><div><small>{osLabel(t.number)} · {teamLabel(t.team)}</small><strong>{t.title}</strong><small>{locations.get(t.asset_id) || "Local não informado"}</small></div><StatusBadge ticket={t}/></label>)}
              {!filtered.length && <p className="dem-doc-empty">Nenhuma OS elegível nesta seleção.</p>}
            </div>
            {filtered.length > pageSize && <button className="dem-btn dem-btn-secondary" type="button" onClick={() => setPageSize(n => n+30)}>Mostrar mais OS</button>}
            {selected.length > 0 && <p className="dem-doc-selected-summary">Selecionadas: {selected.map(t => osLabel(t.number)).join(", ")}</p>}
          </div>
          <div className="dem-doc-panel dem-doc-details">
            <h3>03 · Identificação e revisão</h3>
            <Field label="Nome de quem emite"><input required maxLength={120} disabled={busy} value={issuer} onChange={e => {setIssuer(e.target.value);setConfirmed(false);}} placeholder="Nome completo"/></Field>
            <Field label="Função"><input required maxLength={120} disabled={busy} value={issuerRole} onChange={e => {setIssuerRole(e.target.value);setConfirmed(false);}}/></Field>
            <Field label="Responsável pelo recebimento (opcional)"><input maxLength={120} disabled={busy} value={recipient} onChange={e => {setRecipient(e.target.value);setConfirmed(false);}} placeholder="Nome do representante da unidade"/></Field>
            <Field label="Observações complementares" hint="Registre apenas fatos confirmados: diagnóstico, materiais, testes, pendências e referências técnicas."><textarea rows={4} maxLength={6000} disabled={busy} value={notes} onChange={e => {setNotes(e.target.value);setConfirmed(false);}}/></Field>
            <label className="dem-doc-check"><input type="checkbox" checked={history} disabled={busy} onChange={e => {setHistory(e.target.checked);setConfirmed(false);}}/> Incluir histórico de movimentações</label>
            <h3>04 · Assinatura do emissor</h3>
            <p className="dem-doc-hint">Assine com o dedo ou mouse, ou deixe em branco para assinatura manual. Não assine em nome do cliente.</p>
            <fieldset disabled={busy} className="dem-doc-signature"><SignaturePad value={signature} onChange={v => {setSignature(v);setConfirmed(false);}} height={120}/></fieldset>
            <div className="dem-doc-notice">Documento operacional interno. Não substitui laudo, ART, TRT, licença ou certificação legal exigível. A assinatura desenhada não é uma assinatura digital certificada.</div>
            <label className="dem-doc-check"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e => setConfirmed(e.target.checked)}/> Revisei as informações e autorizo a emissão.</label>
            <button type="submit" className="dem-doc-download" disabled={busy || !selected.length || !confirmed || !issuer.trim() || !issuerRole.trim()}><Download size={19}/>{busy ? "Gerando e validando PDF…" : "Emitir e baixar PDF"}</button>
          </div>
        </div>
      </form>
    </section>
  );
}
