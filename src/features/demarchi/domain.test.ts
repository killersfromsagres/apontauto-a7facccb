import { describe, expect, it } from "vitest";
import {
  assetPath,
  compareTickets,
  dueState,
  groupClientTickets,
  locationIndex,
  locationText,
  productivity,
  protocol,
  osLabel,
  matchesOsNumber,
  ticketUpdateValues,
  type DemAsset,
  type DemTicket,
} from "./domain";
const assets: DemAsset[] = [
  {
    id: "plant",
    code: "DEM000001",
    name: "Demarchi",
    kind: "planta",
    parent_id: null,
    enabled: true,
  },
  {
    id: "building",
    code: "DEM000002",
    name: "A160",
    kind: "predio",
    parent_id: "plant",
    enabled: true,
  },
  {
    id: "floor",
    code: "DEM000003",
    name: "Térreo",
    kind: "andar",
    parent_id: "building",
    enabled: true,
  },
  {
    id: "room",
    code: "DEM000004",
    name: "Recepção",
    kind: "ambiente",
    parent_id: "floor",
    enabled: true,
  },
];
const ticket = (overrides: Partial<DemTicket> = {}): DemTicket => ({
  id: "ticket",
  number: 1,
  title: "Lâmpada apagada",
  description: "Duas lâmpadas não acendem.",
  asset_id: "room",
  requester_id: "user",
  requester_name: "Solicitante",
  requester_email: "cliente@example.com",
  priority: "baixa",
  status: "aberto",
  created_at: "2026-11-01T12:00:00Z",
  deadline: "2026-12-01T12:00:00Z",
  scheduled_for: null,
  assigned_to: null,
  resolution: "",
  location_detail: "",
  preventive_plan_id: null,
  version: 1,
  ...overrides,
});
describe("Demarchi service desk", () => {
  it("preserves the physical location when temporary codes are renamed", () => {
    expect(locationText("room", assets)).toBe("A160 / Térreo / Recepção");
    expect(
      locationText(
        "room",
        assets.map((a) => ({ ...a, code: "CUSTOM-" + a.id })),
      ),
    ).toBe(locationText("room", assets));
    expect(locationIndex(assets).get("room")).toBe(locationText("room", assets));
  });
  it("does not loop on a malformed imported hierarchy", () => {
    const malformed = assets.map((a) => (a.id === "plant" ? { ...a, parent_id: "room" } : a));
    expect(assetPath("room", malformed)).toHaveLength(4);
  });
  it("orders pending requests by criticality then deadline, and closed requests last", () => {
    const list = [
      ticket({ id: "low" }),
      ticket({ id: "done", priority: "emergencial", status: "concluido" }),
      ticket({ id: "high", priority: "alta" }),
      ticket({ id: "emergency", priority: "emergencial" }),
    ];
    expect(list.sort(compareTickets).map((t) => t.id)).toEqual([
      "emergency",
      "high",
      "low",
      "done",
    ]);
  });
  it("distinguishes overdue, due within 24h, and closed requests", () => {
    const now = new Date("2026-12-01T12:00:01Z").getTime();
    expect(dueState(ticket(), now)).toBe("vencido");
    expect(dueState(ticket(), now - 1000)).toBe("vence_hoje");
    expect(dueState(ticket({ status: "cancelado" }), now)).toBe("encerrado");
  });
  it("counts one completed service per employee even with multiple time entries", () => {
    const people = [
      {
        id: "p",
        user_id: null,
        name: "Técnico",
        email: "",
        kind: "tecnico" as const,
        specialty: "Elétrica",
        active: true,
      },
    ];
    const logs = [
      {
        id: "1",
        ticket_id: "ticket",
        person_id: "p",
        minutes: 60,
        description: "Inspeção",
        performed_on: "2026-11-17",
      },
      {
        id: "2",
        ticket_id: "ticket",
        person_id: "p",
        minutes: 30,
        description: "Reparo",
        performed_on: "2026-11-17",
      },
    ];
    expect(productivity(people, logs, [ticket({ status: "concluido" })])[0]).toMatchObject({
      minutes: 90,
      completed: 1,
    });
  });
  it("formats a numeric OS without changing its sequence", () => {
    expect(protocol(12)).toBe("000012");
    expect(protocol(1234567)).toBe("1234567");
    expect(osLabel(12)).toBe("OS 000012");
  });
  it("finds numeric OS identifiers with or without leading zeroes and legacy labels", () => {
    for (const q of ["12", "000012", "OS 000012", "DEM-OS-000012"]) expect(matchesOsNumber(12, q)).toBe(true);
    expect(matchesOsNumber(12, "OS 000013")).toBe(false);
    expect(matchesOsNumber(12, "OS")).toBe(false);
  });
});

describe("Ticket update compatibility", () => {
  it("closes a legacy ticket without sending the missing team column", () => {
    expect(ticketUpdateValues(ticket(), { status: "concluido", team: null, resolution: "Reparo realizado" })).toEqual({ status: "concluido", resolution: "Reparo realizado" });
  });
  it("keeps an explicit new or changed team in the update", () => {
    expect(ticketUpdateValues(ticket(), { team: "eletrica" })).toEqual({ team: "eletrica" });
    expect(ticketUpdateValues(ticket({ team: "civil" }), { team: "hidraulica" })).toEqual({ team: "hidraulica" });
  });
  it("omits an unchanged team but preserves an explicit removal", () => {
    expect(ticketUpdateValues(ticket({ team: "civil" }), { team: "civil", status: "programado" })).toEqual({ status: "programado" });
    expect(ticketUpdateValues(ticket({ team: "civil" }), { team: null })).toEqual({ team: null });
  });
});

describe("Client ticket navigation", () => {
  it("puts every status in exactly one category without changing order", () => {
    const list = [
      ticket({ id: "new", status: "aberto" }),
      ticket({ id: "done", status: "concluido" }),
      ticket({ id: "scheduled", status: "programado" }),
      ticket({ id: "canceled", status: "cancelado" }),
      ticket({ id: "working", status: "em_execucao" }),
      ticket({ id: "waiting", status: "aguardando_material" }),
    ];
    const groups = groupClientTickets(list);
    expect(groups.open.map((t) => t.id)).toEqual(["new", "scheduled", "working", "waiting"]);
    expect(groups.completed.map((t) => t.id)).toEqual(["done"]);
    expect(groups.canceled.map((t) => t.id)).toEqual(["canceled"]);
    expect(Object.values(groups).flat()).toHaveLength(list.length);
  });
  it("keeps all categories available even when empty", () => {
    expect(groupClientTickets([])).toEqual({ open: [], completed: [], canceled: [] });
  });
});
