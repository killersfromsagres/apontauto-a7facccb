import { clientAuthIdentity } from "../../../supabase/functions/_shared/demarchi-login";

export function portalLoginIdentity(value: string): string {
  const login = value.trim().toLowerCase();
  // This is an alias for the existing Auth identity, never a role assignment.
  if (login === "sherwinadmin") return "admin@apontauto.local";
  if (login.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(login)) return login;
  return clientAuthIdentity(login);
}
export function isClientPortalIdentity(email: string, metadata?: Record<string,unknown>) {
  return metadata?.demarchi_portal === true || /^sherwin[0-9]{1,33}@cliente\.demarchi\.local$/i.test(email);
}
