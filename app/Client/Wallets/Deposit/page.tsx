"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {SiteShell} from "@/components/SiteShell";
import {useCurrency} from "@/components/CurrencyProvider";
import {AuthGate} from "@/components/AuthGate";
import {PremiumIcon} from "@/components/PremiumIcon";
import {financialRequest,fromAtomic,toAtomic,type Currency,type PaymentMethod,type FinancialRecord} from "@/lib/financialApi";
import "./deposit.css";

type DepositProfile={full_name:string;customer_id:string;mobile:string};
type DepositDraft={amount_atomic:number;amount:string;currency:Currency;method:PaymentMethod;sender:string;reference:string};
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));

export default function DepositPage(){
 const router=useRouter();
 const {currency,setCurrency}=useCurrency();
 const [methods,setMethods]=useState<PaymentMethod[]>([]);
 const [selected,setSelected]=useState("");
 const [amount,setAmount]=useState("100");
 const [sender,setSender]=useState("");
 const [reference,setReference]=useState("");
 const [records,setRecords]=useState<FinancialRecord[]>([]);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [flow,setFlow]=useState<"idle"|"processing"|"checking"|"confirming">("idle");
 const [isSubmitting,setIsSubmitting]=useState(false);
 const [profile,setProfile]=useState<DepositProfile|null>(null);
 const [draft,setDraft]=useState<DepositDraft|null>(null);
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const [m,r]=await Promise.all([
    financialRequest<{methods:PaymentMethod[]}>({action:"payment-methods.list",currency}),
    financialRequest<{records:FinancialRecord[]}>({action:"deposit.mine"})
   ]);
   setMethods(m.methods);setSelected(old=>m.methods.some(x=>x.id===old)?old:(m.methods[0]?.id??""));
   setRecords(r.records.filter(x=>x.currency===currency));
  }catch(e){setError(e instanceof Error?e.message:"Could not load deposit information.");}
  finally{setLoading(false);}
 },[currency]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{setAmount(currency==="BDT"?"100":"");setSender("");setReference("");setFlow("idle");setDraft(null);setProfile(null);},[currency]);
 const method=methods.find(x=>x.id===selected);
 async function submit(e:FormEvent){
  e.preventDefault();setError("");setNotice("");
  try{
   if(!method)throw new Error("No enabled payment method is available.");
   const amount_atomic=toAtomic(amount,currency);
   const numericAmount=Number(amount);
   const min=method.min_amount_atomic/(currency==="BDT"?100:1_000_000);
   const max=method.max_amount_atomic/(currency==="BDT"?100:1_000_000);
   if(numericAmount<min||numericAmount>max)throw new Error(`Amount must be between ${min} and ${max} ${currency}.`);
   if(!sender.trim()||!reference.trim())throw new Error("Complete sender and transaction details first.");
   setDraft({amount_atomic,amount,currency,method,sender:sender.trim(),reference:reference.trim()});
   setFlow("processing");
   await wait(1000);
   setFlow("checking");
   await wait(2300);
   const result=await financialRequest<{profile:DepositProfile}>({action:"profile.me"});
   setProfile(result.profile);
   setFlow("confirming");
  }catch(e){setError(e instanceof Error?e.message:"Could not verify deposit details.");setFlow("idle");}
 }
 async function confirmDeposit(){
  if(!draft||!profile||isSubmitting)return;
  setIsSubmitting(true);setError("");
  try{
   const payload:Record<string,unknown>={action:"deposit.create",currency:draft.currency,amount_atomic:draft.amount_atomic,payment_method:draft.method.id,transaction_reference:draft.reference};
   if(draft.currency==="BDT"){payload.payment_channel=draft.method.channel;payload.sender_number=draft.sender;}
   else{payload.network="BEP20";payload.sender_wallet_address=draft.sender;}
   const result=await financialRequest<{deposit:{reference_no:string;status:string}}>(payload);
   setNotice("Deposit request submitted. Reference: "+result.deposit.reference_no+". Wallet credit requires Admin verification.");
   setAmount(draft.currency==="BDT"?"100":"");setSender("");setReference("");
   setFlow("idle");setDraft(null);setProfile(null);
   router.push("/");
  }catch(e){setError(e instanceof Error?e.message:"Deposit request failed.");setIsSubmitting(false);setFlow("confirming");}
 }

 return <AuthGate><SiteShell>
  <section className="deposit-heading"><span className="eyebrow">WALLET · DEPOSIT</span><h1>Deposit Funds</h1><p>Submit payment details for manual verification. Your wallet is credited only after Admin approval.</p></section>
  <div className="deposit-mode-switch" role="group" aria-label="Currency">
   <button type="button" className={currency==="BDT"?"deposit-mode-tab active":"deposit-mode-tab"} onClick={()=>{setCurrency("BDT");setAmount("100");setSender("");setReference("");}}>BDT · Local</button>
   <button type="button" className={currency==="USDT"?"deposit-mode-tab active":"deposit-mode-tab"} onClick={()=>{setCurrency("USDT");setAmount("");setSender("");setReference("");}}>USDT · BEP20</button>
  </div>
  {error&&<p className="deposit-demo-notice" role="alert">{error}</p>}
  {notice&&<p className="deposit-demo-notice" role="status">{notice}</p>}
  {loading?<p className="muted">Loading enabled payment methods…</p>:methods.length===0?<section className="payment-instructions"><strong>No payment method is currently enabled.</strong><p className="payment-help">Admin must configure and enable a real receiving destination before deposits can be accepted.</p></section>:<>
   <h2 className="section-title">Choose Payment Method</h2>
   <div className="deposit-method-grid">{methods.map(m=><button type="button" key={m.id} className={selected===m.id?"deposit-method selected":"deposit-method"} onClick={()=>setSelected(m.id)}>{m.logo_url?<img className="payment-logo-image" src={m.logo_url} alt={m.method_name+" official logo"} loading="lazy"/>:<span className="payment-logo">{currency==="USDT"?"₮":m.method_name.slice(0,2)}</span>}<strong>{m.method_name}</strong><span className="method-select-mark">{selected===m.id?"✓":""}</span></button>)}</div>
   {method&&<form className="deposit-form" onSubmit={submit}>
    <div className="payment-instructions"><div className="wallet-section-title"><h2>Send Payment To</h2><span>{currency==="USDT"?"BEP20 Network":method.channel}</span></div><div className="payment-account-card"><strong>{method.receiving_destination}</strong></div>{currency==="USDT"&&method.qr_image_url&&<div className="payment-qr-live"><img src={method.qr_image_url} alt="USDT BEP20 wallet QR code"/><strong>Scan to get wallet address</strong></div>}<p className="payment-help">Check the destination carefully. Do not send to an address from an unofficial source.</p><p className="payment-help">Limits: {fromAtomic(method.min_amount_atomic,currency)} – {fromAtomic(method.max_amount_atomic,currency)} {currency}. Fee: {fromAtomic(method.fee_atomic,currency)} {currency}</p></div>
    <label className="payment-field"><span>Amount ({currency})</span><input type="number" min="0.01" step={currency==="BDT"?"0.01":"0.000001"} required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Enter amount"/></label>
    <label className="payment-field"><span>{currency==="BDT"?"Sender Number":"Sending Wallet Address"}</span><input required value={sender} onChange={e=>setSender(e.target.value.trimStart())} placeholder={currency==="BDT"?"01XXXXXXXXX":"Your sending BEP20 address"}/></label>
    <label className="payment-field"><span>{currency==="BDT"?"Transaction ID":"Transaction Hash"}</span><input required minLength={8} maxLength={160} value={reference} onChange={e=>setReference(e.target.value.trimStart())} placeholder="Enter external transaction reference"/></label>
    <button className="deposit-review-button" disabled={flow!=="idle"} type="submit">{flow==="processing"?"Processing":flow==="checking"?"Checking verification…":"Submit Deposit Request"} <PremiumIcon name="chevron" size={18}/></button>
   </form>}
  </>}
  {flow==="checking"&&<div className="transaction-verify-screen" role="status" aria-live="assertive"><div className="verify-emblem is-spinning"><PremiumIcon name="policy" size={27}/></div><strong>Checking verification</strong><span>Please wait while we verify your account and deposit information.</span><div className="verify-progress"><i/></div></div>}
  {flow==="confirming"&&draft&&profile&&<div className="deposit-confirm-overlay" role="dialog" aria-modal="true" aria-labelledby="deposit-confirm-title"><section className="deposit-confirm-modal">
   <div className="confirm-modal-header"><span>SECURE DEPOSIT REVIEW</span><button type="button" aria-label="Close confirmation" onClick={()=>{setFlow("idle");setDraft(null);setProfile(null);}}>×</button></div>
   <h2 id="deposit-confirm-title">Confirm Deposit Details</h2><p className="confirm-modal-subtitle">Please make sure this is your account and all payment details are correct.</p>
   <div className="confirm-summary">
    <div><span>Account Full Name</span><strong>{profile.full_name}</strong></div>
    <div><span>Customer ID</span><strong>{profile.customer_id}</strong></div>
    <div><span>Deposit Amount</span><strong>{fromAtomic(draft.amount_atomic,draft.currency)} {draft.currency}</strong></div>
    <div><span>Payment Method</span><strong>{draft.method.method_name} · {draft.currency}</strong></div>
    <div><span>{draft.currency==="BDT"?"Sender Number":"Sending Wallet Address"}</span><strong>{draft.sender}</strong></div>
    <div><span>{draft.currency==="BDT"?"Transaction ID":"Transaction Hash"}</span><strong className="confirm-proof">{draft.reference}</strong></div>
   </div>
   {error&&<p className="deposit-demo-notice" role="alert">{error}</p>}
   <div className="confirm-modal-actions"><button type="button" className="confirm-back-button" disabled={isSubmitting} onClick={()=>setFlow("idle")}>Go Back</button><button type="button" className="confirm-deposit-button" disabled={isSubmitting} onClick={()=>void confirmDeposit()}>{isSubmitting?"Submitting…":"Confirm Deposit"}</button></div>
   <small className="confirm-demo-note">Your wallet will only be credited after Admin verifies the transaction.</small>
  </section></div>}

  <h2 className="section-title">Recent Deposit Requests</h2>
  {records.length===0?<p className="muted">No deposit requests found.</p>:<div className="admin-method-list">{records.map(r=><article className="admin-method" key={r.id}><strong>{r.reference_no} · {fromAtomic(r.amount_atomic,r.currency)} {r.currency}</strong><span>{r.payment_method} · {r.status}</span><small>{new Date(r.created_at).toLocaleString()}</small></article>)}</div>}
 </SiteShell></AuthGate>
}
