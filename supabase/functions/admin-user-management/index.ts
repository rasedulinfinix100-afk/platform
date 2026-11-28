import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ALLOWED_ORIGINS = new Set([
  "https://rasedulinfinix100-afk.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);
const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function headers(origin: string | null) {
  const allowed = origin && ALLOWED_ORIGINS.has(origin) ? origin : "https://rasedulinfinix100-afk.github.io";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, max-age=0",
    "Pragma": "no-cache",
  };
}
function reply(data: unknown, status = 200, origin: string | null = null) {
  return new Response(JSON.stringify(data), { status, headers: headers(origin) });
}
function safeText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}
async function requireAdmin(req: Request) {
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user || data.user.app_metadata?.role !== "admin") return null;
  return data.user;
}
async function listUsers(body: Record<string, unknown>, origin: string | null) {
  const page = Math.max(1, Math.min(1000, Number.isInteger(body.page) ? Number(body.page) : 1));
  const perPage = Math.max(5, Math.min(50, Number.isInteger(body.limit) ? Number(body.limit) : 20));
  const search = safeText(body.search, 80).toLowerCase();
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
  if (error) return reply({ error: "Could not load users." }, 500, origin);
  const ids = data.users.map((u) => u.id);
  const { data: profiles, error: profileError } = ids.length
    ? await admin.from("profiles").select("id,full_name,mobile,account_status,last_login_at,last_login_browser,last_login_device_model").in("id", ids)
    : { data: [], error: null };
  if (profileError) return reply({ error: "Could not load user profiles." }, 500, origin);
  const byId = new Map((profiles ?? []).map((p) => [p.id, p]));
  const users = data.users.map((u) => {
    const p = byId.get(u.id);
    return {
      id: u.id,
      full_name: p?.full_name ?? safeText(u.user_metadata?.full_name, 80),
      mobile: p?.mobile ?? "",
      account_status: p?.account_status ?? "active",
      created_at: u.created_at,
      last_login_at: p?.last_login_at ?? null,
      last_login_browser: p?.last_login_browser ?? null,
      last_login_device_model: p?.last_login_device_model ?? null,
      is_admin: u.app_metadata?.role === "admin",
    };
  }).filter((u) => !search || [u.full_name, u.mobile].some((v) => String(v).toLowerCase().includes(search)));
  return reply({ users, page, per_page: perPage, has_more: data.users.length === perPage }, 200, origin);
}
async function updateStatus(body: Record<string, unknown>, actorId: string, origin: string | null) {
  const targetId = safeText(body.user_id, 64);
  const status = body.status;
  const reason = safeText(body.reason, 300);
  if (!/^[0-9a-f-]{36}$/i.test(targetId) || !["active", "suspended", "blocked"].includes(String(status)) || reason.length < 3) {
    return reply({ error: "Provide a valid user, status, and reason (at least 3 characters)." }, 400, origin);
  }
  if (targetId === actorId) return reply({ error: "You cannot change your own account status." }, 403, origin);
  const { data: target, error: targetError } = await admin.auth.admin.getUserById(targetId);
  if (targetError || !target.user) return reply({ error: "User not found." }, 404, origin);
  if (target.user.app_metadata?.role === "admin") return reply({ error: "Administrator accounts are protected." }, 403, origin);
  const { data: profile, error: readError } = await admin.from("profiles")
    .select("account_status").eq("id", targetId).maybeSingle();
  if (readError || !profile) return reply({ error: "Could not load target profile." }, 500, origin);
  const { error: updateError } = await admin.from("profiles")
    .update({ account_status: status }).eq("id", targetId);
  if (updateError) return reply({ error: "Account status could not be updated." }, 500, origin);
  const { error: auditError } = await admin.from("admin_audit_log").insert({
    actor_user_id: actorId,
    target_user_id: targetId,
    action: "user.status.update",
    entity_type: "profile",
    entity_id: targetId,
    details: { from: profile.account_status, to: status, reason },
  });
  if (auditError) {
    await admin.from("profiles").update({ account_status: profile.account_status }).eq("id", targetId);
    console.error("Admin audit write failed; status change rolled back:", auditError.message);
    return reply({ error: "Audit logging failed; the account status change was rolled back." }, 500, origin);
  }
  return reply({ message: "Account status updated.", user_id: targetId, account_status: status }, 200, origin);
}
Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(origin) });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405, origin);
  try {
    const actor = await requireAdmin(req);
    if (!actor) return reply({ error: "Administrator access required." }, 403, origin);
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ error: "Invalid request body." }, 400, origin);
    switch (body.action) {
      case "session.check": return reply({ isAdmin: true, user_id: actor.id }, 200, origin);
      case "users.list": return await listUsers(body, origin);
      case "users.update-status": return await updateStatus(body, actor.id, origin);
      default: return reply({ error: "Unsupported admin action." }, 400, origin);
    }
  } catch (error) {
    console.error("Admin user management request failed:", error instanceof Error ? error.message : "unknown error");
    return reply({ error: "Unexpected server error." }, 500, origin);
  }
});
