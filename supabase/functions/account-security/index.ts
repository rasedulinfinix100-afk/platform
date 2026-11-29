import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const PUBLISHABLE = Deno.env.get("SUPABASE_ANON_KEY") ?? JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}").default ?? "";
const ENCRYPTION_KEY = Deno.env.get("CARD_PIN_ENCRYPTION_KEY") ?? "";
const BUCKET = "profile-verification-documents";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store, max-age=0",
  "Pragma": "no-cache",
};
const admin = createClient(URL, SERVICE, { auth: { autoRefreshToken: false, persistSession: false } });
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function reply(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: cors });
}
function clean(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().replace(/\s+/g, " ");
  return v.length >= 2 && v.length <= max ? v : null;
}
function base64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function unbase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), c => c.charCodeAt(0));
}
async function getAesKey(): Promise<CryptoKey> {
  if (!ENCRYPTION_KEY) throw new Error("Card security is not configured.");
  let raw: Uint8Array;
  try { raw = unbase64(ENCRYPTION_KEY); } catch { throw new Error("Card security is not configured."); }
  if (raw.length !== 32) throw new Error("Card security is not configured.");
  return await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}
async function encryptPin(pin: string): Promise<string> {
  const key = await getAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(pin));
  return "v1." + base64(iv) + "." + base64(new Uint8Array(ciphertext));
}
async function decryptPin(value: string): Promise<string> {
  const parts = value.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") throw new Error("Stored card PIN cannot be read.");
  const key = await getAesKey();
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unbase64(parts[1]) }, key, unbase64(parts[2]));
  return decoder.decode(plain);
}
async function sha256(value: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}
async function rateLimit(userId: string, action: string, max: number, seconds: number): Promise<boolean> {
  const { data, error } = await admin.rpc("consume_auth_rate_limit", {
    p_rate_key: await sha256("account-security:" + action + ":" + userId),
    p_max_requests: max,
    p_window_seconds: seconds,
  });
  if (error) {
    console.error("Account security rate limiter unavailable:", error.message);
    return false;
  }
  return data === true;
}
async function authenticate(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const { data, error } = await admin.auth.getUser(match[1]);
  return error || !data.user ? null : data.user;
}
function validPin(pin: unknown): pin is string {
  return typeof pin === "string" && /^\d{4}$/.test(pin) && !/^([0-9])\1{3}$/.test(pin);
}
function masked(number: string) { return "•••• •••• •••• " + number.slice(-4); }

async function profileGet(userId: string) {
  const { data, error } = await admin.from("profiles")
    .select("customer_id,full_name,mobile,email,email_verified,avatar_url,account_status,last_login_at")
    .eq("id", userId).maybeSingle();
  if (error) throw new Error("Could not load profile.");
  return reply({ profile: data ?? null });
}
async function profileEmailUpdate(userId: string, body: Record<string, unknown>) {
  const raw = body.email;
  const email = raw === null || raw === "" ? null : typeof raw === "string" ? raw.trim().toLowerCase() : undefined;
  if (email === undefined || (email !== null && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))) {
    return reply({ error: "Enter a valid contact email address." }, 400);
  }
  if (!email) return reply({ error: "Contact email cannot be cleared after it is set." }, 400);
  const { data, error } = await admin.rpc("profile_set_contact_email", { p_user_id: userId, p_email: email });
  if (error) {
    console.error("Contact email first-write failed:", error.message);
    return reply({ error: "Could not save contact email. It may already be locked; contact an administrator." }, 409);
  }
  if (data !== true) return reply({ error: "A contact email is already set and locked. Contact an administrator to change it." }, 409);
  return reply({ success: true });
}

