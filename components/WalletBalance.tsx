"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { PremiumIcon } from "@/components/PremiumIcon";
import { financialRequest, fromAtomic } from "@/lib/financialApi";
import { useLanguage } from "@/components/LanguageProvider";

export function WalletBalance() {
  const { isAuthenticated, isReady } = useAuth();
  const { t } = useLanguage();
  const [balance, setBalance] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (): Promise<number | null> => {
    try {
      const result = await financialRequest<{
        wallet: Array<{ currency: "BDT" | "USDT"; available_atomic: number }>;
      }>({ action: "wallet.get" });
      return result.wallet?.find(item => item.currency === "BDT")?.available_atomic ?? 0;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (!isReady || !isAuthenticated) {
      setBalance(null);
      setLoading(false);
      return;
    }
    let active = true;
    const load = async () => {
      const next = await refresh();
      if (!active) return;
      if (next !== null) setBalance(next);
      setLoading(false);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") void load();
    };
    setLoading(true);
    void load();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 30_000);
    window.addEventListener("focus", load);
    window.addEventListener("lotto:wallet-refresh", load);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("focus", load);
      window.removeEventListener("lotto:wallet-refresh", load);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isAuthenticated, isReady, refresh]);

  if (!isReady || !isAuthenticated) return null;
  return (
    <span className="header-balance" title={t("availableWalletTitle")} aria-label={t("availableWalletTitle")}>
      <PremiumIcon name="wallet" size={17} />
      {loading ? (
        <span className="balance-skeleton" aria-label="Loading balance" />
      ) : (
        <strong>{balance === null ? "৳ —" : "৳ " + fromAtomic(balance, "BDT")}</strong>
      )}
    </span>
  );
}
