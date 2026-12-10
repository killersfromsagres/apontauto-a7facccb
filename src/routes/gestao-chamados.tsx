import { createFileRoute, redirect } from "@tanstack/react-router";
// Backwards compatibility for saved links: /cliente is the only entry point.
export const Route = createFileRoute("/gestao-chamados")({
  ssr:false,
  beforeLoad: () => { throw redirect({ to: "/cliente", replace: true }); },
});
