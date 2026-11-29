"use client";
import {useCallback,useEffect,useState} from "react";
import {financialRequest,fromAtomic,type Currency,type PaymentMethod,type FinancialRecord} from "@/lib/financialApi";
import "./page.css";
export default function DepositManagement(){
 const [records,setRecords]=useState<FinancialRecord[]>([]);
 const [methods,setMethods]=useState<PaymentMethod[]>([]);
 const [status,setStatus]=useState("pending");
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [draft,setDraft]=useState({id:"",currency:"BDT" as Currency,method_name:"",channel:"bKash",network:"",receiving_destination:"",fee:"0",min:"100",max:"50000",enabled:false});
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{
   const [r,m]=await Promise.all([
    financialRequest<{records:FinancialRecord[]}>({action:"admin.deposit.list",status:status==="all"?undefined:status}),
    financialRequest<{methods:PaymentMethod[]}>({action:"admin.payment-methods.list"})
   ]);
   setRecords(r.records);setMethods(m.methods);
  }catch(e){setError(e instanceof Error?e.message:"Could not load Admin financial data.");}
  finally{setLoading(false);}
 },[status]);
 useEffect(()=>{void load();},[load]);
 function edit(m:PaymentMethod){
  setDraft({id:m.id,currency:m.currency,method_name:m.method_name,channel:m.channel??"bKash",network:m.network??(m.currency==="USDT"?"BEP20":""),receiving_destination:m.receiving_destination,fee:String(m.fee_atomic),min:String(m.min_amount_atomic),max:String(m.max_amount_atomic),enabled:m.enabled});
 }
 async function saveMethod(e:React.FormEvent){
  e.preventDefault();setBusy("config");setError("");setNotice("");
  try{
   const payload={action:"admin.payment-methods.upsert",id:draft.id||("method-"+draft.currency.toLowerCase()+"-"+draft.method_name.toLowerCase().replace(/[^a-z0-9]+/g,"-")),currency:draft.currency,method_name:draft.method_name,channel:draft.currency==="BDT"?draft.channel:null,network:draft.currency==="USDT"?"BEP20":null,receiving_destination:draft.receiving_destination,fee_atomic:Number(draft.fee),min_amount_atomic:Number(draft.min),max_amount_atomic:Number(draft.max),enabled:draft.enabled};
   await financialRequest(payload);setNotice("Payment method configuration saved.");setDraft({id:"",currency:"BDT",method_name:"",channel:"bKash",network:"",receiving_destination:"",fee:"0",min:"100",max:"50000",enabled:false});await load();
  }catch(e){setError(e instanceof Error?e.message:"Could not save payment configuration.");}
  finally{setBusy("");}
 }
 async function review(id:string,decision:"approved"|"rejected"){
  setBusy(id);setError("");setNotice("");
  try{await financialRequest({action:"admin.deposit.review",request_id:id,decision,reason:decision==="rejected"?"Rejected by Admin after manual transaction verification.":""});setNotice("Deposit request "+decision+".");await load();}
  catch(e){setError(e instanceof Error?e.message:"Review failed.");}
  finally{setBusy("");}
 }
 return <section className="route-surface">
  <header className="panel"><span className="eyebrow">ADMINISTRATION · FINANCE</span><h1>Deposit Management</h1><p className="muted">Verify transaction details before approving. Approval is the only action that credits the wallet.</p></header>
  {error&&<p className="notice" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
  <section className="admin-method-list"><h2>Payment Destination Configuration</h2><p className="muted">Only enter real receiving destinations you control. Keep disabled until verified.</p>
   {methods.map(m=><article className="admin-method" key={m.id}><strong>{m.method_name} · {m.currency} · {m.enabled?"Enabled":"Disabled"}</strong><span>{m.receiving_destination}</span><button type="button" onClick={()=>edit(m)}>Edit configuration</button></article>)}
   <form className="admin-method" onSubmit={saveMethod}>
    <strong>{draft.id?"Update payment method":"Add payment method"}</strong>
    <label>Currency<select value={draft.currency} onChange={e=>setDraft(x=>({...x,currency:e.target.value as Currency,channel:e.target.value==="BDT"?"bKash":"",network:e.target.value==="USDT"?"BEP20":""}))}><option value="BDT">BDT</option><option value="USDT">USDT · BEP20</option></select></label>
    <label>Method name<input required maxLength={40} value={draft.method_name} onChange={e=>setDraft(x=>({...x,method_name:e.target.value}))} placeholder="bKash / Nagad / USDT BEP20"/></label>
    {draft.currency==="BDT"&&<label>Payment channel<input required value={draft.channel} onChange={e=>setDraft(x=>({...x,channel:e.target.value}))} placeholder="bKash"/></label>}
    <label>Receiving destination<input required maxLength={200} value={draft.receiving_destination} onChange={e=>setDraft(x=>({...x,receiving_destination:e.target.value}))} placeholder="Official receiving number or BEP20 address"/></label>
    <label>Fee (atomic units)<input type="number" min="0" required value={draft.fee} onChange={e=>setDraft(x=>({...x,fee:e.target.value}))}/></label>
    <label>Minimum (atomic units)<input type="number" min="1" required value={draft.min} onChange={e=>setDraft(x=>({...x,min:e.target.value}))}/></label>
    <label>Maximum (atomic units)<input type="number" min="1" required value={draft.max} onChange={e=>setDraft(x=>({...x,max:e.target.value}))}/></label>
    <label><input type="checkbox" checked={draft.enabled} onChange={e=>setDraft(x=>({...x,enabled:e.target.checked}))}/> Enable this payment method</label>
    <button type="submit" disabled={busy==="config"}>{busy==="config"?"Saving…":"Save configuration"}</button>
   </form>
   <small className="notice">BDT uses poisha (100 = ৳1). USDT uses 1,000,000 atomic units per USDT. The form stores integer atomic units.</small>
  </section>
  <section className="admin-method-list"><div className="wallet-section-title"><h2>Deposit Requests</h2><select value={status} onChange={e=>setStatus(e.target.value)}><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All</option></select></div>
   {loading?<p className="muted">Loading requests…</p>:records.length===0?<p className="muted">No deposit requests.</p>:records.map(r=><article className="admin-method" key={r.id}>
    <strong>{r.reference_no} · {fromAtomic(r.amount_atomic,r.currency)} {r.currency}</strong>
    <span>User: {r.user_id}</span><span>{r.payment_method} · {r.payment_channel??r.network??""}</span>
    <span>Sender: {r.sender_number??r.sender_wallet_address??"—"}</span><span>Transaction: {r.transaction_reference??"—"}</span>
    <span>Status: {r.status} · {new Date(r.created_at).toLocaleString()}</span>
    {r.status==="pending"&&<div className="route-actions"><button disabled={busy===r.id} onClick={()=>void review(r.id,"approved")}>Approve & Credit</button><button disabled={busy===r.id} onClick={()=>void review(r.id,"rejected")}>Reject</button></div>}
   </article>)}
  </section>
 </section>
}
