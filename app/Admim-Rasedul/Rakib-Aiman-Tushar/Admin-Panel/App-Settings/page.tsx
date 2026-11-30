"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {currencyRequest,type CurrencyRate} from "@/lib/currencyApi";
import "./page.css";

type RateRow={id:string;rate_bdt_per_usdt:number;change_note:string|null;created_at:string};
const money=(atomic:number)=>"৳"+(Number(atomic)/100).toLocaleString("en-BD",{maximumFractionDigits:2});
export default function AppSettings(){
 const [rate,setRate]=useState<CurrencyRate>(null);const [history,setHistory]=useState<RateRow[]>([]);
 const [rateInput,setRateInput]=useState("");const [note,setNote]=useState("");
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{try{const [r,h]=await Promise.all([
  currencyRequest<{rate:CurrencyRate}>({action:"currency.rate.get"}),
  currencyRequest<{history:RateRow[]}>({action:"currency.rate.history"})
 ]);setRate(r.rate);setHistory(h.history||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load settings.");}},[]);
 useEffect(()=>{void load();},[load]);
 async function saveRate(e:FormEvent){e.preventDefault();setBusy(true);setError("");setNotice("");try{const r=await currencyRequest<{rate:CurrencyRate}>({action:"currency.rate.set",rate_bdt_per_usdt:rateInput,change_note:note});setRate(r.rate);setRateInput("");setNote("");setNotice("Rate saved. New purchases use this rate; historical purchases stay unchanged.");await load();}catch(e){setError(e instanceof Error?e.message:"Rate save failed.");}finally{setBusy(false);}}
 return <main className="currency-admin-page">
  <header><span className="eyebrow">ADMINISTRATION · PLATFORM</span><h1>Currency Settings</h1><p>Manage the BDT to USDT exchange rate and review its change history.</p></header>
  {error&&<p className="settings-alert error" role="alert">{error}</p>}{notice&&<p className="settings-alert" role="status">{notice}</p>}
  <section className="settings-card"><h2>Manual Exchange Rate</h2><p>Ticket prices and prize pools remain BDT base values. USDT display and new purchases use this rate. Wallet balances are never converted.</p><strong className="current-rate">{rate?"1 USDT = "+Number(rate.rate_bdt_per_usdt).toLocaleString("en-BD")+" BDT":"Rate not configured"}</strong><form onSubmit={saveRate}><label>BDT per 1 USDT<input required inputMode="decimal" pattern="[0-9]+(\\.[0-9]{1,6})?" value={rateInput} onChange={e=>setRateInput(e.target.value)}/></label><label>Change note<input maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label><button disabled={busy||!rateInput.trim()}>Save Rate</button></form></section>
  <section className="settings-card"><h2>Rate Audit History</h2>{history.length===0?<p>No rate history.</p>:history.map(h=><article className="history-row" key={h.id}><b>1 USDT = {Number(h.rate_bdt_per_usdt).toLocaleString("en-BD")} BDT</b><small>{new Date(h.created_at).toLocaleString("en-BD")}</small>{h.change_note&&<small>{h.change_note}</small>}</article>)}</section>
 </main>;
}
