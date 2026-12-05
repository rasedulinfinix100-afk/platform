"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { SiteShell } from "@/components/SiteShell";
import { PremiumIcon } from "@/components/PremiumIcon";
import { useAuth } from "@/components/AuthProvider";
import { useCurrency } from "@/components/CurrencyProvider";
import { useLanguage } from "@/components/LanguageProvider";
import { currencyRequest, convertBdtAtomicToDisplay, formatCurrencyAmount, type CurrencyRate } from "@/lib/currencyApi";
import type { Currency } from "@/lib/financialApi";
import "./home.css";

type Tier = {
  price_bdt_atomic: number;
  prize_pool_bdt_atomic: number;
  first_prize_bdt_atomic: number;
  second_prize_bdt_atomic: number;
  third_prize_bdt_atomic: number;
  enabled: boolean;
};
type Draw = { id: string; draw_name: string; draw_at: string; status: string };
type DrawView = Draw & { tiers: Tier[] };

const ticketImages: Record<number, string> = {
  10: "/platform/images/tickets/ticket-10.webp",
  20: "/platform/images/tickets/ticket-20.webp",
  50: "/platform/images/tickets/ticket-50.webp",
  100: "/platform/images/tickets/ticket-100.webp",
  200: "/platform/images/tickets/ticket-200.webp",
  500: "/platform/images/tickets/ticket-500.webp",
  1000: "/platform/images/tickets/ticket-1000.webp",
};

type LobbyCategory = { id: string; label: string };
type LobbyGame = { id: string; categoryId: string; image: string; alt: string };

// Temporary preview data only. No game routes or backend connections are defined here.
const lobbyCategories: LobbyCategory[] = [
  { id: "all", label: "All Games" },
  { id: "lottery", label: "Lottery" },
  { id: "number", label: "Number Games" },
  { id: "special", label: "Special Games" },
];
const lobbyGames: LobbyGame[] = [
  { id: "lottery-10", categoryId: "lottery", image: ticketImages[10], alt: "Lottery game thumbnail" },
  { id: "lottery-20", categoryId: "lottery", image: ticketImages[20], alt: "Lottery game thumbnail" },
  { id: "lottery-50", categoryId: "lottery", image: ticketImages[50], alt: "Lottery game thumbnail" },
  { id: "number-100", categoryId: "number", image: ticketImages[100], alt: "Number game thumbnail" },
  { id: "number-200", categoryId: "number", image: ticketImages[200], alt: "Number game thumbnail" },
  { id: "special-500", categoryId: "special", image: ticketImages[500], alt: "Special game thumbnail" },
  { id: "special-1000", categoryId: "special", image: ticketImages[1000], alt: "Special game thumbnail" },
];

function displayAmount(atomic: number, currency: Currency, rate: CurrencyRate) {
  const value = convertBdtAtomicToDisplay(atomic, currency, rate);
  if (value === null) return currency === "BDT" ? "৳ —" : "₮ —";
  return (currency === "BDT" ? "৳ " : "₮ ") + formatCurrencyAmount(value, currency);
}

function countdown(target: string, now: number) {
  let seconds = Math.max(0, Math.floor((new Date(target).getTime() - (now || Date.now())) / 1000));
  const days = Math.floor(seconds / 86400); seconds %= 86400;
  const hours = Math.floor(seconds / 3600); seconds %= 3600;
  const minutes = Math.floor(seconds / 60); const secs = seconds % 60;
  return [days, hours, minutes, secs].map(value => String(value).padStart(2, "0"));
}

