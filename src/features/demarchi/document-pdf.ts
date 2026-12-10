import { currentRating } from "./operations-api";
import sherwinLogo from "@/assets/report-sherwin-williams.png";
import pulsarLogo from "@/assets/report-pulsar-one-minimal.png";
import { osLabel, STATUSES, PRIORITIES, teamLabel, locationText, type DemTicket } from "./domain";
import { type DocumentInput, validateDocumentSelection } from "./document-model";

type RGB = [number, number, number];
const M = 15, W = 180, R = M + W, BOTTOM = 276;
const INK: RGB = [24,39,56], MUTED: RGB = [74,95,120], BLUE: RGB = [27,91,151],
  CYAN: RGB = [0,132,163], LINE: RGB = [207,219,231], GREEN: RGB = [32,111,78], RED: RGB = [166,55,63];
function date(value?: string | null) {
  if (!value) return "Não registrado";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.split("-").reverse().join("/");
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "Não registrado" : d.toLocaleString("pt-BR", {timeZone:"America/Sao_Paulo",dateStyle:"short",timeStyle:"short"});
}
async function imageBytes(url:string) {
  const res=await fetch(url);
  if(!res.ok) throw new Error("Não foi possível carregar as marcas do documento.");
  return new Uint8Array(await res.arrayBuffer());
}
export async function buildMaintenanceDocument(input:DocumentInput):Promise<Blob> {
  validateDocumentSelection(input.kind,input.tickets);
  if(!input.issuer.trim()||!input.issuerRole.trim()) throw new Error("Identifique o emissor.");
  const [{jsPDF},pulsar,sherwin]=await Promise.all([import("jspdf"),imageBytes(pulsarLogo),imageBytes(sherwinLogo)]);
  const doc=new jsPDF({orientation:"portrait",unit:"mm",format:"a4",compress:true});
  const certificate=input.kind==="certificate";
  const title=certificate?"Certificado de execução":"Relatório de manutenção";
  doc.setProperties({title,subject:"Sherwin-Williams - Demarchi",author:input.issuer,creator:"Pulsar One"});
  const clean=(value:unknown)=>String(value??"").replace(/\r\n?/g,"\n").replace(/[\u0000-\u0008\u000b-\u001f]/g,"").replace(/[^\u0009\u000a\u0020-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u20ac]/gu,"?");
  let y=32;
  let context="";
  function style(size=10,bold=false,color:RGB=INK) {doc.setFont("helvetica",bold?"bold":"normal");doc.setFontSize(size);doc.setTextColor(...color);}
  function split(value:unknown,width=W,size=10,bold=false):string[] {style(size,bold);return doc.splitTextToSize(clean(value).trim()||"Não informado",width);}
  function fit(img:Uint8Array|string,x:number,top:number,w:number,h:number,align:"left"|"center"|"right"="center") {
    const prop=doc.getImageProperties(img);const scale=Math.min(w/prop.width,h/prop.height);
    const iw=prop.width*scale,ih=prop.height*scale;
    doc.addImage(img,"PNG",x+(align==="left"?0:align==="right"?w-iw:(w-iw)/2),top+(h-ih)/2,iw,ih);
  }
  function rule(x=M,end=R,at=y,color:RGB=LINE,width=.22) {doc.setDrawColor(...color);doc.setLineWidth(width);doc.line(x,at,end,at);}
  function header(first=false) {
    if(first){fit(pulsar,M,5,50,13,"left");fit(sherwin,R-45,4,45,15,"right");}
    rule(M,R,20);style(8,false,MUTED);doc.text("SHERWIN-WILLIAMS  |  DEMARCHI  |  PCM",M,25);
    y=32;
    if(!first&&context){style(9,true,BLUE);doc.text(clean(context),M,y);y+=7;}
  }
  function page(){doc.addPage();header();}
  function ensure(h:number){if(y+h>BOTTOM)page();}
  function paragraph(value:unknown,size=10,bold=false,color:RGB=INK,gap=3) {
    const lines=split(value,W,size,bold);const lh=size*.3528*1.35;
    for(const line of lines){ensure(lh+1);style(size,bold,color);doc.text(line,M,y);y+=lh;}y+=gap;
  }
  function mainTitle(label:string,sub?:string) {
    ensure(25);paragraph(label,23,true,INK,1);
    if(sub)paragraph(sub,10.5,false,MUTED,2);
    rule(M,M+19,y,BLUE,.7);rule(M+21,M+29,y,CYAN,.7);y+=10;
  }
  function heading(label:string) {
    ensure(13);style(13,true);doc.text(clean(label),M,y);
    const end=M+doc.getTextWidth(clean(label))+5;if(end<R)rule(end,R,y-1.2);y+=7;
  }
  function labelAt(label:string,x:number,width:number,top:number,color:RGB) {
    style(8,true,color);doc.text(clean(label.toUpperCase()),x,top);rule(x,x+width,top+1.7);
  }
  function field(label:string,value:unknown,color:RGB=BLUE) {
    ensure(14);labelAt(label,M,W,y,color);y+=6;paragraph(value,10,false,INK,4);
  }
  function paired(left:[string,unknown],right:[string,unknown]) {
    const gap=10,width=(W-gap)/2;
    const l=split(left[1],width),r=split(right[1],width);
    const h=9+Math.max(l.length,r.length)*4.7;
    if(h>100){field(left[0],left[1]);field(right[0],right[1],CYAN);return;}
    ensure(h);labelAt(left[0],M,width,y,BLUE);labelAt(right[0],M+width+gap,width,y,CYAN);
    style();doc.text(l,M,y+6,{lineHeightFactor:1.32});doc.text(r,M+width+gap,y+6,{lineHeightFactor:1.32});y+=h;
  }
  function metadata(){
    const cols=[{x:M,w:49,label:"EMISSÃO (HORÁRIO DE BRASÍLIA)",value:date(input.issuedAt),color:BLUE},
      {x:M+53,w:56,label:"UNIDADE",value:"Sherwin-Williams - Demarchi\nSão Bernardo do Campo - SP",color:CYAN},
      {x:M+114,w:66,label:"EMISSOR",value:input.issuer+"\n"+input.issuerRole,color:BLUE}];
    const values=cols.map(c=>split(c.value,c.w,9.5));const height=13+Math.max(...values.map(l=>l.length))*4.5;
    ensure(height);
    cols.forEach((c,i)=>{rule(c.x,c.x+8,y-4,c.color,.65);style(7.1,true,MUTED);doc.text(c.label,c.x,y);rule(c.x,c.x+c.w,y+1.8);style(9.5);doc.text(values[i],c.x,y+6,{lineHeightFactor:1.3});});y+=height;
  }
  const ordered=[...input.tickets].sort((a,b)=>a.number-b.number);
  header(true);mainTitle(title,certificate?"Registro operacional de conclusão de serviços":"Registro técnico-operacional das ordens de serviço selecionadas");metadata();
  heading("Resumo da seleção");
  const done=ordered.filter(t=>t.status==="concluido").length,canceled=ordered.filter(t=>t.status==="cancelado").length;
  const metrics:[number,string,RGB][]=[[ordered.length,"OS selecionadas",BLUE],[done,"Concluídas",GREEN],[ordered.length-done-canceled,"Em aberto",BLUE],[canceled,"Canceladas",RED]];
  ensure(24);metrics.forEach(([n,label,color],i)=>{const x=M+i*45;
    if(i===1&&done){doc.setFillColor(232,245,238);doc.roundedRect(x+2,y-3,41,20,2,2,"F");}
    if(i>0) {doc.setDrawColor(...LINE);doc.setLineWidth(.2);doc.line(x,y-2,x,y+17);}
    style(22,true,color);doc.text(String(n),x+22.5,y+5,{align:"center"});
    style(9,false,MUTED);doc.text(label,x+22.5,y+12,{align:"center"});
  });y+=26;
  function tableHeader(){ensure(13);style(8,true,MUTED);doc.text("ORDEM DE SERVIÇO",M,y);doc.text("STATUS",M+42,y);doc.text("EQUIPE",M+81,y);doc.text("DESCRIÇÃO",M+109,y);rule(M,R,y+2.5);y+=7;}
  tableHeader();
  for(const t of ordered){
    const statusLines=split(STATUSES[t.status],34,9,true),teamLines=split(teamLabel(t.team),25,9.5),descLines=split(t.title,70,9.5);
    const h=Math.max(10,5+Math.max(statusLines.length,teamLines.length,descLines.length)*4.4);
    if(y+h>BOTTOM){page();heading("Resumo da seleção (continuação)");tableHeader();}
    // Extremely long titles are printed in a normal flowing paragraph rather than clipped.
    if(h>140){paragraph(osLabel(t.number)+" | "+STATUSES[t.status]+" | "+teamLabel(t.team),10,true);paragraph(t.title,9.5);tableHeader();continue;}
    style(11,true);doc.text(osLabel(t.number),M,y);
    const tone:RGB=t.status==="concluido"?GREEN:t.status==="cancelado"?RED:BLUE;
    doc.setFillColor(...(t.status==="concluido"?[232,245,238] as RGB:t.status==="cancelado"?[252,237,238] as RGB:[235,243,250] as RGB));
    doc.roundedRect(M+42,y-4,35,Math.max(7,statusLines.length*4.4+2),2,2,"F");
    style(9,true,tone);doc.text(statusLines,M+44,y,{lineHeightFactor:1.25});
    style(9.5);doc.text(teamLines,M+81,y,{lineHeightFactor:1.3});doc.text(descLines,M+109,y,{lineHeightFactor:1.3});y+=h;rule(M,R,y-2);
  }
  rule(M,R,y-2,BLUE,.45);y+=2;
  paragraph(certificate?"Conforme os registros das OS relacionadas, os serviços descritos estão marcados como concluídos e possuem descrição de execução. O aceite depende da conferência e assinatura do responsável.":"Este documento apresenta a situação registrada no sistema no momento da emissão. Ordens abertas ou canceladas não constituem comprovação de execução.",9,false,MUTED,6);
  function details(t:DemTicket){
    context=osLabel(t.number)+" | Identificação";
    ensure(40);heading("Detalhes da ordem de serviço");
    paragraph(osLabel(t.number)+"  |  "+STATUSES[t.status]+"  |  Criticidade: "+PRIORITIES[t.priority].label,9,false,MUTED,4);
    paired(["Solicitante",t.requester_name],["Abertura",date(t.created_at)]);
    paired(["Local / equipamento",locationText(t.asset_id,input.assets)||input.assets.find(a=>a.id===t.asset_id)?.name||"Não informado"],["Prazo",date(t.deadline)]);
    if(t.location_detail)field("Referência de localização",t.location_detail);
    paired(["Responsável atribuído",input.people.find(p=>p.id===t.assigned_to)?.name||"Não atribuído"],["Encerramento",date(t.completed_at)]);
    paired(["Tipo de atendimento",t.preventive_plan_id?"Preventiva vinculada a plano":"Solicitação de manutenção"],["Programação",date(t.scheduled_for)]);
  }
  function execution(t:DemTicket){
    context=osLabel(t.number)+" | Execução";
    page();mainTitle("Execução, histórico e validação");
    field("Descrição da solicitação",t.description);
    field("Serviço realizado / resolução",t.resolution||"Não registrado",CYAN);
    const rating=currentRating(t,input.ratings||[]);
    if(t.status==="concluido")field("Validação do cliente",rating?"Validado pelo solicitante | Nota "+rating.score+"/5 | "+date(rating.rated_at):"Aguardando avaliação do solicitante",rating?GREEN:BLUE);
    const photos=input.evidence?.[t.id]||[];
    if(photos.length){heading("Evidências fotográficas");for(const photo of photos){
      ensure(77);const image="data:image/jpeg;base64,"+photo.jpeg;
      const props=doc.getImageProperties(image);const factor=Math.min(115/props.width,58/props.height);
      const iw=props.width*factor,ih=props.height*factor;
      doc.addImage(image,"JPEG",M+(W-iw)/2,y,iw,ih);y+=ih+5;
      paragraph((photo.caption||"Registro fotográfico")+" | "+date(photo.created_at),9,false,MUTED,6);
    }}
    const logs=input.logs.filter(l=>l.ticket_id===t.id);
    field("Apontamentos de execução",logs.length?"Total registrado: "+(logs.reduce((n,l)=>n+l.minutes,0)/60).toLocaleString("pt-BR",{maximumFractionDigits:2})+" h":"Nenhum apontamento de horas registrado.");
    for(const l of logs)field(date(l.performed_on)+" | "+(input.people.find(p=>p.id===l.person_id)?.name||"Colaborador não identificado")+" | "+l.minutes+" min",l.description);
    if(input.includeHistory){
      heading("Histórico de movimentações");const events=input.events[t.id]||[];
      if(!events.length)paragraph("Nenhuma movimentação disponível.");
      for(const e of events){ensure(12);doc.setFillColor(...CYAN);doc.circle(M+1,y-1,0.8,"F");style(9.5,true);doc.text(date(e.created_at),M+5,y);y+=5;paragraph(e.actor_name+" | "+e.message,9.5);}
    }
    paragraph("Versão da OS na emissão: "+t.version,9,false,MUTED,5);
  }
  ordered.forEach((t,i)=>{if(i>0){context=osLabel(t.number)+" | Identificação";page();}details(t);
    if(i===0)field("Identificador do documento",input.id,MUTED);execution(t);});
  context="Validação e assinaturas";heading("Validação e assinaturas");
  field("Observações complementares do emissor",input.notes||"Não fornecidas. Diagnósticos, materiais, medições e ensaios não registrados não são presumidos.");
  field("Declaração operacional",certificate?"A conclusão acima corresponde aos registros das OS. A assinatura do recebedor confirma a conferência, quando realizada.":"As informações reproduzem os registros selecionados e as observações fornecidas pelo emissor.",CYAN);
  paragraph("Este documento não substitui laudo técnico, ART, TRT, licenças ou certificações exigíveis. Não constitui declaração de conformidade normativa ou garantia de funcionamento sem inspeção específica.",9,false,INK,6);
  const sw=85,sx=M+95;
  const names=[split(input.issuer,sw,10,true),split(input.recipient||"Representante da unidade",sw,10,true)];
  const role=split(input.issuerRole,sw,9),note=split(input.signature?"Assinatura manuscrita capturada na emissão (não certificada digitalmente).":"Assinatura do emissor a coletar.",sw,8);
  const signatureHeight=43+Math.max(names[0].length*4.5+role.length*4.3+note.length*3.7,names[1].length*4.5+15);
  ensure(signatureHeight);style(8,true,BLUE);doc.text("EMISSOR",M,y);style(8,true,CYAN);doc.text("CONFERÊNCIA E ACEITE",sx,y);
  if(input.signature)fit(input.signature,M,y+4,sw,17);
  y+=24;rule(M,M+sw,y);rule(sx,sx+sw,y);y+=5;
  style(10,true);doc.text(names[0],M+sw/2,y,{align:"center",lineHeightFactor:1.28});doc.text(names[1],sx+sw/2,y,{align:"center",lineHeightFactor:1.28});
  const leftY=y+names[0].length*4.5,rightY=y+names[1].length*4.5;
  style(9,false,MUTED);doc.text(role,M+sw/2,leftY,{align:"center",lineHeightFactor:1.3});
  style(8,false,MUTED);doc.text(note,M+sw/2,leftY+role.length*4.3,{align:"center",lineHeightFactor:1.3});
  doc.text("Conferência e aceite - assinatura a coletar",sx+sw/2,rightY,{align:"center"});doc.text("Data:",sx,rightY+9);rule(sx+12,R,rightY+9);
  const total=doc.getNumberOfPages();
  for(let n=1;n<=total;n++){doc.setPage(n);style(8,false,MUTED);doc.text("Página "+n+" de "+total,R,25,{align:"right"});rule(M,R,283);style(7.5,false,MUTED);doc.text("Pulsar One | Documento operacional | "+input.id.slice(0,8),M,288);doc.text(String(n).padStart(2,"0")+" / "+String(total).padStart(2,"0"),R,288,{align:"right"});}
  return doc.output("blob");
}
