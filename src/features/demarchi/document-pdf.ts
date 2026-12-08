import sherwinLogo from "@/assets/report-sherwin-williams.png";
import { osLabel, STATUSES, PRIORITIES, teamLabel, locationText } from "./domain";
import { type DocumentInput, validateDocumentSelection } from "./document-model";

const M = 17, W = 176, BOTTOM = 274;
function date(value?: string | null) {
  if (!value) return "Não registrado";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join("/");
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "Não registrado" : d.toLocaleString("pt-BR", { timeZone:"America/Sao_Paulo", dateStyle:"short", timeStyle:"short" });
}
async function imageBytes(url:string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error("Não foi possível carregar as marcas do documento.");
  return new Uint8Array(await res.arrayBuffer());
}
export async function buildMaintenanceDocument(input: DocumentInput): Promise<Blob> {
  validateDocumentSelection(input.kind,input.tickets);
  if (!input.issuer.trim() || !input.issuerRole.trim()) throw new Error("Identifique o emissor.");
  const [{jsPDF}, pulsar, sherwin] = await Promise.all([import("jspdf"),imageBytes("/pulsar-one-oficial.png"),imageBytes(sherwinLogo)]);
  const doc = new jsPDF({orientation:"portrait",unit:"mm",format:"a4",compress:true});
  const certificate = input.kind === "certificate";
  const title = certificate ? "Certificado de execução" : "Relatório de manutenção";
  doc.setProperties({title,subject:"Sherwin-Williams - Demarchi",author:input.issuer,creator:"Pulsar One"});
  let y = 43;
  const clean = (value: unknown) => String(value ?? "").replace(/\r\n?/g,"\n").replace(/[\u0000-\u0008\u000b-\u001f]/g,"").replace(/[^\u0009\u000a\u0020-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u20ac]/gu,"?");
  function fit(img: Uint8Array|string,x:number,top:number,w:number,h:number) {
    const prop = doc.getImageProperties(img);
    const scale = Math.min(w/prop.width,h/prop.height);
    const iw = prop.width*scale, ih=prop.height*scale;
    doc.addImage(img,"PNG",x+(w-iw)/2,top+(h-ih)/2,iw,ih);
  }
  function header() {
    doc.setFillColor(13,36,56);doc.rect(0,0,210,30,"F");
    fit(pulsar,M,6,76,17);
    doc.setFillColor(255,255,255);doc.roundedRect(127,5,66,20,2,2,"F");
    fit(sherwin,130,7,60,16);
    doc.setFillColor(28,139,183);doc.rect(0,30,210,1.3,"F");
    doc.setTextColor(80,105,125);doc.setFont("helvetica","normal");doc.setFontSize(8);
    doc.text("SHERWIN-WILLIAMS  |  DEMARCHI  |  PCM",M,37);
    y=44;
  }
  function page() {doc.addPage();header();}
  function ensure(h:number) {if(y+h>BOTTOM) page();}
  function paragraph(value:unknown,size=10,bold=false,color:[number,number,number]=[36,52,68]) {
    doc.setFont("helvetica",bold?"bold":"normal");doc.setFontSize(size);
    const lines: string[] = doc.splitTextToSize(clean(value).trim() || "Não informado",W);
    const lineHeight=size*.3528*1.32;
    for(const line of lines){ensure(lineHeight+1);doc.setFont("helvetica",bold?"bold":"normal");doc.setFontSize(size);doc.setTextColor(...color);doc.text(line,M,y);y+=lineHeight;}
    y+=2;
  }
  function heading(label:string) {
    ensure(16);
    doc.setFillColor(237,244,249);doc.rect(M,y-4,W,8,"F");
    doc.setFont("helvetica","bold");doc.setTextColor(22,77,111);doc.setFontSize(10);doc.text(clean(label),M+3,y+1);
    y+=11;
  }
  function field(label:string,value:unknown) {ensure(14);paragraph(label,8,true,[86,106,123]);paragraph(value);}
  function line() {ensure(5);doc.setDrawColor(211,224,234);doc.line(M,y,193,y);y+=6;}
  const ordered=[...input.tickets].sort((a,b)=>a.number-b.number);
  header();
  paragraph(title,24,true,[13,36,56]);
  paragraph(certificate?"Registro operacional de conclusão de serviços":"Registro técnico-operacional das ordens de serviço selecionadas",11,false,[80,105,125]);
  line();
  field("Identificador do documento",input.id);
  field("Emissão (horário de Brasília)",date(input.issuedAt));
  field("Unidade","Sherwin-Williams - Demarchi | São Bernardo do Campo - SP");
  field("Emissor",input.issuer+" | "+input.issuerRole);
  heading("01  |  Resumo da seleção");
  const done=ordered.filter(t=>t.status==="concluido").length;
  const canceled=ordered.filter(t=>t.status==="cancelado").length;
  paragraph(`${ordered.length} OS selecionadas  |  ${done} concluídas  |  ${ordered.length-done-canceled} em aberto  |  ${canceled} canceladas`,10,true);
  paragraph(certificate?"Conforme os registros das OS relacionadas, os serviços descritos estão marcados como concluídos e possuem descrição de execução. O aceite da unidade depende da conferência e assinatura do responsável.":"Este documento apresenta a situação registrada no sistema no momento da emissão. Ordens abertas ou canceladas não constituem comprovação de execução.");
  for(const t of ordered) {ensure(12);paragraph(`${osLabel(t.number)}  |  ${STATUSES[t.status]}  |  ${teamLabel(t.team)}`,10,true);paragraph(t.title,9);}
  for(const t of ordered) {
    page();
    paragraph(osLabel(t.number),20,true,[13,36,56]);
    paragraph(t.title,15,true);
    paragraph(`${STATUSES[t.status]}  |  Equipe: ${teamLabel(t.team)}  |  Criticidade: ${PRIORITIES[t.priority].label}`,10,true,[22,100,134]);
    heading("Identificação e programação");
    field("Solicitante",t.requester_name);
    field("Local / equipamento",locationText(t.asset_id,input.assets)||input.assets.find(a=>a.id===t.asset_id)?.name||"Não informado");
    if(t.location_detail)field("Referência de localização",t.location_detail);
    field("Responsável atribuído",input.people.find(p=>p.id===t.assigned_to)?.name||"Não atribuído");
    field("Abertura / prazo",date(t.created_at)+"  |  "+date(t.deadline));
    field("Programação / encerramento",date(t.scheduled_for)+"  |  "+date(t.completed_at));
    field("Tipo de atendimento",t.preventive_plan_id?"Preventiva vinculada a plano":"Solicitação de manutenção");
    heading("Solicitação e execução");
    field("Descrição da solicitação",t.description);
    field("Serviço realizado / resolução",t.resolution||"Não registrado");
    heading("Apontamentos de execução");
    const logs=input.logs.filter(l=>l.ticket_id===t.id);
    paragraph(logs.length?`Total registrado: ${(logs.reduce((n,l)=>n+l.minutes,0)/60).toLocaleString("pt-BR",{maximumFractionDigits:2})} h`:"Nenhum apontamento de horas registrado.");
    for(const l of logs){field(date(l.performed_on)+" | "+(input.people.find(p=>p.id===l.person_id)?.name||"Colaborador não identificado")+" | "+l.minutes+" min",l.description);}
    if(input.includeHistory){
      heading("Histórico de movimentações");
      const events=input.events[t.id]||[];
      if(!events.length)paragraph("Nenhuma movimentação disponível.");
      for(const e of events){field(date(e.created_at)+" | "+e.actor_name,e.message);}
    }
    paragraph("Versão da OS na emissão: "+t.version,8,false,[86,106,123]);
  }
  page();
  heading("Validação e assinaturas");
  field("Observações complementares do emissor",input.notes||"Não fornecidas. Diagnósticos, materiais, medições e ensaios não registrados não são presumidos.");
  paragraph(certificate?"Declaração operacional: a conclusão acima corresponde aos registros das OS. A assinatura do recebedor confirma a conferência, quando realizada.":"Declaração operacional: as informações reproduzem os registros selecionados e as observações fornecidas pelo emissor.");
  paragraph("Este documento não substitui laudo técnico, ART, TRT, licenças ou certificações exigíveis. Não constitui declaração de conformidade normativa ou garantia de funcionamento sem inspeção específica.",9,false,[86,106,123]);
  ensure(70);
  if(input.signature)fit(input.signature,M,y,100,22);
  y+=25;doc.setDrawColor(122,148,165);doc.line(M,y,M+112,y);y+=5;
  paragraph(input.issuer,10,true);paragraph(input.issuerRole,9);paragraph(input.signature?"Assinatura manuscrita capturada na emissão (não certificada digitalmente).":"Assinatura do emissor a coletar.",8,false,[86,106,123]);
  ensure(38);y+=17;doc.line(M,y,M+112,y);y+=5;
  paragraph(input.recipient||"Representante da unidade",10,true);paragraph("Conferência e aceite - assinatura e data a coletar",9);
  const total=doc.getNumberOfPages();
  for(let p=1;p<=total;p++){doc.setPage(p);doc.setDrawColor(213,225,234);doc.line(M,281,193,281);doc.setFont("helvetica","normal");doc.setFontSize(7);doc.setTextColor(91,111,128);doc.text("Pulsar One | Documento operacional | "+input.id.slice(0,8),M,286);doc.text(`Página ${p} de ${total}`,193,286,{align:"right"});}
  return doc.output("blob");
}
