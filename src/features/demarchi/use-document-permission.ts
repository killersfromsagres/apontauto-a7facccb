import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useDocumentPermission() {
  const [userId, setUserId] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUserId(session?.user.id ?? null);
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (active) setUserId(data.session?.user.id ?? null);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, []);
  const query = useQuery({
    queryKey: ["demarchi-document-permission", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("dem_can_issue_documents");
      if (error) throw error;
      return data === true;
    },
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
  return { userId, allowed: !!userId && query.data === true && !query.isError };
}
