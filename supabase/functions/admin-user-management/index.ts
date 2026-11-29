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
    ? await admin.from("profiles").select("id,full_name,mobile,email,account_status,last_login_at,last_login_browser,last_login_device_model").in("id", ids)
    : { data: [], error: null };
  if (pErr) return json({ error: "Could not load user profiles." }, 500, origin);
  const map = new Map((profiles ?? []).map((p) => [p.id, p]));
  const result = data.users.map((u) => {
    const p = map.get(u.id);
    return {
      id: u.id,
      full_name: p?.full_name ?? clean(u.user_metadata?.full_name, 80),
      mobile: p?.mobile ?? "",
      email: p?.email ?? "",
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

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value); const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}
function normalizeMobile(value: unknown): string | null {
  if (typeof value !== "string") return null; const raw = value.trim();
  if (!/^(?:\+?880)?0?1[3-9][0-9]{8}$|^\+8801[3-9][0-9]{8}$/.test(raw)) return null;
  const digits = raw.replace(/^\+/, "");
  if (digits.startsWith("01")) return "+88" + digits;
  if (digits.startsWith("8801")) return "+" + digits;
  if (digits.startsWith("88001")) return "+88" + digits.slice(3); return null;
}
async function updateContactEmail(body: Record<string, unknown>, actorId: string, origin: string | null) {
  const id = clean(body.user_id, 64);
  const email = clean(body.email, 254).toLowerCase();
  const reason = clean(body.reason, 300);
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || reason.length < 5) {
    return json({ error: "Provide a valid email address and reason (at least 5 characters)." }, 400, origin);
  }
  const { data, error } = await admin.rpc("admin_update_contact_email", {
    p_actor_id: actorId, p_target_user_id: id, p_email: email, p_reason: reason,
  });
  if (error || data !== true) {
    console.error("Admin contact email update failed:", error?.message);
    return json({ error: "Could not update contact email. Check whether the email is already in use or try again." }, 409, origin);
  }
  return json({ message: "Contact email updated. The user can no longer change it." }, 200, origin);
}

async function updateMobile(body: Record<string, unknown>, actorId: string, origin: string | null) {
  const id = clean(body.user_id, 64); const mobile = normalizeMobile(body.mobile); const reason = clean(body.reason, 300);
  if (!/^[0-9a-f-]{36}$/i.test(id) || !mobile || reason.length < 5) return json({ error: "Provide a valid Bangladesh mobile number and reason (at least 5 characters)." }, 400, origin);
  if (id === PRIMARY_ADMIN_ID) return json({ error: "The primary administrator account is protected." }, 403, origin);
  const { data: target, error: targetError } = await admin.auth.admin.getUserById(id);
  if (targetError || !target.user) return json({ error: "User not found." }, 404, origin);
  const { data: existing, error: existingError } = await admin.from("profiles").select("mobile").eq("id", id).maybeSingle();
  if (existingError || !existing) return json({ error: "Could not load target profile." }, 500, origin);
  if (existing.mobile === mobile) return json({ error: "This mobile number is already assigned to the user." }, 409, origin);
  const { data: duplicate, error: duplicateError } = await admin.from("profiles").select("id").eq("mobile", mobile).neq("id", id).maybeSingle();
  if (duplicateError) return json({ error: "Could not verify mobile number availability." }, 500, origin);
  if (duplicate) return json({ error: "This mobile number is already used by another account." }, 409, origin);
  const previousEmail = target.user.email ?? ""; const previousMetadata = target.user.user_metadata ?? {};
  const nextEmail = "mobile-" + await sha256(mobile) + "@accounts.lotto.invalid"; const nextMetadata = { ...previousMetadata, mobile };
  const { error: authError } = await admin.auth.admin.updateUserById(id, { email: nextEmail, email_confirm: true, user_metadata: nextMetadata });
  if (authError) return json({ error: "The login identity could not be updated; mobile number was not changed." }, 500, origin);
  const { error: profileError } = await admin.from("profiles").update({ mobile, updated_at: new Date().toISOString() }).eq("id", id);
  if (profileError) { const { error: rb } = await admin.auth.admin.updateUserById(id, { email: previousEmail, email_confirm: true, user_metadata: previousMetadata }); console.error("Mobile profile update failed; Auth rollback attempted", { profile: profileError.message, rollback: rb?.message }); return json({ error: rb ? "Mobile update failed and Auth rollback needs immediate inspection." : "Mobile update failed; login identity was restored." }, 500, origin); }
  const { error: auditError } = await admin.from("admin_audit_log").insert({ actor_user_id: actorId, target_user_id: id, action: "user.mobile.update", entity_type: "profile", entity_id: id, details: { from: existing.mobile, to: mobile, reason } });
  if (auditError) { const { error: prb } = await admin.from("profiles").update({ mobile: existing.mobile }).eq("id", id); const { error: arb } = await admin.auth.admin.updateUserById(id, { email: previousEmail, email_confirm: true, user_metadata: previousMetadata }); console.error("Mobile audit failed; rollback attempted", { profile: prb?.message, auth: arb?.message }); return json({ error: prb || arb ? "Audit failed; automatic rollback needs immediate inspection." : "Audit failed; mobile change was rolled back." }, 500, origin); }
  return json({ message: "Mobile number and login identity updated.", mobile }, 200, origin);
}
async function auditList(body: Record<string, unknown>, origin: string | null) {
  const page = Math.max(1, Math.min(10000, Number.isInteger(body.page) ? Number(body.page) : 1));
  const limit = Math.max(10, Math.min(100, Number.isInteger(body.limit) ? Number(body.limit) : 25));
  const search = clean(body.search, 100).toLowerCase(); const action = clean(body.action_filter, 80);
  let query = admin.from("admin_audit_log").select("id,actor_user_id,target_user_id,action,entity_type,entity_id,details,created_at", { count: "exact" }).order("created_at", { ascending: false }).range((page - 1) * limit, page * limit - 1);
  if (action) query = query.eq("action", action);
  const { data, error, count } = await query; if (error) return json({ error: "Could not load audit logs." }, 500, origin);
  const ids = [...new Set((data ?? []).flatMap((r) => [r.actor_user_id, r.target_user_id]).filter(Boolean))] as string[];
  const { data: profiles, error: pErr } = ids.length ? await admin.from("profiles").select("id,full_name,mobile").in("id", ids) : { data: [], error: null };
  if (pErr) return json({ error: "Could not load audit identities." }, 500, origin);
  const people = new Map((profiles ?? []).map((p) => [p.id, p]));
  const logs = (data ?? []).map((r) => ({ ...r, actor: people.get(r.actor_user_id) ?? null, target: people.get(r.target_user_id) ?? null })).filter((r) => !search || [r.action,r.entity_type,r.entity_id,r.actor?.full_name,r.actor?.mobile,r.target?.full_name,r.target?.mobile,JSON.stringify(r.details)].some((v) => String(v ?? "").toLowerCase().includes(search)));
  return json({ logs, page, limit, total: count ?? 0, has_more: page * limit < (count ?? 0) }, 200, origin);
}


