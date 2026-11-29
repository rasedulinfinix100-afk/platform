"use client";
import {useCallback,useEffect,useMemo,useState} from "react";
import {financialRequest,fromAtomic,toAtomic,type Currency,type FinancialRecord,type WithdrawalMethod} from "@/lib/financialApi";
import "./page.css";

type Decision="approved"|"rejected"|"paid"|"failed"|"hold"|"release_hold";
type Draft={minimum:string;maximum:string;fee:string;enabled:boolean;logo:string};
const amountInput=(value:number,currency:Currency)=>(value/(currency==="BDT"?100:1_000_000)).toFixed(currency==="BDT"?2:6);
const statusLabel=(status:string)=>status==="on_hold"?"Hold":status==="approved"?"Approved · Awaiting payout":status.charAt(0).toUpperCase()+status.slice(1);

export default function WithdrawalManagement(){
 const [records,setRecords]=useState<FinancialRecord[]>([]);
 const [methods,setMethods]=useState<WithdrawalMethod[]>([]);
 const [drafts,setDrafts]=useState<Record<string,Draft>>({});
 const [reasons,setReasons]=useState<Record<string,string>>({});
 const [status,setStatus]=useState("pending");
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState("");
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [revealedBankAccounts,setRevealedBankAccounts]=useState<Record<string,boolean>>({});

 const loadRecords=useCallback(async()=>{
  const result=await financialRequest<{records:FinancialRecord[]}>({
   action:"admin.withdrawal.list",status:status==="all"?undefined:status
  });
  setRecords(result.records??[]);
 },[status]);

 const loadMethods=useCallback(async()=>{
  const result=await financialRequest<{methods:WithdrawalMethod[]}>({action:"admin.withdrawal.methods.list"});
  const list=result.methods??[];
  setMethods(list);
  setDrafts(current=>{
   const next={...current};
   for(const method of list){
    if(!next[method.id]) next[method.id]={
     minimum:amountInput(method.withdrawal_min_amount_atomic,method.currency),
     maximum:amountInput(method.withdrawal_max_amount_atomic,method.currency),
     fee:amountInput(method.withdrawal_fee_atomic,method.currency),
     enabled:method.withdrawal_enabled,
     logo:method.logo_url??""
    };
   }
   return next;
  });
 },[]);

 const refresh=useCallback(async()=>{
  setLoading(true);setError("");
  try{await Promise.all([loadRecords(),loadMethods()]);}
  catch(e){setError(e instanceof Error?e.message:"Could not load withdrawal management data.");}
  finally{setLoading(false);}
 },[loadRecords,loadMethods]);

 useEffect(()=>{void refresh();},[refresh]);
 const methodById=useMemo(()=>new Map(methods.map(m=>[m.id,m])),[methods]);

 async function review(id:string,decision:Decision){
  const defaults:Record<Decision,string>={
   approved:"Approved by Admin; awaiting payout.",
   rejected:"Rejected by Admin; reserved funds released when applicable.",
   paid:"Payout sent and confirmed by Admin.",
   failed:"Payout failed; reserved funds released.",
   hold:"Placed on hold by Admin. Funds remain reserved.",
   release_hold:"Hold released by Admin."
  };
  const reason=reasons[id]?.trim()||defaults[decision];
  setBusy(id);setError("");setNotice("");
  try{
   const result=await financialRequest<{result:{status:string}}>({action:"admin.withdrawal.review",request_id:id,decision,reason});
   setNotice(`${id} updated: ${statusLabel(result.result.status)}.`);
   await loadRecords();
  }catch(e){setError(e instanceof Error?e.message:"Withdrawal review failed.");}
  finally{setBusy("");}
 }

 async function saveMethod(method:WithdrawalMethod){
  const draft=drafts[method.id];
  setBusy("method:"+method.id);setError("");setNotice("");
  try{
   const minimum=toAtomic(draft.minimum,method.currency);
   const maximum=toAtomic(draft.maximum,method.currency);
   const fee=/^0+(\.0+)?$/.test(draft.fee.trim())?0:toAtomic(draft.fee,method.currency);
   if(maximum<minimum) throw new Error("Withdrawal maximum cannot be below the minimum.");
   if(fee>=minimum) throw new Error("Withdrawal fee must be lower than the minimum amount.");
   await financialRequest({
    action:"admin.withdrawal.methods.update",id:method.id,
    withdrawal_min_amount_atomic:minimum,withdrawal_max_amount_atomic:maximum,
    withdrawal_fee_atomic:fee,withdrawal_enabled:draft.enabled,logo_url:draft.logo.trim()||null
   });
   setNotice(`${method.method_name} withdrawal settings saved.`);
   await loadMethods();
  }catch(e){setError(e instanceof Error?e.message:"Could not save withdrawal settings.");}
  finally{setBusy("");}
 }

 return <section className="route-surface withdrawal-admin">
  <header className="panel withdrawal-admin__hero">
   <span className="eyebrow">ADMINISTRATION · FINANCE</span>
   <h1>Withdrawal Management</h1>
   <p className="muted">Control withdrawal minimums and method logos. Review requests safely; Hold keeps reserved funds locked until the hold is released or the request is rejected.</p>
  </header>
  {error&&<p className="notice withdrawal-admin__notice" role="alert">{error}</p>}
  {notice&&<p className="notice withdrawal-admin__notice" role="status">{notice}</p>}

  <nav className="withdrawal-admin__shortcuts" aria-label="Withdrawal management shortcuts">
   <button type="button" onClick={()=>document.getElementById("withdrawal-method-settings")?.scrollIntoView({behavior:"smooth",block:"start"})}>Method Settings</button>
   <button type="button" onClick={()=>document.getElementById("withdrawal-request-list")?.scrollIntoView({behavior:"smooth",block:"start"})}>Withdrawal Requests</button>
   <button type="button" onClick={()=>{setStatus("pending");document.getElementById("withdrawal-request-list")?.scrollIntoView({behavior:"smooth",block:"start"});}}>Pending Requests</button>
   <button type="button" onClick={()=>void refresh()}>Refresh Data</button>
  </nav>

  <section className="withdrawal-admin__section" id="withdrawal-method-settings">
   <div className="withdrawal-admin__section-head">
    <div><span className="eyebrow">ADMIN CONTROLS</span><h2>Method Settings</h2><p className="muted">Withdrawal minimum is independent of the Deposit minimum.</p></div>
   </div>
   {loading?<p className="muted">Loading method settings…</p>:methods.length===0?<p className="muted">No payment methods configured.</p>:
    <div className="withdrawal-admin__method-grid">
     {methods.map(method=>{
      const draft=drafts[method.id]??{minimum:amountInput(method.withdrawal_min_amount_atomic,method.currency),maximum:amountInput(method.withdrawal_max_amount_atomic,method.currency),fee:amountInput(method.withdrawal_fee_atomic,method.currency),enabled:method.withdrawal_enabled,logo:method.logo_url??""};
      return <article className="withdrawal-admin__method-card" key={method.id}>
       <div className="withdrawal-admin__method-top">
        <div className="withdrawal-admin__logo">{draft.logo.trim()?<img src={draft.logo.trim()} alt={method.method_name+" logo"}/>:<span>{method.method_name.slice(0,2).toUpperCase()}</span>}</div>
        <div className="withdrawal-admin__method-title"><strong>{method.method_name}</strong><span>{method.currency}{method.network?" · "+method.network:method.channel?" · "+method.channel:""}</span></div>
        <span className={method.withdrawal_enabled?"withdrawal-admin__enabled":"withdrawal-admin__disabled"}>{method.withdrawal_enabled?"Enabled":"Disabled"}</span>
       </div>
       <label className="withdrawal-admin__field"><span>Minimum withdrawal ({method.currency})</span>
        <input inputMode="decimal" value={draft.minimum} onChange={e=>setDrafts(v=>({...v,[method.id]:{...draft,minimum:e.target.value}}))} placeholder={method.currency==="BDT"?"100.00":"1.000000"}/>
       </label>
       <label className="withdrawal-admin__field"><span>Maximum withdrawal ({method.currency})</span>
        <input inputMode="decimal" value={draft.maximum} onChange={e=>setDrafts(v=>({...v,[method.id]:{...draft,maximum:e.target.value}}))} placeholder="Enter maximum"/>
       </label>
       <label className="withdrawal-admin__field"><span>Withdrawal fee ({method.currency})</span>
        <input inputMode="decimal" value={draft.fee} onChange={e=>setDrafts(v=>({...v,[method.id]:{...draft,fee:e.target.value}}))} placeholder="0"/>
       </label>
       <label className="withdrawal-admin__toggle"><input type="checkbox" checked={draft.enabled} onChange={e=>setDrafts(v=>({...v,[method.id]:{...draft,enabled:e.target.checked}}))}/><span>Enable this withdrawal method</span></label>
       <label className="withdrawal-admin__field"><span>Method logo URL (HTTPS)</span>
        <input type="url" value={draft.logo} onChange={e=>setDrafts(v=>({...v,[method.id]:{...draft,logo:e.target.value}}))} placeholder="https://example.com/logo.png"/>
       </label>
       <button className="withdrawal-admin__save" type="button" disabled={busy==="method:"+method.id} onClick={()=>void saveMethod(method)}>{busy==="method:"+method.id?"Saving…":"Save Method Settings"}</button>
      </article>;
     })}
    </div>
   }
  </section>

  <section className="withdrawal-admin__section" id="withdrawal-request-list">
   <div className="withdrawal-admin__section-head withdrawal-admin__request-head">
    <div><span className="eyebrow">CUSTOMER REQUESTS</span><h2>Withdrawal Requests</h2></div>
    <select aria-label="Filter withdrawal requests" value={status} onChange={e=>setStatus(e.target.value)}>
     <option value="pending">Pending</option><option value="approved">Approved · Awaiting payout</option>
     <option value="on_hold">Hold</option><option value="rejected">Rejected</option>
     <option value="paid">Paid</option><option value="failed">Failed</option><option value="all">All requests</option>
    </select>
   </div>
   {loading?<p className="muted">Loading requests…</p>:records.length===0?<p className="muted">No withdrawal requests in this filter.</p>:
    <div className="withdrawal-admin__request-list">
     {records.map(record=>{
      const method=methodById.get(record.payment_method);
      const heldFrom=record.held_from_status;
      return <article className="withdrawal-admin__request-card" key={record.id}>
       <div className="withdrawal-admin__request-top">
        <div className="withdrawal-admin__request-brand">
         <div className="withdrawal-admin__logo">{method?.logo_url?<img src={method.logo_url} alt={method.method_name+" logo"}/>:<span>{(method?.method_name??record.payment_method).slice(0,2).toUpperCase()}</span>}</div>
         <div><strong>{record.reference_no}</strong><span>{method?.method_name??record.payment_method} · {record.currency}</span></div>
        </div>
        <span className={"withdrawal-admin__status withdrawal-admin__status--"+record.status}>{statusLabel(record.status)}</span>
       </div>
       <div className="withdrawal-admin__amount-row"><strong>{fromAtomic(record.amount_atomic,record.currency)} {record.currency}</strong><span>Fee {fromAtomic(record.fee_atomic??0,record.currency)} {record.currency}</span></div>
       <div className="withdrawal-admin__details">
        <span><b>Customer ID</b>{record.user_id}</span>
        <span><b>Method / Channel</b>{record.payment_channel??record.network??"—"}</span>
        {record.bank_details?<>
         <span><b>Bank Name</b>{record.bank_details.bank_name}</span>
         <span><b>Account Holder</b>{record.bank_details.account_holder_name}</span>
         <span className="withdrawal-admin__bank-account"><b>Account Number</b><span>{revealedBankAccounts[record.id]?record.bank_details.account_number:"••••••••"+record.bank_details.account_number.slice(-4)}</span><button type="button" onClick={()=>setRevealedBankAccounts(current=>({...current,[record.id]:!current[record.id]}))}>{revealedBankAccounts[record.id]?"Hide":"Show"}</button></span>
         <span><b>Branch</b>{record.bank_details.branch_name}</span>
         <span><b>Routing Number</b>{record.bank_details.routing_number}</span>
         <span><b>Account Type</b>{record.bank_details.account_type}</span>
         {record.bank_details.district&&<span><b>District</b>{record.bank_details.district}</span>}
        </>:<span className="withdrawal-admin__destination"><b>Destination</b>{record.destination_account??"—"}</span>}
        <span><b>Submitted</b>{new Date(record.created_at).toLocaleString()}</span>
        {record.reviewed_at&&<span><b>Last reviewed</b>{new Date(record.reviewed_at).toLocaleString()}</span>}
        {record.paid_at&&<span><b>Paid at</b>{new Date(record.paid_at).toLocaleString()}</span>}
        {heldFrom&&<span><b>Held from</b>{statusLabel(heldFrom)}</span>}
       </div>
       {record.review_reason&&<p className="withdrawal-admin__reason"><b>Admin note:</b> {record.review_reason}</p>}
       {["pending","approved","on_hold"].includes(record.status)&&<>
        <label className="withdrawal-admin__field"><span>Admin note / decision reason</span>
         <textarea rows={2} value={reasons[record.id]??""} onChange={e=>setReasons(v=>({...v,[record.id]:e.target.value}))} placeholder="Optional note for audit history"/>
        </label>
        <div className="withdrawal-admin__actions">
         {record.status==="pending"&&<>
          <button type="button" disabled={busy===record.id} onClick={()=>void review(record.id,"approved")}>Approve</button>
          <button type="button" className="is-danger" disabled={busy===record.id} onClick={()=>void review(record.id,"rejected")}>Reject</button>
          <button type="button" className="is-muted" disabled={busy===record.id} onClick={()=>void review(record.id,"hold")}>Hold</button>
         </>}
         {record.status==="approved"&&<>
          <button type="button" disabled={busy===record.id} onClick={()=>void review(record.id,"paid")}>Mark Paid</button>
          <button type="button" className="is-danger" disabled={busy===record.id} onClick={()=>void review(record.id,"failed")}>Payout Failed</button>
          <button type="button" className="is-muted" disabled={busy===record.id} onClick={()=>void review(record.id,"hold")}>Hold</button>
          <button type="button" className="is-danger" disabled={busy===record.id} onClick={()=>void review(record.id,"rejected")}>Reject & Release</button>
         </>}
         {record.status==="on_hold"&&<>
          <button type="button" disabled={busy===record.id} onClick={()=>void review(record.id,"release_hold")}>Release Hold</button>
          <button type="button" className="is-danger" disabled={busy===record.id} onClick={()=>void review(record.id,"rejected")}>Reject & Release</button>
          {heldFrom==="approved"&&<button type="button" className="is-danger" disabled={busy===record.id} onClick={()=>void review(record.id,"failed")}>Mark Failed</button>}
         </>}
        </div>
       </>}
      </article>;
     })}
    </div>
   }
  </section>
 </section>;
}
