import { useRef,useState } from "react";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { Camera,ImagePlus } from "lucide-react";
import { toast } from "sonner";
import { attachEvidence,compressedJpeg,loadEvidence } from "../operations-api";
import { dateLabel } from "./shared";
export function TicketEvidence({ticketId,editable}:{ticketId:string;editable:boolean}){
 const qc=useQueryClient(),[caption,setCaption]=useState(""),[busy,setBusy]=useState(false);
 const input=useRef<HTMLInputElement>(null);
 const query=useQuery({queryKey:["demarchi","ops","evidence",ticketId],queryFn:()=>loadEvidence(ticketId),retry:false});
 async function add(file:File){if(busy||!editable)return;setBusy(true);try{const jpeg=await compressedJpeg(file);await attachEvidence(ticketId,jpeg,caption);setCaption("");await qc.invalidateQueries({queryKey:["demarchi","ops","evidence",ticketId]});toast.success("Evidência vinculada à OS.");}catch(e){toast.error(e instanceof Error?e.message:"Falha ao anexar foto.");}finally{setBusy(false);if(input.current)input.current.value="";}}
 return <section className="dem-note dem-ops-evidence"><h4><Camera size={18}/> Evidências fotográficas</h4><p>Fotos privadas vinculadas à ordem de serviço, incluídas no relatório PDF.</p>{query.isPending?<p>Carregando fotos…</p>:query.isError?<p role="alert">Não foi possível carregar as evidências.</p>:<div className="dem-ops-photos">{query.data?.map(photo=><figure key={photo.id}><img loading="lazy" decoding="async" src={"data:image/jpeg;base64,"+photo.jpeg} alt={photo.caption||"Evidência da OS"}/><figcaption>{photo.caption||"Registro fotográfico"} · {dateLabel(photo.created_at,true)}</figcaption></figure>)}</div>}
 {editable&&!query.isError&&(query.data?.length||0)<4&&<><label className="dem-field"><span>Legenda (opcional)</span><input maxLength={180} value={caption} onChange={e=>setCaption(e.target.value)} placeholder="Ex.: serviço concluído"/></label><input ref={input} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Selecionar foto da OS" disabled={busy||query.isPending} onChange={e=>{const file=e.target.files?.[0];if(file)void add(file);}}/><p><ImagePlus size={14}/> {busy?"Otimizando e salvando…":"Até 4 fotos por OS. JPEG, PNG ou WebP."}</p></>}
 </section>;
}
