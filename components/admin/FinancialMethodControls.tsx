"use client";
import {useState} from "react";
import {financialRequest} from "@/lib/financialApi";
import "./FinancialMethodControls.css";

export type ControlledMethod = {
  id:string; currency:"BDT"|"USDT"; method_name:string;
  enabled?:boolean; withdrawal_enabled?:boolean;
  deposit_control_mode?:string; deposit_disabled_until?:string|null;
  withdrawal_control_mode?:string; withdrawal_disabled_until?:string|null;
  deposit_supported?:boolean; withdrawal_supported?:boolean;
};

type Props={direction:"deposit"|"withdrawal";methods:ControlledMethod[];onRefresh:()=>Promise<void>};
const modeLabel=(mode?:string,until?:string|null,legacyEnabled?:boolean)=>{
  if(mode==="disabled"||legacyEnabled===false) return "Manual disable";
  if(mode==="temporary_disabled") {
    if(!until) return "Invalid schedule";
    return Date.parse(until)<=Date.now()?"Enabled · schedule expired":"Scheduled disable";
  }
  return "Enabled";
};
export default function FinancialMethodControls({direction,methods,onRefresh}:Props){
  const [until,setUntil]=useState("");
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const visibleMethods=methods.filter(method=>direction==="deposit"?method.deposit_supported!==false:method.withdrawal_supported!==false);
  async function run(operation:string,methodId?:string){
    const scheduled=operation.startsWith("temporary_disable");
    if(scheduled&&!until){setError("Scheduled disable-এর জন্য শেষ হওয়ার তারিখ ও সময় নির্বাচন করুন।");return;}
    const scope=methodId?methods.find(m=>m.id===methodId)?.method_name:"সব payment method";
    const actionLabel=operation.startsWith("enable")?"Enable":operation.startsWith("temporary")?"Scheduled disable":"Manual disable";
    if(!window.confirm(`${scope??"Payment method"} — ${actionLabel} করতে চান?`)) return;
    setBusy(methodId??"all");setError("");setNotice("");
    try{
      await financialRequest({action:"admin.method-controls.update",direction,operation,
        method_id:methodId,
        until:scheduled?new Date(until).toISOString():undefined});
      setNotice("Payment method control আপডেট হয়েছে।");
      await onRefresh();
    }catch(e){setError(e instanceof Error?e.message:"Control update failed.");}
    finally{setBusy("");}
  }
  return <section className="fm-controls" aria-label={direction+" method availability controls"}>
    <div className="fm-controls__heading"><div><h3>{direction==="deposit"?"Deposit availability":"Withdrawal availability"}</h3><p>Enable, manual disable, অথবা নির্দিষ্ট সময়ের জন্য বন্ধ রাখুন।</p></div></div>
    <div className="fm-controls__global">
      <label>Scheduled expiry <input type="datetime-local" value={until} onChange={e=>setUntil(e.target.value)}/></label>
      <div className="fm-controls__actions">
        <button type="button" disabled={!!busy} onClick={()=>void run("enable_all")}>Enable all</button>
        <button type="button" className="is-warning" disabled={!!busy} onClick={()=>void run("disable_all")}>Manual disable all</button>
        <button type="button" className="is-scheduled" disabled={!!busy||!until} onClick={()=>void run("temporary_disable_all")}>Schedule disable all</button>
      </div>
    </div>
    {error&&<p className="fm-controls__error" role="alert">{error}</p>}
    {notice&&<p className="fm-controls__notice" role="status">{notice}</p>}
    <div className="fm-controls__list">
      {visibleMethods.map(method=>{
        const mode=direction==="deposit"?method.deposit_control_mode:method.withdrawal_control_mode;
        const expiry=direction==="deposit"?method.deposit_disabled_until:method.withdrawal_disabled_until;
        return <article className="fm-controls__item" key={method.id}>
          <div className="fm-controls__method"><strong>{method.method_name}</strong><span>{method.currency} · {modeLabel(mode,expiry,direction==="deposit"?method.enabled:method.withdrawal_enabled)}{mode==="temporary_disabled"&&expiry?" · "+new Date(expiry).toLocaleString():""}</span></div>
          <div className="fm-controls__actions">
            <button type="button" disabled={!!busy} onClick={()=>void run("enable_one",method.id)}>Enable</button>
            <button type="button" className="is-warning" disabled={!!busy} onClick={()=>void run("disable_one",method.id)}>Manual disable</button>
            <button type="button" className="is-scheduled" disabled={!!busy||!until} onClick={()=>void run("temporary_disable_one",method.id)}>Schedule disable</button>
          </div>
        </article>;
      })}
      {visibleMethods.length===0&&<p className="fm-controls__method">No supported methods configured for this direction.</p>}
    </div>
  </section>;
}
