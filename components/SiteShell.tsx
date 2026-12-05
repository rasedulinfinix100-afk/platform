"use client";
import Link from "next/link";
import { MenuDrawer } from "./MenuDrawer";
import { PremiumIcon } from "./PremiumIcon";
import { ProfileFooterLink } from "./ProfileFooterLink";
import { useAuth } from "./AuthProvider";
import { WalletBalance } from "./WalletBalance";
import { useLanguage } from "./LanguageProvider";
import { NotificationBell } from "./NotificationBell";
export function SiteShell({ children }: { children: React.ReactNode }) {
 const { isAuthenticated, isReady } = useAuth();
 const { t } = useLanguage();
 return <div className="site-shell"><header className="site-header"><Link href="/" className="brand">Lotto</Link><div className="header-actions"><NotificationBell /><WalletBalance /><MenuDrawer /></div></header><main className="page-wrap">{children}</main><nav className="bottom-nav" aria-label={t("mainNavigation")}><Link href="/"><PremiumIcon name="home" size={25}/><span>{t("home")}</span></Link><Link href="/Ticket/Chart/"><PremiumIcon name="lottery" size={25}/><span>{t("ticket")}</span></Link><Link href="/Ticket/Chack/"><PremiumIcon name="ticket" size={25}/><span>{t("check")}</span></Link><Link href="/Ticket/WinnerResult/"><PremiumIcon name="results" size={25}/><span>{t("resultsNav")}</span></Link><ProfileFooterLink /></nav></div>;
}