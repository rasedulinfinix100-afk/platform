import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BUCKET = "profile-verification-documents";
const ORIGINS = new Set([
  "https://rasedulinfinix100-afk.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);
const admin = createClient(URL, SERVICE, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const EDITABLE_FIELDS = [
  "nid_full_name",
  "nid_father_name",
  "nid_mother_name",
  "nid_date_of_birth",
  "nid_district",
  "nid_full_address",
] as const;
type EditableField = typeof EDITABLE_FIELDS[number];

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
function clean(value: unknown, max: number) {
  return typeof value === "string"
    ? value.trim().replace(/\s+/g, " ").slice(0, max)
    : "";
}
async function actor(req: Request) {
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  return !error && data.user?.app_metadata?.role === "admin" ? data.user : null;
}
function validUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

async function list(body: Record<string, unknown>, origin: string | null) {
  const page = Math.max(1, Math.min(500, Number.isInteger(body.page) ? Number(body.page) : 1));
  const limit = Math.max(5, Math.min(50, Number.isInteger(body.limit) ? Number(body.limit) : 20));
  const status = body.status;
  if (status !== undefined && !["all", "pending", "approved", "rejected", "needs_resubmission"].includes(String(status))) {
    return json({ error: "Invalid verification status." }, 400, origin);
  }

  let query = admin.from("profile_verifications")
    .select("id,user_id,document_type,document_path,status,submitted_at,reviewed_at,reviewed_by,rejection_reason,nid_full_name,nid_father_name,nid_mother_name,nid_date_of_birth,nid_district,nid_full_address", { count: "exact" })
    .order("submitted_at", { ascending: false })
    .range((page - 1) * limit, page * limit - 1);
  if (status && status !== "all") query = query.eq("status", status);

  const { data: rows, error, count } = await query;
  if (error) {
    console.error("NID verification list query failed", error.message);
    return json({ error: "Could not load verification records." }, 500, origin);
  }

  const ids = [...new Set((rows ?? []).map((row) => row.user_id))];
  const { data: profiles, error: profileError } = ids.length
    ? await admin.from("profiles").select("id,full_name,mobile").in("id", ids)
    : { data: [], error: null };
  if (profileError) {
    console.error("NID verification profile lookup failed", profileError.message);
    return json({ error: "Could not load verification account details." }, 500, origin);
  }
  const profileMap = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
  const records = (rows ?? []).map((row) => {
    const profile = profileMap.get(row.user_id);
    return {
      id: row.id,
      user_id: row.user_id,
      full_name: profile?.full_name ?? "",
      mobile: profile?.mobile ?? "",
      document_type: row.document_type,
      status: row.status,
      submitted_at: row.submitted_at,
      reviewed_at: row.reviewed_at,
      reviewed_by: row.reviewed_by,
      rejection_reason: row.rejection_reason,
      nid_full_name: row.nid_full_name,
      nid_father_name: row.nid_father_name,
      nid_mother_name: row.nid_mother_name,
      nid_date_of_birth: row.nid_date_of_birth,
      nid_district: row.nid_district,
      nid_full_address: row.nid_full_address,
      has_document: Boolean(row.document_path),
    };
  });
  return json({ records, page, limit, total: count ?? 0, has_more: (count ?? 0) > page * limit }, 200, origin);
}

async function documentUrl(body: Record<string, unknown>, origin: string | null) {
  if (!validUuid(body.verification_id)) return json({ error: "A valid verification ID is required." }, 400, origin);
  const { data: row, error } = await admin.from("profile_verifications")
    .select("user_id,document_path")
    .eq("id", body.verification_id)
    .maybeSingle();
  if (error || !row) return json({ error: "Verification document not found." }, 404, origin);

  const path = row.document_path;
  if (typeof path !== "string" || path.length > 500 || path.startsWith("/") ||
      path.split("/")[0] !== row.user_id || path.split("/").some((part) => !part || part === "." || part === "..")) {
    console.error("Rejected unsafe NID document path", body.verification_id);
    return json({ error: "Stored document path is invalid." }, 500, origin);
  }
  const { data, error: signError } = await admin.storage.from(BUCKET).createSignedUrl(path, 60);
  if (signError || !data?.signedUrl) {
    console.error("NID document signing failed", signError?.message);
    return json({ error: "Could not securely open the document." }, 500, origin);
  }
  return json({ signed_url: data.signedUrl, expires_in: 60 }, 200, origin);
}

async function update(body: Record<string, unknown>, actorId: string, origin: string | null) {
  if (!validUuid(body.verification_id)) return json({ error: "A valid verification ID is required." }, 400, origin);
  const reason = clean(body.reason, 300);
  if (reason.length < 5) return json({ error: "An audit reason of at least 5 characters is required." }, 400, origin);
  if (!body.changes || typeof body.changes !== "object" || Array.isArray(body.changes)) {
    return json({ error: "Provide the NID fields to update." }, 400, origin);
  }

  const input = body.changes as Record<string, unknown>;
  const keys = Object.keys(input);
  if (!keys.length || keys.some((key) => !EDITABLE_FIELDS.includes(key as EditableField))) {
    return json({ error: "Only the six NID identity fields can be edited." }, 400, origin);
  }
  const changes: Partial<Record<EditableField, string>> = {};
  for (const key of keys as EditableField[]) {
    const max = key === "nid_full_address" ? 1000 : key === "nid_district" ? 100 : 150;
    const raw = input[key];
    if (typeof raw !== "string") {
      return json({ error: "NID fields must contain text." }, 400, origin);
    }
    if (raw.trim().length > max) {
      return json({ error: "One or more NID fields exceed the allowed length." }, 400, origin);
    }
    const value = clean(raw, max);
    if (!value) return json({ error: "NID fields cannot be empty." }, 400, origin);
    changes[key] = value;
  }
  if (changes.nid_date_of_birth) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(changes.nid_date_of_birth)) {
      return json({ error: "Date of birth must use YYYY-MM-DD." }, 400, origin);
    }
    const date = new Date(changes.nid_date_of_birth + "T00:00:00.000Z");
    if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== changes.nid_date_of_birth) {
      return json({ error: "Date of birth is not a valid calendar date." }, 400, origin);
    }
  }

  const { data, error } = await admin.rpc("admin_update_profile_verification", {
    p_verification_id: body.verification_id,
    p_actor_id: actorId,
    p_changes: changes,
    p_reason: reason,
  });
  if (error) {
    console.error("NID verification update RPC failed", error.message);
    const message = error.message.includes("not found")
      ? "Verification record was not found."
      : error.message.includes("Approved NID record is missing")
      ? "Approved NID record is inconsistent; no changes were saved."
      : "NID information could not be updated. No partial change was saved.";
    return json({ error: message }, 400, origin);
  }
  return json({ message: "NID information updated and audit logged.", result: data }, 200, origin);
}

