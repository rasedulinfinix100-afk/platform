"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {SiteShell} from "@/components/SiteShell";
import {AuthGate} from "@/components/AuthGate";
import {PremiumIcon} from "@/components/PremiumIcon";
import {financialRequest,fromAtomic,toAtomic,type Currency,type PaymentMethod} from "@/lib/financialApi";
import "./withdrawal.css";

const BANK_METHOD_ID="method-bdt-bank-transfer";
const BANKS=[
 "Agrani Bank PLC","AB Bank PLC","Bank Asia PLC","Bangladesh Commerce Bank PLC",
 "Bangladesh Development Bank PLC","Bangladesh Krishi Bank","BASIC Bank PLC",
 "Bengal Commercial Bank PLC","BRAC Bank PLC","Citizens Bank PLC","City Bank PLC",
 "Commercial Bank of Ceylon PLC","Community Bank Bangladesh PLC","Dhaka Bank PLC",
 "Dutch-Bangla Bank PLC","Eastern Bank PLC","First Security Islami Bank PLC",
 "Habib Bank Limited","HSBC Bangladesh","IFIC Bank PLC","Islami Bank Bangladesh PLC",
 "Jamuna Bank PLC","Janata Bank PLC","Meghna Bank PLC","Mercantile Bank PLC",
 "Midland Bank PLC","Modhumoti Bank PLC","Mutual Trust Bank PLC","National Bank PLC",
 "National Bank of Pakistan","NCC Bank PLC","NRB Bank PLC","NRBC Bank PLC",
 "One Bank PLC","Padma Bank PLC","Prime Bank PLC","Probashi Kallyan Bank",
 "Pubali Bank PLC","Rajshahi Krishi Unnayan Bank","Rupali Bank PLC","SBAC Bank PLC",
 "Shimanto Bank PLC","Sonali Bank PLC","Southeast Bank PLC","Standard Bank PLC",
 "Standard Chartered Bangladesh","State Bank of India","Trust Bank PLC",
 "United Commercial Bank PLC","Uttara Bank PLC","Woori Bank"
];
const amountInput=(value:number,currency:Currency)=>(value/(currency==="BDT"?100:1_000_000)).toFixed(currency==="BDT"?2:6);
export default function WithdrawalPage(){
 const [currency,setCurrency]=useState<Currency>("BDT");
 const [methods,setMethods]=useState<PaymentMethod[]>([]);
 const [selected,setSelected]=useState("");
 const [amount,setAmount]=useState("");
 const [destination,setDestination]=useState("");
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [bankOpen,setBankOpen]=useState(false);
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
  }catch(e){setError(e instanceof Error?e.message:"Could not load withdrawal methods.");}
  finally{setLoading(false);}
 },[currency]);
 useEffect(()=>{void load();},[load]);

 const method=methods.find(x=>x.id===selected);
 const isBank=method?.id===BANK_METHOD_ID;
 const clearBankForm=()=>{
  setBankName("");setOtherBank("");setAccountHolder("");setAccountNumber("");
  setBranchName("");setRoutingNumber("");setAccountType("Savings");setDistrict("");
 };
 function chooseMethod(id:string){
  setSelected(id);setError("");setNotice("");
  if(id===BANK_METHOD_ID){setAmount("");setBankOpen(true);}
  else setBankOpen(false);
 }
 async function submit(e:FormEvent){
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   if(!method)throw new Error("No enabled withdrawal method is available.");
   const amount_atomic=toAtomic(amount,currency);
   let payload:Record<string,unknown>;
   if(method.id===BANK_METHOD_ID){
    const selectedBank=bankName==="Other"?otherBank.trim():bankName;
    if(!selectedBank)throw new Error("Select or enter your bank name.");
    payload={
     action:"withdrawal.create",currency:"BDT",amount_atomic,payment_method:method.id,
     bank_name:selectedBank,account_holder_name:accountHolder.trim(),
     account_number:accountNumber.trim(),branch_name:branchName.trim(),
     routing_number:routingNumber.trim(),account_type:accountType,
     district:district.trim()||null
    };
   }else{
    payload={action:"withdrawal.create",currency,amount_atomic,payment_method:method.id,destination_account:destination.trim()};
    if(currency==="BDT")payload.payment_channel=method.channel;
    else payload.network="BEP20";
   }
   const result=await financialRequest<{withdrawal:{reference_no:string;status:string}}>(payload);
   setNotice("Withdrawal request submitted. Reference: "+result.withdrawal.reference_no+". Funds are reserved pending Admin review.");
   setAmount("");setDestination("");clearBankForm();setBankOpen(false);
   await load();
  }catch(e){setError(e instanceof Error?e.message:"Withdrawal request failed.");}
  finally{setBusy(false);}
 }
 return <AuthGate><SiteShell>
  <div className="withdrawal-mode-switch" role="group" aria-label="Currency">
   <button type="button" className={currency==="BDT"?"withdrawal-mode-tab active":"withdrawal-mode-tab"} onClick={()=>{setCurrency("BDT");setAmount("");setDestination("");setBankOpen(false);}}>BDT · Local</button>
   <button type="button" className={currency==="USDT"?"withdrawal-mode-tab active":"withdrawal-mode-tab"} onClick={()=>{setCurrency("USDT");setAmount("");setDestination("");setBankOpen(false);}}>USDT · BEP20</button>
  </div>
  {error&&<p className="withdrawal-demo-notice" role="alert">{error}</p>}
  {notice&&<p className="withdrawal-demo-notice" role="status">{notice}</p>}
  {loading?<p className="muted">Loading withdrawal methods…</p>:methods.length===0?
   <p className="muted">No withdrawal methods are enabled by Admin yet.</p>:
   <div className="withdrawal-method-grid">{methods.map(m=><button type="button" key={m.id}
    className={selected===m.id?"withdrawal-method selected":"withdrawal-method"}
    onClick={()=>chooseMethod(m.id)}>
    <span className="payment-logo">{m.logo_url?<img src={m.logo_url} alt={m.method_name+" logo"}/>:m.id===BANK_METHOD_ID?"🏦":currency==="USDT"?"₮":m.method_name.slice(0,2)}</span>
    <strong>{m.id===BANK_METHOD_ID?"Bank":m.method_name}</strong>
    <span className="withdrawal-select-mark">{selected===m.id?"✓":""}</span>
   </button>)}</div>
  }
  {method&&!isBank&&<form className="withdrawal-form" onSubmit={submit}>
   <h2>Withdrawal Details</h2>
   <p className="withdrawal-selected-channel">{currency==="USDT"?"BEP20 Network":method.channel} · Fee {fromAtomic(method.withdrawal_fee_atomic??method.fee_atomic,currency)} {currency} · Min {fromAtomic(method.withdrawal_min_amount_atomic??method.min_amount_atomic,currency)} {currency} · Max {fromAtomic(method.withdrawal_max_amount_atomic??method.max_amount_atomic,currency)} {currency}</p>
   <label className="withdrawal-field"><span>Amount ({currency})</span><input type="number" min={amountInput(method.withdrawal_min_amount_atomic??method.min_amount_atomic,currency)} max={amountInput(method.withdrawal_max_amount_atomic??method.max_amount_atomic,currency)} step={currency==="BDT"?"0.01":"0.000001"} required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Enter amount"/></label>
   <label className="withdrawal-field"><span>{currency==="BDT"?"Receiving Number / Account":"Receiving BEP20 Wallet Address"}</span><input required minLength={6} maxLength={200} value={destination} onChange={e=>setDestination(e.target.value.trimStart())} placeholder="Enter destination"/></label>
   <button className="withdrawal-submit" disabled={busy} type="submit">{busy?"Submitting…":"Request Withdrawal"} <PremiumIcon name="chevron" size={18}/></button>
  </form>}
  {bankOpen&&isBank&&<div className="withdrawal-modal-backdrop" role="presentation" onMouseDown={e=>{if(e.target===e.currentTarget)setBankOpen(false);}}>
   <section className="withdrawal-bank-modal" role="dialog" aria-modal="true" aria-labelledby="withdrawal-bank-title">
    <header className="withdrawal-bank-modal__head"><div><span className="eyebrow">BDT · BANK TRANSFER</span><h2 id="withdrawal-bank-title">Bank Withdrawal</h2><p>Enter the bank account where you want to receive your payout.</p></div>
     <button type="button" className="withdrawal-bank-modal__close" aria-label="Close bank form" onClick={()=>setBankOpen(false)}>×</button>
    </header>
    <form className="withdrawal-bank-form" onSubmit={submit}>
     <p className="withdrawal-selected-channel">Fee {fromAtomic(method.withdrawal_fee_atomic??0,"BDT")} BDT · Min {fromAtomic(method.withdrawal_min_amount_atomic??method.min_amount_atomic,"BDT")} BDT · Max {fromAtomic(method.withdrawal_max_amount_atomic??method.max_amount_atomic,"BDT")} BDT</p>
     <label className="withdrawal-field"><span>Bank Name</span><select required value={bankName} onChange={e=>setBankName(e.target.value)}><option value="">Select your bank</option>{BANKS.map(name=><option key={name} value={name}>{name}</option>)}<option value="Other">Other bank</option></select></label>
     {bankName==="Other"&&<label className="withdrawal-field"><span>Enter Bank Name</span><input required maxLength={100} value={otherBank} onChange={e=>setOtherBank(e.target.value)} placeholder="Bank name"/></label>}
     <label className="withdrawal-field"><span>Account Holder Name</span><input required minLength={2} maxLength={100} value={accountHolder} onChange={e=>setAccountHolder(e.target.value)} placeholder="As shown on bank account"/></label>
     <label className="withdrawal-field"><span>Account Number</span><input required minLength={6} maxLength={34} pattern="[0-9A-Za-z-]{6,34}" value={accountNumber} onChange={e=>setAccountNumber(e.target.value)} inputMode="numeric" placeholder="Enter bank account number"/></label>
     <label className="withdrawal-field"><span>Branch Name</span><input required minLength={2} maxLength={100} value={branchName} onChange={e=>setBranchName(e.target.value)} placeholder="Bank branch name"/></label>
     <label className="withdrawal-field"><span>Routing Number (9 digits)</span><input required minLength={9} maxLength={9} pattern="[0-9]{9}" inputMode="numeric" value={routingNumber} onChange={e=>setRoutingNumber(e.target.value.replace(/\D/g,"").slice(0,9))} placeholder="9-digit branch routing number"/></label>
     <label className="withdrawal-field"><span>Account Type</span><select value={accountType} onChange={e=>setAccountType(e.target.value)}><option value="Savings">Savings</option><option value="Current">Current</option><option value="Other">Other</option></select></label>
     <label className="withdrawal-field"><span>District (Optional)</span><input maxLength={80} value={district} onChange={e=>setDistrict(e.target.value)} placeholder="Branch district"/></label>
     <label className="withdrawal-field"><span>Withdrawal Amount (BDT)</span><input type="number" required min={amountInput(method.withdrawal_min_amount_atomic??method.min_amount_atomic,"BDT")} max={amountInput(method.withdrawal_max_amount_atomic??method.max_amount_atomic,"BDT")} step="0.01" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Enter amount"/></label>
     <p className="withdrawal-bank-hint">Please verify your account number and branch routing number with your bank before submitting.</p>
     <button className="withdrawal-submit" disabled={busy} type="submit">{busy?"Submitting…":"Submit Bank Withdrawal"} <PremiumIcon name="chevron" size={18}/></button>
    </form>
   </section>
  </div>}
 </SiteShell></AuthGate>
}
