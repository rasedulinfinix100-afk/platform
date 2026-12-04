"use client";
import {useEffect,useMemo,useRef,useState} from "react";
import {SiteShell} from "@/components/SiteShell";
import {useRouter} from "next/navigation";
import {useAuth} from "@/components/AuthProvider";
import {useLanguage} from "@/components/LanguageProvider";
import {useCurrency} from "@/components/CurrencyProvider";
import {currencyRequest,convertBdtAtomicToDisplay,formatCurrencyAmount,type CurrencyRate} from "@/lib/currencyApi";
import {financialRequest,type Currency,fromAtomic} from "@/lib/financialApi";
import "./page.css";
const REQUIRED_NUMBERS=11;
const ALL_NUMBERS=Array.from({length:72},(_,i)=>i+1);
type Tier={price_bdt_atomic:number;prize_pool_bdt_atomic:number;first_prize_bdt_atomic:number;second_prize_bdt_atomic:number;third_prize_bdt_atomic:number;enabled:boolean};
type Draw={id:string;draw_name:string;draw_at:string;status:string;number_min:number;number_max:number;numbers_per_purchase:number;ticket_limit?:number;tickets_sold?:number;tickets_remaining?:number};
type Phase="checking"|"success"|"ready";
function display(atomic:number,currency:Currency,rate:CurrencyRate,locale:string){const value=convertBdtAtomicToDisplay(atomic,currency,rate);if(value===null)return locale==="bn-BD"?"রেট নির্ধারণ করা হয়নি":"Rate not configured";return (currency==="BDT"?"৳":"₮")+formatCurrencyAmount(value,currency,locale);}
export default function TicketPurchasePage(){
 const {language,t}=useLanguage();const {isAuthenticated}=useAuth();const {currency}=useCurrency();const router=useRouter();
 const [price,setPrice]=useState(10);const [issuedTicket,setIssuedTicket]=useState<{ticket_code:string;ticket_numbers:number[]}|null>(null);const [tier,setTier]=useState<Tier|null>(null);const [draw,setDraw]=useState<Draw|null>(null);const [rate,setRate]=useState<CurrencyRate>(null);const [balance,setBalance]=useState<number|null>(null);
 const [loader,setLoader]=useState<Phase>("checking");const [numbers,setNumbers]=useState<number[]>([]);const [mode,setMode]=useState<"manual"|"auto">("manual");const [message,setMessage]=useState("");const [messageType,setMessageType]=useState<"error"|"success"|"info">("info");const [confirm,setConfirm]=useState(false);const [busy,setBusy]=useState(false);const purchaseLock=useRef(false);const idempotencyRef=useRef("");
 useEffect(()=>{const p=Number(new URLSearchParams(window.location.search).get("price"));if([10,20,50,100,200,500,1000].includes(p))setPrice(p);const a=window.setTimeout(()=>setLoader("success"),900);const b=window.setTimeout(()=>setLoader("ready"),1500);return()=>{clearTimeout(a);clearTimeout(b);};},[]);
 useEffect(()=>{if(!isAuthenticated)return;let active=true;(async()=>{try{
  const params=new URLSearchParams(window.location.search);const drawId=params.get("draw")||"";
  const [drawResult,rateResult,walletResult]=await Promise.all([
   currencyRequest<{draws:Draw[]}>({action:"ticket.draws.list"}),
   currencyRequest<{rate:CurrencyRate}>({action:"currency.rate.get"}),
   financialRequest<{wallet:Array<{currency:Currency;available_atomic:number}>}>({action:"wallet.get"})
  ]);
  if(!active)return;const foundDraw=(drawResult.draws||[]).find(d=>d.id===drawId)||(drawResult.draws||[]).find(d=>d.status==="open");setDraw(foundDraw||null);setRate(rateResult.rate);
  const tierResult=foundDraw?await currencyRequest<{tiers:Tier[];rate:CurrencyRate}>({action:"ticket.tiers.list",draw_id:foundDraw.id}):{tiers:[],rate:null};
  if(!active)return;const foundTier=tierResult.tiers.find(x=>x.price_bdt_atomic===pAtomic(price));setTier(foundTier||null);setRate(tierResult.rate||rateResult.rate);
  setBalance(walletResult.wallet?.find(w=>w.currency===currency)?.available_atomic??0);
 }catch(e){if(active)setMessage(e instanceof Error?e.message:t("ticketLoadError"));setMessageType("error");}})();return()=>{active=false;};},[isAuthenticated,currency,price,t]);
 function pAtomic(p:number){return Math.round(p*100);}
 const selectedSet=useMemo(()=>new Set(numbers),[numbers]);
 const prize= tier?.prize_pool_bdt_atomic??0;const priceAtomic=tier?.price_bdt_atomic??0;
 function show(text:string,type:"error"|"success"|"info"="info"){setMessage(text);setMessageType(type);}
 function toggle(n:number){setIssuedTicket(null);idempotencyRef.current="";setMode("manual");if(selectedSet.has(n)){setNumbers(old=>old.filter(v=>v!==n));return;}if(numbers.length>=REQUIRED_NUMBERS){show(t("maxEleven"),"error");return;}setNumbers(old=>[...old,n].sort((a,b)=>a-b));setMessage("");}
 function auto(){setIssuedTicket(null);idempotencyRef.current="";const available=ALL_NUMBERS;if(available.length<11){show(t("notEnoughNumbers"),"error");return;}const shuffled=[...available];for(let i=shuffled.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}setNumbers(shuffled.slice(0,11).sort((a,b)=>a-b));setMode("auto");show(t("autoEleven"),"success");}
 async function buy(){if(purchaseLock.current||busy)return;if(!isAuthenticated){router.push("/Client/Auth/Login/");return;}if(!draw||draw.status!=="open"||!tier){show(t("ticketSalesUnavailable"),"error");return;}if((draw.tickets_remaining??1)<=0){show(t("drawCapacityReached"),"error");return;}if(numbers.length!==11){show(t("selectExactlyEleven"),"error");return;}purchaseLock.current=true;setBusy(true);show(t("submittingPurchase"),"info");try{
  const requestKey=idempotencyRef.current||crypto.randomUUID();idempotencyRef.current=requestKey;const result=await currencyRequest<{purchase:{reference_no?:string;charged_amount_atomic?:number};ticket:{ticket_code:string;ticket_numbers:number[]}|null}>({action:"ticket.purchase",draw_id:draw.id,ticket_price_bdt_atomic:tier.price_bdt_atomic,currency,numbers,idempotency_key:requestKey});
  setConfirm(false);idempotencyRef.current="";setIssuedTicket(result.ticket||null);show(t("purchaseSuccess")+" "+(result.purchase?.reference_no??"confirmed"),"success");setBalance(current=>current===null?null:current-(result.purchase?.charged_amount_atomic??0));window.dispatchEvent(new Event("lotto:wallet-refresh"));try{const wallet=await financialRequest<{wallet:Array<{currency:Currency;available_atomic:number}>}>({action:"wallet.get"});setBalance(wallet.wallet?.find(item=>item.currency===currency)?.available_atomic??0);}catch{/* The purchase is confirmed; retain the optimistic local balance if refresh is unavailable. */}try{const updated=await currencyRequest<{draws:Draw[]}>({action:"ticket.draws.list"});const refreshed=(updated.draws||[]).find(item=>item.id===draw.id);if(refreshed)setDraw(refreshed);}catch{/* Purchase is already confirmed; capacity refresh can retry on next visit. */}
 }catch(e){show(e instanceof Error?e.message:t("purchaseFailed"),"error");}finally{purchaseLock.current=false;setBusy(false);}}
 const locale=language==="bn"?"bn-BD":"en-BD";
 if(loader!=="ready")return <div className={"ticket-auth-loader "+(loader==="success"?"is-success":"")} role="status">{loader==="checking"?<><div className="ticket-auth-mark"><span/></div><strong>{t("checkingTicketAuth")}</strong></>:<><div className="ticket-auth-success-icon">✓</div><strong>{t("ticketAuthSuccess")}</strong></>}</div>;
 return <SiteShell><main className="purchase-page">
  <section className="purchase-jackpot"><span>{t("jackpot")}</span><strong>{tier?display(prize,currency,rate,locale):"—"}</strong></section>
  <section className="purchase-price-summary"><div><small>{t("selectedDraw")}</small><strong>{draw?.draw_name||"—"}</strong><span>{draw?new Date(draw.draw_at).toLocaleString(locale,{timeZone:"Asia/Dhaka"}):t("drawNotSelected")}</span></div><div><small>{t("ticketPriceUpper")}</small><strong>{tier?display(priceAtomic,currency,rate,locale):"—"}</strong></div><div><small>{t("prizePoolUpper")}</small><strong>{tier?display(prize,currency,rate,locale):"—"}</strong></div></section>
  {!isAuthenticated&&<p className="purchase-message info">{t("signInLoadNumbers")}</p>}
  {!draw&&<p className="purchase-message info">{t("noOpenDraw")}</p>}{draw&&!tier&&<p className="purchase-message info">{t("priceNotConfigured")}</p>}
  
  <section className="number-selection-panel"><div className="number-panel-top"><h2>{t("numberSelection")}</h2><span className="number-range">01 — 72 · {draw?.tickets_sold??0} {t("soldCount")} · {draw?.tickets_remaining??draw?.ticket_limit??5000} {t("leftCount")}</span></div>
   <p className="number-reuse-note">{t("numberReuseNote")}</p>
   <div className="selection-tools"><button type="button" className={"selection-mode-button "+(mode==="manual"?"active":"")} onClick={()=>setMode("manual")}>{t("manual")}</button><button type="button" className="selection-mode-button auto-button" onClick={auto}>✦ {t("autoSelect")}</button><button type="button" className="clear-selection-button" onClick={()=>setNumbers([])}>{t("clear")}</button></div>
   <div className="number-grid" role="group" aria-label={t("numberSelection")}>{ALL_NUMBERS.map(n=>{const isSelected=selectedSet.has(n);const soldOut=(draw?.tickets_remaining??1)<=0;return <button key={n} type="button" className={"number-cell"+(isSelected?" selected":"")} disabled={!draw||draw.status!=="open"||soldOut} aria-label={isSelected?t("numberSelected").replace("{number}",String(n)):t("numberAvailable").replace("{number}",String(n))} title={soldOut?t("ticketCapacityReached"):undefined} aria-pressed={isSelected} onClick={()=>toggle(n)}>{n}</button>;})}</div>
   <div className="number-legend"><span><i className="legend-dot available-dot"/> {t("available")}</span><span><i className="legend-dot selected-dot"/> {t("selected")}</span></div>
  </section>
  {message&&<div className={"purchase-message "+messageType} role="status">{message}</div>}
  {issuedTicket&&<section className="issued-ticket-ids"><div><b>{t("ticketIdLabel")}</b><small>{t("ticketIdHelp")}</small></div><article><strong>{issuedTicket.ticket_code}</strong><button type="button" onClick={()=>void navigator.clipboard?.writeText(issuedTicket.ticket_code)}>{t("copyId")}</button><a href={"/Ticket/Chack/?draw="+draw?.id+"&ticket="+issuedTicket.ticket_code}>{t("verify")}</a></article><div className="issued-ticket-numbers">{issuedTicket.ticket_numbers.map(n=><span key={n}>{n}</span>)}</div></section>}
  <section className="selected-summary"><div className="selected-summary-heading"><h2>{t("yourSelectedNumbers")}</h2><strong>{numbers.length}/11</strong></div><div className="selected-number-list">{numbers.length?numbers.map(n=><span className="selected-number-chip" key={n}>{n}</span>):<span className="empty-selection">{t("noSelection")}</span>}</div><button className="purchase-continue-button" disabled={numbers.length!==11||!draw||draw.status!=="open"||!tier||(draw.tickets_remaining??1)<=0} onClick={()=>setConfirm(true)}>{t("confirmEleven")}</button><p className="purchase-demo-note">{t("oneTicketCharge")}</p></section>
  {confirm&&<div className="ticket-confirm-overlay"><section className="ticket-confirm-modal" role="dialog" aria-modal="true"><header className="ticket-confirm-header"><div><span className="ticket-confirm-eyebrow">{t("secureCheckout")}</span><h2>{t("confirmTicketPurchase")}</h2></div><button className="ticket-confirm-close" onClick={()=>setConfirm(false)}>×</button></header>
   <div className="ticket-confirm-facts"><div className="ticket-confirm-fact"><span>{t("drawLabel")}</span><strong>{draw?.draw_name} · {draw?new Date(draw.draw_at).toLocaleString(locale,{timeZone:"Asia/Dhaka"}):"—"}</strong></div><div className="ticket-confirm-fact"><span>{t("selectedNumbersLabel")}</span><div className="ticket-confirm-numbers">{numbers.map(n=><b key={n}>{n}</b>)}</div></div><div className="ticket-confirm-fact-row"><div className="ticket-confirm-fact"><span>{t("ticketPriceLabelUpper")}</span><strong>{display(priceAtomic,currency,rate,locale)}</strong></div><div className="ticket-confirm-fact"><span>{t("prizePoolLabel")}</span><strong>{display(prize,currency,rate,locale)}</strong></div></div><div className="ticket-confirm-fact"><span>{t("prizeDistribution")}</span><strong>{t("first")} {tier?display(tier.first_prize_bdt_atomic,currency,rate,locale):"—"} · {t("second")} {tier?display(tier.second_prize_bdt_atomic,currency,rate,locale):"—"} · {t("third")} {tier?display(tier.third_prize_bdt_atomic,currency,rate,locale):"—"}</strong></div><div className="ticket-confirm-fact"><span>{t("walletAvailable")}</span><strong>{balance===null?"—":fromAtomic(balance,currency)+" "+currency}</strong></div></div>
   <button className="purchase-continue-button" disabled={busy||balance===null||!draw||!tier} onClick={()=>void buy()}>{busy?t("processing"):t("confirmPayWallet").replace("{currency}",currency)}</button><p className="ticket-payment-demo-note">{t("paymentFromBdt")}</p>
  </section></div>}
 </main></SiteShell>;
}
