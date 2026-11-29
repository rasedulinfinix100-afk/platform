import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const fail = (message: string, status = 400) => json({ ok: false, error: message }, status);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("method_not_allowed", 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return fail("financial_service_not_configured", 500);

  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token) return fail("unauthorized", 401);

  const db = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: authData, error: authError } = await db.auth.getUser(token);
  if (authError || !authData.user) return fail("unauthorized", 401);
  const user = authData.user;
  const isAdmin = user.app_metadata?.role === "admin";

  let body: Record<string, unknown>;
  try {
    body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return fail("invalid_request");
  } catch { return fail("invalid_json"); }

  const action = String(body.action ?? "");
  const text = (key: string, max = 200) => {
    const value = body[key];
    if (typeof value !== "string" || value.trim().length === 0 || value.length > max) throw new Error("invalid_" + key);
    return value.trim();
  };
  const integer = (key: string) => {
    const value = body[key];
    if (typeof value !== "string" && typeof value !== "number") throw new Error("invalid_" + key);
    if (!/^\d+$/.test(String(value))) throw new Error("invalid_" + key);
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new Error("invalid_" + key);
    return parsed;
  };
  const adminOnly = () => { if (!isAdmin) throw new Error("forbidden"); };
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(name, args);
    if (error) throw new Error(error.message);
    return data;
  };

  try {
    if (action === "profile.me") {
      const { data, error } = await db.from("profiles")
        .select("full_name,customer_id,mobile")
        .eq("id", user.id)
        .maybeSingle();
      if (error) throw error;
      if (!data || !data.full_name || !data.customer_id) throw new Error("profile_incomplete");
      return json({ ok: true, profile: { full_name: data.full_name, customer_id: data.customer_id, mobile: data.mobile } });
    }
    if (action === "payment-methods.list") {
      const currency = typeof body.currency === "string" ? body.currency : null;
      let query = db.from("financial_payment_methods").select("id,currency,method_name,channel,network,receiving_destination,logo_url,qr_image_url,fee_atomic,min_amount_atomic,withdrawal_min_amount_atomic,max_amount_atomic").eq("enabled", true);
      if (currency) query = query.eq("currency", currency);
      const { data, error } = await query.order("currency").order("method_name");
      if (error) throw error;
      return json({ ok: true, methods: data });
    }
    if (action === "admin.payment-methods.list") {
      adminOnly();
      const { data, error } = await db.from("financial_payment_methods").select("*").order("currency").order("method_name");
      if (error) throw error;
      return json({ ok: true, methods: data });
    }
    if (action === "admin.payment-methods.upsert") {
      adminOnly();
      const currency = text("currency", 8);
      if (!["BDT", "USDT"].includes(currency)) throw new Error("invalid_currency");
      const id = text("id", 40);
      const methodName = text("method_name", 40);
      const channel = body.channel == null ? null : text("channel", 40);
      const network = body.network == null ? null : text("network", 20);
      const destination = text("receiving_destination", 200);
      const imageUrl = (key: string) => {
        const value = body[key];
        if (value == null || value === "") return null;
        if (typeof value !== "string" || value.length > 2048) throw new Error("invalid_" + key);
        let parsed: URL;
        try { parsed = new URL(value.trim()); } catch { throw new Error("invalid_" + key); }
        if (parsed.protocol !== "https:") throw new Error("invalid_" + key);
        return parsed.toString();
      };
      const logoUrl = imageUrl("logo_url");
      const qrImageUrl = currency === "USDT" ? imageUrl("qr_image_url") : null;
      const fee = body.fee_atomic == null ? 0 : Number(body.fee_atomic);
      const min = Number(body.min_amount_atomic);
      const max = Number(body.max_amount_atomic);
      if (![fee,min,max].every(Number.isSafeInteger) || fee < 0 || min <= 0 || max < min) throw new Error("invalid_amount_configuration");
      if (currency === "USDT" && network !== "BEP20") throw new Error("only_bep20_supported");
      if (currency === "BDT" && (!channel || network)) throw new Error("invalid_local_method_configuration");
      const enabled = body.enabled === true;
      const { data: existingMethod, error: existingMethodError } = await db.from("financial_payment_methods")
        .select("withdrawal_min_amount_atomic,withdrawal_max_amount_atomic,withdrawal_fee_atomic,withdrawal_enabled").eq("id", id).maybeSingle();
      if (existingMethodError) throw existingMethodError;
      const withdrawalMin = Number(body.withdrawal_min_amount_atomic ?? existingMethod?.withdrawal_min_amount_atomic ?? min);
      const withdrawalMax = Number(body.withdrawal_max_amount_atomic ?? existingMethod?.withdrawal_max_amount_atomic ?? max);
      const withdrawalFee = Number(body.withdrawal_fee_atomic ?? existingMethod?.withdrawal_fee_atomic ?? fee);
      const withdrawalEnabled = typeof body.withdrawal_enabled === "boolean" ? body.withdrawal_enabled : (existingMethod?.withdrawal_enabled ?? enabled);
      if (![withdrawalMin,withdrawalMax,withdrawalFee].every(Number.isSafeInteger)
        || withdrawalMin <= 0 || withdrawalMax < withdrawalMin || withdrawalFee < 0 || withdrawalFee >= withdrawalMin) {
        throw new Error("invalid_withdrawal_configuration");
      }
      const { data, error } = await db.from("financial_payment_methods").upsert({
        id, currency, method_name: methodName, channel, network,
        receiving_destination: destination, logo_url: logoUrl, qr_image_url: qrImageUrl, fee_atomic: fee,
        min_amount_atomic: min, withdrawal_min_amount_atomic: withdrawalMin, withdrawal_max_amount_atomic: withdrawalMax, withdrawal_fee_atomic: withdrawalFee, withdrawal_enabled: withdrawalEnabled, max_amount_atomic: max, enabled, updated_at: new Date().toISOString()
      }, { onConflict: "id" }).select("*").single();
      if (error) throw error;
      const audit = await db.from("admin_audit_log").insert({
        actor_user_id: user.id, action: "financial.payment_method.upsert",
        entity_type: "financial_payment_method", entity_id: id,
        details: { currency, method_name: methodName, enabled }
      });
      if (audit.error) throw audit.error;
      return json({ ok: true, method: data });
    }
    if (action === "withdrawal-methods.list") {
      const currency = typeof body.currency === "string" ? body.currency : null;
      let query = db.from("financial_payment_methods")
        .select("id,currency,method_name,channel,network,logo_url,withdrawal_min_amount_atomic,withdrawal_max_amount_atomic,withdrawal_fee_atomic")
        .eq("enabled", true).eq("withdrawal_enabled", true);
      if (currency) query = query.eq("currency", currency);
      const { data, error } = await query.order("currency").order("method_name");
      if (error) throw error;
      const methods = (data ?? []).map((method) => ({
        ...method,
        min_amount_atomic: method.withdrawal_min_amount_atomic,
        max_amount_atomic: method.withdrawal_max_amount_atomic,
        fee_atomic: method.withdrawal_fee_atomic,
        enabled: true
      }));
      return json({ ok: true, methods });
    }
    if (action === "admin.withdrawal.methods.list") {
      adminOnly();
      const { data, error } = await db.from("financial_payment_methods")
        .select("id,currency,method_name,channel,network,logo_url,withdrawal_fee_atomic,withdrawal_min_amount_atomic,withdrawal_max_amount_atomic,withdrawal_enabled")
        .order("currency").order("method_name");
      if (error) throw error;
      return json({ ok: true, methods: data });
    }
    if (action === "admin.withdrawal.methods.update") {
      adminOnly();
      const id = text("id", 40);
      const minimum = integer("withdrawal_min_amount_atomic");
      const maximum = integer("withdrawal_max_amount_atomic");
      const feeValue = body.withdrawal_fee_atomic;
      if ((typeof feeValue !== "number" && typeof feeValue !== "string") || !/^\\d+$/.test(String(feeValue))) throw new Error("invalid_withdrawal_fee");
      const fee = Number(feeValue);
      if (!Number.isSafeInteger(fee) || fee < 0 || fee >= minimum) throw new Error("invalid_withdrawal_fee");
      if (maximum < minimum) throw new Error("invalid_withdrawal_maximum");
      if (typeof body.withdrawal_enabled !== "boolean") throw new Error("invalid_withdrawal_enabled");
      const { data: current, error: currentError } = await db.from("financial_payment_methods")
        .select("currency,method_name,logo_url")
        .eq("id", id).maybeSingle();
      if (currentError) throw currentError;
      if (!current) throw new Error("payment_method_not_found");
      let logoUrl = current.logo_url as string | null;
      if (Object.prototype.hasOwnProperty.call(body, "logo_url")) {
        const value = body.logo_url;
        if (value == null || value === "") logoUrl = null;
        else {
          if (typeof value !== "string" || value.length > 2048) throw new Error("invalid_logo_url");
          let parsed: URL;
          try { parsed = new URL(value.trim()); } catch { throw new Error("invalid_logo_url"); }
          if (parsed.protocol !== "https:") throw new Error("invalid_logo_url");
          logoUrl = parsed.toString();
        }
      }
      const { data, error } = await db.from("financial_payment_methods")
        .update({ withdrawal_min_amount_atomic: minimum, withdrawal_max_amount_atomic: maximum, withdrawal_fee_atomic: fee, withdrawal_enabled: body.withdrawal_enabled, logo_url: logoUrl, updated_at: new Date().toISOString() })
        .eq("id", id).select("id,currency,method_name,logo_url,withdrawal_min_amount_atomic,withdrawal_max_amount_atomic,withdrawal_fee_atomic,withdrawal_enabled").single();
      if (error) throw error;
      const audit = await db.from("admin_audit_log").insert({
        actor_user_id: user.id, action: "financial.withdrawal_method.update",
        entity_type: "financial_payment_method", entity_id: id,
        details: { currency: current.currency, method_name: current.method_name, withdrawal_min_amount_atomic: minimum, withdrawal_max_amount_atomic: maximum, withdrawal_fee_atomic: fee, withdrawal_enabled: body.withdrawal_enabled, logo_url: logoUrl }
      });
      if (audit.error) throw audit.error;
      return json({ ok: true, method: data });
    }
    if (action === "wallet.get") {
      const data = await rpc("financial_get_wallet", { p_user_id: user.id });
      return json({ ok: true, wallet: data });
    }
    if (action === "deposit.create") {
      const currency = text("currency", 8);
      if (!["BDT", "USDT"].includes(currency)) throw new Error("invalid_currency");
      const data = await rpc("financial_create_deposit", {
        p_user_id: user.id, p_currency: currency, p_amount_atomic: integer("amount_atomic"),
        p_payment_method: text("payment_method", 40),
        p_payment_channel: body.payment_channel == null ? null : text("payment_channel", 40),
        p_network: body.network == null ? null : text("network", 20),
        p_sender_number: body.sender_number == null ? null : text("sender_number", 30),
        p_sender_wallet_address: body.sender_wallet_address == null ? null : text("sender_wallet_address", 200),
        p_transaction_reference: text("transaction_reference", 160),
      });
      return json({ ok: true, deposit: data }, 201);
    }
    if (action === "withdrawal.create") {
      const currency = text("currency", 8);
      if (!["BDT", "USDT"].includes(currency)) throw new Error("invalid_currency");
      const data = await rpc("financial_create_withdrawal", {
        p_user_id: user.id, p_currency: currency, p_amount_atomic: integer("amount_atomic"),
        p_payment_method: text("payment_method", 40),
        p_payment_channel: body.payment_channel == null ? null : text("payment_channel", 40),
        p_network: body.network == null ? null : text("network", 20),
        p_destination_account: text("destination_account", 200),
      });
      return json({ ok: true, withdrawal: data }, 201);
    }
    if (action === "deposit.mine" || action === "withdrawal.mine" || action === "ledger.mine") {
      const table = action === "deposit.mine" ? "deposit_requests" : action === "withdrawal.mine" ? "withdrawal_requests" : "wallet_ledger";
      const { data, error } = await db.from(table).select("*").eq("user_id", user.id).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return json({ ok: true, records: data });
    }
    if (action === "admin.deposit.list" || action === "admin.withdrawal.list") {
      adminOnly();
      const table = action === "admin.deposit.list" ? "deposit_requests" : "withdrawal_requests";
      const status = typeof body.status === "string" ? body.status : null;
      let query = db.from(table).select("*").order("created_at", { ascending: false }).limit(100);
      if (status) query = query.eq("status", status);
      const { data, error } = await query;
      if (error) throw error;
      return json({ ok: true, records: data });
    }
    if (action === "admin.deposit.review") {
      adminOnly();
      const data = await rpc("financial_review_deposit", {
        p_deposit_id: text("request_id", 50), p_actor_id: user.id,
        p_decision: text("decision", 20), p_reason: typeof body.reason === "string" ? body.reason.slice(0, 1000) : null,
      });
      return json({ ok: true, result: data });
    }
    if (action === "admin.withdrawal.review") {
      adminOnly();
      const data = await rpc("financial_review_withdrawal", {
        p_withdrawal_id: text("request_id", 50), p_actor_id: user.id,
        p_decision: text("decision", 20), p_reason: typeof body.reason === "string" ? body.reason.slice(0, 1000) : null,
      });
      return json({ ok: true, result: data });
    }
    return fail("unknown_action", 404);
  } catch (error) {
    const message = error instanceof Error ? error.message : "request_failed";
    const known = ["unauthorized", "forbidden"].includes(message) ? 403 :
      /invalid_|required|out_of_range|unavailable|duplicate_|insufficient_|not_pending|not_found|transition|destination|details/.test(message) ? 400 : 500;
    console.error("financial-api", action, message);
    return fail(message, known);
  }
});
