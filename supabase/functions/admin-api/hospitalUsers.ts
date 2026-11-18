import { corsHeaders as baseCorsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { isUuid, resolveHospital, validateCreate, validatePassword, validateReason, validateUpdate, ValidationError } from "./validation.ts";

const headers = {
  ...baseCorsHeaders,
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });

type Ctx = { req: Request; url: URL; path: string; method: string; userClient: any; adminClient: any; adminHospitalIds: string[] };

/** Maps database/auth errors to safe messages without leaking internals. */
function failure(err: any) {
  const msg = String(err?.message || err || "");
  const lower = msg.toLowerCase();
  if (err instanceof ValidationError) return json({ error: msg }, lower.startsWith("access denied") ? 403 : 400);
  if (lower.includes("access denied")) return json({ error: "Access denied." }, 403);
  if (lower.includes("not found")) return json({ error: "User not found in this hospital." }, 404);
  if (lower.includes("changed by someone else")) return json({ error: "This user was changed by someone else. Reload and try again." }, 409);
  if (lower.includes("already been registered") || lower.includes("already exists") || lower.includes("already belongs") || lower.includes("duplicate")) {
    return json({ error: "A login with this email already exists. Nothing was created." }, 409);
  }
  for (const safe of ["Invalid role", "Invalid module", "A reason", "already reactivated", "another hospital", "Only a newly created login"]) {
    if (msg.includes(safe)) return json({ error: msg }, 400);
  }
  console.error("hospital-users error:", msg);
  return json({ error: "The change could not be confirmed. Nothing was reported as saved; reload and check." }, 500);
}

async function logAttempt(ctx: Ctx, hospitalId: string | null, action: string, roleId: string | null, result: "denied" | "failed", detail: string) {
  const { error } = await ctx.userClient.rpc("log_user_access_attempt", {
    _hospital_id: hospitalId, _action: action, _target_role_id: roleId, _result: result, _detail: detail.slice(0, 500),
  });
  if (error) console.error("audit log failed:", error.message);
}

const actionFor = (method: string, sub: string | undefined) =>
  sub === "reactivate" ? "reactivate_user" : ({ GET: "list", POST: "create_user", PUT: "update_user", PATCH: "reset_password", DELETE: "deactivate_user" } as Record<string, string>)[method] || "unknown";

