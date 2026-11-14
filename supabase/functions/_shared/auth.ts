import { createClient } from "npm:@supabase/supabase-js@2";

export type AuthedUser = { userId: string; hospitalIds: string[]; isSuperAdmin: boolean };

/** Validates the caller's session token and loads their hospital memberships. Returns null when unauthenticated. */
export async function getAuthedUser(req: Request): Promise<AuthedUser | null> {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const token = auth.slice(7);
  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: auth } },
  });
  const { data, error } = await userClient.auth.getClaims(token);
  const sub = data?.claims?.sub;
  if (error || !sub || data?.claims?.role !== "authenticated") return null;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const { data: roles } = await admin.from("user_roles").select("role, hospital_id").eq("user_id", sub);
  const hospitalIds = [...new Set((roles || []).map((r: any) => r.hospital_id).filter(Boolean))] as string[];
  const isSuperAdmin = (roles || []).some((r: any) => r.role === "super_admin");
  if (!isSuperAdmin && hospitalIds.length === 0) return null;
  return { userId: sub, hospitalIds, isSuperAdmin };
}

export function unauthorized(headers: Record<string, string>) {
  return new Response(JSON.stringify({ error: "Unauthorized" }), {
    status: 401,
    headers: { ...headers, "Content-Type": "application/json" },
  });
}
