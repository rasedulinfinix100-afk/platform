"use client";

import Link from "next/link";
import { MenuDrawer } from "./MenuDrawer";
import { PremiumIcon } from "./PremiumIcon";
import { ProfileFooterLink } from "./ProfileFooterLink";
import { useAuth } from "./AuthProvider";
import { useCallback, useEffect, useState } from "react";
import { financialRequest, fromAtomic } from "@/lib/financialApi";

export function SiteShell({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isReady } = useAuth();
  const [balance, setBalance] = useState<number | null>(null);

  const refreshBalance = useCallback(async () => {
    try {
      const result = await financialRequest<{
        wallet: Array<{ currency: "BDT" | "USDT"; available_atomic: number }>;
      }>({ action: "wallet.get" });
      const bdtWallet = result.wallet?.find(item => item.currency === "BDT");
      setBalance(bdtWallet?.available_atomic ?? 0);
    } catch {
      // Keep the last successfully loaded balance visible during temporary network errors.
    }
  }, []);

  useEffect(() => {
    if (!isReady || !isAuthenticated) {
      setBalance(null);
      return;
    }

    let active = true;
    const load = async () => {
      if (!active) return;
      await refreshBalance();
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
          {isReady && isAuthenticated && (
            <span
              className="header-balance"
              title="Available BDT wallet balance"
              aria-label="Available BDT wallet balance"
            >
              <PremiumIcon name="wallet" size={17} />
              <strong>{balance === null ? "৳ —" : "৳ " + fromAtomic(balance, "BDT")}</strong>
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
