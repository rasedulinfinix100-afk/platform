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