async function cardGet(userId: string) {
  const { data, error } = await admin.from("account_cards").select("card_number,created_at").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Could not load account card.");
  return reply({ card: data ? { masked_number: masked(data.card_number), created_at: data.created_at } : null });
}
async function cardCreate(userId: string, body: Record<string, unknown>) {
  if (!validPin(body.pin)) return reply({ error: "PIN must be four digits and cannot repeat the same digit." }, 400);
  if (!await rateLimit(userId, "card-create", 3, 3600)) return reply({ error: "Too many card setup attempts. Try again later." }, 429);
  const { data: existing, error: readError } = await admin.from("account_cards").select("card_number,created_at").eq("user_id", userId).maybeSingle();
  if (readError) throw new Error("Could not check account card.");
  if (existing) return reply({ error: "An account card already exists." }, 409);
  const pinCiphertext = await encryptPin(body.pin);
  for (let attempt = 0; attempt < 5; attempt++) {
    let digits = "";
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    for (const byte of bytes) digits += String(byte % 10);
    const { data, error } = await admin.from("account_cards").insert({
      user_id: userId, card_number: digits, pin_ciphertext: pinCiphertext,
    }).select("card_number,created_at").single();
    if (!error && data) return reply({ card: { masked_number: masked(data.card_number), created_at: data.created_at }, message: "Account card created." }, 201);
    if (error?.code !== "23505") {
      console.error("Card creation failed:", error?.message);
      throw new Error("Could not create account card.");
    }
    const { data: raced } = await admin.from("account_cards").select("user_id").eq("user_id", userId).maybeSingle();
    if (raced) return reply({ error: "An account card already exists." }, 409);
  }
  throw new Error("Could not allocate a unique card number. Please try again.");
}
async function cardReveal(user: { id: string; email?: string }, body: Record<string, unknown>) {
  const password = typeof body.password === "string" ? body.password : "";
  if (!user.email || !password || password.length > 256) return reply({ error: "Enter your account password to reveal card details." }, 400);
  if (!await rateLimit(user.id, "card-reveal", 3, 600)) return reply({ error: "Too many card reveal attempts. Try again in 10 minutes." }, 429);
  const verifier = createClient(URL, PUBLISHABLE, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: verified, error: verifyError } = await verifier.auth.signInWithPassword({ email: user.email, password });
  if (verifyError || verified.user?.id !== user.id) return reply({ error: "Password verification failed. Please check your password." }, 401);
  const { data, error } = await admin.from("account_cards").select("card_number,pin_ciphertext").eq("user_id", user.id).maybeSingle();
  if (error) throw new Error("Could not load account card.");
  if (!data) return reply({ error: "No account card exists yet." }, 404);
  const pin = await decryptPin(data.pin_ciphertext);
  return reply({ card_number: data.card_number, pin });
}
async function nidSubmit(userId: string, body: Record<string, unknown>) {
  const fullName = clean(body.full_name, 120);
  const father = clean(body.father_name, 120);
  const mother = clean(body.mother_name, 120);
  const district = clean(body.district, 80);
  const address = clean(body.full_address, 500);
  const dob = typeof body.date_of_birth === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date_of_birth) ? body.date_of_birth : null;
  const path = typeof body.document_path === "string" ? body.document_path : "";
  const cleanup = async () => {
    if (path.startsWith(userId + "/") && path.length <= 250 && !path.includes("..") &&
        /^[a-f0-9-]+\.(jpg|png|pdf)$/i.test(path.slice(userId.length + 1))) {
      const { error } = await admin.storage.from(BUCKET).remove([path]);
      if (error) console.error("NID orphan cleanup failed:", error.message);
    }
  };
  if (!fullName || !father || !mother || !district || !address || !dob) {
    await cleanup();
    return reply({ error: "Complete all NID information fields correctly." }, 400);
  }
  if (!path.startsWith(userId + "/") || path.length > 250 || path.includes("..") || !/^[a-f0-9-]+\.(jpg|png|pdf)$/i.test(path.slice(userId.length + 1))) {
    await cleanup();
    return reply({ error: "Invalid NID document reference." }, 400);
  }
  const birth = new Date(dob + "T00:00:00Z");
  if (!Number.isFinite(birth.getTime()) || birth.toISOString().slice(0, 10) !== dob || birth > new Date()) { await cleanup(); return reply({ error: "Enter a valid date of birth." }, 400); }
  if (!await rateLimit(userId, "nid-submit", 3, 3600)) { await cleanup(); return reply({ error: "Too many NID submissions. Try again later." }, 429); }
  const { data: objects, error: storageError } = await admin.storage.from(BUCKET).list(userId, { search: path.slice(userId.length + 1), limit: 5 });
  if (storageError || !objects?.some(o => o.name === path.slice(userId.length + 1))) { await cleanup(); return reply({ error: "NID document was not found in your private upload area." }, 400); }
  const { data: pending, error: pendingError } = await admin.from("profile_verifications").select("id").eq("user_id", userId).eq("status", "pending").limit(1);
  if (pendingError) { await cleanup(); throw new Error("Could not check existing verification."); }
  if (pending?.length) { await cleanup(); return reply({ error: "You already have a pending NID verification." }, 409); }
  const { data, error } = await admin.from("profile_verifications").insert({
    user_id: userId, document_type: "NID", document_path: path, status: "pending",
    nid_full_name: fullName, nid_father_name: father, nid_mother_name: mother,
    nid_date_of_birth: dob, nid_district: district, nid_full_address: address,
  }).select("id,status,submitted_at,rejection_reason").single();
  if (error) {
    console.error("NID submission failed:", error.message);
    await cleanup();
    if (error.code === "23505") return reply({ error: "You already have a pending NID verification." }, 409);
    throw new Error("Could not submit NID verification.");
  }
  return reply({ verification: data, message: "NID submitted securely. Your verification is pending review." }, 201);
}
async function verificationGet(userId: string) {
  const { data, error } = await admin.from("profile_verifications")
    .select("id,status,submitted_at,rejection_reason,nid_full_name,nid_father_name,nid_mother_name,nid_date_of_birth,nid_district,nid_full_address,document_path")
    .eq("user_id", userId).order("submitted_at", { ascending: false }).limit(1);
  if (error) throw new Error("Could not load verification status.");
  const row = data?.[0];
  if (!row) return reply({ verification: null });
  if (row.status !== "approved") {
    return reply({ verification: {
      id: row.id, status: row.status, submitted_at: row.submitted_at,
      rejection_reason: row.rejection_reason,
    } });
  }

  const path = typeof row.document_path === "string" ? row.document_path : "";
  const segments = path.split("/");
  if (!path.startsWith(userId + "/") || segments.length !== 2 ||
      segments.some(segment => !segment || segment === "." || segment === "..") ||
      !/^[a-f0-9-]+\.(jpg|png|pdf)$/i.test(segments[1])) {
    throw new Error("The approved NID document reference is invalid.");
  }
  return reply({ verification: {
    id: row.id, status: row.status, submitted_at: row.submitted_at,
    rejection_reason: null,
    nid_details: {
      full_name: row.nid_full_name, father_name: row.nid_father_name,
      mother_name: row.nid_mother_name, date_of_birth: row.nid_date_of_birth,
      district: row.nid_district, full_address: row.nid_full_address,
    },
  } });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed." }, 405);
  try {
    const user = await authenticate(req);
    if (!user) return reply({ error: "Authentication required." }, 401);
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ error: "Invalid request body." }, 400);
    const action = body.action;
    switch (action) {
      case "profile.get": return await profileGet(user.id);
      case "profile.email.update": return await profileEmailUpdate(user.id, body);
      case "card.get": return await cardGet(user.id);
      case "card.create": return await cardCreate(user.id, body);
      case "card.reveal": return await cardReveal(user, body);
      case "nid.submit": return await nidSubmit(user.id, body);
      case "verification.get": return await verificationGet(user.id);
      default: return reply({ error: "Unsupported account security action." }, 400);
    }
  } catch (error) {
    console.error("Account security request failed:", error instanceof Error ? error.message : "unknown error");
    return reply({ error: error instanceof Error ? error.message : "Unexpected server error." }, 500);
  }
});
