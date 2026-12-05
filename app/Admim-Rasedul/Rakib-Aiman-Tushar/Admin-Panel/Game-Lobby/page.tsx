"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { getStoredAccessToken } from "@/components/adminApi";
import { gameLobbyRequest, type GameLobbyCategory, type GameLobbyGame } from "@/lib/gameLobbyApi";
import "./page.css";

type AdminLobbyData = {
  categories: GameLobbyCategory[];
  games: GameLobbyGame[];
  banner_url: string | null;
};

async function adminCall<T = unknown>(body: Record<string, unknown>): Promise<T> {
  const token = getStoredAccessToken();
  if (!token) throw new Error("Administrator session required.");
  return gameLobbyRequest<T>(body, token);
}

export default function GameLobbyAdminPage() {
  const [categories, setCategories] = useState<GameLobbyCategory[]>([]);
  const [games, setGames] = useState<GameLobbyGame[]>([]);
  const [bannerUrl, setBannerUrl] = useState("/platform/images/ticket-banners.avif");
  const [categoryName, setCategoryName] = useState("");
  const [categoryOrder, setCategoryOrder] = useState("0");
  const [categoryEditId, setCategoryEditId] = useState<string | null>(null);
  const [gameTitle, setGameTitle] = useState("");
  const [gameCategory, setGameCategory] = useState("");
  const [gameImage, setGameImage] = useState("");
  const [gameOrder, setGameOrder] = useState("0");
  const [gameEditId, setGameEditId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await adminCall<AdminLobbyData>({ action: "admin.list" });
      setCategories(result.categories ?? []);
      setGames(result.games ?? []);
      setBannerUrl(result.banner_url || "/platform/images/ticket-banners.avif");
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load Game Lobby settings.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (categories.length && !gameCategory) setGameCategory(categories[0].id);
  }, [categories, gameCategory]);

  const runAction = async (body: Record<string, unknown>, success: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await adminCall(body);
      setNotice(success);
      await load();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Game Lobby update failed.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const submitCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = {
      action: categoryEditId ? "admin.category.update" : "admin.category.create",
      ...(categoryEditId ? { id: categoryEditId } : {}),
      name: categoryName,
      sort_order: Number(categoryOrder),
    };
    if (await runAction(body, categoryEditId ? "Category updated." : "Category created.")) {
      setCategoryName("");
      setCategoryOrder("0");
      setCategoryEditId(null);
    }
  };

  const editCategory = (item: GameLobbyCategory) => {
    setCategoryEditId(item.id);
    setCategoryName(item.name);
    setCategoryOrder(String(item.sort_order));
  };

  const submitGame = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = {
      action: gameEditId ? "admin.game.update" : "admin.game.create",
      ...(gameEditId ? { id: gameEditId } : {}),
      category_id: gameCategory,
      admin_title: gameTitle,
      thumbnail_url: gameImage,
      sort_order: Number(gameOrder),
    };
    if (await runAction(body, gameEditId ? "Game thumbnail updated." : "Game thumbnail added.")) {
      setGameTitle("");
      setGameImage("");
      setGameOrder("0");
      setGameEditId(null);
    }
  };

  const editGame = (item: GameLobbyGame) => {
    setGameEditId(item.id);
    setGameTitle(item.admin_title);
    setGameCategory(item.category_id);
    setGameImage(item.thumbnail_url);
    setGameOrder(String(item.sort_order));
  };

  const toggleCategory = (item: GameLobbyCategory) =>
    void runAction({ action: "admin.category.update", id: item.id, is_active: !item.is_active }, "Category status updated.");
  const toggleGame = (item: GameLobbyGame) =>
    void runAction({ action: "admin.game.status", id: item.id, is_active: !item.is_active }, "Game status updated.");

  const deleteCategory = (item: GameLobbyCategory) => {
    if (window.confirm("Delete category " + item.name + "? Categories with games cannot be deleted.")) {
      void runAction({ action: "admin.category.delete", id: item.id }, "Category deleted.");
    }
  };
  const deleteGame = (item: GameLobbyGame) => {
    if (window.confirm("Permanently delete this game thumbnail?")) {
      void runAction({ action: "admin.game.delete", id: item.id }, "Game thumbnail deleted.");
    }
  };
  const saveBanner = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void runAction({ action: "admin.banner.update", banner_url: bannerUrl }, "Lobby banner updated.");
  };

  return (
    <div className="game-lobby-admin">
      <header className="game-lobby-admin-hero">
        <span>PLATFORM CONTENT</span>
        <h1>Game Lobby</h1>
        <p>Manage categories, thumbnail artwork and the featured banner. Game cards show images only and do not open game links.</p>
      </header>

      {error && <p className="game-lobby-message is-error" role="alert">{error}</p>}
      {notice && <p className="game-lobby-message is-success" role="status">{notice}</p>}
      {loading ? <p className="game-lobby-muted">Loading Game Lobby settings…</p> : (
        <>
          <section className="game-lobby-admin-card">
            <h2>Featured Banner</h2>
            <form onSubmit={saveBanner} className="game-lobby-form">
              <label>Banner image URL
                <input value={bannerUrl} onChange={e => setBannerUrl(e.target.value)} maxLength={2048} required placeholder="https://… or /platform/images/…" />
              </label>
              <div className="game-lobby-banner-preview"><img src={bannerUrl} alt="Banner preview" /></div>
              <button type="submit" disabled={busy}>Save banner</button>
            </form>
          </section>

          <section className="game-lobby-admin-card">
            <h2>{categoryEditId ? "Edit Category" : "Add Category"}</h2>
            <form onSubmit={submitCategory} className="game-lobby-form">
              <label>Category name
                <input value={categoryName} onChange={e => setCategoryName(e.target.value)} maxLength={60} required placeholder="e.g. Number Games" />
              </label>
              <label>Display order
                <input type="number" value={categoryOrder} onChange={e => setCategoryOrder(e.target.value)} min={-100000} max={100000} step={1} required />
              </label>
              <div className="game-lobby-form-actions">
                <button type="submit" disabled={busy}>{busy ? "Saving…" : categoryEditId ? "Save Category" : "Add Category"}</button>
                {categoryEditId && <button type="button" className="is-secondary" onClick={() => { setCategoryEditId(null); setCategoryName(""); setCategoryOrder("0"); }}>Cancel</button>}
              </div>
            </form>
            <div className="game-lobby-admin-list">
              {categories.length === 0 ? <p className="game-lobby-muted">No categories added yet.</p> : categories.map(item => (
                <article key={item.id} className="game-lobby-admin-row">
                  <div><strong>{item.name}</strong><small>Order {item.sort_order} · {item.is_active ? "Active" : "Hidden"}</small></div>
                  <div className="game-lobby-row-actions">
                    <button type="button" onClick={() => editCategory(item)} disabled={busy}>Edit</button>
                    <button type="button" onClick={() => void toggleCategory(item)} disabled={busy}>{item.is_active ? "Hide" : "Show"}</button>
                    <button type="button" className="is-danger" onClick={() => deleteCategory(item)} disabled={busy}>Delete</button>
                  </div>
                </article>
              ))}
            </div>
          </section>

          <section className="game-lobby-admin-card">
            <h2>{gameEditId ? "Edit Game Thumbnail" : "Add Game Thumbnail"}</h2>
            {categories.length === 0 ? <p className="game-lobby-muted">Add a category before adding a game.</p> : (
              <form onSubmit={submitGame} className="game-lobby-form">
                <label>Admin-only game name
                  <input value={gameTitle} onChange={e => setGameTitle(e.target.value)} maxLength={80} required placeholder="Internal label (not shown on the card)" />
                </label>
                <label>Category
                  <select value={gameCategory} onChange={e => setGameCategory(e.target.value)} required>
                    {categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                </label>
                <label>Thumbnail image URL
                  <input value={gameImage} onChange={e => setGameImage(e.target.value)} maxLength={2048} required placeholder="https://… or /platform/images/…" />
                </label>
                <label>Display order
                  <input type="number" value={gameOrder} onChange={e => setGameOrder(e.target.value)} min={-100000} max={100000} step={1} required />
                </label>
                {gameImage && <div className="game-lobby-thumbnail-preview"><img src={gameImage} alt="Thumbnail preview" /></div>}
                <div className="game-lobby-form-actions">
                  <button type="submit" disabled={busy}>{busy ? "Saving…" : gameEditId ? "Save Game" : "Add Game"}</button>
                  {gameEditId && <button type="button" className="is-secondary" onClick={() => { setGameEditId(null); setGameTitle(""); setGameImage(""); setGameOrder("0"); }}>Cancel</button>}
                </div>
              </form>
            )}
            <div className="game-lobby-admin-list">
              {games.length === 0 ? <p className="game-lobby-muted">No game thumbnails added yet.</p> : games.map(item => (
                <article key={item.id} className="game-lobby-admin-row game-row">
                  <img src={item.thumbnail_url} alt="" />
                  <div className="game-lobby-row-copy"><strong>{item.admin_title}</strong><small>{categories.find(category => category.id === item.category_id)?.name ?? "Unknown category"} · Order {item.sort_order} · {item.is_active ? "Active" : "Hidden"}</small></div>
                  <div className="game-lobby-row-actions">
                    <button type="button" onClick={() => editGame(item)} disabled={busy}>Edit</button>
                    <button type="button" onClick={() => void toggleGame(item)} disabled={busy}>{item.is_active ? "Hide" : "Show"}</button>
                    <button type="button" className="is-danger" onClick={() => deleteGame(item)} disabled={busy}>Delete</button>
                  </div>
                </article>
              ))}
            </div>
          </section>
          <button className="game-lobby-refresh" type="button" onClick={() => void load()} disabled={busy}>Refresh settings</button>
        </>
      )}
    </div>
  );
}
