import { lazy,Suspense,useEffect,useId,useMemo,useRef,useState } from "react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { Activity,ArrowRight,BarChart3,Car,ChevronLeft,ChevronRight,PanelLeftClose,PanelLeftOpen,CalendarDays,CheckCircle2,ClipboardList,Clock3,FileText,History,LayoutDashboard,LogOut,Menu,Package,RefreshCw,Search,Star,UserRound,Users,X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PulsarPulseLogo } from "@/components/pulsar-pulse-logo";
import { loadAssets,loadTickets,loadPeople,loadWorklogs } from "./api";
import { isClosed,locationIndex,matchesOsNumber,osLabel,STATUSES,TEAMS,teamLabel,dueState,type DemTicket,type DemAsset } from "./domain";
import { currentRating,loadRatings,type OpsRole,type Rating } from "./operations-api";
import { dateLabel,PriorityBadge,StatusBadge } from "./components/shared";
import { TicketDetail } from "./components/ticket-detail";
import { AdminAccessLoading } from "./components/admin-access-loading";
import { OperationsResources,OperationsAccounts } from "./components/operations-resources";
import "./demarchi.css";
import "./demarchi-premium.css";
import "./client-experience.css";
import "./operations.css";
const Documents=lazy(()=>import("./components/document-center").then(m=>({default:m.DocumentCenter})));
const tabs=[{key:"overview",label:"Visão geral",Icon:LayoutDashboard},{key:"open",label:"Chamados em aberto",Icon:ClipboardList},{key:"history",label:"Histórico de chamados",Icon:History},{key:"stock",label:"EPIs e almoxarifado",Icon:Package},{key:"fleet",label:"Veículos",Icon:Car},{key:"reports",label:"Certificados e relatórios",Icon:FileText,owner:true},{key:"accounts",label:"Gestão de acessos",Icon:Users,owner:true}] as const;
type Tab=typeof tabs[number]["key"];
const localDay=(v:string)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(v));
const normal=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().trim();
const EMPTY:never[]=[];
export function OperationsWorkspace({uid,role,logout}:{uid:string;role:OpsRole;logout:()=>Promise<void>}){
 const owner=role==="owner",qc=useQueryClient();
 const [tab,setTab]=useState<Tab>("overview"),[navOpen,setNavOpen]=useState(false),[connection,setConnection]=useState("CONNECTING"),[selected,setSelected]=useState<string|null>(null);
 const [compact,setCompact]=useState(false),[navSearch,setNavSearch]=useState("");
 const navSearchRef=useRef<HTMLInputElement>(null),focusSearch=useRef(false);
 useEffect(()=>{if(!compact&&focusSearch.current){focusSearch.current=false;navSearchRef.current?.focus();}},[compact]);
 const [now,setNow]=useState(()=>new Date());
 useEffect(()=>{const timer=setInterval(()=>setNow(new Date()),30000);return()=>clearInterval(timer);},[]);
 const prefix=useMemo(()=>["demarchi","ops",uid],[uid]);
 const tickets=useQuery({queryKey:[...prefix,"tickets"],queryFn:loadTickets,refetchInterval:connection==="SUBSCRIBED"?false:15000,retry:false});
 const assets=useQuery({queryKey:[...prefix,"assets"],queryFn:loadAssets,staleTime:300000,retry:false});
 const ratings=useQuery({queryKey:[...prefix,"ratings"],queryFn:()=>loadRatings(),refetchInterval:30000,retry:false});
 const people=useQuery({queryKey:[...prefix,"people"],queryFn:loadPeople,enabled:owner,retry:false});
 const logs=useQuery({queryKey:[...prefix,"logs"],queryFn:loadWorklogs,enabled:owner&&tab==="reports",retry:false});
 const refresh=()=>qc.invalidateQueries({queryKey:prefix});
 useEffect(()=>{let alive=true;let timer:ReturnType<typeof setTimeout>|undefined;const dirty=new Set<string>();const channel=supabase.channel("dem-ops-"+crypto.randomUUID());
 const targets:Record<string,string[]>={dem_tickets:["tickets"],dem_ticket_events:["tickets"],dem_ops_ratings:["ratings"],dem_ops_stock:["stock"],dem_ops_stock_moves:["stock-moves"],dem_ops_vehicles:["vehicles"],dem_ops_vehicle_loans:["loans"]};
 for(const [table,keys] of Object.entries(targets))channel.on("postgres_changes",{schema:"public",table,event:"*"},()=>{if(!alive)return;keys.forEach(k=>dirty.add(k));if(timer===undefined)timer=setTimeout(()=>{timer=undefined;for(const key of dirty)void qc.invalidateQueries({queryKey:[...prefix,key]});dirty.clear();void qc.invalidateQueries({queryKey:["demarchi","events"]});},180);});
 channel.subscribe(status=>{if(!alive)return;setConnection(status);if(status==="SUBSCRIBED")void qc.invalidateQueries({queryKey:prefix});});
 return()=>{alive=false;if(timer!==undefined)clearTimeout(timer);void supabase.removeChannel(channel);};},[qc,prefix]);
 const all=tickets.data||EMPTY,locations=useMemo(()=>locationIndex(assets.data||EMPTY),[assets.data]),review=ratings.data||EMPTY;
 const pending=useMemo(()=>all.filter(t=>!isClosed(t.status)).sort((a,b)=>b.number-a.number),[all]);
 const rated=useMemo(()=>all.map(t=>currentRating(t,review)).filter((v):v is Rating=>!!v),[all,review]);
 const chosen=all.find(t=>t.id===selected);
 function go(next:Tab){setTab(next);setNavOpen(false);setNavSearch("");}
 const error=tickets.error||assets.error||ratings.error;
 // Keep the secure transition visible until the first real dashboard data arrives.
 if(!error&&(tickets.isPending||assets.isPending||ratings.isPending))return <AdminAccessLoading stage="workspace" role={role}/>;
 return <main className={"dem-app dem-ops-app dem-ops-aero "+(compact?"is-compact":"")}><aside className={"dem-ops-sidebar "+(navOpen?"is-open":"")} aria-label="Painel de navegação administrativo">
 <div className="dem-ops-brand"><PulsarPulseLogo className="dem-ops-wordmark"/><PulsarPulseLogo variant="monogram" className="dem-ops-mini-logo"/><small>SHERWIN-WILLIAMS · DEMARCHI</small></div>
 <div className="dem-ops-nav-tools">
  <label className="dem-ops-nav-search"><Search size={16} aria-hidden="true"/><input ref={navSearchRef} aria-label="Pesquisar seção" placeholder="Pesquisar menu" value={navSearch} onChange={e=>setNavSearch(e.target.value)}/></label>
  <button type="button" className="dem-ops-icon dem-ops-compact-search" aria-label="Pesquisar menu" title="Pesquisar menu" onClick={()=>{focusSearch.current=true;setCompact(false);}}><Search size={19}/></button>
  <button type="button" className="dem-ops-icon dem-ops-collapse" aria-label={compact?"Expandir menu":"Recolher menu"} title={compact?"Expandir menu":"Recolher menu"} aria-expanded={!compact} onClick={()=>{setCompact(v=>!v);setNavSearch("");}}>{compact?<PanelLeftOpen size={18}/>:<PanelLeftClose size={18}/>}</button>
 </div>
 <div className="dem-ops-nav-label">GESTÃO DE MANUTENÇÃO</div>
 <nav aria-label="Menu de gestão">{tabs.filter(t=>(!("owner" in t)||owner)&&normal(t.label).includes(normal(navSearch))).map(({key,label,Icon})=><button type="button" key={key} title={label} aria-label={key==="open"?label+" ("+pending.length+")":label} aria-current={tab===key?"page":undefined} onClick={()=>go(key)}><span className="dem-ops-nav-icon" aria-hidden="true"><Icon size={19} strokeWidth={1.65}/></span><span className="dem-ops-nav-text">{label}</span>{key==="open"&&<b aria-hidden="true">{pending.length}</b>}</button>)}</nav>
 <div className="dem-ops-sidebar-foot"><div><span className="dem-ops-account-icon" aria-hidden="true"><UserRound size={19} strokeWidth={1.65}/></span><span><strong>{owner?"Administrador titular":"Gestor operacional"}</strong><small>{owner?"Controle exclusivo de acessos":"Acompanhamento e recursos"}</small></span></div><button type="button" aria-label="Sair" title="Sair" onClick={()=>void logout()}><LogOut size={18} strokeWidth={1.65}/><span className="dem-ops-logout-label">Sair</span></button></div>
 </aside>
 <div className="dem-ops-main"><header className="dem-ops-top"><button className="dem-ops-mobile-menu" type="button" aria-label={navOpen?"Fechar menu":"Abrir menu"} onClick={()=>{setCompact(false);setNavOpen(v=>!v);}}>{navOpen?<X/>:<Menu/>}</button><div><span className="dem-ops-eyebrow">PULSAR ONE · PCM</span><h1>{tab==="overview"?<>{greeting(now)}, <span className="dem-ops-greeting">{owner?"Administrador":"Gestor"}</span></>:tabs.find(t=>t.key===tab)?.label}</h1>{tab==="overview"&&<span style={{color:"var(--dem-muted)",fontSize:12}}>Central de operações · Sherwin-Williams Demarchi</span>}</div><div className="dem-ops-top-actions">{tab==="overview"&&<div className="dem-ops-clock"><strong>{new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",hour:"2-digit",minute:"2-digit"}).format(now)}</strong><small>{new Intl.DateTimeFormat("pt-BR",{timeZone:"America/Sao_Paulo",weekday:"long",day:"numeric",month:"short",year:"numeric"}).format(now)}</small></div>}<span className={"dem-ops-live "+(connection==="SUBSCRIBED"?"":"offline")}><i/>{connection==="SUBSCRIBED"?"Ao vivo":"Atualização periódica"}</span><button className="dem-ops-icon" type="button" aria-label="Atualizar dados" onClick={()=>void refresh()}><RefreshCw size={18}/></button></div></header>
 {error?<div className="dem-ops-panel" role="alert"><p>{error.message}</p><button className="dem-ops-primary" onClick={()=>void refresh()}>Tentar novamente</button></div>:tickets.isPending||assets.isPending||ratings.isPending?<div className="dem-ops-panel" role="status">Carregando dados da operação…</div>:<>
 {tab==="overview"&&<><div className="dem-ops-metrics">{[{label:"Total de chamados",value:all.length,Icon:ClipboardList,tone:"blue"},{label:"Em aberto",value:pending.length,Icon:Clock3,tone:"blue"},{label:"Em execução",value:pending.filter(t=>t.status==="em_execucao").length,Icon:Activity,tone:"blue"},{label:"Prazo vencido",value:pending.filter(t=>dueState(t,now.getTime())==="vencido").length,Icon:Clock3,tone:"amber"},{label:"Aguardando material",value:pending.filter(t=>t.status==="aguardando_material").length,Icon:Package,tone:"amber"},{label:"Concluídos",value:all.filter(t=>t.status==="concluido").length,Icon:CheckCircle2,tone:"green"},{label:"Taxa de conclusão",value:all.length?(all.filter(t=>t.status==="concluido").length/all.length*100).toLocaleString("pt-BR",{maximumFractionDigits:1})+"%":"—",Icon:BarChart3,tone:"green"},{label:"Avaliação média",value:rated.length?(rated.reduce((n,r)=>n+r.score,0)/rated.length).toLocaleString("pt-BR",{maximumFractionDigits:1})+"/5":"—",Icon:Star,tone:"blue"}].map(({label,value,Icon,tone})=><article key={label} data-tone={tone}><Icon size={20}/><small>{label}</small><strong>{value}</strong></article>)}</div>
 <OperationsAnalytics all={all} now={now}/>
 <section className="dem-ops-panel"><header className="dem-ops-section-head"><div><h2>Fila de atendimento {connection==="SUBSCRIBED"?"ao vivo":""}</h2><p>Últimas solicitações abertas e pendentes · {pending.length} no total</p></div><button className="dem-ops-secondary" onClick={()=>go("open")}>Ver fila completa <ArrowRight size={16}/></button></header><TicketTable tickets={pending.slice(0,10)} locations={locations} ratings={review} select={setSelected}/></section>
 <MaintenanceAgenda now={now} pending={pending} select={setSelected}/>
 <section className="dem-ops-panel"><h2>Pendências por equipe</h2><p>Ordens de serviço não encerradas.</p><BarRows rows={[...Object.entries(TEAMS).map(([k,label])=>({label,value:pending.filter(t=>t.team===k).length})),{label:"A classificar",value:pending.filter(t=>!t.team).length}]}/></section></>}
 {(tab==="open"||tab==="history")&&<TicketSearch key={tab} tickets={tab==="open"?pending:all} assets={assets.data||EMPTY} locations={locations} ratings={review} select={setSelected}/>}
 {(tab==="stock"||tab==="fleet")&&<OperationsResources key={tab} tab={tab} prefix={prefix}/>}
 {tab==="accounts"&&owner&&<OperationsAccounts prefix={prefix} people={people.data||EMPTY} refresh={refresh}/>}
 {tab==="reports"&&owner&&<Suspense fallback={<div className="dem-ops-panel">Carregando emissão…</div>}><Documents tickets={all} assets={assets.data||EMPTY} people={people.data||EMPTY} logs={logs.data||EMPTY} refresh={refresh}/></Suspense>}
 </>}
 {chosen&&<TicketDetail key={chosen.id} ticket={chosen} assets={assets.data||EMPTY} people={people.data||EMPTY} logs={logs.data||EMPTY} admin={owner} readOnly={!owner} evidence close={()=>setSelected(null)} refresh={refresh}/>}
 </div></main>;
}


const SP="America/Sao_Paulo";
const numberFormat=new Intl.NumberFormat("pt-BR");
const dayFormatter=new Intl.DateTimeFormat("sv-SE",{timeZone:SP,year:"numeric",month:"2-digit",day:"2-digit"});
function dayKey(d:Date|string){const date=new Date(d);return Number.isFinite(date.getTime())?dayFormatter.format(date):"";}
function greeting(d:Date){const h=Number(new Intl.DateTimeFormat("pt-BR",{timeZone:SP,hour:"numeric",hourCycle:"h23"}).format(d));return h<12?"Bom dia":h<18?"Boa tarde":"Boa noite";}
function keyFor(y:number,m:number,d:number){return [y,String(m+1).padStart(2,"0"),String(d).padStart(2,"0")].join("-");}
const statusColors:Record<string,{light:string;dark:string;edge:string}>={
 aberto:{light:"#9ce7ff",dark:"#268bb6",edge:"#14516b"},
 programado:{light:"#b6e6f2",dark:"#568fa8",edge:"#315b70"},
 em_execucao:{light:"#90e9df",dark:"#269d9b",edge:"#175d62"},
 aguardando_material:{light:"#f4d394",dark:"#bd8847",edge:"#78532e"},
 concluido:{light:"#b4ebca",dark:"#409d77",edge:"#235d49"},
 cancelado:{light:"#c4cdd5",dark:"#788994",edge:"#46545e"}
};
type DailyMovement={date:string;opened:number;closed:number};
function OperationsAnalytics({all,now}:{all:DemTicket[];now:Date}){
 const [period,setPeriod]=useState<7|14|30>(7);
 const today=dayKey(now);
 const counts=useMemo(()=>{
  const days=new Map<string,DailyMovement>();
  for(let n=period-1;n>=0;n--){const d=new Date(today+"T12:00:00-03:00");d.setUTCDate(d.getUTCDate()-n);const date=dayKey(d);days.set(date,{date,opened:0,closed:0});}
  for(const t of all){const opened=days.get(dayKey(t.created_at));if(opened)opened.opened++;if(t.status==="concluido"&&t.completed_at){const closed=days.get(dayKey(t.completed_at));if(closed)closed.closed++;}}
  return Array.from(days.values());
 },[all,today,period]);
 const statuses=useMemo(()=>Object.entries(STATUSES).map(([key,label])=>({key,label,value:all.filter(t=>t.status===key).length,...statusColors[key]})),[all]);
 const opened=counts.reduce((n,d)=>n+d.opened,0),closed=counts.reduce((n,d)=>n+d.closed,0);
 return <div className="dem-aero-analytics">
 <section className="dem-ops-panel dem-aero-chart"><header className="dem-ops-section-head"><div><h2>Movimentação de chamados</h2><p>Entradas e conclusões por dia</p></div><div className="dem-aero-range" role="group" aria-label="Período do gráfico">{([7,14,30] as const).map(n=><button key={n} type="button" aria-pressed={period===n} onClick={()=>setPeriod(n)}>{n} dias</button>)}</div></header>
 <div className="dem-aero-summary"><div><small>Abertos no período</small><strong>{numberFormat.format(opened)}</strong></div><div><small>Concluídos no período</small><strong>{numberFormat.format(closed)}</strong></div></div>
 <div className="dem-aero-legend"><span><i style={{background:"#65c3ed"}}/>Abertos</span><span><i style={{background:"#76d8af"}}/>Concluídos</span></div>
 <MovementChart counts={counts}/>
 <div className="dem-aero-chart-caption">Dados reais das ordens de serviço · conclusões com data registrada · horário de Brasília</div></section>
 <section className="dem-ops-panel dem-aero-chart"><header className="dem-ops-section-head"><div><h2>Total de chamados</h2><p>Distribuição por situação atual</p></div></header>
 <StatusDonut rows={statuses} total={all.length}/>
 <div className="dem-aero-status-list">{statuses.map(r=><div className="dem-aero-status-row" key={r.key}><span><i style={{background:r.light}}/>{r.label}</span><strong>{numberFormat.format(r.value)}</strong><small>{all.length?(r.value/all.length*100).toLocaleString("pt-BR",{maximumFractionDigits:1})+"%":"0%"}</small></div>)}</div>
 <div className="dem-aero-chart-caption">Todos os chamados disponíveis, incluindo cancelados.</div></section>
 </div>;
}
function MovementChart({counts}:{counts:DailyMovement[]}){
 const id=useId().replace(/[^a-zA-Z0-9_-]/g,"");
 const peak=Math.max(1,...counts.flatMap(d=>[d.opened,d.closed]));
 const rough=peak/4,power=10**Math.floor(Math.log10(rough)),step=Math.max(1,Math.ceil(rough/power)*power),max=step*4;
 const width=Math.max(540,counts.length*46+70),height=252,left=44,right=18,top=22,base=206,plotWidth=width-left-right,group=plotWidth/counts.length,bar=Math.min(23,(group-13)/2),depth=5;
 const series=[{key:"opened",label:"Abertos",light:"#a6ecff",dark:"#2d92bf",side:"#246786",top:"#b9f0ff"},{key:"closed",label:"Concluídos",light:"#a6efd0",dark:"#369c76",side:"#24664f",top:"#c2f5df"}] as const;
 return <div className="dem-aero-chart-scroll"><svg className="dem-aero-chart-svg" style={{minWidth:Math.max(440,counts.length*46+70)}} viewBox={"0 0 "+width+" "+height} role="img" aria-label="Gráfico de barras com profundidade: chamados abertos e concluídos por dia">
 <defs>{series.map(v=><linearGradient key={v.key} id={id+v.key} x1="0" y1="0" x2="1" y2="1"><stop stopColor={v.light}/><stop offset=".42" stopColor={v.dark}/><stop offset="1" stopColor={v.dark}/></linearGradient>)}</defs>
 <path d={"M"+left+" "+base+" L"+(left+depth)+" "+(base-depth)+" H"+(width-right+depth)+" L"+(width-right)+" "+base+" Z"} fill="#b0e6f217"/>
 {[0,1,2,3,4].map(i=>{const y=base-(base-top)*i/4;return <g key={i}><line x1={left} x2={width-right} y1={y} y2={y} stroke="#b0e6f2" strokeOpacity={i===0?.3:.13} strokeDasharray={i===0?undefined:"3 5"}/><text x={left-9} y={y+4} textAnchor="end">{numberFormat.format(i*step)}</text></g>;})}
 {counts.map((d,i)=>{const center=left+group*(i+.5);return <g key={d.date}><text x={center} y={base+20} textAnchor="middle">{d.date.slice(8)}/{d.date.slice(5,7)}</text>{series.map((v,j)=>{const value=d[v.key],h=value/max*(base-top),x=center+(j===0?-bar-3:3),y=base-h;return <g key={v.key} tabIndex={0} aria-label={d.date+" · "+v.label+": "+value}><title>{d.date} · {v.label}: {value}</title>{value>0&&<><path d={"M"+(x+bar)+" "+y+" l"+depth+" -"+depth+" v"+h+" l-"+depth+" "+depth+" Z"} fill={v.side}/><path d={"M"+x+" "+y+" l"+depth+" -"+depth+" h"+bar+" l-"+depth+" "+depth+" Z"} fill={v.top}/><rect className="dem-aero-bar-front" x={x} y={y} width={bar} height={h} rx=".8" fill={"url(#"+id+v.key+")"}/><line x1={x+.5} x2={x+.5} y1={y+1} y2={base} stroke="#e7fbff" strokeOpacity=".38"/></>}{counts.length<=14&&<text x={x+bar/2} y={Math.max(10,y-9)} textAnchor="middle" style={{fontSize:10,fill:value?"#d9eff8":"#87a9ba"}}>{value}</text>}</g>;})}</g>;})}
 </svg></div>;
}
function StatusDonut({rows,total}:{rows:{key:string;label:string;value:number;light:string;dark:string;edge:string}[];total:number}){
 const id=useId().replace(/[^a-zA-Z0-9_-]/g,""),r=72,circ=2*Math.PI*r;
 let offset=0;
 const arcs=rows.filter(v=>v.value>0).map(v=>{const length=total?v.value/total*circ:0;const arc={...v,length,offset};offset+=length;return arc;});
 return <svg className="dem-aero-donut" viewBox="0 0 260 226" role="img" aria-label={"Total de "+total+" chamados. "+rows.map(v=>v.label+": "+v.value).join(", ")}>
 <defs>{arcs.map(v=><linearGradient id={id+v.key} key={v.key} x1="0" y1="0" x2="1" y2="1"><stop stopColor={v.light}/><stop offset=".55" stopColor={v.dark}/><stop offset="1" stopColor={v.dark}/></linearGradient>)}</defs>
 <ellipse cx="130" cy="201" rx="91" ry="8" fill="#001420" opacity=".34"/>
 <circle cx="130" cy="119" r={r} fill="none" stroke="#0a2434" strokeWidth="32"/>
 {arcs.map(v=><circle key={"depth"+v.key} cx="130" cy="119" r={r} fill="none" stroke={v.edge} strokeWidth="32" strokeDasharray={v.length+" "+Math.max(0,circ-v.length)} strokeDashoffset={-v.offset} transform="rotate(-90 130 119)"/>)}
 <circle cx="130" cy="109" r={r} fill="none" stroke="#8db7c629" strokeWidth="32"/>
 {arcs.map(v=><circle key={v.key} cx="130" cy="109" r={r} fill="none" stroke={"url(#"+id+v.key+")"} strokeWidth="32" strokeDasharray={v.length+" "+Math.max(0,circ-v.length)} strokeDashoffset={-v.offset} transform="rotate(-90 130 109)"><title>{v.label}: {v.value}</title></circle>)}
 <circle cx="130" cy="109" r="87.5" fill="none" stroke="#d5f4ff" strokeOpacity=".26"/>
 <circle cx="130" cy="109" r="56.5" fill="none" stroke="#d5f4ff" strokeOpacity=".18"/>
 <text className="dem-aero-total" x="130" y="111" textAnchor="middle">{numberFormat.format(total)}</text><text x="130" y="130" textAnchor="middle">CHAMADOS</text>
 </svg>;
}
function MaintenanceAgenda({now,pending,select}:{now:Date;pending:DemTicket[];select:(id:string)=>void}){
 const today=dayKey(now),[y,m]=today.split("-").map(Number);
 const [month,setMonth]=useState({y,m:m-1}),[day,setDay]=useState(today);
 const dated=useMemo(()=>pending.flatMap(t=>{const dates=[...new Set([dayKey(t.deadline),t.scheduled_for?dayKey(t.scheduled_for):""].filter(Boolean))];return dates.map(date=>({ticket:t,date}));}),[pending]);
 const agenda=dated.filter(t=>t.date===day).sort((a,b)=>(a.ticket.scheduled_for||a.ticket.deadline).localeCompare(b.ticket.scheduled_for||b.ticket.deadline));
 const deadlineList=useMemo(()=>pending.filter(t=>t.deadline).slice().sort((a,b)=>a.deadline.localeCompare(b.deadline)).slice(0,5),[pending]);
 const scheduledDays=new Set(dated.map(t=>t.date)),blanks=new Date(Date.UTC(month.y,month.m,1)).getUTCDay(),days=new Date(Date.UTC(month.y,month.m+1,0)).getUTCDate();
 const monthLabel=new Intl.DateTimeFormat("pt-BR",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(Date.UTC(month.y,month.m,1)));
 function shiftMonth(delta:number){const d=new Date(Date.UTC(month.y,month.m+delta,1));setMonth({y:d.getUTCFullYear(),m:d.getUTCMonth()});setDay(keyFor(d.getUTCFullYear(),d.getUTCMonth(),1));}
 return <div className="dem-aero-support">
 <section className="dem-ops-panel"><h2><CalendarDays size={17}/> Calendário operacional</h2><div className="dem-ops-cal-head"><button type="button" aria-label="Mês anterior" onClick={()=>shiftMonth(-1)}><ChevronLeft size={17}/></button><strong style={{textTransform:"capitalize",fontWeight:500}}>{monthLabel}</strong><button type="button" aria-label="Próximo mês" onClick={()=>shiftMonth(1)}><ChevronRight size={17}/></button></div><div className="dem-ops-cal-grid">{["D","S","T","Q","Q","S","S"].map((d,i)=><small key={i}>{d}</small>)}{Array.from({length:blanks},(_,i)=><span key={"empty"+i}/>)}{Array.from({length:days},(_,i)=>{const date=keyFor(month.y,month.m,i+1);return <button type="button" key={date} aria-label={date+(scheduledDays.has(date)?" — com chamados":"")} aria-pressed={day===date} data-today={today===date} onClick={()=>setDay(date)}>{i+1}{scheduledDays.has(date)&&<i/>}</button>;})}</div><button type="button" className="dem-ops-secondary" style={{marginTop:10}} onClick={()=>{setMonth({y,m:m-1});setDay(today);}}>Hoje</button></section>
 <section className="dem-ops-panel"><h2><Clock3 size={17}/> Agenda de manutenção</h2><p>{day.split("-").reverse().join("/")} · {agenda.length} chamados</p><div className="dem-ops-agenda">{agenda.map(({ticket:t})=><button type="button" key={t.id} onClick={()=>select(t.id)}><small>{osLabel(t.number)} · {t.scheduled_for&&dayKey(t.scheduled_for)===day?"Programado":"Prazo"}</small><strong>{t.title}</strong><small>{teamLabel(t.team)} · {STATUSES[t.status]}</small></button>)}{!agenda.length&&<p>Nenhum chamado pendente previsto para esta data.</p>}</div></section>
 <section className="dem-ops-panel"><h2><ClipboardList size={17}/> Prazos prioritários</h2><div className="dem-ops-agenda">{deadlineList.map(t=><button type="button" key={t.id} data-critical={dueState(t,now.getTime())==="vencido"} onClick={()=>select(t.id)}><small>{osLabel(t.number)} · {dateLabel(t.deadline)}</small><strong>{t.title}</strong><small>{dueState(t,now.getTime())==="vencido"?"Prazo vencido":dueState(t,now.getTime())==="vence_hoje"?"Vence em até 24h":"No prazo"}</small></button>)}{!deadlineList.length&&<p>Nenhum prazo pendente.</p>}</div></section>
 </div>;
}

function BarRows({rows}:{rows:{label:string;value:number}[]}){const max=Math.max(1,...rows.map(x=>x.value));return <div className="dem-ops-bars">{rows.map(row=><div key={row.label}><span>{row.label}</span><div className="dem-ops-track"><i style={{width:row.value/max*100+"%"}}/></div><strong>{row.value}</strong></div>)}</div>;}
function TicketSearch({tickets,assets,locations,ratings,select}:{tickets:DemTicket[];assets:DemAsset[];locations:Map<string,string>;ratings:Rating[];select:(id:string)=>void}){
 const [search,setSearch]=useState(""),[building,setBuilding]=useState(""),[start,setStart]=useState(""),[end,setEnd]=useState(""),[status,setStatus]=useState(""),[page,setPage]=useState(0);
 const results=useMemo(()=>tickets.filter(t=>{const day=localDay(t.created_at),location=locations.get(t.asset_id)||"";return (!status||t.status===status)&&(!start||day>=start)&&(!end||day<=end)&&(!building||location.split(" / ")[0]===building)&&(matchesOsNumber(t.number,search)||normal([osLabel(t.number),t.title,t.requester_name,location,teamLabel(t.team),dateLabel(t.created_at)].join(" ")).includes(normal(search)));}).sort((a,b)=>b.number-a.number),[tickets,locations,status,start,end,building,search]);
 return <section className="dem-ops-panel"><h2>Consultar ordens de serviço</h2><div className="dem-ops-filters"><label><span>Pesquisar</span><div className="dem-ops-search"><Search size={17}/><input value={search} placeholder="OS, nome, prédio, serviço ou data" onChange={e=>{setSearch(e.target.value);setPage(0);}}/></div></label><label>Prédio<select value={building} onChange={e=>{setBuilding(e.target.value);setPage(0);}}><option value="">Todos</option>{assets.filter(a=>a.kind==="predio").map(a=><option key={a.id} value={a.name}>{a.name}</option>)}</select></label><label>Situação<select value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}><option value="">Todas</option>{Object.entries(STATUSES).map(([key,v])=><option key={key} value={key}>{v}</option>)}</select></label><label>De<input type="date" value={start} max={end||undefined} onChange={e=>{setStart(e.target.value);setPage(0);}}/></label><label>Até<input type="date" value={end} min={start||undefined} onChange={e=>{setEnd(e.target.value);setPage(0);}}/></label></div><p>{results.length} registros encontrados</p><TicketTable tickets={results.slice(page*25,(page+1)*25)} locations={locations} ratings={ratings} select={select}/><div className="dem-ops-pagination"><button disabled={!page} onClick={()=>setPage(n=>n-1)}>Anterior</button><span>Página {page+1} de {Math.max(1,Math.ceil(results.length/25))}</span><button disabled={(page+1)*25>=results.length} onClick={()=>setPage(n=>n+1)}>Próxima</button></div></section>;
}
function TicketTable({tickets,locations,ratings,select}:{tickets:DemTicket[];locations:Map<string,string>;ratings:Rating[];select:(id:string)=>void}){
 return <div className="dem-ops-table-wrap"><table className="dem-ops-table"><thead><tr><th>Ordem / serviço</th><th>Solicitante e local</th><th>Equipe</th><th>Criticidade</th><th>Situação</th><th>Validação</th><th/></tr></thead><tbody>{tickets.map(t=>{const rating=currentRating(t,ratings);return <tr key={t.id}><td><small>{osLabel(t.number)} · {dateLabel(t.created_at,true)}</small><strong>{t.title}</strong></td><td>{t.requester_name}<small>{locations.get(t.asset_id)}</small></td><td>{teamLabel(t.team)}</td><td><PriorityBadge value={t.priority}/></td><td><StatusBadge ticket={t}/></td><td>{rating?<span className="dem-ops-validated"><Star size={15} fill="currentColor"/> {rating.score}/5 · Validado</span>:t.status==="concluido"?"Aguardando avaliação":"—"}</td><td><button className="dem-ops-secondary" onClick={()=>select(t.id)}>Abrir <ArrowRight size={15}/></button></td></tr>})}</tbody></table>{!tickets.length&&<div className="dem-ops-empty"><CheckCircle2 size={28}/><p>Nenhum chamado nesta seleção.</p></div>}</div>;
}
