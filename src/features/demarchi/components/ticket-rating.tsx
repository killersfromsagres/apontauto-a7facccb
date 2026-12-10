import { useState } from "react";
import { Star, CheckCircle2 } from "lucide-react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import type { DemTicket } from "../domain";
import { currentRating,loadRatings,rateTicket } from "../operations-api";
import { supabase } from "@/integrations/supabase/client";
export function TicketRating({ticket,allowRating}:{ticket:DemTicket;allowRating:boolean}){
 const qc=useQueryClient(),[score,setScore]=useState(0),[busy,setBusy]=useState(false);
 const identity=useQuery({queryKey:["demarchi","ops","rating-identity"],queryFn:async()=>{const {data}=await supabase.auth.getUser();return data.user?.id||null;},enabled:allowRating,retry:false});
 const query=useQuery({queryKey:["demarchi","ops","ratings",ticket.id],queryFn:()=>loadRatings(ticket.id),enabled:ticket.status==="concluido",retry:false});
 if(ticket.status!=="concluido")return null;
 const rating=currentRating(ticket,query.data||[]);
 const own=allowRating&&identity.data===ticket.requester_id;
 async function save(){if(busy||!own||!score)return;setBusy(true);try{await rateTicket(ticket.id,score);await qc.invalidateQueries({queryKey:["demarchi","ops","ratings"]});toast.success("Avaliação registrada. Obrigado pelo retorno!");}catch(e){toast.error(e instanceof Error?e.message:"Não foi possível avaliar.");}finally{setBusy(false);}}
 return <section className="dem-note dem-ops-rating"><h4>{rating?"Avaliação do atendimento":"Sua avaliação"}</h4>
 {query.isPending?<p>Consultando avaliação…</p>:query.isError?<p role="alert">Não foi possível consultar a avaliação.</p>:rating?<><div className="dem-ops-rated"><CheckCircle2 size={18}/> Validado pelo cliente · {rating.score}/5</div><div className="dem-ops-stars" aria-label={rating.score+" de 5 estrelas"}>{[1,2,3,4,5].map(n=><Star key={n} size={23} fill={n<=rating.score?"#f5c66b":"none"} color={n<=rating.score?"#f5c66b":"#a8bac9"}/>)}</div></>:own?<><p>Como foi o atendimento? Selecione uma nota de 1 a 5. A avaliação é definitiva para esta conclusão.</p><div className="dem-ops-stars" role="group" aria-label="Nota do atendimento">{[1,2,3,4,5].map(n=><button type="button" key={n} disabled={busy} aria-label={n+" de 5 estrelas"} aria-pressed={score===n} onClick={()=>setScore(n)}><Star size={28} fill={n<=score?"#f5c66b":"none"} color={n<=score?"#f5c66b":"#a8bac9"}/></button>)}</div><button type="button" className="dem-btn" disabled={!score||busy} onClick={()=>void save()}>{busy?"Registrando…":"Confirmar avaliação"}</button></>:<p>Aguardando avaliação do solicitante.</p>}
 </section>;
}
