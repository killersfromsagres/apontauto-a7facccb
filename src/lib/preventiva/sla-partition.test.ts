import { describe, expect, it } from "vitest";
import {
  partitionPreventives,
  isFirstHalfSla,
  assertNoPreventiveTeamConflicts,
} from "./sla-partition";
import { maintenanceDate, maintenanceIsoDate } from "./maintenance-date";
import type { TriagedOS } from "./triage";
import { preventive } from "./__tests__/fixtures";

describe("Separação exclusiva SLA 01 a 15", () => {
  const month = new Date(2026, 11, 1);
  it("inclui SLAs vencidos de meses anteriores sem alterar suas datas nem puxar vencimentos futuros", () => {
    const result = partitionPreventives(
      [
        preventive("ATRASADA", "2026-11-28"),
        preventive("D15", "2026-12-15"),
        preventive("D16", "2026-12-16"),
        preventive("FUTURA", "2027-01-05"),
      ],
      month,
    );
    expect(result.priority.map((row) => row.os)).toEqual(["ATRASADA", "D15"]);
    expect(result.priority[0].terminoSLA).toBe("2026-11-28");
    expect(result.regular.map((row) => row.os)).toEqual(["D16", "FUTURA"]);
  });
  it("impede que a ordem dos arquivos escolha silenciosamente uma equipe conflitante", () => {
    const partition = partitionPreventives(
      [
        preventive("100", "2026-12-28", { arquivo: "Civil.xlsx", equipe: "CIVIL" }),
        preventive("100", "2026-12-28", { arquivo: "Elétrica.xlsx", equipe: "ELÉTRICA" }),
      ],
      month,
    );
    expect(partition.teamConflicts).toHaveLength(1);
    expect(() => assertNoPreventiveTeamConflicts(partition)).toThrow(
      /OS 100: Civil.xlsx.*Elétrica.xlsx/,
    );
  });
  it("inclui 01 e 15; deixa 16, mês vizinho e datas inválidas na programação normal", () => {
    const input = [
      preventive("01", "2026-12-01"),
      preventive("15", "15/12/2026"),
      preventive("16", "2026-12-16"),
      preventive("outro", "2027-01-10"),
      preventive("inválida", "31/02/2026"),
      preventive("sem", ""),
    ];
    const result = partitionPreventives(input, month);
    expect(result.priority.map((r) => r.os)).toEqual(["01", "15"]);
    expect(result.regular.map((r) => r.os)).toEqual(["16", "OUTRO", "INVÁLIDA", "SEM"]);
    expect(result.invalidSla).toHaveLength(1);
    expect(input[3].os).toBe("outro");
  });
  it("deduplica antes de separar, inclusive cópias divergentes entre arquivos ou equipes", () => {
    const result = partitionPreventives(
      [
        preventive("100.0", "2026-12-28"),
        preventive(" 100 ", "2026-12-15", { equipe: "ELÉTRICA" }),
      ],
      month,
    );
    expect(result.duplicatesRemoved).toBe(1);
    expect(result.priority).toHaveLength(1);
    expect(result.regular).toHaveLength(0);
    expect(result.priority[0].equipe).toBe("ELÉTRICA");
  });
  it("exclui encerradas e não trata corretivas importadas como preventivas", () => {
    const result = partitionPreventives(
      [
        preventive("1", "2026-12-10", { status: "Concluída" }),
        preventive("2", "2026-12-10", { tipo: "Corretiva" }),
        preventive("3", "2026-12-20"),
      ],
      month,
    );
    expect(result.closed).toHaveLength(1);
    expect(result.importedCorrectives).toHaveLength(1);
    expect(result.regular).toHaveLength(1);
  });
  it("mantém a data de calendário em horários ISO, sem puxar dia 16 para dia 15", () => {
    expect(isFirstHalfSla(preventive("1", "2026-12-16T01:00:00Z"), month)).toBe(false);
    expect(maintenanceIsoDate(maintenanceDate("2026-12-15T23:50:00-03:00")!)).toBe("2026-12-15");
  });
});
