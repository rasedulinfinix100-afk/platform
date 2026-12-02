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
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const publicAuth = createClient(supabaseUrl, anonKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function normalizeMobile(value: unknown): string | null {
  if (typeof value !== "string" || !/^(?:\+?880)?0?1[3-9][0-9]{8}$|^\+8801[3-9][0-9]{8}$/.test(value)) {
    return null;
  }
  const digits = value.replace(/^\+/, "");
  if (digits.startsWith("01")) return "+88" + digits;
  if (digits.startsWith("8801")) return "+" + digits;
  if (digits.startsWith("88001")) return "+88" + digits.slice(3);
  return null;
}

function validateName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 80) return null;
  if (!/^[A-Za-z][A-Za-z .'-]*$/.test(name)) return null;
  return name;
}

const commonPasswords = new Set([
  "12345678", "00000000", "11111111", "22222222", "33333333",
  "44444444", "55555555", "66666666", "77777777", "88888888",
  "99999999", "password", "password1", "qwerty123", "admin123",
  "letmein123", "abc12345", "welcome1", "iloveyou", "87654321",
]);

function validatePassword(value: unknown): string | null {
  if (typeof value !== "string") return "Password is required.";
  if (value.length < 8 || value.length > 72) return "Password must be 8–72 characters.";
  if (!/^[\x20-\x7E]+$/.test(value)) return "Use English letters, numbers, and symbols only.";
  if ((value.match(/[A-Za-z]/g) ?? []).length < 2) return "Password must contain at least 2 English letters.";
  const normalized = value.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (commonPasswords.has(normalized)) return "Choose a less common password.";
  if (/^(.)\1{7,}$/.test(normalized)) return "Choose a less predictable password.";
  if (/^(?:0123456789|1234567890|9876543210|87654321)$/.test(normalized)) {
    return "Choose a less predictable password.";
  }
  return null;
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function clientIp(req: Request): string | null {
  // Only trust Cloudflare's edge-provided address; do not trust client-supplied forwarding headers.
  const value = req.headers.get("cf-connecting-ip")?.trim() ?? "";
  if (!value || value.length > 45) return null;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) || /^[0-9a-fA-F:]+$/.test(value)) return value;
  return null;
}

