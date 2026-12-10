import { useCallback, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  DEM_QUERY_KEY,
  loadAssets,
  loadPeople,
  loadPlans,
  loadTickets,
  loadWorklogs,
  myPerson,
} from "./api";

export function useDemarchi(admin = false, enabled = true) {
  const qc = useQueryClient();
  const [connection, setConnection] = useState("CONNECTING");
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setUserId(data.session?.user.id ?? null));
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") qc.removeQueries({ queryKey: DEM_QUERY_KEY });
      setUserId(session?.user.id ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, [qc]);
  // Never reuse an administrator's cached queue when another person signs in.
  const key = [...DEM_QUERY_KEY, userId, admin ? "admin" : "portal"];
  const active = enabled && !!userId;
  const assets = useQuery({
    queryKey: [...key, "assets"],
    queryFn: loadAssets,
    enabled: active,
    staleTime: 600_000,
    retry: false,
  });
  const people = useQuery({
    queryKey: [...key, "people"],
    queryFn: loadPeople,
    enabled: active && admin,
    retry: false,
  });
  const me = useQuery({
    queryKey: [...key, "me"],
    queryFn: myPerson,
    enabled: active,
    // Keep access status current even when there are no ticket events.
    refetchInterval: admin ? false : 30_000,
    retry: false,
  });
  const tickets = useQuery({
    queryKey: [...key, "tickets"],
    queryFn: loadTickets,
    enabled: active,
    refetchInterval: connection === "SUBSCRIBED" ? false : 30_000,
    retry: false,
  });
  const plans = useQuery({
    queryKey: [...key, "plans"],
    queryFn: loadPlans,
    enabled: active && admin,
    retry: false,
  });
  const logs = useQuery({
    queryKey: [...key, "logs"],
    queryFn: loadWorklogs,
    enabled: active && admin,
    retry: false,
  });
  useEffect(() => {
    if (!active) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ticketsDirty = false;
    let allEventsDirty = false;
    let subscribedOnce = false;
    const eventIds = new Set<string>();
    const portalKey = [...DEM_QUERY_KEY, userId, "portal"];
    const channel = supabase.channel(`demarchi-${crypto.randomUUID()}`);
    function flush() {
      timer = undefined;
      if (disposed) return;
      if (ticketsDirty) void qc.invalidateQueries({ queryKey: [...portalKey, "tickets"], exact: true });
      if (allEventsDirty) void qc.invalidateQueries({ queryKey: [...DEM_QUERY_KEY, "events"] });
      else for (const id of eventIds) void qc.invalidateQueries({ queryKey: [...DEM_QUERY_KEY, "events", id], exact: true });
      ticketsDirty = false;
      allEventsDirty = false;
      eventIds.clear();
    }
    for (const table of ["dem_tickets", "dem_ticket_events", "dem_worklogs"]) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, (payload) => {
        if (disposed) return;
        if (admin) {
          if (table === "dem_tickets" && payload.eventType === "INSERT")
            toast.info("Novo chamado recebido na Central Demarchi.");
          void qc.invalidateQueries({ queryKey: DEM_QUERY_KEY });
          return;
        }
        // A ticket update can generate multiple events/worklogs in the same transaction.
        // Coalesce them in a short bounded window, not a full reload per event.
        ticketsDirty = true;
        if (table === "dem_ticket_events") {
          const row = (payload.eventType === "DELETE" ? payload.old : payload.new) as { ticket_id?: string };
          if (typeof row?.ticket_id === "string") eventIds.add(row.ticket_id);
          else allEventsDirty = true;
        }
        if (timer === undefined) timer = setTimeout(flush, 180);
      });
    }
    setConnection("CONNECTING");
    channel.subscribe((status) => {
      if (disposed) return;
      setConnection(status);
      if (!admin && status === "SUBSCRIBED") {
        // Refresh after reconnect to cover events missed while disconnected.
        if (subscribedOnce) {
          void qc.invalidateQueries({ queryKey: portalKey });
          void qc.invalidateQueries({ queryKey: [...DEM_QUERY_KEY, "events"] });
        }
        subscribedOnce = true;
      }
    });
    return () => {
      disposed = true;
      if (timer !== undefined) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [qc, active, userId, admin]);
  const refresh = useCallback(() => qc.invalidateQueries({ queryKey: admin ? DEM_QUERY_KEY : [...DEM_QUERY_KEY, userId, "portal"] }), [qc, admin, userId]);
  return {
    assets,
    people,
    me,
    tickets,
    plans,
    logs,
    connection,
    refresh,
    error:
      assets.error ||
      tickets.error ||
      (admin && (people.error || plans.error || logs.error)) ||
      me.error,
  };
}
