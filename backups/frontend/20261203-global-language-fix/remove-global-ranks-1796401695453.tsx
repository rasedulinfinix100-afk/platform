"use client";

import { useEffect, useState } from "react";
import {useLanguage} from "@/components/LanguageProvider";
import "./page.css";

const SUPABASE_URL = "https://vdmvgafybznsdyfartfo.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";
const WINNER_ENDPOINT = SUPABASE_URL + "/functions/v1/winner-management";

const TICKET_PRICES = [
  { label: "৳10", atomic: 1000 },
  { label: "৳20", atomic: 2000 },
  { label: "৳50", atomic: 5000 },
  { label: "৳100", atomic: 10000 },
  { label: "৳200", atomic: 20000 },
  { label: "৳500", atomic: 50000 },
  { label: "৳1000", atomic: 100000 },
] as const;

const RANKS = [
  { label: t("winner1"), value: "first" },
  { label: t("winner2"), value: "second" },
  { label: t("winner3"), value: "third" },
] as const;

type WinnerRecord = {
  winner_name: string;
  ticket_numbers: number[];
  ticket_id: string;
  ticket_price_bdt_atomic: number;
  prize_amount_bdt_atomic: number | null;
  prize_currency?: "BDT" | "USDT" | null;
  prize_amount_atomic?: number | null;
  rate_bdt_per_usdt_snapshot?: number | null;
  winner_rank: string;
  draw_name: string;
  draw_at: string;
  historical?: boolean;
  generated_reference?: boolean;
  reference_source?: string | null;
};

const money = (atomic: number | null | undefined, currency: "BDT" | "USDT" = "BDT", language: "en" | "bn" = "en") =>
  (currency === "BDT" ? "৳" : "₮") + new Intl.NumberFormat(language === "bn" ? "bn-BD" : currency === "BDT" ? "en-BD" : "en-US", { maximumFractionDigits: currency === "BDT" ? 2 : 6 }).format((atomic ?? 0) / (currency === "BDT" ? 100 : 1000000));

const dateLabel = (value: string, language: "en" | "bn", t: (key:string)=>string) => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return t("dateUnavailable");
  return new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Dhaka",
  }).format(date) + " (BDT)";
};

