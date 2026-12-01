"use client";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {SiteShell} from "@/components/SiteShell";
import {AuthGate} from "@/components/AuthGate";
import {PremiumIcon} from "@/components/PremiumIcon";
import {financialRequest,fromAtomic,type FinancialRecord} from "@/lib/financialApi";
import "./pahe.css";

type UsdtHistoryRecord=FinancialRecord & {history_type:"Deposit"|"Withdrawal"};

const actions=[
 {label:"Deposit",href:"/Client/Wallets/Deposit/",icon:"deposit" as const},
 {label:"Withdrawal",href:"/Client/Wallets/Withdrawal/",icon:"withdrawal" as const},
 {label:"Ticket Transaction",href:"/Ticket/MyTicket/",icon:"transactions" as const}
];

export default function TransactionsContent(){
 const [showUsdt,setShowUsdt]=useState(false);
 const [records,setRecords]=useState<UsdtHistoryRecord[]>([]);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState("");
 const loadUsdtHistory=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const [deposits,withdrawals]=await Promise.all([
    financialRequest<{records:FinancialRecord[]}>({action:"deposit.mine"}),
    financialRequest<{records:FinancialRecord[]}>({action:"withdrawal.mine"})
   ]);
   const combined=[
    ...(deposits.records??[]).filter(record=>record.currency==="USDT").map(record=>({...record,history_type:"Deposit" as const})),
    ...(withdrawals.records??[]).filter(record=>record.currency==="USDT").map(record=>({...record,history_type:"Withdrawal" as const}))
   ].sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime());
   setRecords(combined);
  }catch(e){setError(e instanceof Error?e.message:"Could not load USDT transaction history.");}
  finally{setLoading(false);}
 },[]);
 useEffect(()=>{if(showUsdt)void loadUsdtHistory();},[showUsdt,loadUsdtHistory]);
 return <AuthGate><SiteShell>
  <nav className="transactions-quick-actions" aria-label="Transaction types">
   {actions.map(action=><Link href={action.href} key={action.label}><PremiumIcon name={action.icon} size={19}/><span>{action.label}</span></Link>)}
   <button type="button" className={showUsdt?"active":""} aria-pressed={showUsdt} onClick={()=>setShowUsdt(value=>!value)}><span className="transactions-usdt-symbol" aria-hidden="true">₮</span><span>USDT</span></button>
  </nav>
  {showUsdt&&<section className="usdt-history" aria-labelledby="usdt-history-title">
   <header className="usdt-history-heading"><div><span className="usdt-history-eyebrow">CRYPTO · BEP20</span><h2 id="usdt-history-title">USDT Transaction History</h2><p>Deposit and Withdrawal records together</p></div><button type="button" onClick={()=>void loadUsdtHistory()} disabled={loading} aria-label="Refresh USDT history">↻</button></header>
   {loading?<p className="usdt-history-message">Loading USDT history…</p>:error?<p className="usdt-history-message is-error" role="alert">{error}</p>:records.length===0?<p className="usdt-history-message">No USDT deposit or withdrawal records found.</p>:
    <div className="usdt-history-list">{records.map(record=><article className="usdt-history-item" key={record.id}>
     <div className="usdt-history-item-top"><strong>{record.history_type}</strong><span className={"usdt-history-status status-"+record.status.toLowerCase().replace(/[^a-z0-9]+/g,"-")}>{record.status.replace(/_/g," ")}</span></div>
     <div className="usdt-history-amount">{record.history_type==="Deposit"?"+":"−"}{fromAtomic(record.amount_atomic,"USDT")} <span>USDT</span></div>
     <div className="usdt-history-meta"><span>Ref: {record.reference_no}</span><time dateTime={record.created_at}>{new Date(record.created_at).toLocaleString()}</time></div>
    </article>)}</div>}
  </section>}
 </SiteShell></AuthGate>
}