function browserName(userAgent: string): string | null {
  if (!userAgent) return null;
  if (/Edg\//i.test(userAgent)) return "Microsoft Edge";
  if (/OPR\//i.test(userAgent)) return "Opera";
  if (/Firefox\//i.test(userAgent)) return "Firefox";
  if (/Chrome\//i.test(userAgent) && !/Chromium\//i.test(userAgent)) return "Chrome";
  if (/Safari\//i.test(userAgent) && !/Chrome\//i.test(userAgent)) return "Safari";
  return "Other";
}

function deviceModel(userAgent: string): string | null {
  if (/iPhone/i.test(userAgent)) return "iPhone";
  if (/iPad/i.test(userAgent)) return "iPad";
  const android = userAgent.match(/Android[^;)]*;\s*([^;)]+?)(?:\s+Build|[;)])/i);
  if (android?.[1]) return android[1].trim().slice(0, 120) || "Android device";
  if (/Android/i.test(userAgent)) return "Android device";
  if (/Windows|Macintosh|Mac OS X|Linux/i.test(userAgent)) return "Desktop";
  return null;
}

async function saveLoginMetadata(userId: string, req: Request) {
  const userAgent = (req.headers.get("user-agent") ?? "").slice(0, 1000);
  const { error } = await admin.from("profiles").update({
    last_login_at: new Date().toISOString(),
    last_login_ip: clientIp(req),
    last_login_browser: browserName(userAgent),
    last_login_device_model: deviceModel(userAgent),
  }).eq("id", userId);
  if (error) console.error("Could not save login metadata:", error.message);
}

async function allowRateLimit(key: string, maxRequests: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await admin.rpc("consume_auth_rate_limit", {
    p_rate_key: await sha256(key),
    p_max_requests: maxRequests,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    console.error("Auth rate limit check failed:", error.message);
    return false;
  }
  return data === true;
}

async function verifyTurnstile(token: unknown, req: Request): Promise<boolean> {
  const secret = Deno.env.get("CLOUDFLARE_TURNSTILE_SECRET_KEY");
  if (!secret || typeof token !== "string" || token.length < 1 || token.length > 2048) {
    console.error("Turnstile is not configured or token is missing.");
    return false;
  }

  try {
    const form = new FormData();
    form.append("secret", secret);
    form.append("response", token);
    const remoteIp = req.headers.get("cf-connecting-ip");
    if (remoteIp) form.append("remoteip", remoteIp);

    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return false;

    const result = await response.json();
    if (result.success !== true) return false;

    const expectedHostname = Deno.env.get("TURNSTILE_EXPECTED_HOSTNAME");
    if (expectedHostname && result.hostname !== expectedHostname) return false;
    if (result.action !== "register") return false;

    return true;
  } catch (error) {
    console.error("Turnstile verification unavailable:", error);
    return false;
  }
}

async function authEmailForMobile(phone: string): Promise<string> {
  // Stable, non-deliverable internal identity. The user's real mobile stays in profiles.
  return `mobile-${await sha256(phone)}@accounts.lotto.invalid`;
}

async function handleRegister(body: Record<string, unknown>, req: Request) {
  const fullName = validateName(body.fullName);
  const phone = normalizeMobile(body.mobile);
  const passwordError = validatePassword(body.password);
  if (!fullName) return json({ error: "Full name must use English letters only." }, 400);
  if (!phone) return json({ error: "Enter a valid Bangladesh mobile number using English digits." }, 400);
  if (passwordError) return json({ error: passwordError }, 400);
  if (typeof body.confirmPassword !== "string" || body.password !== body.confirmPassword) {
    return json({ error: "Password and confirm password do not match." }, 400);
  }

  // Require a fresh, single-use Turnstile token before any account creation.
  if (!await verifyTurnstile(body.turnstileToken, req)) {
    return json({ error: "Security check failed. Please complete the verification and try again." }, 403);
  }

  const ip = clientIp(req);
  if (!await allowRateLimit("register:ip:" + ip, 5, 3600)) {
    return json({ error: "Too many registration attempts. Please try again later." }, 429);
  }

  const authEmail = await authEmailForMobile(phone);
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: authEmail,
    password: body.password as string,
    email_confirm: true,
    user_metadata: { full_name: fullName, mobile: phone },
  });

  if (createError || !created.user) {
    console.warn("Registration failed:", createError?.message ?? "No user returned");
    return json({ error: "Registration could not be completed. Check the mobile number or try again." }, 400);
  }

  const userId = created.user.id;
  const { error: profileError } = await admin.from("profiles").insert({
    id: userId,
    auth_user_id: userId,
    full_name: fullName,
    mobile: phone,
  });

  if (profileError) {
    console.error("Profile creation failed:", profileError.message);
    await admin.auth.admin.deleteUser(userId);
    return json({ error: "Account setup failed. Please try again." }, 500);
  }

  const { data: sessionData, error: signInError } = await publicAuth.auth.signInWithPassword({
    email: authEmail,
    password: body.password as string,
  });

  if (signInError || !sessionData.session) {
    console.error("Post-registration sign-in failed:", signInError?.message ?? "No session returned");
    await admin.auth.admin.deleteUser(userId);
    return json({ error: "Account could not start a session. Please contact support." }, 503);
  }

  await saveLoginMetadata(userId, req);

  return json({
    message: "Account created successfully.",
    user: { id: userId, fullName, mobile: phone },
    session: sessionData.session,
  }, 201);
}

async function handleLogin(body: Record<string, unknown>, req: Request) {
  // Keep the previous "mobile" request field working for older clients.
  const identifier = typeof body.identifier === "string"
    ? body.identifier.trim()
    : typeof body.mobile === "string" ? body.mobile.trim() : "";
  const phoneInput = normalizeMobile(identifier);
  const customerIdInput = /^[1-9][0-9]{7}$/.test(identifier) ? identifier : null;
  const passwordError = validatePassword(body.password);
  if ((!phoneInput && !customerIdInput) || passwordError) {
    return json({ error: "Invalid mobile number/Customer ID or password." }, 400);
  }

  const ip = clientIp(req);
  const [ipAllowed, identifierAllowed] = await Promise.all([
    allowRateLimit("login:ip:" + ip, 20, 900),
    allowRateLimit("login:identifier:" + identifier, 8, 900),
  ]);
  if (!ipAllowed || !identifierAllowed) {
    return json({ error: "Too many login attempts. Please try again later." }, 429);
  }

  let phone = phoneInput;
  if (!phone && customerIdInput) {
    const { data: matchedProfile, error: lookupError } = await admin.from("profiles")
      .select("mobile")
      .eq("customer_id", customerIdInput)
      .maybeSingle();

    if (lookupError) {
      console.error("Customer ID login lookup failed:", lookupError.message);
      return json({ error: "Login is temporarily unavailable. Please try again." }, 503);
    }
    phone = matchedProfile?.mobile ?? null;
  }

  if (!phone) {
    return json({ error: "Invalid mobile number/Customer ID or password." }, 401);
  }

  // Preserve the existing per-phone protection for both login methods.
  if (!await allowRateLimit("login:phone:" + phone, 8, 900)) {
    return json({ error: "Too many login attempts. Please try again later." }, 429);
  }

  const authEmail = await authEmailForMobile(phone);
  const { data, error } = await publicAuth.auth.signInWithPassword({
    email: authEmail,
    password: body.password as string,
  });
  if (error || !data.session || !data.user) {
    return json({ error: "Invalid mobile number/Customer ID or password." }, 401);
  }

  await saveLoginMetadata(data.user.id, req);

  const { data: profile } = await admin.from("profiles")
    .select("full_name, mobile")
    .eq("id", data.user.id)
    .maybeSingle();

  return json({
    message: "Login successful.",
    user: { id: data.user.id, fullName: profile?.full_name ?? "", mobile: profile?.mobile ?? phone },
    session: data.session,
  });
}

async function handleMe(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Authentication required." }, 401);
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return json({ error: "Invalid or expired session." }, 401);

  const { data: profile, error: profileError } = await admin.from("profiles")
    .select("full_name, mobile")
    .eq("id", data.user.id)
    .maybeSingle();
  if (profileError) return json({ error: "Unable to load profile." }, 500);

  return json({
    user: { id: data.user.id, fullName: profile?.full_name ?? "", mobile: profile?.mobile ?? "" },
  });
}

async function handleLogout(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Authentication required." }, 401);
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return json({ error: "Invalid or expired session." }, 401);

  const { error: revokeError } = await admin.auth.admin.signOut(token);
  if (revokeError) {
    console.error("Logout token revocation failed:", revokeError.message);
    return json({ error: "Could not end the session. Please try again." }, 500);
  }
  return json({ message: "Logged out successfully." });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);

  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Invalid request body." }, 400);
    }
    const action = (body as Record<string, unknown>).action;
    switch (action) {
      case "register": return await handleRegister(body, req);
      case "login": return await handleLogin(body, req);
      case "me": return await handleMe(req);
      case "logout": return await handleLogout(req);
      default: return json({ error: "Unsupported authentication action." }, 400);
    }
  } catch (error) {
    console.error("Unhandled auth function error:", error);
    return json({ error: "Unexpected server error." }, 500);
  }
});
