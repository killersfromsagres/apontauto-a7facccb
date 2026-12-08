import { useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";

/**
 * Give slow route transitions feedback without blocking the current screen.
 * Individual pages retain their own branded loading states and access guards.
 */
export function LoadingScreen() {
  const routerLoading = useRouterState({
    select: (state) => state.isLoading || state.status === "pending",
  });
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!routerLoading) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), 250);
    return () => window.clearTimeout(timer);
  }, [routerLoading]);

  if (!routerLoading || !visible) return null;

  return (
    <div className="pulsar-navigation-progress" role="status" aria-live="polite">
      <span aria-hidden="true" />
      <div className="sr-only">Carregando Pulsar One</div>
    </div>
  );
}
