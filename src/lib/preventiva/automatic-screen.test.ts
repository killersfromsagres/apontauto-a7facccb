import { it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { AutomaticPreventivePlanning } from "@/components/automatic-preventive-planning";
it("a tela renderiza a entrada em lote e exatamente as seis equipes sem precisar da fila de corretivas", () => {
  const html = renderToStaticMarkup(createElement(AutomaticPreventivePlanning));
  expect(html).toContain("Anexar planilhas de preventivas");
  expect(html).toContain("multiple");
  for (const team of ["Civil", "Hidráulica", "Refrigeração 1, 2 e 3", "Elétrica"])
    expect(html).toContain(team);
  expect(html).not.toContain("CHAVEIRO");
  expect(html).toContain("Mês da programação");
});
