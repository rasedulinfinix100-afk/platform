import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PRIMARY_ADMIN_ID = "aa3e1a19-c944-4c93-b916-adf5d23dc9b1";
const ORIGINS = new Set([
  "https://rasedulinfinix100-afk.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);
const admin = createClient(URL, SERVICE, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function cors(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": origin && ORIGINS.has(origin)
      ? origin
      : "https://rasedulinfinix100-afk.github.io",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, max-age=0",
    "Pragma": "no-cache",
  };
}
function json(data: unknown, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(data), { status, headers: cors(origin) });
}
function clean(v: unknown, max: number) {
  return typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "";
}
async function actor(req: Request) {
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  return !error && data.user?.app_metadata?.role === "admin" ? data.user : null;
}

async function users(body: Record<string, unknown>, actorId: string, origin: string | null) {
  const page = Math.max(1, Math.min(1000, Number.isInteger(body.page) ? Number(body.page) : 1));
  const perPage = Math.max(5, Math.min(50, Number.isInteger(body.limit) ? Number(body.limit) : 20));
  const search = clean(body.search, 80).toLowerCase();
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
  if (error) return json({ error: "Could not load users." }, 500, origin);
  const ids = data.users.map((u) => u.id);
  const { data: profiles, error: pErr } = ids.length
    ? await admin.from("profiles").select("id,full_name,mobile,account_status,last_login_at,last_login_browser,last_login_device_model").in("id", ids)
    : { data: [], error: null };
  if (pErr) return json({ error: "Could not load user profiles." }, 500, origin);
  const map = new Map((profiles ?? []).map((p) => [p.id, p]));
  const result = data.users.map((u) => {
    const p = map.get(u.id);
    return {
      id: u.id,
      full_name: p?.full_name ?? clean(u.user_metadata?.full_name, 80),
      mobile: p?.mobile ?? "",
      account_status: p?.account_status ?? "active",
      created_at: u.created_at,
      last_login_at: p?.last_login_at ?? null,
      last_login_browser: p?.last_login_browser ?? null,
      last_login_device_model: p?.last_login_device_model ?? null,
      is_admin: u.app_metadata?.role === "admin",
    };
  }).filter((u) => !search || [u.full_name, u.mobile].some((v) => String(v).toLowerCase().includes(search)));
  return json({
    users: result,
    page,
    per_page: perPage,
    has_more: data.users.length === perPage,
    can_manage_roles: actorId === PRIMARY_ADMIN_ID,
  }, 200, origin);
}

async function status(body: Record<string, unknown>, actorId: string, origin: string | null) {
  const id = clean(body.user_id, 64);
  const next = body.status;
  const reason = clean(body.reason, 300);
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["active", "suspended", "blocked"].includes(String(next)) || reason.length < 3)
    return json({ error: "Provide a valid user, status, and reason." }, 400, origin);
  if (id === actorId) return json({ error: "You cannot change your own account status." }, 403, origin);
  const { data: target, error: tErr } = await admin.auth.admin.getUserById(id);
  if (tErr || !target.user) return json({ error: "User not found." }, 404, origin);
  if (target.user.app_metadata?.role === "admin") return json({ error: "Administrator accounts are protected." }, 403, origin);
  const { data: profile, error: rErr } = await admin.from("profiles").select("account_status").eq("id", id).maybeSingle();
  if (rErr || !profile) return json({ error: "Could not load target profile." }, 500, origin);
  const { error: uErr } = await admin.from("profiles").update({ account_status: next }).eq("id", id);
  if (uErr) return json({ error: "Account status could not be updated." }, 500, origin);
  const { error: aErr } = await admin.from("admin_audit_log").insert({
    actor_user_id: actorId, target_user_id: id, action: "user.status.update",
    entity_type: "profile", entity_id: id,
    details: { from: profile.account_status, to: next, reason },
  });
  if (aErr) {
    await admin.from("profiles").update({ account_status: profile.account_status }).eq("id", id);
    console.error("Audit write failed; update rolled back", aErr.message);
    return json({ error: "Audit logging failed; account status was rolled back." }, 500, origin);
  }
  return json({ message: "Account status updated.", user_id: id, account_status: next }, 200, origin);
}

async function role(body: Record<string, unknown>, actorId: string, origin: string | null) {
  if (actorId !== PRIMARY_ADMIN_ID)
    return json({ error: "Only the primary administrator can manage administrator roles." }, 403, origin);
  const id = clean(body.user_id, 64);
  const next = body.role;
  const reason = clean(body.reason, 300);
  if (!/^[0-9a-f-]{36}$/i.test(id) || !["admin", "user"].includes(String(next)) || reason.length < 5)
    return json({ error: "Provide a valid user, role, and reason (at least 5 characters)." }, 400, origin);
  if (id === PRIMARY_ADMIN_ID)
    return json({ error: "The primary administrator role is protected and cannot be changed here." }, 403, origin);
  const { data: target, error: tErr } = await admin.auth.admin.getUserById(id);
  if (tErr || !target.user) return json({ error: "User not found." }, 404, origin);
  const previous = target.user.app_metadata ?? {};
  const wasAdmin = previous.role === "admin";
  const willBeAdmin = next === "admin";
  if (wasAdmin === willBeAdmin)
    return json({ error: willBeAdmin ? "This user is already an administrator." : "This user is not an administrator." }, 409, origin);
  const updatedMetadata = { ...previous };
  if (willBeAdmin) updatedMetadata.role = "admin";
  else delete updatedMetadata.role;
  const { error: updateError } = await admin.auth.admin.updateUserById(id, { app_metadata: updatedMetadata });
  if (updateError) return json({ error: "Administrator role could not be updated." }, 500, origin);
  const { error: auditError } = await admin.from("admin_audit_log").insert({
    actor_user_id: actorId,
    target_user_id: id,
    action: willBeAdmin ? "user.role.promote_admin" : "user.role.remove_admin",
    entity_type: "auth_user",
    entity_id: id,
    details: { from: wasAdmin ? "admin" : "user", to: willBeAdmin ? "admin" : "user", reason },
  });
  if (auditError) {
    const { error: rollbackError } = await admin.auth.admin.updateUserById(id, { app_metadata: previous });
    console.error("Role audit failed; rollback attempted", { audit: auditError.message, rollback: rollbackError?.message });
    return json({
      error: rollbackError
        ? "Audit logging failed and automatic rollback also failed. Freeze role changes and inspect Auth metadata immediately."
        : "Audit logging failed; the role change was rolled back.",
    }, 500, origin);
  }
  return json({ message: willBeAdmin ? "Administrator role granted." : "Administrator role removed.", user_id: id, role: willBeAdmin ? "admin" : "user" }, 200, origin);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);
  try {
    const user = await actor(req);
    if (!user) return json({ error: "Administrator access required." }, 403, origin);
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid request body." }, 400, origin);
    switch (body.action) {
      case "session.check":
        return json({ isAdmin: true, user_id: user.id, canManageRoles: user.id === PRIMARY_ADMIN_ID }, 200, origin);
      case "users.list":
        return await users(body, user.id, origin);
      case "users.update-status":
        return await status(body, user.id, origin);
      case "users.update-role":
        return await role(body, user.id, origin);
      default:
        return json({ error: "Unsupported admin action." }, 400, origin);
    }
  } catch (e) {
    console.error("Admin user management failed", e instanceof Error ? e.message : "unknown");
    return json({ error: "Unexpected server error." }, 500, origin);
  }
});