export default function WinnerResultPage() {
  const {t,language}=useLanguage();
  const RANKS = [{label:t("winner1"),value:"first"},{label:t("winner2"),value:"second"},{label:t("winner3"),value:"third"}] as const;
  const [price, setPrice] = useState<number | null>(null);
  const [rank, setRank] = useState<string | null>(null);
  const [winners, setWinners] = useState<WinnerRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [nextPage, setNextPage] = useState(1);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (price === null || rank === null) {
      setWinners([]);
      setHasMore(false);
      setNextPage(1);
      setError("");
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setError("");
    setWinners([]);
    setNextPage(1);
    fetch(WINNER_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_PUBLISHABLE_KEY,
        Authorization: "Bearer " + SUPABASE_PUBLISHABLE_KEY,
      },
      body: JSON.stringify({ action: "public.winners.list", ticket_price_bdt_atomic: price, winner_rank: rank, page: 0 }),
      cache: "no-store",
    })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : t("winnerLoadError"));
        return result as { winners?: WinnerRecord[]; has_more?: boolean };
      })
      .then((result) => {
        if (!active) return;
        setWinners(Array.isArray(result.winners) ? result.winners : []);
        setHasMore(Boolean(result.has_more));
        setNextPage(1);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : t("winnerLoadError"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [price, rank]);

  const loadMore = async () => {
    if (price === null || rank === null || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const response = await fetch(WINNER_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_PUBLISHABLE_KEY,
          Authorization: "Bearer " + SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({ action: "public.winners.list", ticket_price_bdt_atomic: price, winner_rank: rank, page: nextPage }),
        cache: "no-store",
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : t("winnerMoreError"));
      setWinners((current) => [...current, ...(Array.isArray(result.winners) ? result.winners : [])]);
      setHasMore(Boolean(result.has_more));
      setNextPage((current) => current + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("winnerMoreError"));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <main className="winner-results-page">
      <header className="winner-results-heading">
        <span className="winner-results-eyebrow">{t("winnerResultsEyebrow")}</span>
        <h1>{t("winnerResults")}</h1>
        <p>{t("winnerResultsHelp")}</p>
      </header>

      <section className="winner-filter-panel" aria-label={t("chooseTicketPrice")}>
        <div className="winner-section-title"><span>01</span><h2>{t("selectTicketPrice")}</h2></div>
        <div className="winner-price-grid">
          {TICKET_PRICES.map((item) => (
            <button key={item.atomic} type="button"
              className={price === item.atomic ? "winner-filter-button is-active" : "winner-filter-button"}
              aria-pressed={price === item.atomic}
              onClick={() => { setPrice(item.atomic); setRank(null); }}>
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {price !== null && (
        <section className="winner-filter-panel" aria-label={t("chooseWinnerRank")}>
          <div className="winner-section-title"><span>02</span><h2>{t("selectWinnerRank")}</h2></div>
          <div className="winner-rank-grid">
            {RANKS.map((item) => (
              <button key={item.value} type="button"
                className={rank === item.value ? "winner-filter-button winner-rank-button is-active" : "winner-filter-button winner-rank-button"}
                aria-pressed={rank === item.value}
                onClick={() => setRank(item.value)}>
                {item.label}
              </button>
            ))}
          </div>
        </section>
      )}

      {price === null && <div className="winner-empty-state">{t("selectPriceHint")}</div>}
      {price !== null && rank === null && <div className="winner-empty-state">{t("selectRankHint")}</div>}
      {loading && <div className="winner-status"><span className="winner-spinner" />{t("loadingWinnerResults")}</div>}
      {error && <div className="winner-status winner-error" role="alert">{error}</div>}

      {price !== null && rank !== null && !loading && !error && (
        <section className="winner-list-section" aria-live="polite">
          {winners.length === 0 ? (
            <div className="winner-empty-state winner-no-results">{t("noWinnerFound")}</div>
          ) : (
            <div className="winner-record-list">
              {winners.map((winner, index) => (
                <article className="winner-record-card" key={winner.ticket_id || index}>
                  <div className="winner-record-top">
                    <span className="winner-prize">{money(winner.prize_amount_atomic ?? winner.prize_amount_bdt_atomic, winner.prize_currency ?? "BDT", language)}</span>
                  </div>
                  <h3>{winner.winner_name}</h3>
                  <div className="winner-record-grid">
                    <div><span>{winner.generated_reference ? t("generatedArchiveNumbers") : t("ticketNumber")}</span><strong>{winner.ticket_numbers.length ? winner.ticket_numbers.join(" · ") : winner.historical ? t("notRecordedHistorical") : "—"}</strong></div>
                    <div><span>{winner.generated_reference ? t("archiveReferenceId") : t("ticketId")}</span><strong className="winner-ticket-id">{winner.ticket_id || (winner.historical ? t("notAvailableHistorical") : "—")}</strong></div>
                    <div><span>{t("ticketPriceLabel")}</span><strong>{money(winner.ticket_price_bdt_atomic,"BDT",language)}</strong></div>
                    <div><span>{t("drawLabel")}</span><strong>{winner.draw_name}</strong></div>
                  </div>
                  <div className="winner-draw-date"><span>{winner.historical ? t("winnerDate") : t("drawDateLabel")}</span><strong>{dateLabel(winner.draw_at,language,t)}</strong></div>
                </article>
              ))}
            </div>
          )}
          {hasMore && <button type="button" className="winner-load-more" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? t("loadingMore") : t("loadMore")}
          </button>}
        </section>
      )}
    </main>
  );
}
