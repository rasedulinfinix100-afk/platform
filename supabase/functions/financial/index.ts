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
      const currency = typeof body.currency === "string" ? body.currency : "BDT";
      if (currency !== "BDT") throw new Error("currency_not_supported");
      let query = db.from("financial_payment_methods")
        .select("id,currency,method_name,channel,network,receiving_destination,logo_url,qr_image_url,fee_atomic,min_amount_atomic,withdrawal_min_amount_atomic,max_amount_atomic,enabled,deposit_control_mode,deposit_disabled_until")
        .eq("enabled", true).eq("deposit_supported", true).eq("currency", "BDT");
      if (currency) query = query.eq("currency", currency);
      const { data, error } = await query.order("method_name");
      if (error) throw error;
      const now = Date.now();
      const methods = (data ?? []).filter((m) =>
        m.deposit_control_mode !== "disabled" &&
        (m.deposit_control_mode !== "temporary_disabled" ||
          (m.deposit_disabled_until != null && Date.parse(m.deposit_disabled_until) <= now))
      );
      return json({ ok: true, methods });
    }
    if (action === "admin.method-controls.update") {
      adminOnly();
      const direction = body.direction;
      const operation = body.operation;
      if (direction !== "deposit" && direction !== "withdrawal") throw new Error("invalid_direction");
      const allowed = ["enable_all","disable_all","temporary_disable_all","enable_one","disable_one","temporary_disable_one","enable_only_one"];
      if (typeof operation !== "string" || !allowed.includes(operation)) throw new Error("invalid_operation");
      const methodId = body.method_id == null ? null : text("method_id", 40);
      const single = ["enable_one","disable_one","temporary_disable_one","enable_only_one"].includes(operation);
      if (single && !methodId) throw new Error("invalid_method_id");
      let until: string | null = null;
      if (operation === "temporary_disable_all" || operation === "temporary_disable_one") {
        if (typeof body.until !== "string" || !body.until.trim()) throw new Error("invalid_until");
        const timestamp = Date.parse(body.until);
        if (!Number.isFinite(timestamp) || timestamp <= Date.now() || timestamp > Date.now() + 365 * 24 * 60 * 60 * 1000) {
          throw new Error("invalid_temporary_disable_until");
        }
        until = new Date(timestamp).toISOString();
      } else if (body.until != null) {
        throw new Error("unexpected_until");
      }
      if (methodId && !methodId.startsWith("method-bdt-")) throw new Error("currency_not_supported");
      const supportedColumn = direction === "deposit" ? "deposit_supported" : "withdrawal_supported";
      let eligibleQuery = db.from("financial_payment_methods").select("id")
        .eq("currency", "BDT").eq(supportedColumn, true);
      if (single && methodId) eligibleQuery = eligibleQuery.eq("id", methodId);
      const { data: eligibleMethods, error: eligibleError } = await eligibleQuery;
      if (eligibleError) throw eligibleError;
      if (single && (!eligibleMethods || eligibleMethods.length !== 1)) throw new Error("payment_method_not_found");
      const mode = operation.startsWith("temporary_") ? "temporary_disabled" :
        (operation === "disable_all" || operation === "disable_one" ? "disabled" : "enabled");
      const active = mode === "enabled";
      const patch: Record<string, unknown> = direction === "deposit"
        ? { enabled: active, deposit_control_mode: mode, deposit_disabled_until: until, updated_at: new Date().toISOString() }
        : { withdrawal_enabled: active, withdrawal_control_mode: mode, withdrawal_disabled_until: until, updated_at: new Date().toISOString() };
      let affected = 0;
      if (operation === "enable_only_one") {
        const disabledPatch = direction === "deposit"
          ? { enabled: false, deposit_control_mode: "disabled", deposit_disabled_until: null, updated_at: new Date().toISOString() }
          : { withdrawal_enabled: false, withdrawal_control_mode: "disabled", withdrawal_disabled_until: null, updated_at: new Date().toISOString() };
        const { error: disableError, count: disabledCount } = await db.from("financial_payment_methods")
          .update(disabledPatch, { count: "exact" }).eq("currency", "BDT").eq(supportedColumn, true);
        if (disableError) throw disableError;
        const { error: enableError, count: enabledCount } = await db.from("financial_payment_methods")
          .update(direction === "deposit"
            ? { enabled: true, deposit_control_mode: "enabled", deposit_disabled_until: null, updated_at: new Date().toISOString() }
            : { withdrawal_enabled: true, withdrawal_control_mode: "enabled", withdrawal_disabled_until: null, updated_at: new Date().toISOString() })
          .eq("id", methodId!).eq("currency", "BDT").eq(supportedColumn, true);
        if (enableError) throw enableError;
        affected = (disabledCount ?? 0) + (enabledCount ?? 0);
      } else {
        let updateQuery = db.from("financial_payment_methods").update(patch, { count: "exact" })
          .eq("currency", "BDT").eq(supportedColumn, true);
        if (single && methodId) updateQuery = updateQuery.eq("id", methodId);
        const { error: updateError, count } = await updateQuery;
        if (updateError) throw updateError;
        affected = count ?? 0;
      }
      if (affected === 0) throw new Error("payment_method_not_found");
      const details = { direction, operation, method_id: methodId, temporary_until: until, affected_rows: affected };
      const { error: auditError } = await db.from("admin_audit_log").insert({
        actor_user_id: user.id, action: "financial.method.bulk_control",
        entity_type: "financial_payment_method", entity_id: methodId ?? "ALL", details
      });
      if (auditError) throw auditError;
      return json({ ok: true, result: details });
    }
    if (action === "admin.payment-methods.list") {
      adminOnly();
      const { data, error } = await db.from("financial_payment_methods").select("*").eq("currency", "BDT").order("method_name");
      if (error) throw error;
      return json({ ok: true, methods: data });
    }
    if (action === "admin.payment-methods.upsert") {
      adminOnly();
      const currency = text("currency", 8);
      if (currency !== "BDT") throw new Error("currency_not_supported");
      const id = text("id", 40);
      if (!id.startsWith("method-bdt-")) throw new Error("currency_not_supported");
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
      const fee = body.fee_atomic == null ? 0 : Number(body.fee_atomic);
      const min = Number(body.min_amount_atomic);
      const max = Number(body.max_amount_atomic);
      if (![fee,min,max].every(Number.isSafeInteger) || fee < 0 || min <= 0 || max < min) throw new Error("invalid_amount_configuration");
      if (currency === "USDT" && network !== "BEP20") throw new Error("only_bep20_supported");
      if (currency === "BDT" && (!channel || network)) throw new Error("invalid_local_method_configuration");
      const enabled = body.enabled === true;
      const { data: existingMethod, error: existingMethodError } = await db.from("financial_payment_methods")
        .select("logo_url,qr_image_url,withdrawal_min_amount_atomic,withdrawal_max_amount_atomic,withdrawal_fee_atomic,withdrawal_enabled,deposit_control_mode,deposit_disabled_until,withdrawal_control_mode,withdrawal_disabled_until,deposit_supported,withdrawal_supported").eq("id", id).maybeSingle();
      if (existingMethodError) throw existingMethodError;
      const logoUrl = Object.prototype.hasOwnProperty.call(body, "logo_url") ? imageUrl("logo_url") : (existingMethod?.logo_url ?? null);
      const qrImageUrl = currency === "USDT"
        ? (Object.prototype.hasOwnProperty.call(body, "qr_image_url") ? imageUrl("qr_image_url") : (existingMethod?.qr_image_url ?? null))
        : null;
      const withdrawalMin = Number(body.withdrawal_min_amount_atomic ?? existingMethod?.withdrawal_min_amount_atomic ?? min);
      const withdrawalMax = Number(body.withdrawal_max_amount_atomic ?? existingMethod?.withdrawal_max_amount_atomic ?? max);
      const withdrawalFee = Number(body.withdrawal_fee_atomic ?? existingMethod?.withdrawal_fee_atomic ?? fee);
      const requestedWithdrawalEnabled = typeof body.withdrawal_enabled === "boolean" ? body.withdrawal_enabled : (existingMethod?.withdrawal_enabled ?? enabled);
      const existingDepositMode = (existingMethod as Record<string, unknown> | null)?.deposit_control_mode;
      const existingWithdrawalMode = (existingMethod as Record<string, unknown> | null)?.withdrawal_control_mode;
      const depositMode = existingMethod
        ? (existingDepositMode === "disabled" || existingDepositMode === "temporary_disabled"
            ? existingDepositMode : (enabled ? "enabled" : "disabled"))
        : (enabled ? "enabled" : "disabled");
      const withdrawalMode = existingMethod
        ? (existingWithdrawalMode === "disabled" || existingWithdrawalMode === "temporary_disabled"
            ? existingWithdrawalMode : (requestedWithdrawalEnabled ? "enabled" : "disabled"))
        : (requestedWithdrawalEnabled ? "enabled" : "disabled");
      const withdrawalEnabled = withdrawalMode === "disabled" ? false : true;
      if (![withdrawalMin,withdrawalMax,withdrawalFee].every(Number.isSafeInteger)
        || withdrawalMin <= 0 || withdrawalMax < withdrawalMin || withdrawalFee < 0 || withdrawalFee >= withdrawalMin) {
        throw new Error("invalid_withdrawal_configuration");
      }
      const { data, error } = await db.from("financial_payment_methods").upsert({
        id, currency, method_name: methodName, channel, network,
        receiving_destination: destination, logo_url: logoUrl, qr_image_url: qrImageUrl, fee_atomic: fee,
        min_amount_atomic: min, withdrawal_min_amount_atomic: withdrawalMin, withdrawal_max_amount_atomic: withdrawalMax, withdrawal_fee_atomic: withdrawalFee, withdrawal_enabled: withdrawalEnabled, max_amount_atomic: max, enabled: depositMode === "disabled" ? false : true,
        deposit_control_mode: depositMode, deposit_disabled_until: existingMethod?.deposit_disabled_until ?? null,
        withdrawal_control_mode: withdrawalMode, withdrawal_disabled_until: existingMethod?.withdrawal_disabled_until ?? null,
        deposit_supported: existingMethod?.deposit_supported ?? true, withdrawal_supported: existingMethod?.withdrawal_supported ?? true,
        updated_at: new Date().toISOString()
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
      const currency = typeof body.currency === "string" ? body.currency : "BDT";
      if (currency !== "BDT") throw new Error("currency_not_supported");
      let query = db.from("financial_payment_methods")
        .select("id,currency,method_name,channel,network,logo_url,withdrawal_min_amount_atomic,withdrawal_max_amount_atomic,withdrawal_fee_atomic,withdrawal_enabled,withdrawal_control_mode,withdrawal_disabled_until,withdrawal_supported")
        .eq("withdrawal_enabled", true).eq("withdrawal_supported", true).eq("currency", "BDT");
      if (currency) query = query.eq("currency", currency);
      const { data, error } = await query.order("currency").order("method_name");
      if (error) throw error;
      const now = Date.now();
      const methods = (data ?? []).filter((m) =>
        m.withdrawal_control_mode !== "disabled" &&
        (m.withdrawal_control_mode !== "temporary_disabled" ||
          (m.withdrawal_disabled_until != null && Date.parse(m.withdrawal_disabled_until) <= now))
      ).map((method) => ({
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
        .select("id,currency,method_name,channel,network,logo_url,withdrawal_fee_atomic,withdrawal_min_amount_atomic,withdrawal_max_amount_atomic,withdrawal_enabled,withdrawal_control_mode,withdrawal_disabled_until,withdrawal_supported")
        .eq("currency", "BDT").order("method_name");
      if (error) throw error;
      return json({ ok: true, methods: data });
    }
    if (action === "admin.withdrawal.methods.update") {
      adminOnly();
      const id = text("id", 40);
      if (!id.startsWith("method-bdt-")) throw new Error("currency_not_supported");
      const minimum = integer("withdrawal_min_amount_atomic");
      const maximum = integer("withdrawal_max_amount_atomic");
      const feeValue = body.withdrawal_fee_atomic;
      if ((typeof feeValue !== "number" && typeof feeValue !== "string") || !/^\d+$/.test(String(feeValue))) throw new Error("invalid_withdrawal_fee");
      const fee = Number(feeValue);
      if (!Number.isSafeInteger(fee) || fee < 0 || fee >= minimum) throw new Error("invalid_withdrawal_fee");
      if (maximum < minimum) throw new Error("invalid_withdrawal_maximum");
      if (typeof body.withdrawal_enabled !== "boolean") throw new Error("invalid_withdrawal_enabled");
      let logoUrl: string | null = null;
      const value = body.logo_url;
      if (value != null && value !== "") {
        if (typeof value !== "string" || value.length > 2048) throw new Error("invalid_logo_url");
        let parsed: URL;
        try { parsed = new URL(value.trim()); } catch { throw new Error("invalid_logo_url"); }
        if (parsed.protocol !== "https:") throw new Error("invalid_logo_url");
        logoUrl = parsed.toString();
      }
      const method = await rpc("financial_admin_update_withdrawal_method", {
        p_method_id: id,
        p_actor_id: user.id,
        p_withdrawal_min_amount_atomic: minimum,
        p_withdrawal_max_amount_atomic: maximum,
        p_withdrawal_fee_atomic: fee,
        p_withdrawal_enabled: body.withdrawal_enabled,
        p_logo_url: logoUrl
      });
      return json({ ok: true, method });
    }
    if (action === "wallet.get") {
      const data = await rpc("financial_get_wallet", { p_user_id: user.id });
      return json({ ok: true, wallet: (data ?? []).filter((item: { currency?: string }) => item.currency === "BDT") });
    }
    if (action === "deposit.create") {
      const currency = text("currency", 8);
      if (currency !== "BDT") throw new Error("currency_not_supported");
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
      if (currency !== "BDT") throw new Error("currency_not_supported");
      const paymentMethod = text("payment_method", 40);
      if (paymentMethod === "method-bdt-bank-transfer") {
        if (currency !== "BDT") throw new Error("invalid_currency");
        const data = await rpc("financial_create_bank_withdrawal", {
          p_user_id: user.id,
          p_currency: currency,
          p_amount_atomic: integer("amount_atomic"),
          p_payment_method: paymentMethod,
          p_bank_name: text("bank_name", 100),
          p_account_holder_name: text("account_holder_name", 100),
          p_account_number: text("account_number", 34),
          p_branch_name: text("branch_name", 100),
          p_routing_number: text("routing_number", 9),
          p_account_type: text("account_type", 20),
          p_district: body.district == null || body.district === "" ? null : text("district", 80),
        });
        return json({ ok: true, withdrawal: data }, 201);
      }
      const data = await rpc("financial_create_withdrawal", {
        p_user_id: user.id, p_currency: currency, p_amount_atomic: integer("amount_atomic"),
        p_payment_method: paymentMethod,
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
      if (action === "admin.withdrawal.list") {
        const bankIds = (data ?? [])
          .filter((record) => record.payment_method === "method-bdt-bank-transfer")
          .map((record) => record.id);
        let bankByWithdrawal = new Map<string, Record<string, unknown>>();
        if (bankIds.length > 0) {
          const { data: bankRows, error: bankError } = await db.from("withdrawal_bank_details")
            .select("withdrawal_id,bank_name,account_holder_name,account_number,branch_name,routing_number,account_type,district")
            .in("withdrawal_id", bankIds);
          if (bankError) throw bankError;
          for (const row of bankRows ?? []) {
            bankByWithdrawal.set(row.withdrawal_id, {
              bank_name: row.bank_name,
              account_holder_name: row.account_holder_name,
              account_number: row.account_number,
              branch_name: row.branch_name,
              routing_number: row.routing_number,
              account_type: row.account_type,
              district: row.district,
            });
          }
        }
        const records = (data ?? []).map((record) => ({
          ...record,
          bank_details: bankByWithdrawal.get(record.id) ?? null,
        }));
        return json({ ok: true, records });
      }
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
