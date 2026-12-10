import { describe, expect, it } from "vitest";
import {
  clientAuthIdentity,
  clientIdNumber,
  displayClientId,
  isClientId,
  isValidAccountPassword,
  isValidClientNewPassword,
  normalizeClientId,
} from "../../../supabase/functions/_shared/demarchi-login";

describe("Sherwin client authentication", () => {
  it("builds the login from the numeric ID without losing leading zeroes", () => {
    expect(normalizeClientId("001234")).toBe("sherwin001234");
    expect(clientAuthIdentity("001234")).toBe("sherwin001234@cliente.demarchi.local");
  });
  it("authenticates the same ID regardless of prefix case", () => {
    expect(clientAuthIdentity("  Sherwin001234 ")).toBe(clientAuthIdentity("SHERWIN001234"));
    expect(clientAuthIdentity("001234")).toBe(clientAuthIdentity("Sherwin001234"));
  });
  it("shows a fixed branded prefix and extracts only the editable number", () => {
    expect(displayClientId("sherwin0001")).toBe("Sherwin0001");
    expect(clientIdNumber("Sherwin0001")).toBe("0001");
    expect(isClientId(normalizeClientId("1"))).toBe(true);
  });
  it.each([
    "Sherwin",
    "cliente.01",
    "Sherwin12A",
    "Sherwin 123",
    "cliente@email.com",
    "Sherwin" + "1".repeat(34),
  ])("rejects malformed client ID: %s", (id) => {
    expect(() => clientAuthIdentity(id)).toThrow("Informe o ID");
  });
  it("accepts a six-character password and rejects shorter or oversized passwords", () => {
    expect(isValidAccountPassword("abc123")).toBe(true);
    expect(isValidAccountPassword("abc12")).toBe(false);
    expect(isValidAccountPassword("a".repeat(128))).toBe(true);
    expect(isValidAccountPassword("a".repeat(129))).toBe(false);
  });
});

describe("first access password", () => {
  it.each(["123456", " 123456 ", "12345", "abc", "      ", ""])(
    "rejects temporary, short or empty passwords: %s",
    (password) => expect(isValidClientNewPassword(password)).toBe(false),
  );
  it.each(["654321", "abcdef", "@@@###", "abc@12", "Manutencao42", "  abc123  "])(
    "accepts numeric, alphabetic, symbol or mixed passwords: %s",
    (password) => expect(isValidClientNewPassword(password)).toBe(true),
  );
  it("respects the bcrypt byte limit and counts Unicode characters", () => {
    expect(isValidClientNewPassword("a".repeat(72))).toBe(true);
    expect(isValidClientNewPassword("a".repeat(73))).toBe(false);
    expect(isValidClientNewPassword("é".repeat(36))).toBe(true);
    expect(isValidClientNewPassword("é".repeat(36) + "1")).toBe(false);
    expect(isValidClientNewPassword("😀😀😀")).toBe(false);
    expect(isValidClientNewPassword("😀😀😀😀😀😀")).toBe(true);
  });
});

import { portalLoginIdentity,isClientPortalIdentity } from "./portal-login";
describe("Unified portal identity",()=>{
 it("accepts the administrator alias without granting permission locally",()=>{
  expect(portalLoginIdentity(" SherwinAdmin ")).toBe("admin@apontauto.local");
  expect(portalLoginIdentity("SHERWINADMIN")).toBe("admin@apontauto.local");
  expect(isClientPortalIdentity("admin@apontauto.local")).toBe(false);
 });
 it("preserves numeric identifiers and work accounts",()=>{
  expect(portalLoginIdentity("Sherwin001234")).toBe("sherwin001234@cliente.demarchi.local");
  expect(portalLoginIdentity("001234")).toBe("sherwin001234@cliente.demarchi.local");
  expect(portalLoginIdentity("gestor@empresa.com")).toBe("gestor@empresa.com");
  expect(isClientPortalIdentity("tecnico@empresa.com",{demarchi_portal:true})).toBe(true);
 });
 it("rejects aliases that are not registered",()=>expect(()=>portalLoginIdentity("SherwinAdmin2")).toThrow());
});
