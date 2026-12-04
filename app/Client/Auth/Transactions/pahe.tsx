"use client";
import {useCallback,useEffect,useState} from "react";
import {SiteShell} from "@/components/SiteShell";
import {AuthGate} from "@/components/AuthGate";
import {PremiumIcon} from "@/components/PremiumIcon";
import {financialRequest,fromAtomic,type FinancialRecord,type Currency} from "@/lib/financialApi";
import {currencyRequest} from "@/lib/currencyApi";
import {useLanguage} from "@/components/LanguageProvider";
import "./pahe.css";

type Tab="Deposit"|"Withdrawal"|"Ticket Transaction"|"USDT";
type HistoryRecord=FinancialRecord & {history_type:"Deposit"|"Withdrawal"};
type Purchase={id:string;reference_no:string;draw_id:string;ticket_price_bdt_atomic:number;prize_pool_bdt_atomic:number;charged_currency:Currency;charged_amount_atomic:number;rate_bdt_per_usdt_snapshot:number|null;created_at:string;ticket_purchase_numbers:{number:number}[];ticket_draws:{draw_name:string;draw_at:string}|null};
const tabs: {label:Tab;icon:"deposit"|"withdrawal"|"transactions"|"transactions"}[]=[
 {label:"Deposit",icon:"deposit"},
 {label:"Withdrawal",icon:"withdrawal"},
 {label:"Ticket Transaction",icon:"transactions"},
 {label:"USDT",icon:"transactions"}
];
export default function TransactionsContent(){
 const {t,language}=useLanguage();
 const locale=language==="bn"?"bn-BD":"en-BD";
 const [activeTab,setActiveTab]=useState<Tab>("Deposit");
 const [records,setRecords]=useState<HistoryRecord[]>([]);
 const [tickets,setTickets]=useState<Purchase[]>([]);
 const [loading,setLoading]=useState(false);
 const [error,setError]=useState("");
 const loadHistory=useCallback(async(tab:Tab)=>{
  setLoading(true);setError("");
  try{
   if(tab==="Ticket Transaction"){
    const result=await currencyRequest<{purchases:Purchase[]}>({action:"ticket.purchases.mine"});
    setTickets(result.purchases??[]);
   }else{
    const loadDeposits=tab==="Deposit"||tab==="USDT";
    const loadWithdrawals=tab==="Withdrawal"||tab==="USDT";
    const [deposits,withdrawals]=await Promise.all([
     loadDeposits?financialRequest<{records:FinancialRecord[]}>({action:"deposit.mine"}):Promise.resolve({records:[] as FinancialRecord[]}),
     loadWithdrawals?financialRequest<{records:FinancialRecord[]}>({action:"withdrawal.mine"}):Promise.resolve({records:[] as FinancialRecord[]})
    ]);
    const combined=[
     ...(deposits.records??[]).filter(record=>tab!=="USDT"||record.currency==="USDT").map(record=>({...record,history_type:"Deposit" as const})),
     ...(withdrawals.records??[]).filter(record=>tab!=="USDT"||record.currency==="USDT").map(record=>({...record,history_type:"Withdrawal" as const}))
    ].sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime());
    setRecords(combined);
   }
  }catch(e){setError(e instanceof Error?e.message:t("transactionLoadError"));}
  finally{setLoading(false);}
 },[t]);
 useEffect(()=>{void loadHistory(activeTab);},[activeTab,loadHistory]);
 const statusLabel=(status:string)=>{const map:Record<string,string>={pending:"statusPending",approved:"statusApproved",rejected:"statusRejected",paid:"statusPaid",failed:"statusFailed",hold:"statusHold",completed:"statusCompleted",cancelled:"statusCancelled"};const key=map[status.toLowerCase().replace(/_/g," ")];return key?t(key):status.replace(/_/g," ");};
 const isTicket=activeTab==="Ticket Transaction";
 return <AuthGate><SiteShell>
  <nav className="transactions-quick-actions" aria-label={t("transactionTypes")}>
   {tabs.map(tab=><button type="button" key={tab.label} className={activeTab===tab.label?"active":""} aria-pressed={activeTab===tab.label} onClick={()=>setActiveTab(tab.label)}>
    {tab.label==="USDT"?<span className="transactions-usdt-symbol" aria-hidden="true">₮</span>:<PremiumIcon name={tab.icon} size={19}/>}<span>{tab.label==="Deposit"?t("depositLabel"):tab.label==="Withdrawal"?t("withdrawalLabel"):tab.label==="Ticket Transaction"?t("ticketTransaction"):t("usdt")}</span>
   </button>)}
  </nav>
  <section className="usdt-history" aria-labelledby="transaction-history-title">
   <header className="usdt-history-heading"><div><span className="usdt-history-eyebrow">{activeTab==="USDT"?t("cryptoUsdt"):activeTab==="Ticket Transaction"?t("ticketPurchaseRecords"):t("walletHistory").replace("{type}",activeTab==="Deposit"?t("depositLabel"):t("withdrawalLabel"))}</span><h2 id="transaction-history-title">{activeTab==="USDT"?t("usdtHistory"):activeTab==="Ticket Transaction"?t("ticketTransactionHistory"):activeTab==="Deposit"?t("depositHistory"):t("withdrawalHistory")}</h2><p>{activeTab==="USDT"?t("usdtDepositsWithdrawals"):activeTab==="Ticket Transaction"?t("confirmedTicketPurchases"):t("yourRecords")}</p></div><button type="button" onClick={()=>void loadHistory(activeTab)} disabled={loading} aria-label={t("refreshHistory")}>↻</button></header>
   {loading?<p className="usdt-history-message">{t("loadingHistory")}</p>:error?<p className="usdt-history-message is-error" role="alert">{error}</p>:isTicket?
    tickets.length===0?<p className="usdt-history-message">{t("noTicketRecords")}</p>:<div className="usdt-history-list">{tickets.map(ticket=><article className="usdt-history-item" key={ticket.id}>
     <div className="usdt-history-item-top"><strong>{ticket.ticket_draws?.draw_name||t("ticketPurchase")}</strong><span className="usdt-history-status status-approved">{t("confirmed")}</span></div>
     <div className="usdt-history-amount">{fromAtomic(ticket.charged_amount_atomic,ticket.charged_currency)} <span>{ticket.charged_currency}</span></div>
     <div className="usdt-history-meta"><span>{t("referenceShort")} {ticket.reference_no}</span><time>{new Date(ticket.created_at).toLocaleString(locale,{timeZone:"Asia/Dhaka"})}</time></div>
     <div className="usdt-history-meta"><span>{t("ticketPrice")}: ৳{fromAtomic(ticket.ticket_price_bdt_atomic,"BDT")}</span><span>{t("numbers")}: {(ticket.ticket_purchase_numbers??[]).map(n=>n.number).join(", ")||"—"}</span></div>
    </article>)}</div>:
    records.length===0?<p className="usdt-history-message">{t("noTransactionRecordsFor").replace("{type}",activeTab==="USDT"?"USDT":activeTab==="Deposit"?t("depositLabel").toLowerCase():t("withdrawalLabel").toLowerCase())}</p>:<div className="usdt-history-list">{records.map(record=><article className="usdt-history-item" key={record.id}>
     <div className="usdt-history-item-top"><strong>{record.history_type==="Deposit"?t("depositLabel"):t("withdrawalLabel")}</strong><span className={"usdt-history-status status-"+record.status.toLowerCase().replace(/[^a-z0-9]+/g,"-")}>{statusLabel(record.status)}</span></div>
     <div className="usdt-history-amount">{record.history_type==="Deposit"?"+":"−"}{fromAtomic(record.amount_atomic,record.currency)} <span>{record.currency}</span></div>
     <div className="usdt-history-meta"><span>{t("referenceShort")} {record.reference_no}</span><time dateTime={record.created_at}>{new Date(record.created_at).toLocaleString(locale,{timeZone:"Asia/Dhaka"})}</time></div>
     <div className="usdt-history-meta"><span>{record.payment_method}{record.payment_channel?" · "+record.payment_channel:""}{record.network?" · "+record.network:""}</span></div>
    </article>)}</div>}
  </section>
 </SiteShell></AuthGate>
}
