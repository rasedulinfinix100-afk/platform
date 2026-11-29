import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
if (!supabaseUrl || !serviceRoleKey) {
  console.error("Required Supabase server environment is unavailable.");
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function normalizeMobile(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!/^(?:\+?880)?0?1[3-9][0-9]{8}$|^\+8801[3-9][0-9]{8}$/.test(raw)) return null;
  const digits = raw.replace(/^\+/, "");
  if (digits.startsWith("01")) return "+88" + digits;
  if (digits.startsWith("8801")) return "+" + digits;
  if (digits.startsWith("88001")) return "+88" + digits.slice(3);
  return null;
}

function normalizeName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 80 || !/^[A-Za-z][A-Za-z .'-]*$/.test(name)) return null;
  return name.toLowerCase();
}

function normalizeEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

const commonPasswords = new Set([
  "12345678", "00000000", "11111111", "22222222", "33333333",
  "44444444", "55555555", "66666666", "77777777", "88888888",
  "99999999", "password", "password1", "qwerty123", "admin123",
  "letmein123", "abc12345", "welcome1", "iloveyou", "87654321",
]);

function validatePassword(value: unknown): string | null {
  if (typeof value !== "string") return "Enter a valid new password.";
  if (value.length < 8 || value.length > 72 || !/^[\x20-\x7E]+$/.test(value)) {
    return "Password must be 8–72 characters using English letters, numbers, and symbols.";
  }
  if ((value.match(/[A-Za-z]/g) ?? []).length < 2) return "Password must contain at least 2 English letters.";
  const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (commonPasswords.has(normalized) || /^(.)\1{7,}$/.test(normalized)) {
    return "Choose a stronger password.";
  }
  if (/^(?:0123456789|1234567890|9876543210|87654321)$/.test(normalized)) {
    return "Choose a stronger password.";
  }
  return null;
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}


function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replaceAll("+", "-").replaceAll("/", "_");
}

async function signStepToken(step: number, fullName: string, mobile: string): Promise<string> {
  const payload = toBase64Url(new TextEncoder().encode(JSON.stringify({
    step, fullName, mobile, exp: Date.now() + 10 * 60 * 1000,
  })));
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(serviceRoleKey),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(payload),
  ));
  return payload + "." + toBase64Url(signature);
}

async function verifyStepToken(token: unknown, expectedStep: number, fullName: string, mobile: string): Promise<boolean> {
  if (typeof token !== "string" || token.length > 2048) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  try {
    const decode = (value: string) => {
      const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
      const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
      return Uint8Array.from(binary, (char) => char.charCodeAt(0));
    };
    const key = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(serviceRoleKey),
      { name: "HMAC", hash: "SHA-256" }, false, ["verify"],
    );
    const validSignature = await crypto.subtle.verify(
      "HMAC", key, decode(parts[1]), new TextEncoder().encode(parts[0]),
    );
    if (!validSignature) return false;
    const payload = JSON.parse(new TextDecoder().decode(decode(parts[0])));
    return payload.step === expectedStep && payload.fullName === fullName &&
      payload.mobile === mobile && Number(payload.exp) > Date.now();
  } catch {
    return false;
  }
}

function clientIp(req: Request): string {
  const value = req.headers.get("cf-connecting-ip")?.trim() ?? "";
  if (value.length <= 45 && (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) || /^[0-9a-fA-F:]+$/.test(value))) {
    return value;
  }
  return "unknown";
}

