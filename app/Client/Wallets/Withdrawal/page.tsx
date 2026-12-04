"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {useRouter} from "next/navigation";
import {SiteShell} from "@/components/SiteShell";
import {AuthGate} from "@/components/AuthGate";
import {PremiumIcon} from "@/components/PremiumIcon";
import {useLanguage} from "@/components/LanguageProvider";
import {accountSecurityRequest,financialRequest,serviceGovFeeRequest,fromAtomic,toAtomic,type Currency,type PaymentMethod} from "@/lib/financialApi";
import "./withdrawal.css";

const BANK_METHOD_ID="method-bdt-bank-transfer";
const BANKS=["Agrani Bank PLC","AB Bank PLC","Bank Asia PLC","Bangladesh Commerce Bank PLC","Bangladesh Development Bank PLC","Bangladesh Krishi Bank","BASIC Bank PLC","Bengal Commercial Bank PLC","BRAC Bank PLC","Citizens Bank PLC","City Bank PLC","Commercial Bank of Ceylon PLC","Community Bank Bangladesh PLC","Dhaka Bank PLC","Dutch-Bangla Bank PLC","Eastern Bank PLC","First Security Islami Bank PLC","Habib Bank Limited","HSBC Bangladesh","IFIC Bank PLC","Islami Bank Bangladesh PLC","Jamuna Bank PLC","Janata Bank PLC","Meghna Bank PLC","Mercantile Bank PLC","Midland Bank PLC","Modhumoti Bank PLC","Mutual Trust Bank PLC","National Bank PLC","National Bank of Pakistan","NCC Bank PLC","NRB Bank PLC","NRBC Bank PLC","One Bank PLC","Padma Bank PLC","Prime Bank PLC","Probashi Kallyan Bank","Pubali Bank PLC","Rajshahi Krishi Unnayan Bank","Rupali Bank PLC","SBAC Bank PLC","Shimanto Bank PLC","Sonali Bank PLC","Southeast Bank PLC","Standard Bank PLC","Standard Chartered Bangladesh","State Bank of India","Trust Bank PLC","United Commercial Bank PLC","Uttara Bank PLC","Woori Bank"];
const amountInput=(value:number,currency:Currency)=>(value/(currency==="BDT"?100:1_000_000)).toFixed(currency==="BDT"?2:6);
type Summary={fullName:string;cardNumber:string;balance:number|null};
export default function WithdrawalPage(){
 const {t}=useLanguage();
 const router=useRouter();
 const currency:Currency="BDT";
 const [methods,setMethods]=useState<PaymentMethod[]>([]);
 const [selected,setSelected]=useState("");
 const [amount,setAmount]=useState("");
 const [destination,setDestination]=useState("");
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [bankOpen,setBankOpen]=useState(false);
 const [preparing,setPreparing]=useState(false);
 const [confirmOpen,setConfirmOpen]=useState(false);
 const [successAnimating,setSuccessAnimating]=useState(false);
 const [summary,setSummary]=useState<Summary>({fullName:"—",cardNumber:"Not available",balance:null});
 const [bankName,setBankName]=useState("");
 const [otherBank,setOtherBank]=useState("");
 const [accountHolder,setAccountHolder]=useState("");
 const [accountNumber,setAccountNumber]=useState("");
 const [branchName,setBranchName]=useState("");
 const [routingNumber,setRoutingNumber]=useState("");
 const [accountType,setAccountType]=useState("Savings");
 const [district,setDistrict]=useState("");

 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const result=await financialRequest<{methods:PaymentMethod[]}>({action:"withdrawal-methods.list",currency});
   setMethods(result.methods??[]);
   setSelected(old=>result.methods?.some(x=>x.id===old)?old:(result.methods?.find(x=>x.id!==BANK_METHOD_ID)?.id??result.methods?.[0]?.id??""));
  }catch(e){setError(e instanceof Error?e.message:t("withdrawalLoadError"));}
  finally{setLoading(false);}
 },[currency,t]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{let active=true;serviceGovFeeRequest<{required:boolean;complete:boolean}>({action:"gate.check"}).then(result=>{if(active&&result.required&&!result.complete)router.replace("/Trams-condition/");}).catch(e=>{if(active)setError(e instanceof Error?e.message:t("feeGateError"));});return()=>{active=false;};},[router,t]);


 const loadSummary=useCallback(async()=>{
  try{
   const [profile,card,wallet]=await Promise.all([
    financialRequest<{profile:{full_name:string}}>({action:"profile.me"}),
    accountSecurityRequest<{card:{masked_number:string}|null}>({action:"card.get"}),
    financialRequest<{wallet:Array<{currency:Currency;available_atomic:number}>}>({action:"wallet.get"})
   ]);
   setSummary({fullName:profile.profile?.full_name??"—",cardNumber:card.card?.masked_number??"No account card",balance:wallet.wallet?.find(x=>x.currency===currency)?.available_atomic??0});
  }catch{setSummary(s=>({...s,balance:null}));}
 },[currency]);
 useEffect(()=>{void loadSummary();},[loadSummary]);
 const method=methods.find(x=>x.id===selected);
 const isBank=method?.id===BANK_METHOD_ID;
 const clearBankForm=()=>{setBankName("");setOtherBank("");setAccountHolder("");setAccountNumber("");setBranchName("");setRoutingNumber("");setAccountType("Savings");setDistrict("");};
 function chooseMethod(id:string){setSelected(id);setError("");setNotice("");if(id===BANK_METHOD_ID){setAmount("");setBankOpen(true);}else setBankOpen(false);}
 function openConfirmation(e:FormEvent){
  e.preventDefault();setError("");
  try{
   if(!method)throw new Error(t("noEnabledWithdrawal"));
   const amountAtomic=toAtomic(amount,currency),min=method.withdrawal_min_amount_atomic??method.min_amount_atomic,max=method.withdrawal_max_amount_atomic??method.max_amount_atomic;
   if(amountAtomic<min||amountAtomic>max)throw new Error(t("withdrawalLimitError"));
   if(isBank){
    const name=bankName==="Other"?otherBank.trim():bankName;
    if(!name||accountHolder.trim().length<2||accountNumber.trim().length<6||branchName.trim().length<2||!/^\d{9}$/.test(routingNumber))throw new Error(t("bankDetailsError"));
   }else if(destination.trim().length<6)throw new Error(t("destinationError"));
   setBankOpen(false);setPreparing(true);
   window.setTimeout(()=>{setPreparing(false);setConfirmOpen(true);void loadSummary();},3400);
  }catch(err){setError(err instanceof Error?err.message:t("withdrawalCheckError"));}
 }
 async function confirmWithdrawal(){
  if(!method||busy)return;setBusy(true);setError("");
  try{
   const amount_atomic=toAtomic(amount,currency);
   let payload:Record<string,unknown>;
   if(isBank)payload={action:"withdrawal.create",currency:"BDT",amount_atomic,payment_method:method.id,bank_name:bankName==="Other"?otherBank.trim():bankName,account_holder_name:accountHolder.trim(),account_number:accountNumber.trim(),branch_name:branchName.trim(),routing_number:routingNumber.trim(),account_type:accountType,district:district.trim()||null};
   else{payload={action:"withdrawal.create",currency:"BDT",amount_atomic,payment_method:method.id,destination_account:destination.trim(),payment_channel:method.channel};}
   await financialRequest<{withdrawal:{reference_no:string;status:string}}>(payload);
   setConfirmOpen(false);setSuccessAnimating(true);
   window.setTimeout(()=>router.replace("/"),3300);
  }catch(err){setConfirmOpen(false);const message=err instanceof Error?err.message:t("withdrawalFailed");if(message.includes("service_gov_fee_payment_required")){router.replace("/Trams-condition/");return;}setBankOpen(isBank);setError(message);}
  finally{setBusy(false);}
 }
 const receivingValue=isBank?[(bankName==="Other"?otherBank:bankName),accountHolder,accountNumber].filter(Boolean).join(" · "):destination;
 const availableBalance=summary.balance===null?"—":fromAtomic(summary.balance,currency)+" "+currency;
 const withdrawAmount=amount?fromAtomic(toAtomic(amount,currency),currency)+" "+currency:"—";
 const logoFor=(m:PaymentMethod)=>{
  if(m.id==="method-bdt-bkash")return <span className="method-wordmark method-wordmark--bkash">bKash</span>;
  if(m.id==="method-bdt-nagad")return <span className="method-wordmark method-wordmark--nagad">Nagad</span>;
  if(m.id==="method-bdt-rocket")return <span className="method-wordmark method-wordmark--rocket">Rocket</span>;
  if(m.id===BANK_METHOD_ID)return <span className="method-symbol">🏦</span>;
  return <span className="method-wordmark">{m.method_name.slice(0,2)}</span>;
 };
 return <AuthGate><SiteShell>
  {error&&<p className="withdrawal-demo-notice" role="alert">{error}</p>}
  {notice&&<p className="withdrawal-demo-notice" role="status">{notice}</p>}
  {loading?<p className="muted">{t("loadingWithdrawalMethods")}</p>:methods.length===0?<p className="muted">{t("noWithdrawalMethods")}</p>:
   <div className="withdrawal-method-grid">{methods.map(m=><button type="button" key={m.id} className={selected===m.id?"withdrawal-method selected":"withdrawal-method"} onClick={()=>chooseMethod(m.id)}>
    <span className={"payment-logo payment-logo--"+m.id.replace(/[^a-z0-9-]/gi,"-")} aria-hidden="true">{logoFor(m)}</span>
    <strong>{m.id===BANK_METHOD_ID?t("bank"):m.method_name}</strong><span className="withdrawal-select-mark">{selected===m.id?"✓":""}</span>
   </button>)}</div>}
  {method&&!isBank&&<form className="withdrawal-form" onSubmit={openConfirmation}>
   <h2>{t("withdrawalDetails")}</h2>
   <p className="withdrawal-selected-channel">{method.channel} · {t("fee")} {fromAtomic(method.withdrawal_fee_atomic??method.fee_atomic,currency)} {currency} · {t("minimum")} {fromAtomic(method.withdrawal_min_amount_atomic??method.min_amount_atomic,currency)} {currency} · {t("maximum")} {fromAtomic(method.withdrawal_max_amount_atomic??method.max_amount_atomic,currency)} {currency}</p>
   <label className="withdrawal-field"><span>{t("amount")} ({currency})</span><input type="number" min={amountInput(method.withdrawal_min_amount_atomic??method.min_amount_atomic,currency)} max={amountInput(method.withdrawal_max_amount_atomic??method.max_amount_atomic,currency)} step={currency==="BDT"?"0.01":"0.000001"} required value={amount} onChange={e=>setAmount(e.target.value)} placeholder={t("enterAmount")}/></label>
   <label className="withdrawal-field"><span>{currency==="BDT"?t("receivingNumberAccount"):t("receivingBep20")}</span><input required minLength={6} maxLength={200} value={destination} onChange={e=>setDestination(e.target.value.trimStart())} placeholder={t("enterDestination")}/></label>
   <button className="withdrawal-submit" type="submit">{t("requestWithdrawal")} <PremiumIcon name="chevron" size={18}/></button>
  </form>}
  {bankOpen&&isBank&&<div className="withdrawal-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setBankOpen(false);}}>
   <section className="withdrawal-bank-modal" role="dialog" aria-modal="true" aria-labelledby="withdrawal-bank-title">
    <header className="withdrawal-bank-modal__head"><div><span className="eyebrow">{t("bankTransfer")}</span><h2 id="withdrawal-bank-title">{t("bankWithdrawal")}</h2><p>{t("bankIntro")}</p></div>
     <button type="button" className="withdrawal-bank-modal__close" aria-label={t("closeBankForm")} onClick={()=>setBankOpen(false)}>×</button></header>
    <form className="withdrawal-bank-form" onSubmit={openConfirmation}>
     <p className="withdrawal-selected-channel">{t("feeLabel")} {fromAtomic(method.withdrawal_fee_atomic??0,"BDT")} BDT · {t("minimum")} {fromAtomic(method.withdrawal_min_amount_atomic??method.min_amount_atomic,"BDT")} BDT · {t("maximum")} {fromAtomic(method.withdrawal_max_amount_atomic??method.max_amount_atomic,"BDT")} BDT</p>
     <label className="withdrawal-field"><span>{t("bankName")}</span><select required value={bankName} onChange={e=>setBankName(e.target.value)}><option value="">{t("selectBank")}</option>{BANKS.map(name=><option key={name} value={name}>{name}</option>)}<option value="Other">{t("otherBank")}</option></select></label>
     {bankName==="Other"&&<label className="withdrawal-field"><span>{t("enterBankName")}</span><input required maxLength={100} value={otherBank} onChange={e=>setOtherBank(e.target.value)} placeholder={t("enterBankName")}/></label>}
     <label className="withdrawal-field"><span>{t("accountHolder")}</span><input required minLength={2} maxLength={100} value={accountHolder} onChange={e=>setAccountHolder(e.target.value)} placeholder={t("asBankAccount")}/></label>
     <label className="withdrawal-field"><span>{t("accountNumber")}</span><input required minLength={6} maxLength={34} pattern="[0-9A-Za-z-]{6,34}" value={accountNumber} onChange={e=>setAccountNumber(e.target.value)} inputMode="numeric" placeholder={t("enterAccountNumber")}/></label>
     <label className="withdrawal-field"><span>{t("branchName")}</span><input required minLength={2} maxLength={100} value={branchName} onChange={e=>setBranchName(e.target.value)} placeholder={t("bankBranch")}/></label>
     <label className="withdrawal-field"><span>{t("routingNumber")}</span><input required minLength={9} maxLength={9} pattern="[0-9]{9}" inputMode="numeric" value={routingNumber} onChange={e=>setRoutingNumber(e.target.value.replace(/\D/g,"").slice(0,9))} placeholder={t("routingPlaceholder")}/></label>
     <label className="withdrawal-field"><span>{t("accountType")}</span><select value={accountType} onChange={e=>setAccountType(e.target.value)}><option value="Savings">{t("savings")}</option><option value="Current">{t("current")}</option><option value="Other">{t("other")}</option></select></label>
     <label className="withdrawal-field"><span>{t("districtOptional")}</span><input maxLength={80} value={district} onChange={e=>setDistrict(e.target.value)} placeholder={t("branchDistrict")}/></label>
     <label className="withdrawal-field"><span>{t("withdrawalAmount")}</span><input type="number" required min={amountInput(method.withdrawal_min_amount_atomic??method.min_amount_atomic,"BDT")} max={amountInput(method.withdrawal_max_amount_atomic??method.max_amount_atomic,"BDT")} step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder={t("enterAmount")}/></label>
     <p className="withdrawal-bank-hint">{t("bankHint")}</p>
     <button className="withdrawal-submit" type="submit">{t("requestWithdrawal")} <PremiumIcon name="chevron" size={18}/></button>
    </form>
   </section>
  </div>}
  {preparing&&<div className="withdrawal-preparing-screen" role="status" aria-live="polite">
   <div className="withdrawal-preparing-content"><div className="withdrawal-preparing-orbit"><span/><span/><span/></div><span className="eyebrow">{t("secureWithdrawal")}</span><h2>{t("preparingRequest")}</h2><p>{t("verifyingWithdrawal")}</p><div className="withdrawal-preparing-progress"><i/></div></div>
  </div>}
  {confirmOpen&&<div className="withdrawal-confirm-backdrop" role="presentation"><section className="withdrawal-confirm-modal" role="dialog" aria-modal="true" aria-labelledby="withdrawal-confirm-title">
   <header className="withdrawal-confirm-head"><span className="withdrawal-confirm-icon"><PremiumIcon name="wallet" size={22}/></span><div><span className="eyebrow">{t("finalReview")}</span><h2 id="withdrawal-confirm-title">{t("confirmWithdrawal")}</h2><p>{t("checkBeforeConfirm")}</p></div></header>
   <div className="withdrawal-confirm-summary">
    <div className="withdrawal-review-card withdrawal-review-card--balance"><span>{t("availableBalanceLabel")}</span><strong>{availableBalance}</strong></div>
    <div className="withdrawal-review-card withdrawal-review-card--name"><span>{t("accountHolderLabel")}</span><strong>{summary.fullName}</strong></div>
    <div className="withdrawal-review-card withdrawal-review-card--card"><span>{t("accountCardNumber")}</span><strong>{summary.cardNumber}</strong></div>
    <div className="withdrawal-review-card withdrawal-review-card--receiving"><span>{t("receivingAccount")}</span><strong>{receivingValue||"—"}</strong></div>
    <div className="withdrawal-review-card withdrawal-review-card--amount"><span>{t("youWillWithdraw")}</span><strong>{withdrawAmount}</strong></div>
   </div>
   <p className="withdrawal-confirm-warning">{t("withdrawalWarning")}</p>
   <div className="withdrawal-confirm-actions"><button type="button" className="withdrawal-confirm-cancel" disabled={busy} onClick={()=>{setConfirmOpen(false);if(isBank)setBankOpen(true);}}>{t("backToEdit")}</button><button type="button" className="withdrawal-confirm-submit" disabled={busy} onClick={()=>void confirmWithdrawal()}>{busy?t("submitting"):t("confirmWithdrawal")}</button></div>
  </section></div>}
  {successAnimating&&<div className="withdrawal-success-screen" role="status" aria-live="polite"><div className="withdrawal-success-content">
   <div className="withdrawal-success-ring"><svg viewBox="0 0 72 72" aria-hidden="true"><path d="M18 37 L30 49 L55 23"/></svg></div><h2>{t("withdrawalConfirmed")}</h2><p>{t("requestSubmitted")}</p><span>{t("returnHome")}</span><div className="withdrawal-success-progress"><i/></div>
  </div></div>}
 </SiteShell></AuthGate>
}
