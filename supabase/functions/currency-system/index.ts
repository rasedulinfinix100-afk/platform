import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: cors });
const fail = (error: string, status = 400) => json({ ok: false, error }, status);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("method_not_allowed", 405);

  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) return fail("currency_service_not_configured", 500);

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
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
  const adminOnly = () => { if (!isAdmin) throw new Error("forbidden"); };
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(name, args);
    if (error) throw new Error(error.message);
    return data;
  };
  const activeRate = async () => {
    const { data, error } = await db.from("currency_rate_settings")
      .select("active_rate_id,currency_rate_history(id,rate_bdt_per_usdt,created_at)")
      .eq("singleton", true).maybeSingle();
    if (error) throw error;
    const history = Array.isArray(data?.currency_rate_history) ? data.currency_rate_history[0] : data?.currency_rate_history;
    return history ? { id: history.id, rate_bdt_per_usdt: history.rate_bdt_per_usdt, updated_at: history.created_at } : null;
  };

  const ticketCountForDraw = async (drawId: string) => {
    const { count, error } = await db.from("ticket_purchases")
      .select("id", { count: "exact", head: true }).eq("draw_id", drawId);
    if (error) throw error;
    return count ?? 0;
  };

  try {
    if (action === "currency.rate.get") {
      return json({ ok: true, rate: await activeRate(), display_precision: { BDT: 2, USDT: 6 } });
    }
    if (action === "currency.rate.history") {
      adminOnly();
      const { data, error } = await db.from("currency_rate_history")
        .select("id,rate_bdt_per_usdt,change_note,created_at,changed_by")
        .order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      return json({ ok: true, history: data ?? [] });
    }
    if (action === "currency.rate.set") { throw new Error("usdt_retired"); }
    if (action === "ticket.tiers.list") {
      const drawId = typeof body.draw_id === "string" ? body.draw_id : "";
      if (!/^[0-9a-f-]{36}$/i.test(drawId)) throw new Error("draw_required");
      const [{ data: configs, error: configError }, { data: enabledTiers, error: tierError }] = await Promise.all([
        db.from("ticket_draw_prizes").select("ticket_price_bdt_atomic,prize_pool_bdt_atomic,first_prize_bdt_atomic,second_prize_bdt_atomic,third_prize_bdt_atomic").eq("draw_id", drawId).order("ticket_price_bdt_atomic"),
        db.from("ticket_price_tiers").select("price_bdt_atomic").eq("enabled", true),
      ]);
      if (configError) throw configError;
      if (tierError) throw tierError;
      const enabled = new Set((enabledTiers ?? []).map((x) => x.price_bdt_atomic));
      const tiers = (configs ?? []).filter((x) => enabled.has(x.ticket_price_bdt_atomic)).map((x) => ({
        price_bdt_atomic: x.ticket_price_bdt_atomic,
        prize_pool_bdt_atomic: x.prize_pool_bdt_atomic,
        first_prize_bdt_atomic: x.first_prize_bdt_atomic,
        second_prize_bdt_atomic: x.second_prize_bdt_atomic,
        third_prize_bdt_atomic: x.third_prize_bdt_atomic,
        enabled: true,
      }));
      return json({ ok: true, tiers, rate: await activeRate() });
    }
    if (action === "ticket.draws.list") {
      const { data, error } = await db.from("ticket_draws")
        .select("id,draw_name,draw_at,status,number_min,number_max,numbers_per_purchase,ticket_limit")
        .in("status", ["scheduled", "open"]).gt("draw_at", new Date().toISOString())
        .order("draw_at").limit(20);
      if (error) throw error;
      const draws = await Promise.all((data ?? []).map(async (draw) => {
        const tickets_sold = await ticketCountForDraw(draw.id);
        return { ...draw, tickets_sold, tickets_remaining: Math.max((draw.ticket_limit ?? 5000) - tickets_sold, 0) };
      }));
      return json({ ok: true, draws });
    }
    if (action === "admin.ticket.draw.create") {
      adminOnly();
      const name = typeof body.draw_name === "string" ? body.draw_name.trim() : "";
      const drawAt = typeof body.draw_at === "string" ? new Date(body.draw_at) : new Date(NaN);
      if (name.length < 3 || name.length > 100) throw new Error("invalid_draw_name");
      if (!Number.isFinite(drawAt.getTime())) throw new Error("invalid_draw_time");
      if (drawAt.getTime() <= Date.now()) throw new Error("draw_time_must_be_future");
      const prizes = Array.isArray(body.prizes) ? body.prizes : [];
      const data = await rpc("currency_admin_create_draw_v3", {
        p_actor_user_id: user.id, p_draw_name: name, p_draw_at: drawAt.toISOString(), p_prizes: prizes,
      });
      return json({ ok: true, draw: data }, 201);
    }
    if (action === "admin.ticket.draw.limit.set") {
      adminOnly();
      const drawId = typeof body.draw_id === "string" ? body.draw_id : "";
      const limit = Number(body.ticket_limit);
      if (!/^[0-9a-f-]{36}$/i.test(drawId) || !Number.isInteger(limit) || limit < 1 || limit > 1000000) {
        throw new Error("invalid_ticket_limit_request");
      }
      const result = await rpc("currency_admin_set_draw_ticket_limit_v1", {
        p_actor_user_id: user.id, p_draw_id: drawId, p_ticket_limit: limit,
      });
      return json({ ok: true, capacity: result });
    }
    if (action === "admin.ticket.draw.limit.history") {
      adminOnly();
      const drawId = typeof body.draw_id === "string" ? body.draw_id : "";
      if (!/^[0-9a-f-]{36}$/i.test(drawId)) throw new Error("invalid_draw_id");
      const { data, error } = await db.from("ticket_draw_limit_history")
        .select("id,old_limit,new_limit,changed_at,changed_by")
        .eq("draw_id", drawId).order("changed_at", { ascending: false }).limit(50);
      if (error) throw error;
      const actorIds = [...new Set((data ?? []).map(row => row.changed_by).filter(Boolean))];
      const { data: profiles, error: profileError } = actorIds.length
        ? await db.from("profiles").select("auth_user_id,full_name").in("auth_user_id", actorIds)
        : { data: [], error: null };
      if (profileError) throw profileError;
      const names = new Map((profiles ?? []).map(profile => [profile.auth_user_id, profile.full_name]));
      return json({ ok: true, history: (data ?? []).map(row => ({
        ...row, changed_by_name: row.changed_by ? names.get(row.changed_by) ?? "Admin" : "Unknown",
      })) });
    }
    if (action === "admin.ticket.draw.status") {
      adminOnly();
      const drawId = typeof body.draw_id === "string" ? body.draw_id : "";
      const status = body.status;
      if (!/^[0-9a-f-]{36}$/i.test(drawId) || !["open", "hold", "closed", "cancelled"].includes(String(status))) {
        throw new Error("invalid_draw_status");
      }
      const data = await rpc("currency_admin_set_draw_status_v2", {
        p_actor_user_id: user.id, p_draw_id: drawId, p_status: String(status),
      });
      return json({ ok: true, draw: data });
    }
    if (action === "admin.ticket.tiers.list") {
      adminOnly();
      const { data, error } = await db.from("ticket_price_tiers")
        .select("price_bdt_atomic,prize_pool_bdt_atomic,enabled").eq("enabled", true).order("price_bdt_atomic");
      if (error) throw error;
      return json({ ok: true, tiers: data ?? [] });
    }
    if (action === "admin.ticket.draws.manage.list") {
      adminOnly();
      const { data, error } = await db.from("ticket_draws")
        .select("id,draw_name,draw_at,status,number_min,number_max,numbers_per_purchase,ticket_limit,ticket_draw_prizes(ticket_price_bdt_atomic,prize_pool_bdt_atomic,first_prize_bdt_atomic,second_prize_bdt_atomic,third_prize_bdt_atomic)")
        .order("draw_at", { ascending: false }).limit(100);
      if (error) throw error;
      const draws = await Promise.all((data ?? []).map(async (draw) => {
        const tickets_sold = await ticketCountForDraw(draw.id);
        return { ...draw, tickets_sold, tickets_remaining: Math.max((draw.ticket_limit ?? 5000) - tickets_sold, 0) };
      }));
      return json({ ok: true, draws });
    }
    if (action === "admin.ticket.draw.update") {
      adminOnly();
      const drawId = typeof body.draw_id === "string" ? body.draw_id : "";
      const name = typeof body.draw_name === "string" ? body.draw_name.trim() : "";
      const drawAt = typeof body.draw_at === "string" ? new Date(body.draw_at) : new Date(NaN);
      const prizes = Array.isArray(body.prizes) ? body.prizes : [];
      if (!/^[0-9a-f-]{36}$/i.test(drawId)) throw new Error("invalid_draw_id");
      if (name.length < 3 || name.length > 100) throw new Error("invalid_draw_name");
      if (!Number.isFinite(drawAt.getTime())) throw new Error("invalid_draw_time");
      if (drawAt.getTime() <= Date.now()) throw new Error("draw_time_must_be_future");
      const data = await rpc("currency_admin_update_draw_v4", {
        p_actor_user_id: user.id, p_draw_id: drawId, p_draw_name: name,
        p_draw_at: drawAt.toISOString(), p_prizes: prizes,
      });
      return json({ ok: true, draw: data });
    }
    if (action === "admin.ticket.draw.duplicate") {
      adminOnly();
      const drawId = typeof body.draw_id === "string" ? body.draw_id : "";
      if (!/^[0-9a-f-]{36}$/i.test(drawId)) throw new Error("invalid_draw_id");
      const data = await rpc("currency_admin_duplicate_draw_next_day", {
        p_actor_user_id: user.id, p_source_draw_id: drawId,
      });
      return json({ ok: true, draw: data }, 201);
    }
    if (action === "ticket.sold-numbers") {
      const drawId = typeof body.draw_id === "string" ? body.draw_id : "";
      if (!/^[0-9a-f-]{36}$/i.test(drawId)) throw new Error("invalid_draw_id");
      const { data, error } = await db.from("ticket_purchase_numbers")
        .select("number").eq("draw_id", drawId).order("number");
      if (error) throw error;
      return json({ ok: true, sold_numbers: (data ?? []).map(row => row.number) });
    }
    if (action === "ticket.purchase") {
      const drawId = typeof body.draw_id === "string" ? body.draw_id : "";
      const currency = body.currency;
      const price = Number(body.ticket_price_bdt_atomic);
      const numbers = body.numbers;
      const key = typeof body.idempotency_key === "string" ? body.idempotency_key : "";
      if (!/^[0-9a-f-]{36}$/i.test(drawId) || currency !== "BDT") throw new Error("currency_not_supported");
      if (!Number.isSafeInteger(price) || price <= 0) throw new Error("invalid_ticket_price");
      if (!Array.isArray(numbers) || numbers.length !== 11 || new Set(numbers).size !== 11 || !numbers.every(n => Number.isInteger(n) && n >= 1 && n <= 72)) {
        throw new Error("invalid_ticket_numbers");
      }
      if (key.length < 8 || key.length > 120) throw new Error("invalid_idempotency_key");
      const result = await rpc("ticket_purchase_create_v2", {
        p_user_id: user.id, p_draw_id: drawId, p_ticket_price_bdt_atomic: price,
        p_currency: currency, p_numbers: numbers, p_idempotency_key: key,
      });
      const purchaseId = typeof result?.purchase_id === "string" ? result.purchase_id : "";
      const { data: ticket, error: ticketError } = await db.from("ticket_issues")
        .select("id,ticket_code,ticket_numbers,draw_id,ticket_price_bdt_atomic")
        .eq("purchase_id", purchaseId).maybeSingle();
      if (ticketError) throw ticketError;
      return json({ ok: true, purchase: result, ticket }, 201);
    }
    if (action === "ticket.purchases.mine") {
      const { data, error } = await db.from("ticket_purchases")
        .select("id,reference_no,draw_id,ticket_price_bdt_atomic,prize_pool_bdt_atomic,charged_currency,charged_amount_atomic,rate_bdt_per_usdt_snapshot,created_at,ticket_purchase_numbers(number),ticket_draws(draw_name,draw_at)")
        .eq("user_id", user.id).order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      const purchaseIds = (data ?? []).map(x => x.id);
      const { data: ticketRows, error: ticketError } = purchaseIds.length
        ? await db.from("ticket_issues").select("id,purchase_id,ticket_code,ticket_numbers").in("purchase_id", purchaseIds)
        : { data: [], error: null };
      if (ticketError) throw ticketError;
      const byPurchase = new Map<string, unknown>();
      for (const ticket of ticketRows ?? []) byPurchase.set(ticket.purchase_id, {
        id: ticket.id, ticket_code: ticket.ticket_code, ticket_numbers: ticket.ticket_numbers,
      });
      return json({ ok: true, purchases: (data ?? []).map(p => ({ ...p, ticket: byPurchase.get(p.id) ?? null })) });
    }
    return fail("unknown_action", 404);
  } catch (error) {
    const message = error instanceof Error ? error.message : "request_failed";
    const status = message === "forbidden" ? 403 :
      /not_found/.test(message) ? 404 :
      /invalid_|unavailable|insufficient_|not_configured|number_unavailable|sold|draw_time_passed|ticket_draw_limit_reached|ticket_limit_below_sold_count/.test(message) ? 400 : 500;
    console.error("currency-system", action, message);
    return fail(message, status);
  }
});
