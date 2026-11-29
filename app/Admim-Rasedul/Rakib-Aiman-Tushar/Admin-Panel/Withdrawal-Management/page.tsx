"use client";
import {useCallback,useEffect,useState} from "react";
import {financialRequest,fromAtomic,type FinancialRecord} from "@/lib/financialApi";
import "./page.css";
export default function WithdrawalManagement(){
 const [records,setRecords]=useState<FinancialRecord[]>([]);
 const [status,setStatus]=useState("pending");
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  setLoading(true);setError("");
  try{const r=await financialRequest<{records:FinancialRecord[]}>({action:"admin.withdrawal.list",status:status==="all"?undefined:status});setRecords(r.records);}
  catch(e){setError(e instanceof Error?e.message:"Could not load withdrawal requests.");}
  finally{setLoading(false);}
 },[status]);
 useEffect(()=>{void load();},[load]);
 async function review(id:string,decision:"approved"|"rejected"|"paid"|"failed"){
  const reason=decision==="failed"?"Payout failed; reserved funds released by Admin.":decision==="rejected"?"Rejected by Admin.":"";
  setBusy(id);setError("");setNotice("");
  try{
   await financialRequest({action:"admin.withdrawal.review",request_id:id,decision,reason});
   setNotice("Withdrawal request marked "+decision+".");await load();
  }catch(e){setError(e instanceof Error?e.message:"Withdrawal review failed.");}
  finally{setBusy("");}
 }
 return <section className="route-surface">
  <header className="panel"><span className="eyebrow">ADMINISTRATION · FINANCE</span><h1>Withdrawal Management</h1><p className="muted">Approve requests before payout. Mark Paid only after funds are actually sent. Failed payouts release reserved funds once.</p></header>
  {error&&<p className="notice" role="alert">{error}</p>}{notice&&<p className="notice" role="status">{notice}</p>}
  <section className="admin-method-list">
   <div className="wallet-section-title"><h2>Withdrawal Requests</h2><select value={status} onChange={e=>setStatus(e.target.value)}><option value="pending">Pending</option><option value="approved">Approved · Awaiting payout</option><option value="paid">Paid</option><option value="rejected">Rejected</option><option value="failed">Failed</option><option value="all">All</option></select></div>
   {loading?<p className="muted">Loading requests…</p>:records.length===0?<p className="muted">No withdrawal requests.</p>:records.map(r=><article className="admin-method" key={r.id}>
    <strong>{r.reference_no} · {fromAtomic(r.amount_atomic,r.currency)} {r.currency}</strong>
    <span>User: {r.user_id}</span><span>Method: {r.payment_method} · {r.payment_channel??r.network??""}</span>
    <span>Destination: {r.destination_account??"—"}</span><span>Fee: {fromAtomic(r.fee_atomic??0,r.currency)} {r.currency}</span>
    <span>Status: {r.status} · {new Date(r.created_at).toLocaleString()}</span>
    {r.status==="pending"&&<div className="route-actions"><button disabled={busy===r.id} onClick={()=>void review(r.id,"approved")}>Approve for payout</button><button disabled={busy===r.id} onClick={()=>void review(r.id,"rejected")}>Reject & Release</button></div>}
    {r.status==="approved"&&<div className="route-actions"><button disabled={busy===r.id} onClick={()=>void review(r.id,"paid")}>Mark Paid</button><button disabled={busy===r.id} onClick={()=>void review(r.id,"failed")}>Payout Failed · Release</button></div>}
   </article>)}
  </section>
 </section>
}
