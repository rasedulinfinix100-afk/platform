"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {financialRequest,fromAtomic,toAtomic,type Currency,type PaymentMethod,type FinancialRecord} from "@/lib/financialApi";
import FinancialMethodControls from "@/components/admin/FinancialMethodControls";
import "./page.css";
type CardProps={currency:Currency;name:string;method?:PaymentMethod;onSave:(p:Record<string,unknown>)=>Promise<void>};
function ConfigCard({currency,name,method,onSave}:CardProps){
 const [destination,setDestination]=useState(method?.receiving_destination??"");
 const [logoUrl,setLogoUrl]=useState(method?.logo_url??"");
 const [qrImageUrl,setQrImageUrl]=useState(method?.qr_image_url??"");
 const [fee,setFee]=useState(method?fromAtomic(method.fee_atomic,currency):"0");
 const [min,setMin]=useState(method?fromAtomic(method.min_amount_atomic,currency):"");
 const [max,setMax]=useState(method?fromAtomic(method.max_amount_atomic,currency):"");
 const [enabled,setEnabled]=useState(method?.enabled??false);
 const [demo,setDemo]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 useEffect(()=>{setDestination(method?.receiving_destination??"");setLogoUrl(method?.logo_url??"");setQrImageUrl(method?.qr_image_url??"");setFee(method?fromAtomic(method.fee_atomic,currency):"0");setMin(method?fromAtomic(method.min_amount_atomic,currency):"");setMax(method?fromAtomic(method.max_amount_atomic,currency):"");setEnabled(method?.enabled??false);setDemo(false);},[method,currency]);
 function loadDemo(){setDestination(currency==="BDT"?"DEMO-ONLY-NOT-A-REAL-ACCOUNT":"DEMO-ONLY-NOT-A-REAL-BEP20-WALLET");setFee("0");setMin(currency==="BDT"?"100":"1");setMax(currency==="BDT"?"25000":"100");setEnabled(false);setDemo(true);setLogoUrl("");setQrImageUrl("");setError("");}
 async function submit(e:FormEvent){e.preventDefault();setError("");if(demo||destination.startsWith("DEMO-ONLY")){setError("Demo destination cannot be saved. Replace it with your real destination.");return;}
  try{const f=fee.trim()===""||Number(fee)===0?0:toAtomic(fee,currency),lo=toAtomic(min,currency),hi=toAtomic(max,currency);if(hi<lo)throw new Error("Maximum must be greater than or equal to Minimum.");setBusy(true);await onSave({id:method?.id??("method-"+currency.toLowerCase()+"-"+name.toLowerCase().replace(/[^a-z0-9]+/g,"-")),currency,method_name:name,channel:currency==="BDT"?"Personal Account":null,network:currency==="USDT"?"BEP20":null,receiving_destination:destination.trim(),logo_url:logoUrl.trim(),qr_image_url:currency==="USDT"?qrImageUrl.trim():"",fee_atomic:f,min_amount_atomic:lo,max_amount_atomic:hi,enabled});}
  catch(e){setError(e instanceof Error?e.message:"Could not save configuration.");}finally{setBusy(false);}
 }
 return <form className="admin-method config-card" onSubmit={submit}>
  <div className="config-card-heading"><strong>{name}</strong><span>{method?.enabled?"Enabled":"Disabled"}</span></div>
  <p className="muted">{currency==="BDT"?"BDT · Personal Account":"USDT · BEP20 Network"}</p>
  <label>Official logo image URL<input type="url" value={logoUrl} onChange={e=>setLogoUrl(e.target.value)} placeholder="https://..."/></label>
  {logoUrl.trim().startsWith("https://")&&<div className="logo-url-preview"><img src={logoUrl.trim()} alt={name+" logo preview"}/><span>Logo preview</span></div>}
  {currency==="USDT"&&<><label>Wallet QR image URL<input type="url" value={qrImageUrl} onChange={e=>setQrImageUrl(e.target.value)} placeholder="https://..."/></label>{qrImageUrl.trim().startsWith("https://")&&<div className="qr-url-preview"><img src={qrImageUrl.trim()} alt="USDT wallet QR preview"/><span>Wallet QR preview</span></div>}</>}
  <label>Receiving destination<input required value={destination} onChange={e=>{setDestination(e.target.value);setDemo(e.target.value.startsWith("DEMO-ONLY"));}} placeholder={currency==="BDT"?"Your receiving number":"Your BEP20 wallet address"}/></label>
  <div className="config-amount-grid">
   <label>Fee ({currency})<input type="number" min="0" step={currency==="BDT"?"0.01":"0.000001"} value={fee} onChange={e=>setFee(e.target.value)}/></label>
   <label>Minimum ({currency})<input type="number" min="0.01" step={currency==="BDT"?"0.01":"0.000001"} required value={min} onChange={e=>setMin(e.target.value)} placeholder={currency==="BDT"?"e.g. 100":"e.g. 1"}/></label>
   <label>Maximum ({currency})<input type="number" min="0.01" step={currency==="BDT"?"0.01":"0.000001"} required value={max} onChange={e=>setMax(e.target.value)} placeholder={currency==="BDT"?"e.g. 25000":"e.g. 100"}/></label>
  </div>
  <button type="button" className="secondary-button" onClick={loadDemo}>Load demo values</button>
  {demo&&<p className="demo-warning">Demo only — not a real payment destination. Replace it before saving.</p>}
  <label className="enable-row"><input type="checkbox" checked={enabled} onChange={e=>setEnabled(e.target.checked)}/> Enable this payment method</label>
  {error&&<p className="notice" role="alert">{error}</p>}
  <button type="submit" disabled={busy||demo||!destination.trim()}>{busy?"Saving…":"Save "+currency+" configuration"}</button>
 </form>;
}
export default function DepositManagement(){
 const [records,setRecords]=useState<FinancialRecord[]>([]);const [methods,setMethods]=useState<PaymentMethod[]>([]);
 const [status,setStatus]=useState("pending");const [configModal,setConfigModal]=useState<Currency|null>(null);const [savedModal,setSavedModal]=useState(false);const [editingMethodId,setEditingMethodId]=useState<string|null>(null);
 const [loading,setLoading]=useState(true);const [busy,setBusy]=useState("");const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{setLoading(true);setError("");try{const [r,m]=await Promise.all([financialRequest<{records:FinancialRecord[]}>({action:"admin.deposit.list",status:status==="all"?undefined:status}),financialRequest<{methods:PaymentMethod[]}>({action:"admin.payment-methods.list"})]);setRecords(r.records);setMethods(m.methods);}catch(e){setError(e instanceof Error?e.message:"Could not load Admin financial data.");}finally{setLoading(false);}},[status]);
 useEffect(()=>{void load();},[load]);
 async function saveMethod(p:Record<string,unknown>){setError("");setNotice("");await financialRequest({...p,action:"admin.payment-methods.upsert"});setEditingMethodId(null);setConfigModal(null);setNotice("Configuration saved.");await load();}
 async function review(id:string,decision:"approved"|"rejected"){setBusy(id);setError("");setNotice("");try{await financialRequest({action:"admin.deposit.review",request_id:id,decision,reason:decision==="rejected"?"Rejected by Admin after manual transaction verification.":""});setNotice("");await load();}catch(e){setError(e instanceof Error?e.message:"Review failed.");}finally{setBusy("");}}
 const find=(name:string,c:Currency)=>methods.find(m=>m.currency===c&&m.method_name.toLowerCase()===name.toLowerCase());
 return <section className="route-surface">
  {error&&<p className="notice" role="alert">{error}</p>}
  <div className="deposit-admin-shortcuts">
   <button type="button" onClick={()=>{setEditingMethodId(null);setConfigModal("BDT");}}>BDT Configuration</button>
   <button type="button" onClick={()=>{setEditingMethodId(null);setConfigModal("USDT");}}>USDT Configuration</button>
   <button type="button" onClick={()=>setSavedModal(true)}>Save Method</button>
   <button type="button" onClick={()=>document.getElementById("deposit-request-list")?.scrollIntoView({behavior:"smooth",block:"start"})}>Deposit Request</button>
  </div>
  <FinancialMethodControls direction="deposit" methods={methods} onRefresh={load}/>
  <section className="admin-method-list" id="deposit-request-list"><div className="wallet-section-title"><h2>Deposit Requests</h2><select value={status} onChange={e=>setStatus(e.target.value)}><option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="all">All</option></select></div>
   {loading?<p className="muted">Loading requests…</p>:records.length===0?<p className="muted">No deposit requests.</p>:records.map(r=><article className="admin-method" key={r.id}><strong>{r.reference_no} · {fromAtomic(r.amount_atomic,r.currency)} {r.currency}</strong><span>User: {r.user_id}</span><span>{r.payment_method} · {r.payment_channel??r.network??""}</span><span>Sender: {r.sender_number??r.sender_wallet_address??"—"}</span><span>Transaction: {r.transaction_reference??"—"}</span><span>Status: {r.status} · {new Date(r.created_at).toLocaleString()}</span>{r.status==="pending"&&<div className="route-actions"><button disabled={busy===r.id} onClick={()=>void review(r.id,"approved")}>Approve & Credit</button><button disabled={busy===r.id} onClick={()=>void review(r.id,"rejected")}>Reject</button></div>}</article>)}
  </section>
  {configModal&&<div className="deposit-admin-modal-backdrop" role="presentation" onMouseDown={()=>{setConfigModal(null);setEditingMethodId(null);}}><section className="deposit-admin-modal" role="dialog" aria-modal="true" aria-labelledby="deposit-config-title" onMouseDown={e=>e.stopPropagation()}>
   <header><h2 id="deposit-config-title">{configModal} Configuration</h2><button type="button" aria-label="Close" onClick={()=>{setConfigModal(null);setEditingMethodId(null);}}>×</button></header>
   {editingMethodId&&methods.find(m=>m.id===editingMethodId)?(()=>{const selected=methods.find(m=>m.id===editingMethodId)!;return <ConfigCard key={"edit-"+selected.id} currency={selected.currency} name={selected.method_name} method={selected} onSave={saveMethod}/>;})():configModal==="BDT"?<div className="config-method-grid">
    <ConfigCard key={find("bKash","BDT")?.id??"bkash-new"} currency="BDT" name="bKash" method={find("bKash","BDT")} onSave={saveMethod}/>
    <ConfigCard key={find("Nagad","BDT")?.id??"nagad-new"} currency="BDT" name="Nagad" method={find("Nagad","BDT")} onSave={saveMethod}/>
    <ConfigCard key={find("Rocket","BDT")?.id??"rocket-new"} currency="BDT" name="Rocket" method={find("Rocket","BDT")} onSave={saveMethod}/>
   </div>:<ConfigCard key={find("USDT BEP20","USDT")?.id??"usdt-new"} currency="USDT" name="USDT BEP20" method={find("USDT BEP20","USDT")} onSave={saveMethod}/>}
  </section></div>}
  {savedModal&&<div className="deposit-admin-modal-backdrop" role="presentation" onMouseDown={()=>setSavedModal(false)}><section className="deposit-admin-modal saved-methods-modal" role="dialog" aria-modal="true" aria-labelledby="saved-methods-title" onMouseDown={e=>e.stopPropagation()}>
   <header><h2 id="saved-methods-title">Saved payment methods</h2><button type="button" aria-label="Close" onClick={()=>setSavedModal(false)}>×</button></header>
   {methods.length===0?<p className="muted">No saved payment methods.</p>:methods.map(m=><article className="admin-method" key={m.id}><strong>{m.method_name} · {m.currency}</strong><span>{m.receiving_destination}</span><span>{m.enabled?"Enabled":"Disabled"}</span><button type="button" onClick={()=>{setSavedModal(false);setConfigModal(m.currency);setEditingMethodId(m.id);}}>Edit {m.method_name}</button></article>)}
  </section></div>}
 </section>;
}
