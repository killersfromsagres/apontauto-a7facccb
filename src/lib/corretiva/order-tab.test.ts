import { describe, it, expect } from "vitest";
import { matchesOrderTab } from "./order-tab";
describe("Mesma seleção na tela e no Excel Todas as Equipes", () => {
  it.each([null, "", "Corretiva", "corretiva", "CORRETIVA", " corretiva ", "Emergencial"])(
    "não perde corretiva com tipo %s",
    (tipo) => {
      expect(matchesOrderTab(tipo, "corretiva")).toBe(true);
      expect(matchesOrderTab(tipo, "preventiva")).toBe(false);
    },
  );
  it.each(["Backorder", "backorder", "BACKORDER MENSAL", "Preventiva", "preventiva elétrica"])(
    "mantém %s na aba Backorder",
    (tipo) => {
      expect(matchesOrderTab(tipo, "corretiva")).toBe(false);
      expect(matchesOrderTab(tipo, "preventiva")).toBe(true);
    },
  );
});
