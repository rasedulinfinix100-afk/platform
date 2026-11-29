"use client";

import Link from "next/link";
import { MenuDrawer } from "./MenuDrawer";
import { PremiumIcon } from "./PremiumIcon";
import { ProfileFooterLink } from "./ProfileFooterLink";
import { useAuth } from "./AuthProvider";
import { useCallback, useEffect, useState } from "react";
import { financialRequest, fromAtomic, type Currency } from "@/lib/financialApi";
import { useCurrency } from "./CurrencyProvider";
import { CurrencySelector } from "./CurrencySelector";

export function SiteShell({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isReady } = useAuth();
  const [balances, setBalances] = useState<Record<Currency, number | null>>({ BDT: null, USDT: null });
  const { currency } = useCurrency();

  const refreshBalance = useCallback(async (): Promise<Record<Currency, number> | null> => {
    try {
      const result = await financialRequest<{
        wallet: Array<{ currency: "BDT" | "USDT"; available_atomic: number }>;
      }>({ action: "wallet.get" });
      return { BDT: result.wallet?.find(item => item.currency === "BDT")?.available_atomic ?? 0, USDT: result.wallet?.find(item => item.currency === "USDT")?.available_atomic ?? 0 };
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (!isReady || !isAuthenticated) {
      setBalances({ BDT: null, USDT: null });
      return;
    }

    let active = true;
    const load = async () => {
      const nextBalances = await refreshBalance();
      if (active && nextBalances) setBalances(nextBalances);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void load();
    };

    void load();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 30_000);
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isAuthenticated, isReady, refreshBalance]);

  return (
    <div className="site-shell">
      <header className="site-header">
        <Link href="/" className="brand">Lotto</Link>
        <div className="header-actions">
          <CurrencySelector compact />
          {isReady && isAuthenticated && (
            <span className="header-balance" title={`Available ${currency} wallet balance`} aria-label={`Available ${currency} wallet balance`}>
              <PremiumIcon name="wallet" size={17} />
              <strong>{balances[currency] === null ? `${currency} —` : (currency === "BDT" ? "৳ " : "₮ ") + fromAtomic(balances[currency]!, currency)}</strong>
            </span>
          )}
          <MenuDrawer />
        </div>
      </header>
      <main className="page-wrap">{children}</main>
      <nav className="bottom-nav" aria-label="Main navigation">
        <Link href="/"><PremiumIcon name="home" size={25}/><span>Home</span></Link>
        <Link href="/Ticket/Chart/"><PremiumIcon name="lottery" size={25}/><span>Ticket</span></Link>
        <Link href="/Ticket/Chack/"><PremiumIcon name="ticket" size={25}/><span>Chack</span></Link>
        <Link href="/Ticket/WinnerResult/"><PremiumIcon name="results" size={25}/><span>Results</span></Link>
        <ProfileFooterLink />
      </nav>
    </div>
  );
}