const PLATFORM_LOG_SOURCES = new Set([
  "auth_audit_logs", "auth_logs", "edge_logs", "function_edge_logs",
  "function_logs", "pgbouncer_logs", "postgres_logs", "postgrest_logs",
  "realtime_logs", "storage_logs",
]);
async function platformLogs(body: Record<string, unknown>, origin: string | null) {
  const managementToken = Deno.env.get("MANAGEMENT_API_TOKEN");
  if (!managementToken) return json({ error: "Platform log access is not configured. Ask the project owner to verify the Management API secret." }, 503, origin);
  const source = clean(body.source, 40);
  if (!PLATFORM_LOG_SOURCES.has(source)) return json({ error: "Choose a supported log stream." }, 400, origin);
  const limit = Math.max(10, Math.min(100, Number.isInteger(body.limit) ? Number(body.limit) : 50));
  const offset = Math.max(0, Math.min(5000, Number.isInteger(body.offset) ? Number(body.offset) : 0));
  const end = typeof body.end === "string" ? new Date(body.end) : new Date();
  const start = typeof body.start === "string" ? new Date(body.start) : new Date(end.getTime() - 24 * 60 * 60 * 1000);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || start >= end || end.getTime() - start.getTime() > 24 * 60 * 60 * 1000 || end.getTime() > Date.now() + 60_000)
    return json({ error: "Choose a valid time range of up to 24 hours, ending no later than now." }, 400, origin);
  const search = clean(body.search, 120);
  const escapedSearch = search.replace(/\\/g, "\\\\").replace(/'/g, "''");
  const searchClause = search ? " AND positionCaseInsensitive(event_message, '" + escapedSearch + "') > 0" : "";
  const sql = "SELECT timestamp, source, severity_text, event_message FROM logs WHERE source = '" + source + "'" + searchClause + " ORDER BY timestamp DESC LIMIT " + limit + " OFFSET " + offset;
  const endpoint = "https://api.supabase.com/v1/projects/" + encodeURIComponent("vdmvgafybznsdyfartfo") + "/analytics/endpoints/logs";
  const params = new URLSearchParams({ sql, iso_timestamp_start: start.toISOString(), iso_timestamp_end: end.toISOString() });
  try {
    const response = await fetch(endpoint + "?" + params.toString(), {
      method: "GET",
      headers: { Authorization: "Bearer " + managementToken, Accept: "application/json" },
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      console.error("Management API logs request failed", { status: response.status });
      return json({ error: response.status === 401 || response.status === 403
        ? "Management API token is invalid, expired, or missing Logs Read access."
        : response.status === 429 ? "Supabase log API rate limit reached. Please retry shortly."
        : "Supabase platform logs could not be loaded." }, response.status === 401 || response.status === 403 ? 502 : response.status === 429 ? 429 : 502, origin);
    }
    const payload = await response.json();
    const rows = Array.isArray(payload) ? payload : Array.isArray(payload?.result) ? payload.result : Array.isArray(payload?.data) ? payload.data : [];
    return json({ logs: rows, source, start: start.toISOString(), end: end.toISOString(), limit, offset, has_more: rows.length === limit }, 200, origin);
  } catch (error) {
    console.error("Management API logs request failed", error instanceof Error ? error.name : "unknown");
    return json({ error: "Could not reach Supabase platform logs. Please retry." }, 502, origin);
  }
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
  else updatedMetadata.role = null;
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
      case "users.update-mobile":
        return await updateMobile(body, user.id, origin);
      case "users.update-contact-email":
        return await updateContactEmail(body, user.id, origin);
      case "audit.list":
        return await auditList(body, origin);
      case "platform.logs.list":
        return await platformLogs(body, origin);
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
