import { supabase } from "@/integrations/supabase/client";
import { ticketUpdateValues, type DemAsset, type DemEvent, type DemPerson, type DemPlan, type DemTicket, type DemWorklog, type Team } from "./domain";

// The additive migration is versioned separately from the legacy generated types.
const db = supabase as any;
export const DEM_QUERY_KEY = ["demarchi"];
export function dbError(error: any): never {
  const code = String(error?.code ?? "");
  const detail = String(error?.message ?? "");
  if ((code === "PGRST204" || code === "42703") && /\bteam\b/i.test(detail))
    throw new Error("A atualização de equipes da Central Demarchi ainda não está disponível no banco. O chamado não foi salvo. Solicite a aplicação da migração 20261208120000 e tente novamente.");
  if (code === "PGRST202" && /dem_archive_ticket/i.test(detail))
    throw new Error("O arquivamento depende da atualização 20261208120000 do banco. Nenhum chamado foi excluído.");
  if (/^(42P01|PGRST20[245]|42703)$/.test(code))
    throw new Error(
      "A ativação do banco da Central Demarchi está pendente. Peça ao administrador para aplicar a migração de instalação.",
    );
  throw new Error(error?.message || "Não foi possível salvar. Tente novamente.");
}
async function allRows<T>(table: string, order: string): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from(table)
      .select("*")
      .order(order)
      .order("id")
      .range(from, from + 999);
    if (error) dbError(error);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
export const loadAssets = () => allRows<DemAsset>("dem_assets", "code");
export const loadPeople = () => allRows<DemPerson>("dem_people", "name");
export const loadTickets = () => allRows<DemTicket>("dem_tickets", "number");
export const loadPlans = () => allRows<DemPlan>("dem_preventive_plans", "id");
export const loadWorklogs = () => allRows<DemWorklog>("dem_worklogs", "id");
export async function ticketEvents(id: string): Promise<DemEvent[]> {
  const { data, error } = await db
    .from("dem_ticket_events")
    .select("*")
    .eq("ticket_id", id)
    .order("created_at");
  if (error) dbError(error);
  return data;
}
export async function myPerson(): Promise<DemPerson | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await db
    .from("dem_people")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) dbError(error);
  return data;
}
export async function createTicket(input: {
  title: string;
  description: string;
  asset_id: string;
  priority: string;
  location_detail: string;
  team: Team;
  id?: string;
}) {
  const { data, error } = await db.from("dem_tickets").insert(input).select().single();
  if (error?.code === "23505" && input.id) {
    const existing = await db.from("dem_tickets").select("*").eq("id", input.id).maybeSingle();
    if (!existing.error && existing.data && existing.data.title === input.title && existing.data.description === input.description && existing.data.asset_id === input.asset_id && existing.data.team === input.team && existing.data.priority === input.priority && existing.data.location_detail === input.location_detail) return existing.data as DemTicket;
  }
  if (error) dbError(error);
  return data as DemTicket;
}
export async function archiveTicket(ticket: DemTicket, reason: string) {
  const { error } = await db.rpc("dem_archive_ticket", { target_ticket: ticket.id, expected_version: ticket.version, reason_text: reason });
  if (error) dbError(error);
}
export async function updateTicket(ticket: DemTicket, input: Partial<DemTicket>) {
  const { data, error } = await db
    .from("dem_tickets")
    .update(ticketUpdateValues(ticket, input))
    .eq("id", ticket.id)
    .eq("version", ticket.version)
    .select()
    .maybeSingle();
  if (error) dbError(error);
  if (!data)
    throw new Error("Este chamado foi atualizado por outra pessoa. Recarregue antes de salvar.");
  return data as DemTicket;
}
export async function saveAsset(input: Partial<DemAsset>) {
  const { id, ...values } = input;
  const result = id
    ? await db.from("dem_assets").update(values).eq("id", id)
    : await db.from("dem_assets").insert(values);
  if (result.error) dbError(result.error);
}
export async function savePerson(input: Partial<DemPerson>) {
  const { id, ...values } = input;
  const result = id
    ? await db.from("dem_people").update(values).eq("id", id)
    : await db.from("dem_people").insert(values);
  if (result.error) dbError(result.error);
}
export async function savePlan(input: Partial<DemPlan>) {
  const { id, ...values } = input;
  const result = id
    ? await db.from("dem_preventive_plans").update(values).eq("id", id)
    : await db.from("dem_preventive_plans").insert(values);
  if (result.error) dbError(result.error);
}
export async function reschedulePlans(ids: string[], date: string) {
  const { error } = await db
    .from("dem_preventive_plans")
    .update({ next_due: date, active: true })
    .in("id", ids);
  if (error) dbError(error);
}
export async function generatePreventives(date: string): Promise<number> {
  const { data, error } = await db.rpc("dem_generate_preventives", { through_date: date });
  if (error) dbError(error);
  return data;
}
export async function addWorklog(input: {
  ticket_id: string;
  person_id: string;
  minutes: number;
  description: string;
  performed_on: string;
}) {
  const { error } = await db.from("dem_worklogs").insert(input);
  if (error) dbError(error);
}
export async function addComment(ticketId: string, message: string) {
  const { error } = await db.rpc("dem_comment_ticket", {
    target_ticket: ticketId,
    comment_text: message,
  });
  if (error) dbError(error);
}
export async function createAccount(input: {
  name: string;
  email?: string;
  loginId?: string;
  password: string;
  kind: string;
  specialty: string;
}) {
  return accountRequest(input);
}
export async function updateClientAccount(input: {
  personId: string;
  expectedLoginId: string;
  loginId: string;
  name: string;
  active: boolean;
}) {
  try {
    return await accountRequest({ action: "update_client", ...input });
  } catch (error) {
    if (error instanceof Error && error.message === "Operação inválida.")
      throw new Error("A alteração de ID ainda não está disponível no servidor. Nenhum ID foi alterado por esta solicitação.");
    throw error;
  }
}
export async function resetClientPassword(personId: string) {
  return accountRequest({ action: "reset_client_password", personId });
}
export async function resetTechnicianPassword(personId: string) {
  return accountRequest({ action: "reset_technician_password", personId });
}
export async function removeClientAccount(personId: string) {
  return accountRequest({ action: "remove", personId });
}
export async function setPortalAccountPassword(personId:string, kind:"solicitante"|"tecnico", password:string) {
  return accountRequest({action:kind==="solicitante"?"set_client_password":"set_technician_password",personId,password});
}
async function accountRequest(input: Record<string, unknown>) {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error("Entre novamente para gerenciar o acesso.");
  const response = await fetch(
    `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/demarchi-accounts`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify(input),
    },
  );
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Não foi possível criar o acesso.");
  return data;
}
