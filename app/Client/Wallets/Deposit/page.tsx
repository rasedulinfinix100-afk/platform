"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {SiteShell} from "@/components/SiteShell";
import {AuthGate} from "@/components/AuthGate";
import {PremiumIcon} from "@/components/PremiumIcon";
import {useLanguage} from "@/components/LanguageProvider";
import {financialRequest,fromAtomic,toAtomic,type Currency,type PaymentMethod,type FinancialRecord} from "@/lib/financialApi";
import "./deposit.css";

type DepositProfile={full_name:string;customer_id:string;mobile:string};
type DepositDraft={amount_atomic:number;amount:string;currency:Currency;method:PaymentMethod;sender:string;reference:string};
const wait=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));

export default function DepositPage(){
 const {t,language}=useLanguage();const locale=language==="bn"?"bn-BD":"en-BD";
 const router=useRouter();
 const currency:Currency="BDT";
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
  }catch(e){setError(e instanceof Error?e.message:t("depositLoadError"));}
  finally{setLoading(false);}
 },[currency,t]);
 useEffect(()=>{void load();},[load]);

 const method=methods.find(x=>x.id===selected);
 const statusLabel=(status:string)=>{const map:Record<string,string>={pending:"statusPending",approved:"statusApproved",rejected:"statusRejected",paid:"statusPaid",failed:"statusFailed",hold:"statusHold",completed:"statusCompleted",cancelled:"statusCancelled"};const key=map[status.toLowerCase().replace(/_/g," ")];return key?t(key):status.replace(/_/g," ");};
 async function submit(e:FormEvent){
  e.preventDefault();setError("");setNotice("");
  try{
   if(!method)throw new Error(t("noEnabledMethod"));
   const amount_atomic=toAtomic(amount,currency);
   const numericAmount=Number(amount);
   const min=method.min_amount_atomic/(currency==="BDT"?100:1_000_000);
   const max=method.max_amount_atomic/(currency==="BDT"?100:1_000_000);
   if(numericAmount<min||numericAmount>max)throw new Error(t("depositAmountLimitError").replace("{min}",String(min)).replace("{max}",String(max)).replace("{currency}",currency));
   if(!sender.trim()||!reference.trim())throw new Error(t("completeSenderTransaction"));
   setDraft({amount_atomic,amount,currency,method,sender:sender.trim(),reference:reference.trim()});
   setFlow("processing");
   await wait(1000);
   setFlow("checking");
   await wait(2300);
   const result=await financialRequest<{profile:DepositProfile}>({action:"profile.me"});
   setProfile(result.profile);
   setFlow("confirming");
  }catch(e){setError(e instanceof Error?e.message:t("depositVerifyError"));setFlow("idle");}
 }
 async function confirmDeposit(){
  if(!draft||!profile||isSubmitting)return;
  setIsSubmitting(true);setError("");
  try{
   const payload:Record<string,unknown>={action:"deposit.create",currency:draft.currency,amount_atomic:draft.amount_atomic,payment_method:draft.method.id,transaction_reference:draft.reference};
   payload.payment_channel=draft.method.channel;payload.sender_number=draft.sender;
   const result=await financialRequest<{deposit:{reference_no:string;status:string}}>(payload);
   setNotice(t("depositSubmitted")+" "+result.deposit.reference_no+". "+t("walletCreditPending"));
   setAmount(draft.currency==="BDT"?"100":"");setSender("");setReference("");
   setFlow("idle");setDraft(null);setProfile(null);
   router.push("/");
  }catch(e){setError(e instanceof Error?e.message:t("depositFailed"));setIsSubmitting(false);setFlow("confirming");}
 }

 return <AuthGate><SiteShell>
  <section className="deposit-heading"><span className="eyebrow">{t("walletOverview")} · {t("deposit")}</span><h1>{t("depositFunds")}</h1><p>{t("depositIntro")}</p></section>
  {error&&<p className="deposit-demo-notice" role="alert">{error}</p>}
  {notice&&<p className="deposit-demo-notice" role="status">{notice}</p>}
  {loading?<p className="muted">{t("loadingMethods")}</p>:methods.length===0?<section className="payment-instructions"><strong>{t("noMethodEnabled")}</strong><p className="payment-help">{t("adminEnableMethod")}</p></section>:<>
   <h2 className="section-title">{t("choosePaymentMethod")}</h2>
   <div className="deposit-method-grid">{methods.map(m=><button type="button" key={m.id} className={selected===m.id?"deposit-method selected":"deposit-method"} onClick={()=>setSelected(m.id)}>{m.logo_url?<img className="payment-logo-image" src={m.logo_url} alt={m.method_name+" official logo"} loading="lazy"/>:<span className="payment-logo">{m.method_name.slice(0,2)}</span>}<strong>{m.method_name}</strong><span className="method-select-mark">{selected===m.id?"✓":""}</span></button>)}</div>
   {method&&<form className="deposit-form" onSubmit={submit}>
    <div className="payment-instructions"><div className="wallet-section-title"><h2>{t("sendPaymentTo")}</h2><span>{method.channel}</span></div><div className="payment-account-card"><strong>{method.receiving_destination}</strong></div><p className="payment-help">{t("checkDestination")}</p><p className="payment-help">{t("limits")}: {fromAtomic(method.min_amount_atomic,currency)} – {fromAtomic(method.max_amount_atomic,currency)} {currency}. {t("feeLabel")}: {fromAtomic(method.fee_atomic,currency)} {currency}</p></div>
    <label className="payment-field"><span>{t("amount")} ({currency})</span><input type="number" min="0.01" step={currency==="BDT"?"0.01":"0.000001"} required value={amount} onChange={e=>setAmount(e.target.value)} placeholder={t("enterAmount")}/></label>
    <label className="payment-field"><span>{t("senderNumber")}</span><input required value={sender} onChange={e=>setSender(e.target.value.trimStart())} placeholder="01XXXXXXXXX"/></label>
    <label className="payment-field"><span>{t("transactionId")}</span><input required minLength={8} maxLength={160} value={reference} onChange={e=>setReference(e.target.value.trimStart())} placeholder={t("enterTransactionId")}/></label>
    <button className="deposit-review-button" disabled={flow!=="idle"} type="submit">{flow==="processing"?t("processing"):flow==="checking"?t("checkingVerification"):t("submitDeposit")} <PremiumIcon name="chevron" size={18}/></button>
   </form>}
  </>}
  {flow==="checking"&&<div className="transaction-verify-screen" role="status" aria-live="assertive"><div className="verify-emblem is-spinning"><PremiumIcon name="policy" size={27}/></div><strong>{t("checkingVerificationTitle")}</strong><span>{t("verifyAccountDeposit")}</span><div className="verify-progress"><i/></div></div>}
  {flow==="confirming"&&draft&&profile&&<div className="deposit-confirm-overlay" role="dialog" aria-modal="true" aria-labelledby="deposit-confirm-title"><section className="deposit-confirm-modal">
   <div className="confirm-modal-header"><span>{t("secureDepositReview")}</span><button type="button" aria-label={t("closeConfirmation")} onClick={()=>{setFlow("idle");setDraft(null);setProfile(null);}}>×</button></div>
   <h2 id="deposit-confirm-title">{t("confirmDepositDetails")}</h2><p className="confirm-modal-subtitle">{t("confirmDepositIntro")}</p>
   <div className="confirm-summary">
    <div><span>{t("accountFullName")}</span><strong>{profile.full_name}</strong></div>
    <div><span>{t("customerIdLabel")}</span><strong>{profile.customer_id}</strong></div>
    <div><span>{t("depositAmount")}</span><strong>{fromAtomic(draft.amount_atomic,draft.currency)} {draft.currency}</strong></div>
    <div><span>{t("paymentMethod")}</span><strong>{draft.method.method_name} · {draft.currency}</strong></div>
    <div><span>{t("senderNumber")}</span><strong>{draft.sender}</strong></div>
    <div><span>{t("transactionId")}</span><strong className="confirm-proof">{draft.reference}</strong></div>
   </div>
   {error&&<p className="deposit-demo-notice" role="alert">{error}</p>}
   <div className="confirm-modal-actions"><button type="button" className="confirm-back-button" disabled={isSubmitting} onClick={()=>setFlow("idle")}>{t("goBack")}</button><button type="button" className="confirm-deposit-button" disabled={isSubmitting} onClick={()=>void confirmDeposit()}>{isSubmitting?t("submitting"):t("confirmDeposit")}</button></div>
   <small className="confirm-demo-note">{t("walletCreditAdmin")}</small>
  </section></div>}

  <h2 className="section-title">{t("recentDepositRequests")}</h2>
  {records.length===0?<p className="muted">{t("noDepositRequests")}</p>:<div className="admin-method-list">{records.map(r=><article className="admin-method" key={r.id}><strong>{r.reference_no} · {fromAtomic(r.amount_atomic,r.currency)} {r.currency}</strong><span>{r.payment_method} · {statusLabel(r.status)}</span><small>{new Date(r.created_at).toLocaleString(locale)}</small></article>)}</div>}
 </SiteShell></AuthGate>
}
