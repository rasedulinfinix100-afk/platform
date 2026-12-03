"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { SiteShell } from "@/components/SiteShell";
import { PremiumIcon } from "@/components/PremiumIcon";
import { useAuth } from "@/components/AuthProvider";
import { useCurrency } from "@/components/CurrencyProvider";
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
  const { currency } = useCurrency();
  const [draws, setDraws] = useState<DrawView[]>([]);
  const [rate, setRate] = useState<CurrencyRate>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(0);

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
      setError(err instanceof Error ? err.message : "Draw information could not be loaded.");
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
        <section className="home-hero">
          <div className="home-hero-glow" />
          <div className="hero-copy">
            <span className="home-kicker"><i /> LOTTO · OFFICIAL LOTTERY</span>
            <h1>Make your next<br /><em>moment count.</em></h1>
            <p>Choose your ticket, join an upcoming draw, and check official results in one place.</p>
            <div className="hero-actions">
              <Link className="home-primary-button" href={isAuthenticated ? "/Ticket/Chart/" : "/Client/Auth/Login/"}>
                {isAuthenticated ? "Explore tickets" : "Sign in to play"} <PremiumIcon name="chevron" size={17} />
              </Link>
              <Link className="home-secondary-button" href="/Ticket/WinnerResult/">View results</Link>
            </div>
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" />
            <div className="hero-ticket"><span>LOTTO</span><strong>LUCK<br />IS IN</strong><i>★</i><small>YOUR HANDS</small></div>
            <div className="hero-ball ball-gold">7</div><div className="hero-ball ball-teal">21</div><div className="hero-ball ball-blue">36</div>
          </div>
          <div className="hero-bottom-line"><span>TRUSTED PLAY · CLEAR RESULTS</span><span>01 / 01</span></div>
        </section>

        <section className="home-quick-links" aria-label="Quick links">
          <Link href="/Ticket/Chart/"><span className="quick-icon"><PremiumIcon name="lottery" size={21} /></span><span><strong>Buy Tickets</strong><small>Choose a draw</small></span><PremiumIcon name="chevron" size={16} /></Link>
          <Link href="/Ticket/Chack/"><span className="quick-icon"><PremiumIcon name="ticket" size={21} /></span><span><strong>Check Ticket</strong><small>Find your ticket</small></span><PremiumIcon name="chevron" size={16} /></Link>
          <Link href="/Ticket/WinnerResult/"><span className="quick-icon"><PremiumIcon name="results" size={21} /></span><span><strong>Results</strong><small>Official winners</small></span><PremiumIcon name="chevron" size={16} /></Link>
        </section>

        <section className="home-section draw-section">
          <div className="home-section-heading"><div><span className="home-section-kicker">DO NOT MISS THE NEXT DRAW</span><h2>Upcoming draw</h2></div><Link href="/Ticket/Chart/">All tickets <PremiumIcon name="chevron" size={15} /></Link></div>
          {!isReady || loading ? (
            <div className="home-state-card"><span className="home-loader" />Loading live draw information…</div>
          ) : !isAuthenticated ? (
            <div className="home-state-card"><div className="state-symbol"><PremiumIcon name="policy" size={22} /></div><div><strong>Sign in to see live draws</strong><p>Upcoming draw times, prize pools and ticket availability are loaded from the official system after sign-in.</p></div><Link href="/Client/Auth/Login/">Sign in <PremiumIcon name="chevron" size={14} /></Link></div>
          ) : error ? (
            <div className="home-state-card"><div><strong>Draw information unavailable</strong><p>{error}</p></div><button type="button" onClick={() => void loadDraws()}>Try again</button></div>
          ) : activeDraw ? (
            <div className="live-draw-card">
              <div className="live-draw-main"><span className="live-pill"><i /> {activeDraw.status === "open" ? "SALES OPEN" : "UPCOMING"}</span><h3>{activeDraw.draw_name}</h3><p>Top prize pool · <strong>{displayAmount(totalPrizePool, currency, rate)}</strong></p><div className="draw-countdown">{countdown(activeDraw.draw_at, now).map((part, index) => <span key={index}><strong>{part}</strong><small>{["DAYS", "HOURS", "MINS", "SECS"][index]}</small></span>)}</div></div>
              <div className="live-draw-side"><span>DRAW DATE</span><strong>{new Date(activeDraw.draw_at).toLocaleString("en-BD", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</strong><Link href="/Ticket/Chart/">View ticket options <PremiumIcon name="chevron" size={15} /></Link></div>
            </div>
          ) : (
            <div className="home-state-card"><div><strong>No upcoming draws available</strong><p>New draws will appear here when they are published by the lottery administrator.</p></div><Link href="/Ticket/Chart/">View ticket page <PremiumIcon name="chevron" size={14} /></Link></div>
          )}
        </section>

        <section className="home-section tickets-section">
          <div className="home-section-heading"><div><span className="home-section-kicker">FIND YOUR ENTRY</span><h2>Choose your ticket</h2></div><Link href="/Ticket/Chart/">View all <PremiumIcon name="chevron" size={15} /></Link></div>
          {isAuthenticated && activeDraw ? (
            <div className="home-ticket-grid">
              {activeDraw.tiers.slice().sort((a, b) => a.price_bdt_atomic - b.price_bdt_atomic).map(tier => {
                const price = tier.price_bdt_atomic / 100;
                const canBuy = activeDraw.status === "open" && new Date(activeDraw.draw_at).getTime() > Date.now();
                return <Link className={"home-ticket-card" + (canBuy ? "" : " is-closed")} href={canBuy ? "/Ticket/Purchase/?price=" + price + "&draw=" + activeDraw.id : "/Ticket/Chart/"} key={tier.price_bdt_atomic}>
                  <img src={ticketImages[price] || ticketImages[10]} alt="" loading="lazy" />
                  <span className="ticket-card-label">LOTTO TICKET</span><strong>{displayAmount(tier.price_bdt_atomic, currency, rate)}</strong><small>Prize pool {displayAmount(tier.prize_pool_bdt_atomic, currency, rate)}</small>
                  <span className="ticket-card-link">{canBuy ? "Buy ticket" : "View details"} <PremiumIcon name="chevron" size={13} /></span>
                </Link>;
              })}
            </div>
          ) : (
            <div className="ticket-preview-panel"><div className="ticket-preview-icon"><PremiumIcon name="lottery" size={25} /></div><div><strong>Seven ticket categories</strong><p>Explore the available ticket prices and prize details on the Ticket Chart.</p></div><Link href="/Ticket/Chart/">Explore tickets <PremiumIcon name="chevron" size={14} /></Link></div>
          )}
        </section>

        <section className="home-results-banner">
          <div className="results-mark"><PremiumIcon name="results" size={27} /></div>
          <div><span className="home-section-kicker">TRANSPARENT & OFFICIAL</span><h2>Every result matters.</h2><p>Check published winners and draw history on the official results page.</p></div>
          <Link href="/Ticket/WinnerResult/">Check results <PremiumIcon name="chevron" size={15} /></Link>
        </section>

        <section className="home-how-section">
          <div className="home-section-heading"><div><span className="home-section-kicker">SIMPLE & CLEAR</span><h2>How it works</h2></div></div>
          <div className="home-steps">
            <div><span>01</span><strong>Choose a ticket</strong><p>Pick an available draw and ticket category.</p></div>
            <div><span>02</span><strong>Complete purchase</strong><p>Confirm your selection and payment.</p></div>
            <div><span>03</span><strong>Check the result</strong><p>Visit official results after the draw.</p></div>
          </div>
        </section>

        <footer className="home-footer"><span>LOTTO · PLAY WITH CLARITY</span><div><Link href="/Policies/">Policies</Link><Link href="/Trams-condition/">Terms</Link><Link href="/Suppor-Trick/">Support</Link></div></footer>
      </div>
    </SiteShell>
  );
}
