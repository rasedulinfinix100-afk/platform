"use client";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {SiteShell} from "@/components/SiteShell";
import {useCurrency} from "@/components/CurrencyProvider";
import {currencyRequest,convertBdtAtomicToDisplay,formatCurrencyAmount,type CurrencyRate} from "@/lib/currencyApi";
import type {Currency} from "@/lib/financialApi";
import "../chart.css";
type Tier={price_bdt_atomic:number;prize_pool_bdt_atomic:number;first_prize_bdt_atomic:number;second_prize_bdt_atomic:number;third_prize_bdt_atomic:number;enabled:boolean};
type Draw={id:string;draw_name:string;draw_at:string;status:string};
const images:Record<number,string>={1000:"/platform/images/tickets/ticket-1000.webp",500:"/platform/images/tickets/ticket-500.webp",200:"/platform/images/tickets/ticket-200.webp",100:"/platform/images/tickets/ticket-100.webp",50:"/platform/images/tickets/ticket-50.webp",20:"/platform/images/tickets/ticket-20.webp",10:"/platform/images/tickets/ticket-10.webp"};
function amount(atomic:number,currency:Currency,rate:CurrencyRate){const n=convertBdtAtomicToDisplay(atomic,currency,rate);return n===null?"Rate not set":(currency==="BDT"?"৳":"₮")+formatCurrencyAmount(n,currency);}
export default function TicketChartPage(){
 const {currency}=useCurrency();const [tiers,setTiers]=useState<Tier[]>([]);const [draws,setDraws]=useState<Draw[]>([]);const [rate,setRate]=useState<CurrencyRate>(null);const [now,setNow]=useState(0);const [error,setError]=useState("");const [loading,setLoading]=useState(true);
 const load=useCallback(async()=>{setLoading(true);setError("");try{const d=await currencyRequest<{draws:Draw[]}>({action:"ticket.draws.list"});const available=d.draws||[];const selected=available.find(x=>x.status==="open")||available[0];setDraws(available);if(selected){const t=await currencyRequest<{tiers:Tier[];rate:CurrencyRate}>({action:"ticket.tiers.list",draw_id:selected.id});setTiers(t.tiers||[]);setRate(t.rate);}else{setTiers([]);setRate(null);}}catch(e){setError(e instanceof Error?e.message:"Could not load ticket information.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer);},[load]);
 const draw=draws.find(d=>d.status==="open")||draws[0];
 return <SiteShell><main className="ticket-chart-page" aria-label="Ticket chart">
  <div className="ticket-chart-heading"><span className="eyebrow">LOTTO · TICKET PRICES</span><h1>Choose Your Ticket</h1><p>Selected wallet: {currency}. BDT base values are converted using the latest admin rate.</p></div>
  {error&&<p className="ticket-chart-error" role="alert">{error}</p>}
  {!loading&&!draw&&<section className="ticket-chart-empty"><strong>Ticket sales are not configured yet.</strong><p>Admin must create a real draw and open sales before tickets can be purchased.</p></section>}
  {draw&&<div className="ticket-draw-banner"><strong>{draw.draw_name}</strong><span>{draw.status==="open"?"Sales Open":"Scheduled"} · {new Date(draw.draw_at).toLocaleString("en-BD",{timeZone:"Asia/Dhaka"})}</span><small>Draw starts in {Math.max(0,Math.floor((new Date(draw.draw_at).getTime()-(now||Date.now()))/1000))} seconds</small></div>}
  {loading?<p>Loading ticket tiers…</p>:draw&&tiers.length===0?<section className="ticket-chart-empty"><strong>Draw prize configuration is pending.</strong><p>Admin must select ticket prices and configure the Prize Pool and First, Second and Third prizes before sales can proceed.</p></section>:<div className="ticket-chart-list">{tiers.map(t=>{const price=t.price_bdt_atomic/100;return <Link className="ticket-chart-card" key={t.price_bdt_atomic} href={draw&&draw.status==="open"?"/Ticket/Purchase/?price="+price+"&draw="+draw.id:"#"} aria-disabled={!draw||draw.status!=="open"} onClick={e=>{if(!draw||draw.status!=="open")e.preventDefault();}}>
   <img className="ticket-chart-image" src={images[price]||images[10]} alt={price+" BDT ticket"} loading="lazy"/>
   <span className="ticket-chart-price">{amount(t.price_bdt_atomic,currency,rate)}</span><span className="ticket-chart-prize">Prize Pool · {amount(t.prize_pool_bdt_atomic,currency,rate)}</span><small className="ticket-chart-ranks">1st {amount(t.first_prize_bdt_atomic,currency,rate)} · 2nd {amount(t.second_prize_bdt_atomic,currency,rate)} · 3rd {amount(t.third_prize_bdt_atomic,currency,rate)}</small>
   {currency==="USDT"&&!rate&&<small>Admin rate required</small>}{(!draw||draw.status!=="open")&&<small>Sales not open</small>}
  </Link>;})}</div>}
 </main></SiteShell>;
}
