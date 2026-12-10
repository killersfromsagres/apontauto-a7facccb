import type { DemTicket, DemAsset, DemPerson, DemWorklog, DemEvent } from "./domain";
export type DocumentKind = "report" | "certificate";
export const MAX_DOCUMENT_TICKETS = 50;
export const certificateEligible = (ticket: DemTicket) =>
  !ticket.archived_at && ticket.status === "concluido" && ticket.resolution.trim().length >= 5;
export type DocumentInput = {
  id: string;
  issuedAt: string;
  kind: DocumentKind;
  tickets: DemTicket[];
  assets: DemAsset[];
  people: DemPerson[];
  logs: DemWorklog[];
  events: Record<string, DemEvent[]>;
  includeHistory: boolean;
  issuer: string;
  issuerRole: string;
  recipient: string;
  notes: string;
  signature: string | null;
  ratings?: import("./operations-api").Rating[];
  evidence?: Record<string, import("./operations-api").Evidence[]>;
};
export function validateDocumentSelection(kind: DocumentKind, tickets: readonly DemTicket[]) {
  if (!tickets.length || tickets.length > MAX_DOCUMENT_TICKETS) throw new Error("Selecione de 1 a 50 OS.");
  if (new Set(tickets.map(t => t.id)).size !== tickets.length || tickets.some(t => t.archived_at)) throw new Error("A seleção contém OS duplicada ou arquivada.");
  if (kind === "certificate" && tickets.some(t => !certificateEligible(t))) throw new Error("O certificado exige OS concluída com serviço realizado registrado.");
}
