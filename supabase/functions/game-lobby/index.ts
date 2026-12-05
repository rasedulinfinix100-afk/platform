import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_PROJECT_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ORIGINS = new Set([
  "https://rasedulinfinix100-afk.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);
const db = createClient(SUPABASE_PROJECT_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const DEFAULT_BANNER = "/platform/images/ticket-banners.avif";

function headers(origin: string | null) {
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
  return new Response(JSON.stringify(data), { status, headers: headers(origin) });
}
function clean(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, max) : "";
}
function sortOrder(value: unknown) {
  const n = Number(value ?? 0);
  return Number.isInteger(n) ? Math.max(-100000, Math.min(100000, n)) : 0;
}
function validUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function validClickUrl(value: unknown): string | null {
  const raw = clean(value, 2048);
  if (!raw) return null;
  if (raw.startsWith("/") && !raw.startsWith("//") && !raw.includes("..") && !raw.includes("\\")) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol === "https:" && !url.username && !url.password) return raw;
  } catch { /* invalid URL */ }
  return null;
}
function validImageUrl(value: unknown): string | null {
  const raw = clean(value, 2048);
  if (raw.startsWith("/platform/") && !raw.includes("..") && !raw.includes("\\")) return raw;
  try {
    const url = new URL(raw);
    if (url.protocol === "https:" && !url.username && !url.password) return raw;
  } catch { /* invalid URL */ }
  return null;
}
async function actor(req: Request) {
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await db.auth.getUser(token);
  return !error && data.user?.app_metadata?.role === "admin" ? data.user : null;
}
async function audit(actorId: string, action: string, entityType: string, entityId: string | null, details: Record<string, unknown>) {
  const { error } = await db.from("admin_audit_log").insert({
    actor_user_id: actorId,
    action,
    entity_type: entityType,
    entity_id: entityId,
    details,
  });
  if (error) console.error("Game Lobby audit insert failed:", error.message);
}
function databaseError(error: { code?: string; message?: string } | null, origin: string | null) {
  if (error?.code === "23505") return json({ error: "A category with this name already exists." }, 409, origin);
  console.error("Game Lobby database operation failed:", error?.message ?? "unknown");
  return json({ error: "Game Lobby data could not be saved. Check the submitted values and try again." }, 500, origin);
}
async function publicList(origin: string | null) {
  const [categoryResult, gameResult, settingsResult, bannerResult] = await Promise.all([
    db.from("game_lobby_categories").select("id,name,sort_order").eq("is_active", true).order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
    db.from("game_lobby_games").select("id,category_id,admin_title,thumbnail_url,click_url,sort_order").eq("is_active", true).order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
    db.from("game_lobby_settings").select("banner_url").eq("singleton", true).maybeSingle(),
    db.from("game_lobby_banners").select("id,image_url,sort_order,is_active").eq("is_active", true).order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
  ]);
  if (categoryResult.error || gameResult.error || settingsResult.error || bannerResult.error) {
    console.error("Public Game Lobby read failed:", categoryResult.error?.message, gameResult.error?.message, settingsResult.error?.message, bannerResult.error?.message);
    return json({ error: "Game Lobby is temporarily unavailable." }, 500, origin);
  }
  const categories = categoryResult.data ?? [];
  const activeIds = new Set(categories.map((item) => item.id));
  const games = (gameResult.data ?? []).filter((item) => activeIds.has(item.category_id));
  return json({
    categories,
    games,
    banners: bannerResult.data?.length ? bannerResult.data : [{ id: "legacy-banner", image_url: settingsResult.data?.banner_url ?? DEFAULT_BANNER, sort_order: 0, is_active: true }],
    banner_url: bannerResult.data?.[0]?.image_url ?? settingsResult.data?.banner_url ?? DEFAULT_BANNER,
  }, 200, origin);
}
async function adminList(origin: string | null) {
  const [categoryResult, gameResult, settingsResult, bannerResult] = await Promise.all([
    db.from("game_lobby_categories").select("id,name,sort_order,is_active,created_at").order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
    db.from("game_lobby_games").select("id,category_id,admin_title,thumbnail_url,click_url,sort_order,is_active,created_at").order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
    db.from("game_lobby_settings").select("banner_url").eq("singleton", true).maybeSingle(),
    db.from("game_lobby_banners").select("id,image_url,sort_order,is_active,created_at").order("sort_order", { ascending: true }).order("created_at", { ascending: true }),
  ]);
  if (categoryResult.error || gameResult.error || settingsResult.error || bannerResult.error) {
    return json({ error: "Could not load Game Lobby administration data." }, 500, origin);
  }
  return json({
    categories: categoryResult.data ?? [],
    games: gameResult.data ?? [],
    banners: bannerResult.data ?? [],
    banner_url: bannerResult.data?.find((item) => item.is_active)?.image_url ?? settingsResult.data?.banner_url ?? DEFAULT_BANNER,
  }, 200, origin);
}
async function manage(body: Record<string, unknown>, userId: string, origin: string | null) {
  const action = body.action;
  if (action === "admin.list") return await adminList(origin);

  if (action === "admin.category.create") {
    const name = clean(body.name, 60);
    if (!name) return json({ error: "Enter a category name." }, 400, origin);
    const { data, error } = await db.from("game_lobby_categories").insert({
      name, sort_order: sortOrder(body.sort_order), created_by: userId,
    }).select("id,name,sort_order,is_active").single();
    if (error) return databaseError(error, origin);
    await audit(userId, "game_lobby.category.create", "game_lobby_category", data.id, { name });
    return json({ category: data }, 200, origin);
  }

  if (action === "admin.category.update") {
    const id = body.id;
    if (!validUuid(id)) return json({ error: "Invalid category." }, 400, origin);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof body.name === "string") {
      const name = clean(body.name, 60);
      if (!name) return json({ error: "Enter a category name." }, 400, origin);
      patch.name = name;
    }
    if (body.sort_order !== undefined) patch.sort_order = sortOrder(body.sort_order);
    if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
    if (Object.keys(patch).length === 1) return json({ error: "No category changes were provided." }, 400, origin);
    const { data, error } = await db.from("game_lobby_categories").update(patch).eq("id", id).select("id,name,sort_order,is_active").maybeSingle();
    if (error) return databaseError(error, origin);
    if (!data) return json({ error: "Category not found." }, 404, origin);
    await audit(userId, "game_lobby.category.update", "game_lobby_category", id, patch);
    return json({ category: data }, 200, origin);
  }

  if (action === "admin.category.delete") {
    const id = body.id;
    if (!validUuid(id)) return json({ error: "Invalid category." }, 400, origin);
    const { count, error: countError } = await db.from("game_lobby_games").select("id", { count: "exact", head: true }).eq("category_id", id);
    if (countError) return databaseError(countError, origin);
    if ((count ?? 0) > 0) return json({ error: "Move or delete this category's games before deleting the category." }, 409, origin);
    const { error } = await db.from("game_lobby_categories").delete().eq("id", id);
    if (error) return databaseError(error, origin);
    await audit(userId, "game_lobby.category.delete", "game_lobby_category", id, {});
    return json({ success: true }, 200, origin);
  }

  if (action === "admin.game.create" || action === "admin.game.update") {
    const id = body.id;
    if (action === "admin.game.update" && !validUuid(id)) return json({ error: "Invalid game thumbnail." }, 400, origin);
    const categoryId = body.category_id;
    if (!validUuid(categoryId)) return json({ error: "Choose a valid category." }, 400, origin);
    const { data: category, error: categoryError } = await db.from("game_lobby_categories").select("id").eq("id", categoryId).maybeSingle();
    if (categoryError || !category) return json({ error: "Selected category was not found." }, 404, origin);
    const title = clean(body.admin_title, 80);
    const thumbnail = validImageUrl(body.thumbnail_url);
    const clickUrl = validClickUrl(body.click_url);
    if (!title) return json({ error: "Enter an internal game name for Admin Panel." }, 400, origin);
    if (!thumbnail) return json({ error: "Use a secure https image URL or a local /platform/ image path." }, 400, origin);
    if (clean(body.click_url, 2048) && !clickUrl) return json({ error: "Enter a valid https URL or an internal path beginning with /." }, 400, origin);
    const patch: Record<string, unknown> = {
      category_id: categoryId,
      admin_title: title,
      thumbnail_url: thumbnail,
      click_url: clickUrl,
      sort_order: sortOrder(body.sort_order),
      updated_at: new Date().toISOString(),
    };
    if (action === "admin.game.create") {
      patch.created_by = userId;
      const { data, error } = await db.from("game_lobby_games").insert(patch).select("id,category_id,admin_title,thumbnail_url,click_url,sort_order,is_active").single();
      if (error) return databaseError(error, origin);
      await audit(userId, "game_lobby.game.create", "game_lobby_game", data.id, { category_id: categoryId, admin_title: title });
      return json({ game: data }, 200, origin);
    }
    if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
    const { data, error } = await db.from("game_lobby_games").update(patch).eq("id", id).select("id,category_id,admin_title,thumbnail_url,click_url,sort_order,is_active").maybeSingle();
    if (error) return databaseError(error, origin);
    if (!data) return json({ error: "Game thumbnail not found." }, 404, origin);
    await audit(userId, "game_lobby.game.update", "game_lobby_game", String(id), { category_id: categoryId, admin_title: title });
    return json({ game: data }, 200, origin);
  }

  if (action === "admin.game.status") {
    const id = body.id;
    if (!validUuid(id) || typeof body.is_active !== "boolean") return json({ error: "Invalid game status request." }, 400, origin);
    const { data, error } = await db.from("game_lobby_games").update({ is_active: body.is_active, updated_at: new Date().toISOString() }).eq("id", id).select("id,is_active").maybeSingle();
    if (error) return databaseError(error, origin);
    if (!data) return json({ error: "Game thumbnail not found." }, 404, origin);
    await audit(userId, "game_lobby.game.status", "game_lobby_game", String(id), { is_active: data.is_active });
    return json({ game: data }, 200, origin);
  }

  if (action === "admin.game.delete") {
    const id = body.id;
    if (!validUuid(id)) return json({ error: "Invalid game thumbnail." }, 400, origin);
    const { error } = await db.from("game_lobby_games").delete().eq("id", id);
    if (error) return databaseError(error, origin);
    await audit(userId, "game_lobby.game.delete", "game_lobby_game", id, {});
    return json({ success: true }, 200, origin);
  }


  if (action === "admin.banner.create") {
    const image = validImageUrl(body.image_url);
    if (!image) return json({ error: "Use a secure https image URL or a local /platform/ image path." }, 400, origin);
    const { data, error } = await db.from("game_lobby_banners").insert({
      image_url: image, sort_order: sortOrder(body.sort_order), is_active: true, created_by: userId,
    }).select("id,image_url,sort_order,is_active").single();
    if (error) return databaseError(error, origin);
    await audit(userId, "game_lobby.banner.create", "game_lobby_banner", data.id, { image_url: image });
    return json({ banner: data }, 200, origin);
  }

  if (action === "admin.banner.update") {
    const banner = validImageUrl(body.banner_url);
    if (!banner) return json({ error: "Use a secure https image URL or a local /platform/ image path." }, 400, origin);
    const { data: existing } = await db.from("game_lobby_banners").select("id").limit(1).maybeSingle();
    if (existing?.id) {
      const { data, error } = await db.from("game_lobby_banners").update({ image_url: banner, updated_at: new Date().toISOString() }).eq("id", existing.id).select("image_url").single();
      if (error) return databaseError(error, origin);
      await db.from("game_lobby_settings").upsert({ singleton: true, banner_url: banner, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: "singleton" });
      await audit(userId, "game_lobby.banner.update", "game_lobby_banner", existing.id, { image_url: banner });
      return json({ banner_url: data.image_url }, 200, origin);
    }
    const { data, error } = await db.from("game_lobby_banners").insert({ image_url: banner, sort_order: 0, is_active: true, created_by: userId }).select("image_url").single();
    if (error) return databaseError(error, origin);
    await db.from("game_lobby_settings").upsert({ singleton: true, banner_url: banner, updated_by: userId, updated_at: new Date().toISOString() }, { onConflict: "singleton" });
    return json({ banner_url: data.image_url }, 200, origin);
  }

  if (action === "admin.banner.update_item") {
    const id = body.id;
    if (!validUuid(id)) return json({ error: "Invalid banner." }, 400, origin);
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (body.image_url !== undefined) {
      const image = validImageUrl(body.image_url);
      if (!image) return json({ error: "Use a secure https image URL or a local /platform/ image path." }, 400, origin);
      patch.image_url = image;
    }
    if (body.sort_order !== undefined) patch.sort_order = sortOrder(body.sort_order);
    if (typeof body.is_active === "boolean") patch.is_active = body.is_active;
    const { data, error } = await db.from("game_lobby_banners").update(patch).eq("id", id).select("id,image_url,sort_order,is_active").maybeSingle();
    if (error) return databaseError(error, origin);
    if (!data) return json({ error: "Banner not found." }, 404, origin);
    await audit(userId, "game_lobby.banner.update", "game_lobby_banner", id, patch);
    return json({ banner: data }, 200, origin);
  }

  if (action === "admin.banner.delete") {
    const id = body.id;
    if (!validUuid(id)) return json({ error: "Invalid banner." }, 400, origin);
    const { error } = await db.from("game_lobby_banners").delete().eq("id", id);
    if (error) return databaseError(error, origin);
    await audit(userId, "game_lobby.banner.delete", "game_lobby_banner", id, {});
    return json({ success: true }, 200, origin);
  }

  if (action === "admin.banner.update") {
    const banner = validImageUrl(body.banner_url);
    if (!banner) return json({ error: "Use a secure https image URL or a local /platform/ image path." }, 400, origin);
    const { data, error } = await db.from("game_lobby_settings").upsert({
      singleton: true, banner_url: banner, updated_by: userId, updated_at: new Date().toISOString(),
    }, { onConflict: "singleton" }).select("banner_url").single();
    if (error) return databaseError(error, origin);
    await audit(userId, "game_lobby.banner.update", "game_lobby_settings", "true", { banner_url: banner });
    return json({ banner_url: data.banner_url }, 200, origin);
  }

  return json({ error: "Unsupported Game Lobby action." }, 400, origin);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: headers(origin) });
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405, origin);
  try {
    const body = await req.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid request body." }, 400, origin);
    if (body.action === "lobby.list") return await publicList(origin);
    const user = await actor(req);
    if (!user) return json({ error: "Administrator access required." }, 403, origin);
    return await manage(body, user.id, origin);
  } catch (error) {
    console.error("Game Lobby request failed:", error instanceof Error ? error.message : "unknown");
    return json({ error: "Unexpected Game Lobby service error." }, 500, origin);
  }
});