export default function HomePage() {
  const { isAuthenticated, isReady } = useAuth();
  const { t, language } = useLanguage();
  const { currency } = useCurrency();
  const [draws, setDraws] = useState<DrawView[]>([]);
  const [rate, setRate] = useState<CurrencyRate>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);
  const [activeLobbyCategory, setActiveLobbyCategory] = useState("all");
  const visibleLobbyGames = activeLobbyCategory === "all"
    ? lobbyGames
    : lobbyGames.filter(game => game.categoryId === activeLobbyCategory);

  const loadDraws = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await currencyRequest<{ draws: Draw[] }>({ action: "ticket.draws.list" });
      const upcoming = (result.draws || [])
        .filter(draw => new Date(draw.draw_at).getTime() > Date.now())
        .sort((a, b) => new Date(a.draw_at).getTime() - new Date(b.draw_at).getTime());
      const views = await Promise.all(upcoming.map(async draw => {
        const tierResult = await currencyRequest<{ tiers: Tier[] }>({ action: "ticket.tiers.list", draw_id: draw.id });
        return { ...draw, tiers: (tierResult.tiers || []).filter(tier => tier.enabled) };
      }));
      setDraws(views.filter(draw => draw.tiers.length > 0));
      const rateResult = await currencyRequest<{ rate: CurrencyRate }>({ action: "currency.rate.get" });
      setRate(rateResult.rate);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("homeDrawError"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isReady && isAuthenticated) void loadDraws();
  }, [isReady, isAuthenticated, loadDraws]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const activeDraw = draws[0];
  const totalPrizePool = useMemo(
    () => activeDraw?.tiers.reduce((max, tier) => Math.max(max, tier.prize_pool_bdt_atomic), 0) ?? 0,
    [activeDraw]
  );

  return (
    <SiteShell>
      <div className="home-page">
        <section className="home-game-lobby" aria-label="Game lobby">
          <div className="home-lobby-banner" role="img" aria-label="Featured game banner">
            <img src="/platform/images/ticket-banners.avif" alt="" />
            <div className="home-lobby-banner-shade" />
          </div>
          {lobbyCategories.length > 0 && (
            <nav className="home-lobby-categories" aria-label="Game categories">
              {lobbyCategories.map(category => (
                <button
                  type="button"
                  key={category.id}
                  className={activeLobbyCategory === category.id ? "is-active" : ""}
                  onClick={() => setActiveLobbyCategory(category.id)}
                  aria-pressed={activeLobbyCategory === category.id}
                >
                  {category.label}
                </button>
              ))}
            </nav>
          )}
          <div className="home-game-grid" aria-label="Games">
            {visibleLobbyGames.map(game => (
              <div className="home-game-thumbnail" key={game.id}>
                <img src={game.image} alt={game.alt} loading="lazy" />
              </div>
            ))}
          </div>
          {visibleLobbyGames.length === 0 && (
            <div className="home-lobby-empty">No games in this category yet.</div>
          )}
        </section>

        <section className="home-hero">
          <div className="home-hero-glow" />
          <div className="hero-copy">
            <span className="home-kicker"><i /> {t("homeHeroEyebrow")}</span>
            <h1>{t("homeHeadline")}</h1>
            <p>{t("homeIntro")}</p>
            <div className="hero-actions">
              <Link className="home-primary-button" href={isAuthenticated ? "/Ticket/Chart/" : "/Client/Auth/Login/"}>
                {isAuthenticated ? t("exploreTickets") : t("signInToPlay")} <PremiumIcon name="chevron" size={17} />
              </Link>
              <Link className="home-secondary-button" href="/Ticket/WinnerResult/">{t("viewResults")}</Link>
            </div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" />
            <div className="hero-ticket"><span>LOTTO</span><strong>{t("heroLuck")}</strong><i>★</i></div>
            <div className="hero-ball ball-gold">7</div><div className="hero-ball ball-teal">21</div><div className="hero-ball ball-blue">36</div>
          </div>
          <div className="hero-bottom-line"><span>{t("trustedPlay")}</span><span>01 / 01</span></div>
        </section>

        <section className="home-quick-links" aria-label={t("quickLinks")}>
          <Link href="/Ticket/Chart/"><span className="quick-icon"><PremiumIcon name="lottery" size={21} /></span><span><strong>{t("buyTickets")}</strong><small>{t("chooseDraw")}</small></span><PremiumIcon name="chevron" size={16} /></Link>
          <Link href="/Ticket/Chack/"><span className="quick-icon"><PremiumIcon name="ticket" size={21} /></span><span><strong>{t("checkTicket")}</strong><small>{t("findTicket")}</small></span><PremiumIcon name="chevron" size={16} /></Link>
          <Link href="/Ticket/WinnerResult/"><span className="quick-icon"><PremiumIcon name="results" size={21} /></span><span><strong>Results</strong><small>{t("officialWinners")}</small></span><PremiumIcon name="chevron" size={16} /></Link>
        </section>

        <section className="home-section draw-section">
          <div className="home-section-heading"><div><span className="home-section-kicker">{t("dontMissDraw")}</span><h2>{t("upcomingDraw")}</h2></div><Link href="/Ticket/Chart/">{t("allTickets")} <PremiumIcon name="chevron" size={15} /></Link></div>
          {!isReady || loading ? (
            <div className="home-state-card"><span className="home-loader" />{t("loadingLiveDraw")}</div>
          ) : !isAuthenticated ? (
            <div className="home-state-card"><div className="state-symbol"><PremiumIcon name="policy" size={22} /></div><div><strong>{t("signInLiveDraw")}</strong><p>{t("liveDrawSignInHelp")}</p></div><Link href="/Client/Auth/Login/">{t("signIn")} <PremiumIcon name="chevron" size={14} /></Link></div>
          ) : error ? (
            <div className="home-state-card"><div><strong>{t("drawUnavailable")}</strong><p>{error}</p></div><button type="button" onClick={() => void loadDraws()}>{t("tryAgain")}</button></div>
          ) : activeDraw ? (
            <div className="live-draw-card">
              <div className="live-draw-main"><span className="live-pill"><i /> {activeDraw.status === "open" ? t("salesOpen") : t("upcoming")}</span><h3>{activeDraw.draw_name}</h3><p>{t("topPrizePool")} · <strong>{displayAmount(totalPrizePool, currency, rate)}</strong></p><div className="draw-countdown">{countdown(activeDraw.draw_at, now).map((part, index) => <span key={index}><strong>{part}</strong><small>{["DAYS", "HOURS", "MINS", "SECS"][index]}</small></span>)}</div></div>
              <div className="live-draw-side"><span>{t("drawDate")}</span><strong>{new Date(activeDraw.draw_at).toLocaleString(language === "bn" ? "bn-BD" : "en-BD", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</strong><Link href="/Ticket/Chart/">{t("viewTicketOptions")} <PremiumIcon name="chevron" size={15} /></Link></div>
            </div>
          ) : (
            <div className="home-state-card"><div><strong>{t("noUpcomingDrawsHome")}</strong><p>{t("newDrawsPublished")}</p></div><Link href="/Ticket/Chart/">{t("viewTicketPage")} <PremiumIcon name="chevron" size={14} /></Link></div>
          )}
        </section>

        <section className="home-section tickets-section">
          <div className="home-section-heading"><div><span className="home-section-kicker">{t("findEntry")}</span><h2>{t("chooseYourTicket")}</h2></div><Link href="/Ticket/Chart/">{t("viewAll")} <PremiumIcon name="chevron" size={15} /></Link></div>
          {isAuthenticated && activeDraw ? (
            <div className="home-ticket-grid">
              {activeDraw.tiers.slice().sort((a, b) => a.price_bdt_atomic - b.price_bdt_atomic).map(tier => {
                const price = tier.price_bdt_atomic / 100;
                const canBuy = activeDraw.status === "open" && new Date(activeDraw.draw_at).getTime() > Date.now();
                return <Link className={"home-ticket-card" + (canBuy ? "" : " is-closed")} href={canBuy ? "/Ticket/Purchase/?price=" + price + "&draw=" + activeDraw.id : "/Ticket/Chart/"} key={tier.price_bdt_atomic}>
                  <img src={ticketImages[price] || ticketImages[10]} alt="" loading="lazy" />
                  <span className="ticket-card-label">{t("ticketLabel")}</span><strong>{displayAmount(tier.price_bdt_atomic, currency, rate)}</strong><small>{t("prizePool")} {displayAmount(tier.prize_pool_bdt_atomic, currency, rate)}</small>
                  <span className="ticket-card-link">{canBuy ? t("buyTicket") : t("viewDetails")} <PremiumIcon name="chevron" size={13} /></span>
                </Link>;
              })}
            </div>
          ) : (
            <div className="ticket-preview-panel"><div className="ticket-preview-icon"><PremiumIcon name="lottery" size={25} /></div><div><strong>{t("sevenTicketCategories")}</strong><p>{t("explorePrices")}</p></div><Link href="/Ticket/Chart/">{t("exploreTicketsAction")} <PremiumIcon name="chevron" size={14} /></Link></div>
          )}
        </section>

        <section className="home-results-banner">
          <div className="results-mark"><PremiumIcon name="results" size={27} /></div>
          <div><span className="home-section-kicker">{t("transparentOfficial")}</span><h2>{t("everyResultMatters")}</h2><p>{t("checkPublishedWinners")}</p></div>
          <Link href="/Ticket/WinnerResult/">{t("checkResults")} <PremiumIcon name="chevron" size={15} /></Link>
        </section>

        <section className="home-how-section">
          <div className="home-section-heading"><div><span className="home-section-kicker">{t("simpleClear")}</span><h2>{t("howItWorks")}</h2></div></div>
          <div className="home-steps">
            <div><span>01</span><strong>{t("chooseTicketStep")}</strong><p>{t("chooseTicketHelp")}</p></div>
            <div><span>02</span><strong>{t("completePurchase")}</strong><p>{t("completePurchaseHelp")}</p></div>
            <div><span>03</span><strong>{t("checkResultStep")}</strong><p>{t("checkResultHelp")}</p></div>
          </div>
        </section>

        <footer className="home-footer"><span>{t("playWithClarity")}</span><div><Link href="/Policies/">{t("policies")}</Link><Link href="/Trams-condition/">{t("terms")}</Link><Link href="/Suppor-Trick/">{t("support")}</Link></div></footer>
      </div>
    </SiteShell>
  );
}
