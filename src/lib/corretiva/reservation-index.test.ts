import { describe, expect, it } from "vitest";
import { indexProgramReservations, findProgramReservation } from "./reservation-index";
import type { CorrectiveProgramReservation } from "@/lib/preventiva/corrective-program-reservations";
const reservation = (id: string, numeroOs: string): CorrectiveProgramReservation => ({
  id,
  numeroOs,
  equipe: "CIVIL",
  periodStart: "2026-12-01",
  periodEnd: "2026-12-05",
  reservedAt: "2026-12-01",
  source: "programacao",
});
describe("Índice de programação", () => {
  it("encontra por ID ou OS e mantém a primeira reserva mesmo com chaves conflitantes", () => {
    const first = reservation("id1", "100"),
      second = reservation("id2", "200");
    const index = indexProgramReservations([first, second]);
    expect(findProgramReservation({ id: "id2", numero_os: "100" }, index)).toBe(first);
    expect(findProgramReservation({ numero_os: " 200 " }, index)).toBe(second);
  });
  it("prioriza a situação do banco sobre reserva antiga", () => {
    const index = indexProgramReservations([reservation("id1", "100")]);
    for (const patch of [
      { status: "concluida" },
      { status: "cancelada" },
      { programacao_status: "reprogramacao_pendente" },
      { programacao_status: "disponivel", programacao_tentativas: 1 },
    ])
      expect(findProgramReservation({ id: "id1", ...patch }, index)).toBeUndefined();
    expect(
      findProgramReservation(
        {
          id: "id1",
          programacao_status: "em_programacao",
          programacao_equipe: "ELÉTRICA",
          programacao_dia_indice: 2,
        },
        index,
      ),
    ).toMatchObject({ equipe: "ELÉTRICA", dayIndex: 2 });
  });
});