async function review(body: Record<string, unknown>, actorId: string, origin: string | null) {
  if (!validUuid(body.verification_id)) return json({ error: "A valid verification ID is required." }, 400, origin);
  if (body.decision !== "approved" && body.decision !== "rejected") {
    return json({ error: "Choose approve or reject." }, 400, origin);
  }
  const reason = clean(body.reason, 1000);
  if (body.decision === "rejected" && reason.length < 5) {
    return json({ error: "A rejection reason of at least 5 characters is required." }, 400, origin);
  }
  const { data, error } = await admin.rpc("admin_review_profile_verification", {
    p_verification_id: body.verification_id,
    p_actor_id: actorId,
    p_decision: body.decision,
    p_reason: reason || null,
  });
  if (error) {
    console.error("NID verification review RPC failed", error.message);
    const message = error.message.includes("Only pending")
      ? "This record is no longer pending. Refresh the list before taking another action."
      : error.message.includes("Complete NID details and document")
      ? "This submission is incomplete. Check all NID details and the uploaded document before approval."
      : error.message.includes("rejection reason")
      ? "A valid rejection reason is required."
      : "The review could not be saved. No partial change was saved.";
    return json({ error: message }, 400, origin);
  }
  return json({ message: body.decision === "approved" ? "NID verification approved." : "NID verification rejected.", result: data }, 200, origin);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);
  try {
    const user = await actor(req);
    if (!user) return json({ error: "Administrator access required." }, 403, origin);
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Invalid request body." }, 400, origin);
    }
    switch (body.action) {
      case "verifications.list":
        return await list(body, origin);
      case "verifications.document-url":
        return await documentUrl(body, origin);
      case "verifications.update":
        return await update(body, user.id, origin);
      case "verifications.review":
        return await review(body, user.id, origin);
      default:
        return json({ error: "Unsupported verification action." }, 400, origin);
    }
  } catch (error) {
    console.error("Admin NID verification request failed", error instanceof Error ? error.message : "unknown");
    return json({ error: "Unexpected server error." }, 500, origin);
  }
});
