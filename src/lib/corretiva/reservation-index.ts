import type { CorrectiveProgramReservation } from "@/lib/preventiva/corrective-program-reservations";
const key = (value: unknown) =>
  String(value ?? "")
    .trim()
    .toUpperCase();
export function indexProgramReservations(reservations: CorrectiveProgramReservation[]) {
  const index = new Map<string, { reservation: CorrectiveProgramReservation; rank: number }>();
  reservations.forEach((reservation, rank) => {
    for (const value of [reservation.id, reservation.numeroOs]) {
      const normalized = key(value);
      if (normalized && !index.has(normalized)) index.set(normalized, { reservation, rank });
    }
  });
  return index;
}
export function findProgramReservation(
  os: Record<string, unknown>,
  index: ReturnType<typeof indexProgramReservations>,
): CorrectiveProgramReservation | undefined {
  if (
    ["concluida", "concluido", "cancelada", "cancelado"].includes(
      String(os.status ?? "")
        .trim()
        .toLowerCase(),
    )
  )
    return;
  const status = String(os.programacao_status ?? "").trim();
  if (
    status === "reprogramacao_pendente" ||
    (status === "disponivel" && Number(os.programacao_tentativas ?? 0) > 0)
  )
    return;
  if (status === "em_programacao") {
    const day = Number(os.programacao_dia_indice);
    return {
      id: String(os.id ?? os.numero_os ?? "").trim(),
      numeroOs: String(os.numero_os ?? os.id ?? "").trim(),
      equipe: String(
        os.programacao_equipe || os.equipe || "CORRETIVA",
      ) as CorrectiveProgramReservation["equipe"],
      periodStart: String(os.programacao_periodo_inicio ?? ""),
      periodEnd: String(os.programacao_periodo_fim ?? ""),
      reservedAt: String(os.programacao_reservada_em ?? os.updated_at ?? ""),
      source: "programacao",
      dayIndex: Number.isFinite(day) && day >= 0 ? day : undefined,
    };
  }
  const byId = index.get(key(os.id)),
    byNumber = index.get(key(os.numero_os));
  if (!byId) return byNumber?.reservation;
  if (!byNumber) return byId.reservation;
  return (byId.rank < byNumber.rank ? byId : byNumber).reservation;
}
