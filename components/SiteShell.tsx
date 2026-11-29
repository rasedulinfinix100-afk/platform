"use client";

import Link from "next/link";
import { MenuDrawer } from "./MenuDrawer";
import { PremiumIcon } from "./PremiumIcon";
import { ProfileFooterLink } from "./ProfileFooterLink";
import { useAuth } from "./AuthProvider";
import { useEffect, useState } from "react";
import { financialRequest, fromAtomic } from "@/lib/financialApi";

export function SiteShell({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, isReady } = useAuth();
  const [balance, setBalance] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    if (!isReady || !isAuthenticated) { setBalance(null); return; }
    financialRequest<{ wallet: Array<{ currency: "BDT" | "USDT"; available_atomic: number }> }>({ action: "wallet.get" })
      .then(result => { if (active) setBalance(result.wallet.find(item => item.currency === "BDT")?.available_atomic ?? 0); })
      .catch(() => { if (active) setBalance(null); });
    return () => { active = false; };
  }, [isAuthenticated, isReady]);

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
