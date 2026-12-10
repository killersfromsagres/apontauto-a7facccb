import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import type { DemTicket } from "./domain";
const db = supabase as any;
export type OpsRole = "owner" | "manager";
export type Rating = {ticket_id:string;completed_at:string;score:number;rated_at:string};
export type Evidence = {id:string;ticket_id:string;jpeg:string;caption:string;created_at:string};
export type StockItem = {id:string;name:string;category:"EPI"|"Almoxarifado";unit:string;minimum:number;balance:number};
export type StockMove = {id:string;item_id:string;quantity:number;recipient:string;note:string;created_at:string};
export type Vehicle = {id:string;plate:string;model:string};
export type Loan = {id:string;vehicle_id:string;driver:string;destination:string;out_at:string;returned_at:string|null};
export type OpsAccount = {id:string;email:string;role:string;active:boolean;last_login:string|null};
function check<T>(r:{data:T;error:any}):T {if(r.error)throw new Error(r.error.message||"Não foi possível concluir.");return r.data;}
export async function opsRpc<T=void>(name:string,args:Record<string,unknown>={}) {return check<T>(await db.rpc(name,args));}
export async function opsRows<T>(table:string,order="id"):Promise<T[]> {
 const rows:T[]=[];
 for(let start=0;;start+=1000){const page=check<T[]>(await db.from(table).select("*").order(order).order("id").range(start,start+999));rows.push(...page);if(page.length<1000)return rows;}
}
export const getOpsRole=()=>opsRpc<OpsRole|null>("dem_ops_role");
export function useOpsRole(uid:string|null|undefined) {
 return useQuery({queryKey:["demarchi","ops",uid,"role"],queryFn:getOpsRole,enabled:!!uid,retry:false,refetchInterval:30000,staleTime:0});
}
export async function loadRatings(ticketId?:string):Promise<Rating[]> {
 const rows:Rating[]=[];
 for(let start=0;;start+=1000){let q=db.from("dem_ops_ratings").select("ticket_id,completed_at,score,rated_at");if(ticketId)q=q.eq("ticket_id",ticketId);const page=check<Rating[]>(await q.order("ticket_id").order("completed_at").range(start,start+999));rows.push(...page);if(page.length<1000)return rows;}
}
export const currentRating=(ticket:DemTicket,ratings:readonly Rating[])=>ticket.status==="concluido"&&ticket.completed_at?ratings.find(r=>r.ticket_id===ticket.id&&new Date(r.completed_at).getTime()===new Date(ticket.completed_at!).getTime()):undefined;
export const rateTicket=(ticketId:string,score:number)=>opsRpc("dem_ops_rate",{p_ticket:ticketId,p_score:score});
export const loadEvidence=async(ticketId:string):Promise<Evidence[]>=>check<Evidence[]>(await db.from("dem_ops_evidence").select("id,ticket_id,jpeg,caption,created_at").eq("ticket_id",ticketId).order("created_at"));
export const attachEvidence=(ticketId:string,jpeg:string,caption:string)=>opsRpc("dem_ops_attach",{p_ticket:ticketId,p_jpeg:jpeg,p_caption:caption});
export async function compressedJpeg(file:File):Promise<string>{
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>15*1024*1024)throw new Error("Selecione JPEG, PNG ou WebP de até 15 MB.");
 const url=URL.createObjectURL(file);
 try{const img=new Image();img.src=url;await img.decode();const canvas=document.createElement("canvas");
 const scale=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight));canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
 const ctx=canvas.getContext("2d");if(!ctx)throw new Error("Não foi possível processar a foto.");
 ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
 for(const quality of [.82,.72,.62,.5,.38]){const jpg=canvas.toDataURL("image/jpeg",quality).split(",")[1];if(jpg&&jpg.length<=600000)return jpg;}
 throw new Error("A foto ainda é muito grande. Reduza a resolução.");
 }finally{URL.revokeObjectURL(url);}
}
export async function createStock(input:Pick<StockItem,"name"|"category"|"unit"|"minimum">){check(await db.from("dem_ops_stock").insert(input));}
export const moveStock=(id:string,quantity:number,recipient:string,note:string)=>opsRpc("dem_ops_move_stock",{p_item:id,p_quantity:quantity,p_recipient:recipient,p_note:note});
export async function createVehicle(plate:string,model:string){check(await db.from("dem_ops_vehicles").insert({plate,model}));}
export const checkoutVehicle=(id:string,driver:string,destination:string)=>opsRpc("dem_ops_checkout",{p_vehicle:id,p_driver:driver,p_destination:destination});
export const returnVehicle=(id:string)=>opsRpc("dem_ops_return",{p_loan:id});
export const listOpsAccounts=()=>opsRpc<OpsAccount[]>("dem_ops_accounts");
export const grantManager=(email:string,enable:boolean)=>opsRpc("dem_ops_manager",{p_email:email,p_enable:enable});
