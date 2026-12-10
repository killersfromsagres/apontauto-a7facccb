import { lazy,Suspense,useEffect,useMemo,useRef,useState } from "react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { Activity,ArrowRight,BarChart3,Car,CheckCircle2,ClipboardList,Clock3,FileText,History,KeyRound,LayoutDashboard,LogOut,Menu,Package,RefreshCw,Search,ShieldCheck,Star,UserRound,Users,X } from "lucide-react";
import { toast } from "sonner";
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
 function go(next:Tab){setTab(next);setNavOpen(false);}
 const error=tickets.error||assets.error||ratings.error;
 // Keep the secure transition visible until the first real dashboard data arrives.
 if(!error&&(tickets.isPending||assets.isPending||ratings.isPending))return <AdminAccessLoading stage="workspace" role={role}/>;
 return <main className="dem-app dem-ops-app"><aside className={"dem-ops-sidebar "+(navOpen?"is-open":"")}><div className="dem-ops-brand"><PulsarPulseLogo/><small>SHERWIN-WILLIAMS · DEMARCHI</small></div><div className="dem-ops-nav-label">GESTÃO DE MANUTENÇÃO</div><nav aria-label="Menu de gestão">{tabs.filter(t=>!("owner" in t)||owner).map(({key,label,Icon})=><button type="button" key={key} aria-current={tab===key?"page":undefined} onClick={()=>go(key)}><Icon size={19}/><span>{label}</span>{key==="open"&&<b>{pending.length}</b>}</button>)}</nav><div className="dem-ops-sidebar-foot"><div><UserRound size={21}/><span><strong>{owner?"Administrador titular":"Gestor operacional"}</strong><small>{owner?"Controle exclusivo de acessos":"Acompanhamento e recursos"}</small></span></div><button type="button" onClick={()=>void logout()}><LogOut size={18}/> Sair</button></div></aside>
 <div className="dem-ops-main"><header className="dem-ops-top"><button className="dem-ops-mobile-menu" type="button" aria-label={navOpen?"Fechar menu":"Abrir menu"} onClick={()=>setNavOpen(v=>!v)}>{navOpen?<X/>:<Menu/>}</button><div><span className="dem-ops-eyebrow">PULSAR ONE · PCM</span><h1>{tabs.find(t=>t.key===tab)?.label}</h1></div><div className="dem-ops-top-actions"><span className={"dem-ops-live "+(connection==="SUBSCRIBED"?"":"offline")}><i/>{connection==="SUBSCRIBED"?"Ao vivo":"Atualização periódica"}</span><button className="dem-ops-icon" type="button" aria-label="Atualizar dados" onClick={()=>void refresh()}><RefreshCw size={18}/></button></div></header>
 {error?<div className="dem-ops-panel" role="alert"><p>{error.message}</p><button className="dem-ops-primary" onClick={()=>void refresh()}>Tentar novamente</button></div>:tickets.isPending||assets.isPending||ratings.isPending?<div className="dem-ops-panel" role="status">Carregando dados da operação…</div>:<>
 {tab==="overview"&&<><div className="dem-ops-metrics">{[{label:"Em aberto",value:pending.length,Icon:Clock3},{label:"Prazo vencido",value:pending.filter(t=>dueState(t)==="vencido").length,Icon:Activity},{label:"Concluídos",value:all.filter(t=>t.status==="concluido").length,Icon:CheckCircle2},{label:"Nota média",value:rated.length?(rated.reduce((s,r)=>s+r.score,0)/rated.length).toLocaleString("pt-BR",{maximumFractionDigits:1})+"/5":"—",Icon:Star}].map(({label,value,Icon})=><article key={label}><Icon size={22}/><small>{label}</small><strong>{value}</strong></article>)}</div><div className="dem-ops-charts"><section className="dem-ops-panel"><h2>Chamados por situação</h2><p>Distribuição dos registros ativos no sistema.</p><BarRows rows={Object.entries(STATUSES).map(([k,label])=>({label,value:all.filter(t=>t.status===k).length}))}/></section><section className="dem-ops-panel"><h2>Pendências por equipe</h2><p>Somente ordens de serviço não encerradas.</p><BarRows rows={[...Object.entries(TEAMS).map(([k,label])=>({label,value:pending.filter(t=>t.team===k).length})),{label:"A classificar",value:pending.filter(t=>!t.team).length}]}/><p>{rated.length} chamados validados por clientes.</p></section></div><section className="dem-ops-panel"><header className="dem-ops-section-head"><div><h2>Fila de atendimento ao vivo</h2><p>Últimas solicitações abertas e pendentes.</p></div><button className="dem-ops-secondary" onClick={()=>go("open")}>Ver fila completa <ArrowRight size={16}/></button></header><TicketTable tickets={pending.slice(0,10)} locations={locations} ratings={review} select={setSelected}/></section></>}
 {(tab==="open"||tab==="history")&&<TicketSearch key={tab} tickets={tab==="open"?pending:all} assets={assets.data||EMPTY} locations={locations} ratings={review} select={setSelected}/>}
 {(tab==="stock"||tab==="fleet")&&<OperationsResources key={tab} tab={tab} prefix={prefix}/>}
 {tab==="accounts"&&owner&&<OperationsAccounts prefix={prefix} people={people.data||EMPTY} refresh={refresh}/>}
 {tab==="reports"&&owner&&<Suspense fallback={<div className="dem-ops-panel">Carregando emissão…</div>}><Documents tickets={all} assets={assets.data||EMPTY} people={people.data||EMPTY} logs={logs.data||EMPTY} refresh={refresh}/></Suspense>}
 </>}
 {chosen&&<TicketDetail key={chosen.id} ticket={chosen} assets={assets.data||EMPTY} people={people.data||EMPTY} logs={logs.data||EMPTY} admin={owner} readOnly={!owner} evidence close={()=>setSelected(null)} refresh={refresh}/>}
 </div></main>;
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
