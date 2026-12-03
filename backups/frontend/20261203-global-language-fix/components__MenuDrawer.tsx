"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { PremiumIcon } from "./PremiumIcon";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { useLanguage } from "./LanguageProvider";
import { useAuth } from "./AuthProvider";

const items = [
  { label: "deposit", href: "/Client/Wallets/Deposit/", icon: "deposit" as const, public: false },
  { label: "withdrawal", href: "/Client/Wallets/Withdrawal/", icon: "withdrawal" as const, public: false },
  { label: "transactions", href: "/Client/Auth/Transactions/", icon: "transactions" as const, public: false },
  { label: "My Tickets", href: "/Ticket/MyTicket/", icon: "ticket" as const, public: false },
  { label: "Service Gov Fee", href: "/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/Service-Gov-Fee/", icon: "chart" as const, public: false },
  { label: "policies", href: "/Policies/", icon: "policy" as const, public: true },
  { label: "support", href: "/Suppor-Trick/", icon: "support" as const, public: true },
];

export function MenuDrawer() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  const { isAuthenticated, isReady, logout } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const loggedIn = isReady && isAuthenticated;
  const visibleItems = items.filter(item => item.public || loggedIn);

  useEffect(() => { setMounted(true); }, []);

  useEffect(() => {
    if (!open) return;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = old;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const close = () => setOpen(false);
  const drawer = open && mounted ? createPortal(
    <div className="menu-overlay" role="presentation" onMouseDown={close}>
      <section
        className="menu-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Main menu"
        onMouseDown={event => event.stopPropagation()}
      >
        <div className="menu-top">
          <div className="menu-brand"><span>LOTTO</span></div>
          <button className="menu-close" type="button" onClick={close} aria-label="Close menu">
            <PremiumIcon name="close" size={26}/>
          </button>
        </div>

        <nav className="drawer-links">
          {visibleItems.map(item => (
            <Link href={item.href} key={item.label} onClick={close}>
              <span className="drawer-icon"><PremiumIcon name={item.icon} size={22}/></span>
              <strong>{item.label === "Service Gov Fee" ? item.label : t(item.label)}</strong>
              <PremiumIcon name="chevron" size={18} className="drawer-chevron"/>
            </Link>
          ))}
        </nav>

        {loggedIn && (
          <div className="drawer-language">
            <span>{t("language")}</span>
            <LanguageSwitcher/>
          </div>
        )}

        <div className="drawer-bottom">
          {logoutError && <p className="auth-message" role="alert">{logoutError}</p>}
          {loggedIn && (
            <button
              className="logout-button"
              type="button"
              onClick={async () => {
                setLogoutError("");
                try {
                  await logout();
                  close();
                  router.push("/Client/Auth/Login/");
                } catch (error) {
                  setLogoutError(error instanceof Error ? error.message : "Could not log out. Please try again.");
                }
              }}
            >
              <PremiumIcon name="logout" size={20}/>
              {t("logout")}
            </button>
          )}
          <small className="drawer-version">LOTTO · ACCOUNT MENU</small>
        </div>
      </section>
    </div>,
    document.body
  ) : null;

  return (
    <>
      <button className="menu-trigger" type="button" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}>
        <PremiumIcon name="menu" size={24}/>
      </button>
      {drawer}
    </>
  );
}
