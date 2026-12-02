"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {currencyRequest} from "@/lib/currencyApi";
import "./page.css";

type RateRow={id:string;rate_bdt_per_usdt:number;change_note:string|null;created_at:string};
export default function AppSettings(){
 const [history,setHistory]=useState<RateRow[]>([]);
const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{try{const h=await currencyRequest<{history:RateRow[]}>({action:"currency.rate.history"});setHistory(h.history||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load settings.");}},[]);
 useEffect(()=>{void load();},[load]);
 return <main className="currency-admin-page">
  <header><span className="eyebrow">ADMINISTRATION · PLATFORM</span><h1>Currency History</h1><p>The platform now operates in BDT only. Previous exchange-rate records are retained for historical audit purposes.</p></header>
  {error&&<p className="settings-alert error" role="alert">{error}</p>}{notice&&<p className="settings-alert" role="status">{notice}</p>}
  <section className="settings-card"><h2>Rate Audit History</h2>{history.length===0?<p>No rate history.</p>:history.map(h=><article className="history-row" key={h.id}><b>1 USDT = {Number(h.rate_bdt_per_usdt).toLocaleString("en-BD")} BDT</b><small>{new Date(h.created_at).toLocaleString("en-BD")}</small>{h.change_note&&<small>{h.change_note}</small>}</article>)}</section>
 </main>;
}
