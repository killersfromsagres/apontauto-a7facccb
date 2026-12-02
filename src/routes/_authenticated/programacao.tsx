import { createFileRoute } from "@tanstack/react-router";
import { AutomaticPreventivePlanning } from "@/components/automatic-preventive-planning";

export const Route = createFileRoute("/_authenticated/programacao")({
  component: AutomaticPreventivePlanning,
});
