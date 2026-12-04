"use client";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {SiteShell} from "@/components/SiteShell";
import {useLanguage} from "@/components/LanguageProvider";
import {useCurrency} from "@/components/CurrencyProvider";
import {currencyRequest,convertBdtAtomicToDisplay,formatCurrencyAmount,type CurrencyRate} from "@/lib/currencyApi";
import type {Currency} from "@/lib/financialApi";
import "../chart.css";
type Tier={price_bdt_atomic:number;prize_pool_bdt_atomic:number;first_prize_bdt_atomic:number;second_prize_bdt_atomic:number;third_prize_bdt_atomic:number;enabled:boolean};
type Draw={id:string;draw_name:string;draw_at:string;status:string};
type DrawView=Draw&{tiers:Tier[]};
const images:Record<number,string>={1000:"/platform/images/tickets/ticket-1000.webp",500:"/platform/images/tickets/ticket-500.webp",200:"/platform/images/tickets/ticket-200.webp",100:"/platform/images/tickets/ticket-100.webp",50:"/platform/images/tickets/ticket-50.webp",20:"/platform/images/tickets/ticket-20.webp",10:"/platform/images/tickets/ticket-10.webp"};
function amount(atomic:number,currency:Currency,rate:CurrencyRate,locale:string){const n=convertBdtAtomicToDisplay(atomic,currency,rate);return n===null?(locale==="bn-BD"?"রেট নির্ধারণ করা হয়নি":"Rate not set"):(currency==="BDT"?"৳":"₮")+formatCurrencyAmount(n,currency,locale);}
function countdown(target:string,now:number){let seconds=Math.max(0,Math.floor((new Date(target).getTime()-(now||Date.now()))/1000));const days=Math.floor(seconds/86400);seconds%=86400;const hours=Math.floor(seconds/3600);seconds%=3600;const minutes=Math.floor(seconds/60);const secs=seconds%60;return [days,hours,minutes,secs].map(v=>String(v).padStart(2,"0"));}
function Timer({target,now}:{target:string;now:number}){const {t,language}=useLanguage();const parts=countdown(target,now);const labels=language==="bn"?["দিন","ঘণ্টা","মিনিট","সেকেন্ড"]:["DAYS","HRS","MIN","SEC"];return <span className="ticket-countdown" aria-label={t("drawCountdown")}>{parts.map((v,i)=><span className="ticket-countdown-unit" key={i}><strong>{language==="bn"?Number(v).toLocaleString("bn-BD"):v}</strong><small>{labels[i]}</small></span>)}</span>}
export default function TicketChartPage(){
 const {t,language}=useLanguage();const locale=language==="bn"?"bn-BD":"en-BD";
 const {currency}=useCurrency();const [draws,setDraws]=useState<DrawView[]>([]);const [rate,setRate]=useState<CurrencyRate>(null);const [now,setNow]=useState(0);const [error,setError]=useState("");const [loading,setLoading]=useState(true);
 const load=useCallback(async()=>{setLoading(true);setError("");try{const d=await currencyRequest<{draws:Draw[]}>({action:"ticket.draws.list"});const available=[...(d.draws||[])].sort((a,b)=>new Date(a.draw_at).getTime()-new Date(b.draw_at).getTime());const views=await Promise.all(available.map(async draw=>{const t=await currencyRequest<{tiers:Tier[];rate:CurrencyRate}>({action:"ticket.tiers.list",draw_id:draw.id});return {...draw,tiers:t.tiers||[]};}));setDraws(views);const r=await currencyRequest<{rate:CurrencyRate}>({action:"currency.rate.get"});setRate(r.rate);}catch(e){setError(e instanceof Error?e.message:t("ticketLoadError"));}finally{setLoading(false);}},[t]);
 useEffect(()=>{void load();const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer);},[load]);
 return <SiteShell><main className="ticket-chart-page" aria-label={t("ticketChartTitle")}>
  {error&&<p className="ticket-chart-error" role="alert">{error}</p>}
  {!loading&&!draws.length&&<section className="ticket-chart-empty"><strong>{t("noUpcomingDraws")}</strong><p>{t("drawAdminHelp")}</p></section>}
  {loading?<p>{t("loadingDraws")}</p>:<div className="ticket-draw-list">{draws.map((draw,index)=><section className="ticket-draw-section" key={draw.id}>
   
   {draw.tiers.length===0?<div className="ticket-chart-empty"><strong>{t("prizePending")}</strong><p>{t("tierPending")}</p></div>:<div className="ticket-chart-list">{draw.tiers.map(tier=>{const price=tier.price_bdt_atomic/100;const canBuy=draw.status==="open"&&new Date(draw.draw_at).getTime()>Date.now();return <Link className={"ticket-chart-card"+(!canBuy?" is-locked":"")} key={tier.price_bdt_atomic+"-"+draw.id} href={canBuy?"/Ticket/Purchase/?price="+price+"&draw="+draw.id:"#"} aria-disabled={!canBuy} onClick={e=>{if(!canBuy)e.preventDefault();}}>
    <img className="ticket-chart-image" src={images[price]||images[10]} alt={price+" BDT "+t("ticket")} loading="lazy"/>
    <span className="ticket-chart-draw-serial">{t("draw")} {String(index+1).padStart(2,"0")} · {draw.draw_name}</span>
    <Timer target={draw.draw_at} now={now}/>
    <span className="ticket-chart-ranks">{t("first")} {amount(tier.first_prize_bdt_atomic,currency,rate,locale)} · {t("second")} {amount(tier.second_prize_bdt_atomic,currency,rate,locale)} · {t("third")} {amount(tier.third_prize_bdt_atomic,currency,rate,locale)}</span>
   </Link>;})}</div>}
  </section>)}</div>}
 </main></SiteShell>;
}
