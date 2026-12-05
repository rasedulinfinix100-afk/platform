"use client";

import { useEffect, useState } from "react";
import { SiteShell } from "@/components/SiteShell";
import { getPublicGameLobby, type GameLobbyBanner, type GameLobbyCategory, type GameLobbyGame } from "@/lib/gameLobbyApi";
import "./home.css";

export default function HomePage() {
  const [categories, setCategories] = useState<GameLobbyCategory[]>([]);
  const [games, setGames] = useState<GameLobbyGame[]>([]);
  const [banners, setBanners] = useState<GameLobbyBanner[]>([]);
  const [activeCategory, setActiveCategory] = useState("all");
  const [activeBanner, setActiveBanner] = useState(0);
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void getPublicGameLobby().then(result => {
      if (!alive) return;
      setCategories(result.categories ?? []);
      setGames(result.games ?? []);
      const items = result.banners?.length ? result.banners : result.banner_url ? [{ id: "legacy", image_url: result.banner_url, sort_order: 0, is_active: true }] : [];
      setBanners(items.filter(item => item.is_active));
    }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (banners.length < 2) return;
    const timer = window.setInterval(() => setActiveBanner(current => (current + 1) % banners.length), 5000);
    return () => window.clearInterval(timer);
  }, [banners.length]);

  const visibleGames = activeCategory === "all" ? games : games.filter(game => game.category_id === activeCategory);

  return (
    <SiteShell>
      <main className="home-page home-game-lobby-only">
        <section className="home-game-lobby" aria-label="Game lobby">
          <div className="home-lobby-banner" aria-label="Featured banners">
            {banners.length > 0 ? banners.map((banner, index) => (
              <img key={banner.id} src={banner.image_url} alt="Featured game banner" className={index === activeBanner ? "is-active" : ""} />
            )) : <div className="home-lobby-banner-fallback" />}
            {banners.length > 1 && <div className="home-lobby-banner-dots" aria-label="Choose banner">
              {banners.map((banner, index) => <button key={banner.id} type="button" aria-label={"Show banner " + (index + 1)} aria-pressed={index === activeBanner} className={index === activeBanner ? "is-active" : ""} onClick={() => setActiveBanner(index)} />)}
            </div>}
          </div>
          {categories.length > 0 && <nav className="home-lobby-categories" aria-label="Game categories">
            <button type="button" className={activeCategory === "all" ? "is-active" : ""} onClick={() => setActiveCategory("all")} aria-pressed={activeCategory === "all"}>All Games</button>
            {categories.map(category => <button key={category.id} type="button" className={activeCategory === category.id ? "is-active" : ""} onClick={() => setActiveCategory(category.id)} aria-pressed={activeCategory === category.id}>{category.name}</button>)}
          </nav>}
          <div className="home-game-grid" aria-label="Games">
            {visibleGames.map(game => game.click_url ? <a className={"home-game-thumbnail" + (selectedGameId === game.id ? " is-selected" : "")} key={game.id} href={game.click_url} aria-label={"Open " + game.admin_title} onClick={() => setSelectedGameId(game.id)}><img src={game.thumbnail_url} alt={game.admin_title} loading="lazy" /></a> : <div className={"home-game-thumbnail" + (selectedGameId === game.id ? " is-selected" : "")} key={game.id}><img src={game.thumbnail_url} alt={game.admin_title} loading="lazy" /></div>)}
          </div>
          {visibleGames.length === 0 && <div className="home-lobby-empty">No games in this category yet.</div>}
        </section>
      </main>
    </SiteShell>
  );
}
