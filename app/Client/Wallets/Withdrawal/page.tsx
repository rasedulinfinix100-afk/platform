"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {SiteShell} from "@/components/SiteShell";
import {AuthGate} from "@/components/AuthGate";
import {PremiumIcon} from "@/components/PremiumIcon";
import {financialRequest,fromAtomic,toAtomic,type Currency,type PaymentMethod,type FinancialRecord} from "@/lib/financialApi";
import "./withdrawal.css";

type Wallet={currency:Currency;available_atomic:number;reserved_atomic:number};
const amountInput=(value:number,currency:Currency)=>(value/(currency==="BDT"?100:1_000_000)).toFixed(currency==="BDT"?2:6);
export default function WithdrawalPage(){
 const [currency,setCurrency]=useState<Currency>("BDT");
 const [methods,setMethods]=useState<PaymentMethod[]>([]);
 const [selected,setSelected]=useState("");
 const [wallets,setWallets]=useState<Wallet[]>([]);
 const [records,setRecords]=useState<FinancialRecord[]>([]);
 const [amount,setAmount]=useState("");
 const [destination,setDestination]=useState("");
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const [m,w,r]=await Promise.all([
    financialRequest<{methods:PaymentMethod[]}>({action:"withdrawal-methods.list",currency}),
    financialRequest<{wallet:Wallet[]}>({action:"wallet.get"}),
    financialRequest<{records:FinancialRecord[]}>({action:"withdrawal.mine"})
   ]);
   setMethods(m.methods);setSelected(old=>m.methods.some(x=>x.id===old)?old:(m.methods[0]?.id??""));
   setWallets(w.wallet);setRecords(r.records.filter(x=>x.currency===currency));
  }catch(e){setError(e instanceof Error?e.message:"Could not load wallet information.");}
  finally{setLoading(false);}
 },[currency]);
 useEffect(()=>{void load();},[load]);
 const method=methods.find(x=>x.id===selected);
 const wallet=wallets.find(x=>x.currency===currency);
 async function submit(e:FormEvent){
  e.preventDefault();setBusy(true);setError("");setNotice("");
  try{
   if(!method)throw new Error("No enabled withdrawal method is available.");
   const amount_atomic=toAtomic(amount,currency);
   const payload:Record<string,unknown>={action:"withdrawal.create",currency,amount_atomic,payment_method:method.id,destination_account:destination.trim()};
   if(currency==="BDT")payload.payment_channel=method.channel;
   else payload.network="BEP20";
   const result=await financialRequest<{withdrawal:{reference_no:string;status:string}}>(payload);
   setNotice("Withdrawal request reserved successfully. Reference: "+result.withdrawal.reference_no+". Admin approval and payout are still required.");
   setAmount("");setDestination("");await load();
  }catch(e){setError(e instanceof Error?e.message:"Withdrawal request failed.");}
  finally{setBusy(false);}
 }
 return <AuthGate><SiteShell>
  <section className="withdrawal-heading"><span className="eyebrow">WALLET · WITHDRAWAL</span><h1>Withdraw Funds</h1><p>Available funds are reserved securely when you submit. Admin approval and payout are required.</p></section>
  <div className="withdrawal-mode-switch" role="group" aria-label="Currency">
   <button type="button" className={currency==="BDT"?"withdrawal-mode-tab active":"withdrawal-mode-tab"} onClick={()=>{setCurrency("BDT");setAmount("");setDestination("");}}>BDT · Local</button>
   <button type="button" className={currency==="USDT"?"withdrawal-mode-tab active":"withdrawal-mode-tab"} onClick={()=>{setCurrency("USDT");setAmount("");setDestination("");}}>USDT · BEP20</button>
  </div>
  {error&&<p className="withdrawal-demo-notice" role="alert">{error}</p>}
  {notice&&<p className="withdrawal-demo-notice" role="status">{notice}</p>}
  {loading?<p className="muted">Loading wallet and methods…</p>:<>
   <section className="payment-instructions"><div className="wallet-section-title"><h2>Available Balance</h2><span>{currency}</span></div><strong>{fromAtomic(wallet?.available_atomic??0,currency)} {currency}</strong><p className="payment-help">Reserved: {fromAtomic(wallet?.reserved_atomic??0,currency)} {currency}</p></section>
   {methods.length===0?<p className="muted">No withdrawal methods are enabled by Admin yet.</p>:<>
    <h2 className="section-title">Choose Withdrawal Method</h2>
    <div className="withdrawal-method-grid">{methods.map(m=><button type="button" key={m.id} className={selected===m.id?"withdrawal-method selected":"withdrawal-method"} onClick={()=>setSelected(m.id)}><span className="payment-logo">{m.logo_url?<img src={m.logo_url} alt={m.method_name+" logo"}/>:currency==="USDT"?"₮":m.method_name.slice(0,2)}</span><strong>{m.method_name}</strong><span className="withdrawal-select-mark">{selected===m.id?"✓":""}</span></button>)}</div>
    {method&&<form className="withdrawal-form" onSubmit={submit}>
     <h2>Withdrawal Details</h2>
     <p className="withdrawal-selected-channel">{currency==="USDT"?"BEP20 Network":method.channel} · Fee {fromAtomic(method.fee_atomic,currency)} {currency} · Min {fromAtomic(method.withdrawal_min_amount_atomic??method.min_amount_atomic,currency)} {currency} · Max {fromAtomic(method.max_amount_atomic,currency)} {currency}</p>
     <label className="withdrawal-field"><span>Amount ({currency})</span><input type="number" min={amountInput(method.withdrawal_min_amount_atomic??method.min_amount_atomic,currency)} max={amountInput(method.max_amount_atomic,currency)} step={currency==="BDT"?"0.01":"0.000001"} required value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Enter amount"/></label>
     <label className="withdrawal-field"><span>{currency==="BDT"?"Receiving Number / Account":"Receiving BEP20 Wallet Address"}</span><input required minLength={6} maxLength={200} value={destination} onChange={e=>setDestination(e.target.value.trimStart())} placeholder="Enter destination"/></label>
     <button className="withdrawal-submit" disabled={busy} type="submit">{busy?"Submitting…":"Request Withdrawal"} <PremiumIcon name="chevron" size={18}/></button>
    </form>}
   </>}
  </>}
  <h2 className="section-title">Recent Withdrawal Requests</h2>
  {records.length===0?<p className="muted">No withdrawal requests found.</p>:<div className="admin-method-list">{records.map(r=><article className="admin-method" key={r.id}><strong>{r.reference_no} · {fromAtomic(r.amount_atomic,r.currency)} {r.currency}</strong><span>{r.payment_method} · {r.status==="on_hold"?"Hold":r.status}</span>{r.review_reason&&<small>{r.review_reason}</small>}<small>{new Date(r.created_at).toLocaleString()}</small></article>)}</div>}
 </SiteShell></AuthGate>
}