async function allowRateLimit(key: string, maxRequests: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await admin.rpc("consume_auth_rate_limit", {
    p_rate_key: await sha256("forgot-password:" + key),
    p_max_requests: maxRequests,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("Forgot-password rate-limit check failed:", error.message);
    return false;
  }
  return data === true;
}

async function enforceRateLimits(req: Request, mobile: string): Promise<boolean> {
  const ip = clientIp(req);
  const results = await Promise.all([
    allowRateLimit("ip:" + ip, 20, 900),
    allowRateLimit("mobile:" + mobile, 5, 3600),
  ]);
  return results.every(Boolean);
}

async function findMatchingProfile(body: Record<string, unknown>) {
  const fullName = normalizeName(body.fullName);
  const mobile = normalizeMobile(body.mobile);
  const email = normalizeEmail(body.email);
  const customerId = typeof body.customerId === "string" ? body.customerId.trim() : "";

  if (!fullName || !mobile) return { profile: null, mobile: null, validInput: false };
  if (!email || !/^[1-9][0-9]{7}$/.test(customerId)) {
    return { profile: null, mobile, validInput: false };
  }

  const { data, error } = await admin.from("profiles")
    .select("id, full_name, mobile, email, customer_id")
    .eq("mobile", mobile)
    .maybeSingle();

  if (error) {
    console.error("Forgot-password profile lookup failed:", error.message);
    throw new Error("PROFILE_LOOKUP_FAILED");
  }

  if (!data) return { profile: null, mobile, validInput: true };

  const matches =
    (data.full_name ?? "").trim().replace(/\s+/g, " ").toLowerCase() === fullName &&
    data.mobile === mobile &&
    (data.email ?? "").trim().toLowerCase() === email &&
    data.customer_id === customerId;

  return { profile: matches ? data : null, mobile, validInput: true };
}

async function handleVerifyStepOne(body: Record<string, unknown>, req: Request) {
  const fullName = normalizeName(body.fullName);
  const mobile = normalizeMobile(body.mobile);
  if (!fullName || !mobile) return json({ valid: false, error: "Information could not be verified." }, 400);
  if (!await enforceRateLimits(req, mobile)) {
    return json({ valid: false, error: "Too many attempts. Please try again later." }, 429);
  }

  const { data, error } = await admin.from("profiles")
    .select("id, full_name")
    .eq("mobile", mobile)
    .maybeSingle();
  if (error) {
    console.error("Forgot-password step-one lookup failed:", error.message);
    return json({ error: "Password reset is temporarily unavailable." }, 503);
  }

  const valid = !!data &&
    (data.full_name ?? "").trim().replace(/\s+/g, " ").toLowerCase() === fullName;
  if (!valid) {
    return json({ valid: false, error: "Information could not be verified." }, 400);
  }

  const stepOneToken = await signStepToken(1, fullName, mobile);
  return json({
    valid: true,
    stepOneToken,
    message: "Information verified. Continue to the next step.",
  });
}

async function handleVerifyStepTwo(body: Record<string, unknown>, req: Request) {
  const mobile = normalizeMobile(body.mobile);
  if (!mobile) return json({ valid: false, error: "Information could not be verified." }, 400);
  if (!await enforceRateLimits(req, mobile)) {
    return json({ valid: false, error: "Too many attempts. Please try again later." }, 429);
  }
  const fullName = normalizeName(body.fullName);
  if (!fullName || !await verifyStepToken(body.stepOneToken, 1, fullName, mobile)) {
    return json({ valid: false, error: "Please complete the previous verification step again." }, 403);
  }
  try {
    const result = await findMatchingProfile(body);
    if (!result.profile) return json({ valid: false, error: "Information could not be verified." }, 400);
    const stepTwoToken = await signStepToken(2, fullName, mobile);
    return json({ valid: true, stepTwoToken, message: "Information verified. You may set a new password." });
  } catch {
    return json({ error: "Password reset is temporarily unavailable." }, 503);
  }
}

async function handleResetPassword(body: Record<string, unknown>, req: Request) {
  const passwordError = validatePassword(body.newPassword);
  if (passwordError) return json({ error: passwordError }, 400);
  if (typeof body.confirmPassword !== "string" || body.newPassword !== body.confirmPassword) {
    return json({ error: "New password and confirm password do not match." }, 400);
  }

  const mobile = normalizeMobile(body.mobile);
  if (!mobile) return json({ error: "Information could not be verified." }, 400);
  if (!await enforceRateLimits(req, mobile)) {
    return json({ error: "Too many attempts. Please try again later." }, 429);
  }

  const fullName = normalizeName(body.fullName);
  if (!fullName || !await verifyStepToken(body.stepTwoToken, 2, fullName, mobile)) {
    return json({ error: "Please complete the verification steps again." }, 403);
  }

  try {
    const result = await findMatchingProfile(body);
    if (!result.profile) return json({ error: "Information could not be verified." }, 400);

    const { error } = await admin.auth.admin.updateUserById(result.profile.id, {
      password: body.newPassword as string,
    });
    if (error) {
      console.error("Supabase password update failed:", error.message);
      return json({ error: "Password could not be updated. Please try again." }, 503);
    }

    return json({ message: "Password updated successfully. You can now log in." });
  } catch {
    return json({ error: "Password reset is temporarily unavailable." }, 503);
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (contentLength > 10000) return json({ error: "Request is too large." }, 413);

  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Invalid request body." }, 400);
    }

    switch ((body as Record<string, unknown>).action) {
      case "verify_step_one":
        return await handleVerifyStepOne(body, req);
      case "verify_step_two":
        return await handleVerifyStepTwo(body, req);
      case "reset_password":
        return await handleResetPassword(body, req);
      default:
        return json({ error: "Unsupported forgot-password action." }, 400);
    }
  } catch (error) {
    console.error("Unhandled forgot-password error:", error);
    return json({ error: "Password reset is temporarily unavailable." }, 503);
  }
});