export async function handleHospitalUsers(ctx: Ctx): Promise<Response> {
  const { path, method, url, userClient, adminClient } = ctx;
  const m = path.match(/^hospital-users(?:\/([^/]+))?(?:\/(reactivate))?$/);
  if (!m) return json({ error: "Not found" }, 404);
  const [, id, sub] = m;
  const action = actionFor(method, sub);
  if (id && !isUuid(id)) return json({ error: "Invalid user reference" }, 400);
  let body: any = {};
  if (method !== "GET" && method !== "DELETE") body = await ctx.req.json().catch(() => ({}));
  if (method === "DELETE") body = await ctx.req.json().catch(() => ({}));
  const requestedHospital = url.searchParams.get("hospital_id") || body?.hospital_id || null;

  try {
    // ---- list ----
    if (!id && method === "GET") {
      const hospitalId = resolveHospital(ctx.adminHospitalIds, requestedHospital);
      const { data, error } = await userClient.rpc("hospital_user_directory", { _hospital_id: hospitalId });
      if (error) throw error;
      const role = url.searchParams.get("role");
      return json((data || []).filter((u: any) => !role || u.role === role));
    }

    // ---- create (identity + membership; compensates only the identity created by this request) ----
    if (!id && method === "POST") {
      const hospitalId = resolveHospital(ctx.adminHospitalIds, requestedHospital);
      const input = validateCreate(body);
      const { data: created, error: createError } = await adminClient.auth.admin.createUser({
        email: input.email, password: input.password, email_confirm: true,
        user_metadata: { full_name: input.full_name || input.email },
      });
      if (createError || !created?.user) throw createError || new Error("Login creation failed");
      const { data: roleId, error: provisionError } = await userClient.rpc("provision_hospital_user", {
        _hospital_id: hospitalId, _user_id: created.user.id, _role: input.role,
        _full_name: input.full_name, _phone: input.phone, _modules: input.modules,
      });
      if (provisionError || !roleId) {
        const { error: undoError } = await adminClient.auth.admin.deleteUser(created.user.id);
        await logAttempt(ctx, hospitalId, "create_user", null, "failed",
          `provisioning failed: ${provisionError?.message || "no role id"}; new login ${undoError ? "NOT removed: " + undoError.message : "removed"}`);
        if (undoError) return json({ error: "Login was created but hospital access could not be saved, and the partial login could not be removed. Contact support before retrying." }, 500);
        throw provisionError || new Error("Provisioning failed");
      }
      return json({ id: roleId, user_id: created.user.id, email: input.email, role: input.role, hospital_id: hospitalId }, 201);
    }

    // ---- edit role / profile / modules ----
    if (id && !sub && method === "PUT") {
      const input = validateUpdate(body);
      const { error } = await userClient.rpc("update_hospital_user", {
        _role_id: id, _expected_role: input.expected_role, _role: input.role,
        _full_name: input.full_name, _phone: input.phone, _modules: input.modules,
      });
      if (error) throw error;
      return json({ success: true });
    }

    // ---- password reset ----
    if (id && !sub && method === "PATCH") {
      const password = validatePassword(body?.password);
      const { data: targetUser, error } = await userClient.rpc("authorize_hospital_user_action", { _role_id: id, _action: "reset_password" });
      if (error || !targetUser) throw error || new Error("Access denied");
      const { error: pwError } = await adminClient.auth.admin.updateUserById(targetUser, { password });
      await userClient.rpc("record_hospital_user_action", {
        _role_id: id, _action: "reset_password", _result: pwError ? "failed" : "success", _detail: pwError?.message ?? null,
      });
      if (pwError) throw pwError;
      return json({ success: true });
    }

    // ---- deactivate (revoke this hospital's membership; never delete the login) ----
    if (id && !sub && method === "DELETE") {
      const reason = validateReason(body?.reason);
      const { data, error } = await userClient.rpc("deactivate_hospital_user", { _role_id: id, _reason: reason });
      if (error) throw error;
      let loginBlocked = false;
      if (data?.remaining_memberships === 0) {
        const { error: banError } = await adminClient.auth.admin.updateUserById(data.user_id, { ban_duration: "876000h" });
        loginBlocked = !banError;
        if (banError) await logAttempt(ctx, null, "block_login", id, "failed", banError.message);
      }
      return json({ success: true, revocation_id: data?.revocation_id, login_blocked: loginBlocked, remaining_memberships: data?.remaining_memberships });
    }

    // ---- reactivate ----
    if (id && sub === "reactivate" && method === "POST") {
      const { data, error } = await userClient.rpc("reactivate_hospital_user", { _revocation_id: id });
      if (error) throw error;
      const { error: unbanError } = await adminClient.auth.admin.updateUserById(data.user_id, { ban_duration: "none" });
      if (unbanError) await logAttempt(ctx, null, "unblock_login", data.role_id, "failed", unbanError.message);
      return json({ success: true, role_id: data.role_id, login_unblocked: !unbanError });
    }

    return json({ error: "Not found" }, 404);
  } catch (err: any) {
    const denied = err instanceof ValidationError ? String(err.message).startsWith("Access denied") : String(err?.message || "").includes("Access denied");
    await logAttempt(ctx, isUuid(requestedHospital) ? requestedHospital : (ctx.adminHospitalIds[0] ?? null), action, id && isUuid(id) ? id : null,
      denied ? "denied" : "failed", String(err?.message || err));
    return failure(err);
  }
}
