"use client";
import Link from "next/link";
import { MenuDrawer } from "./MenuDrawer";
import { PremiumIcon } from "./PremiumIcon";
import { ProfileFooterLink } from "./ProfileFooterLink";
import { useAuth } from "./AuthProvider";
import { useCallback, useEffect, useState } from "react";
import { financialRequest, fromAtomic } from "@/lib/financialApi";
import { useLanguage } from "./LanguageProvider";
import { NotificationBell } from "./NotificationBell";
export function SiteShell({ children }: { children: React.ReactNode }) {
 const { isAuthenticated, isReady } = useAuth();
 const { t } = useLanguage();
 const [balance,setBalance]=useState<number|null>(null);
 const [balanceLoading,setBalanceLoading]=useState(true);
 const refreshBalance=useCallback(async():Promise<number|null>=>{
  try{const result=await financialRequest<{wallet:Array<{currency:"BDT"|"USDT";available_atomic:number}>}>({action:"wallet.get"});return result.wallet?.find(item=>item.currency==="BDT")?.available_atomic??0;}catch{return null;}
 },[]);
 useEffect(()=>{
  if(!isReady||!isAuthenticated){setBalance(null);setBalanceLoading(false);return;}
  let active=true;
  const load=async()=>{const next=await refreshBalance();if(!active)return;if(next!==null)setBalance(next);setBalanceLoading(false);};
  const onVisibilityChange=()=>{if(document.visibilityState==="visible")void load();};
  setBalanceLoading(balance===null);void load();
  const interval=window.setInterval(()=>{if(document.visibilityState==="visible")void load();},30000);
  window.addEventListener("focus",load);window.addEventListener("lotto:wallet-refresh",load);document.addEventListener("visibilitychange",onVisibilityChange);
  return()=>{active=false;window.clearInterval(interval);window.removeEventListener("focus",load);window.removeEventListener("lotto:wallet-refresh",load);document.removeEventListener("visibilitychange",onVisibilityChange);};
 },[isAuthenticated,isReady,refreshBalance]);
 return <div className="site-shell"><header className="site-header"><Link href="/" className="brand">Lotto</Link><div className="header-actions"><NotificationBell />{isReady&&isAuthenticated&&<span className="header-balance" title={t("availableWalletTitle")} aria-label={t("availableWalletTitle")}><PremiumIcon name="wallet" size={17}/>{balanceLoading?<span className="balance-skeleton" aria-label="Loading balance"/>:<strong>{balance===null?"৳ —":"৳ "+fromAtomic(balance,"BDT")}</strong>}</span>}<MenuDrawer /></div></header><main className="page-wrap">{children}</main><nav className="bottom-nav" aria-label={t("mainNavigation")}><Link href="/"><PremiumIcon name="home" size={25}/><span>{t("home")}</span></Link><Link href="/Ticket/Chart/"><PremiumIcon name="lottery" size={25}/><span>{t("ticket")}</span></Link><Link href="/Ticket/Chack/"><PremiumIcon name="ticket" size={25}/><span>{t("check")}</span></Link><Link href="/Ticket/WinnerResult/"><PremiumIcon name="results" size={25}/><span>{t("resultsNav")}</span></Link><ProfileFooterLink /></nav></div>;
}