"use client";
import {useCallback,useEffect,useState} from "react";
import {AuthGate} from "@/components/AuthGate";
import {SiteShell} from "@/components/SiteShell";
import {currencyRequest} from "@/lib/currencyApi";
import {fromAtomic,type Currency} from "@/lib/financialApi";
import "./page.css";
type Purchase={id:string;reference_no:string;draw_id:string;ticket_price_bdt_atomic:number;prize_pool_bdt_atomic:number;charged_currency:Currency;charged_amount_atomic:number;rate_bdt_per_usdt_snapshot:number|null;created_at:string;ticket_purchase_numbers:{number:number}[];ticket_draws:{draw_name:string;draw_at:string}|null};
export default function MyTicketPage(){
 const [items,setItems]=useState<Purchase[]>([]);const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 const load=useCallback(async()=>{setLoading(true);setError("");try{const r=await currencyRequest<{purchases:Purchase[]}>({action:"ticket.purchases.mine"});setItems(r.purchases||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load your ticket history.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 return <AuthGate><SiteShell><main className="my-ticket-page"><header className="my-ticket-heading"><span className="eyebrow">WALLET · TICKET RECORDS</span><h1>My Tickets</h1><p>Purchase records show the original charged currency and saved rate. Historical amounts never change when the exchange rate is updated.</p></header>
 {error&&<p className="my-ticket-error" role="alert">{error}</p>}
 {loading?<p className="my-ticket-empty">Loading your ticket records…</p>:items.length===0?<section className="my-ticket-empty"><strong>No ticket purchases yet</strong><p>Your confirmed ticket purchases will appear here.</p></section>:<div className="my-ticket-list">{items.map(item=><article className="my-ticket-card" key={item.id}>
  <div className="my-ticket-card-head"><div><span>REFERENCE</span><strong>{item.reference_no}</strong></div><time>{new Date(item.created_at).toLocaleString("en-BD",{timeZone:"Asia/Dhaka"})}</time></div>
  <div className="my-ticket-draw"><strong>{item.ticket_draws?.draw_name||"Ticket Draw"}</strong><span>{item.ticket_draws?.draw_at?new Date(item.ticket_draws.draw_at).toLocaleString("en-BD",{timeZone:"Asia/Dhaka"}):"Draw time unavailable"}</span></div>
  <div className="my-ticket-numbers">{(item.ticket_purchase_numbers||[]).map(n=><span key={n.number}>{n.number}</span>)}</div>
  <div className="my-ticket-finance"><div><span>Charged amount</span><strong>{fromAtomic(item.charged_amount_atomic,item.charged_currency)} {item.charged_currency}</strong></div><div><span>Ticket base price</span><strong>৳{fromAtomic(item.ticket_price_bdt_atomic,"BDT")}</strong></div><div><span>Prize pool base</span><strong>৳{fromAtomic(item.prize_pool_bdt_atomic,"BDT")}</strong></div></div>
  {item.charged_currency==="USDT"&&item.rate_bdt_per_usdt_snapshot&&<small className="my-ticket-rate">Saved purchase rate: 1 USDT = {Number(item.rate_bdt_per_usdt_snapshot).toLocaleString("en-BD")} BDT</small>}
 </article>)}</div>}
 <button className="my-ticket-refresh" type="button" onClick={()=>void load()} disabled={loading}>Refresh records</button>
 </main></SiteShell></AuthGate>;
}
