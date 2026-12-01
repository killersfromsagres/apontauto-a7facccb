import { supabase } from "@/integrations/supabase/client";

export function manualTeamPatch(team: string) {
  const equipe = team.trim();
  if (!equipe || equipe.length > 120) throw new Error("Selecione uma equipe válida.");
  return { equipe, equipe_manual: equipe };
}

/** Confirma a gravação antes de atualizar a tela ou remover a operação offline. */
export async function persistManualTeam(
  osId: string,
  team: string,
  extra: Record<string, unknown> = {},
) {
  const patch = manualTeamPatch(team);
  const { data, error } = await supabase
    .from("corretiva_os")
    .update({ ...extra, ...patch, updated_at: new Date().toISOString() } as any)
    .eq("id", osId)
    .select("id, equipe, equipe_manual, updated_at")
    .maybeSingle();
  if (error) throw error;
  if (!data) {
    throw new Error(
      "O banco não confirmou a reclassificação. Verifique sua permissão para alterar a equipe.",
    );
  }
  if (data.equipe !== patch.equipe || data.equipe_manual !== patch.equipe_manual) {
    throw new Error("O banco retornou uma equipe diferente da selecionada.");
  }
  return data;
}
