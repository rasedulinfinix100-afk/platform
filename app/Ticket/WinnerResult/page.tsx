"use client";

import { useEffect, useState } from "react";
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
  { label: "1st Winner", value: "first" },
  { label: "2nd Winner", value: "second" },
  { label: "3rd Winner", value: "third" },
] as const;

type WinnerRecord = {
  winner_name: string;
  ticket_numbers: number[];
  ticket_id: string;
  ticket_price_bdt_atomic: number;
  prize_amount_bdt_atomic: number | null;
  winner_rank: string;
  draw_name: string;
  draw_at: string;
  historical?: boolean;
  generated_reference?: boolean;
  reference_source?: string | null;
};

const money = (atomic: number | null | undefined) =>
  "৳" + new Intl.NumberFormat("en-BD", { maximumFractionDigits: 2 }).format((atomic ?? 0) / 100);

const dateLabel = (value: string) => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hour12: true, timeZone: "Asia/Dhaka",
  }).format(date) + " (BDT)";
};

export default function WinnerResultPage() {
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
        if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Unable to load winner results.");
        return result as { winners?: WinnerRecord[]; has_more?: boolean };
      })
      .then((result) => {
        if (!active) return;
        setWinners(Array.isArray(result.winners) ? result.winners : []);
        setHasMore(Boolean(result.has_more));
        setNextPage(1);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Unable to load winner results.");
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
      if (!response.ok) throw new Error(typeof result.error === "string" ? result.error : "Unable to load more results.");
      setWinners((current) => [...current, ...(Array.isArray(result.winners) ? result.winners : [])]);
      setHasMore(Boolean(result.has_more));
      setNextPage((current) => current + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load more results.");
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <main className="winner-results-page">
      <header className="winner-results-heading">
        <span className="winner-results-eyebrow">LOTTO · OFFICIAL RESULTS</span>
        <h1>Winner Results</h1>
        <p>Browse winners from every draw by ticket price and prize rank.</p>
      </header>

      <section className="winner-filter-panel" aria-label="Choose ticket price">
        <div className="winner-section-title"><span>01</span><h2>Select Ticket Price</h2></div>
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
        <section className="winner-filter-panel" aria-label="Choose winner rank">
          <div className="winner-section-title"><span>02</span><h2>Select Winner Rank</h2></div>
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

      {price === null && <div className="winner-empty-state">Select a ticket price to view its winners.</div>}
      {price !== null && rank === null && <div className="winner-empty-state">Now select 1st, 2nd or 3rd Winner.</div>}
      {loading && <div className="winner-status"><span className="winner-spinner" />Loading winner results…</div>}
      {error && <div className="winner-status winner-error" role="alert">{error}</div>}

      {price !== null && rank !== null && !loading && !error && (
        <section className="winner-list-section" aria-live="polite">
          <div className="winner-list-heading">
            <div><span className="winner-results-eyebrow">RESULT ARCHIVE</span><h2>{RANKS.find((item) => item.value === rank)?.label} · {TICKET_PRICES.find((item) => item.atomic === price)?.label}</h2></div>
            <span className="winner-count">{winners.length} {winners.length === 1 ? "Winner" : "Winners"}</span>
          </div>
          {winners.length === 0 ? (
            <div className="winner-empty-state winner-no-results">No Winner Found</div>
          ) : (
            <div className="winner-record-list">
              {winners.map((winner, index) => (
                <article className="winner-record-card" key={winner.ticket_id || index}>
                  <div className="winner-record-top">
                    <span className="winner-serial">#{String(index + 1).padStart(3, "0")}</span>
                    <span className="winner-prize">{money(winner.prize_amount_bdt_atomic)}</span>
                  </div>
                  <h3>{winner.winner_name}</h3>{winner.historical && <span className="winner-historical-label">Historical Record</span>}
                  <div className="winner-record-grid">
                    <div><span>{winner.generated_reference ? "Generated Archive Numbers" : "Ticket Number"}</span><strong>{winner.ticket_numbers.length ? winner.ticket_numbers.join(" · ") : winner.historical ? "Not recorded (historical)" : "—"}</strong></div>
                    <div><span>{winner.generated_reference ? "Archive Reference ID" : "Ticket ID"}</span><strong className="winner-ticket-id">{winner.ticket_id || (winner.historical ? "Not available (historical)" : "—")}</strong></div>
                    <div><span>Ticket Price</span><strong>{money(winner.ticket_price_bdt_atomic)}</strong></div>
                    <div><span>Draw</span><strong>{winner.draw_name}</strong></div>
                  </div>
                  {winner.generated_reference && <p className="winner-historical-reference-note">System-generated archive reference only. These numbers and ID were not recovered from the original notebook or ticket.</p>}
                  <div className="winner-draw-date"><span>{winner.historical ? "Winner Date" : "Draw Date"}</span><strong>{dateLabel(winner.draw_at)}</strong></div>
                </article>
              ))}
            </div>
          )}
          {hasMore && <button type="button" className="winner-load-more" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? "Loading…" : "Load More Winners"}
          </button>}
        </section>
      )}
    </main>
  );
}
