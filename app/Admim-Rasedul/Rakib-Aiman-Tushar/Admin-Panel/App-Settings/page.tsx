"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {currencyRequest,type CurrencyRate} from "@/lib/currencyApi";
import "./page.css";

type Tier={price_bdt_atomic:number;prize_pool_bdt_atomic:number;enabled:boolean};
type Prize={ticket_price_bdt_atomic:number;prize_pool_bdt_atomic:number;first_prize_bdt_atomic:number;second_prize_bdt_atomic:number;third_prize_bdt_atomic:number};
type Draw={id:string;draw_name:string;draw_at:string;status:string;ticket_draw_prizes:Prize[]};
type RateRow={id:string;rate_bdt_per_usdt:number;change_note:string|null;created_at:string};
type PrizeDraft={enabled:boolean;pool:string;first:string;second:string;third:string};
const money=(atomic:number)=>"৳"+(Number(atomic)/100).toLocaleString("en-BD",{maximumFractionDigits:2});
const dhakaInput=(iso:string)=>{const p=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Dhaka",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(iso));const v=Object.fromEntries(p.map(x=>[x.type,x.value]));return v.year+"-"+v.month+"-"+v.day+"T"+v.hour+":"+v.minute;};
const toIso=(value:string)=>new Date(value+":00+06:00").toISOString();
export default function AppSettings(){
 const [rate,setRate]=useState<CurrencyRate>(null);const [history,setHistory]=useState<RateRow[]>([]);
 const [draws,setDraws]=useState<Draw[]>([]);const [tiers,setTiers]=useState<Tier[]>([]);
 const [rateInput,setRateInput]=useState("");const [note,setNote]=useState("");
 const [drawName,setDrawName]=useState("");const [drawAt,setDrawAt]=useState("");const [editingId,setEditingId]=useState("");
 const [prizeDrafts,setPrizeDrafts]=useState<Record<string,PrizeDraft>>({});
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{try{const [r,h,d,t]=await Promise.all([
  currencyRequest<{rate:CurrencyRate}>({action:"currency.rate.get"}),
  currencyRequest<{history:RateRow[]}>({action:"currency.rate.history"}),
  currencyRequest<{draws:Draw[]}>({action:"admin.ticket.draws.manage.list"}),
  currencyRequest<{tiers:Tier[]}>({action:"admin.ticket.tiers.list"})
 ]);setRate(r.rate);setHistory(h.history||[]);setDraws(d.draws||[]);setTiers(t.tiers||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load settings.");}},[]);
 useEffect(()=>{void load();},[load]);
 function resetDrawForm(){setEditingId("");setDrawName("");setDrawAt("");setPrizeDrafts(Object.fromEntries(tiers.map(t=>[String(t.price_bdt_atomic),{enabled:true,pool:String(t.prize_pool_bdt_atomic/100),first:"",second:"",third:""}])));}
 useEffect(()=>{if(tiers.length&&!Object.keys(prizeDrafts).length)resetDrawForm();},[tiers]);
 function editDraw(d:Draw){const existing=new Map((d.ticket_draw_prizes||[]).map(p=>[String(p.ticket_price_bdt_atomic),p]));const next:Record<string,PrizeDraft>={};for(const t of tiers){const p=existing.get(String(t.price_bdt_atomic));next[String(t.price_bdt_atomic)]={enabled:!!p,pool:p?String(p.prize_pool_bdt_atomic/100):String(t.prize_pool_bdt_atomic/100),first:p?String(p.first_prize_bdt_atomic/100):"",second:p?String(p.second_prize_bdt_atomic/100):"",third:p?String(p.third_prize_bdt_atomic/100):""};}setPrizeDrafts(next);setEditingId(d.id);setDrawName(d.draw_name);setDrawAt(dhakaInput(d.draw_at));setError("");setNotice("Editing "+d.draw_name);}
 function toggleTier(key:string){setPrizeDrafts(old=>({...old,[key]:{...old[key],enabled:!old[key].enabled}}));}
 function setPrize(key:string,field:"pool"|"first"|"second"|"third",value:string){setPrizeDrafts(old=>({...old,[key]:{...old[key],[field]:value}}));}
 function buildPrizes(){return Object.entries(prizeDrafts).filter(([,p])=>p.enabled).map(([price,p])=>({ticket_price_bdt_atomic:Number(price),prize_pool_bdt_atomic:Math.round(Number(p.pool)*100),first_prize_bdt_atomic:Math.round(Number(p.first)*100),second_prize_bdt_atomic:Math.round(Number(p.second)*100),third_prize_bdt_atomic:Math.round(Number(p.third)*100)}));}
 async function saveRate(e:FormEvent){e.preventDefault();setBusy(true);setError("");setNotice("");try{const r=await currencyRequest<{rate:CurrencyRate}>({action:"currency.rate.set",rate_bdt_per_usdt:rateInput,change_note:note});setRate(r.rate);setRateInput("");setNote("");setNotice("Rate saved. New purchases use this rate; historical purchases stay unchanged.");await load();}catch(e){setError(e instanceof Error?e.message:"Rate save failed.");}finally{setBusy(false);}}
 async function saveDraw(e:FormEvent){e.preventDefault();setBusy(true);setError("");setNotice("");try{const payload={draw_name:drawName,draw_at:toIso(drawAt),prizes:buildPrizes()};if(editingId){await currencyRequest({action:"admin.ticket.draw.update",draw_id:editingId,...payload});setNotice("Draw and prize distribution updated.");}else{await currencyRequest({action:"admin.ticket.draw.create",...payload});setNotice("Draw created as Scheduled. Open sales when ready.");}resetDrawForm();await load();}catch(e){setError(e instanceof Error?e.message:"Draw could not be saved.");}finally{setBusy(false);}}
 async function changeStatus(draw:Draw,status:string){setBusy(true);setError("");setNotice("");try{await currencyRequest({action:"admin.ticket.draw.status",draw_id:draw.id,status});setNotice("Draw status updated.");await load();}catch(e){setError(e instanceof Error?e.message:"Status update failed.");}finally{setBusy(false);}}
 async function duplicate(draw:Draw){setBusy(true);setError("");setNotice("");try{await currencyRequest({action:"admin.ticket.draw.duplicate",draw_id:draw.id});setNotice("A new Scheduled draw was created for the next day, with the same prize configuration.");await load();}catch(e){setError(e instanceof Error?e.message:"Draw duplication failed.");}finally{setBusy(false);}}
 return <main className="currency-admin-page">
  <header><span className="eyebrow">ADMINISTRATION · PLATFORM</span><h1>Currency & Draw Settings</h1><p>Manage exchange rate, draw schedules, ticket prices and rank-based prize distribution.</p></header>
  {error&&<p className="settings-alert error" role="alert">{error}</p>}{notice&&<p className="settings-alert" role="status">{notice}</p>}
  <section className="settings-card"><h2>Manual Exchange Rate</h2><p>Ticket prices and prize pools remain BDT base values. USDT display and new purchases use this rate. Wallet balances are never converted.</p><strong className="current-rate">{rate?"1 USDT = "+Number(rate.rate_bdt_per_usdt).toLocaleString("en-BD")+" BDT":"Rate not configured"}</strong><form onSubmit={saveRate}><label>BDT per 1 USDT<input required inputMode="decimal" pattern="[0-9]+(\\.[0-9]{1,6})?" value={rateInput} onChange={e=>setRateInput(e.target.value)}/></label><label>Change note<input maxLength={500} value={note} onChange={e=>setNote(e.target.value)}/></label><button disabled={busy||!rateInput.trim()}>Save Rate</button></form></section>
  <section className="settings-card draw-builder">
   <div className="draw-builder-heading"><div><h2>{editingId?"Edit Scheduled Draw":"Create Ticket Draw"}</h2><p>Draw date/time is interpreted in Bangladesh time (UTC+06:00). A new draw starts as Scheduled.</p></div>{editingId&&<button type="button" className="secondary" onClick={resetDrawForm}>Cancel Edit</button>}</div>
   <form onSubmit={saveDraw}>
    <label>Draw Name<input required minLength={3} maxLength={100} value={drawName} onChange={e=>setDrawName(e.target.value)} placeholder="e.g. Daily Draw 01"/></label>
    <label>Draw Date & Time (Bangladesh)<input type="datetime-local" required value={drawAt} onChange={e=>setDrawAt(e.target.value)}/></label>
    <div className="prize-config-heading"><h3>Ticket Price & Prize Distribution</h3><small>Choose which ticket prices are available in this Draw.</small></div>
    <div className="prize-config-list">{tiers.map(t=>{const key=String(t.price_bdt_atomic);const p=prizeDrafts[key]||{enabled:false,pool:"",first:"",second:"",third:""};return <article className={"prize-config-row"+(p.enabled?" selected":"")} key={key}>
     <label className="tier-enable"><input type="checkbox" checked={p.enabled} onChange={()=>toggleTier(key)}/><strong>{money(t.price_bdt_atomic)} Ticket</strong></label>
     <div className="prize-config-fields"><label>Total Prize Pool (BDT)<input type="number" min="0.01" step="0.01" value={p.pool} disabled={!p.enabled} onChange={e=>setPrize(key,"pool",e.target.value)}/></label><label>1st Prize (BDT)<input type="number" min="0.01" step="0.01" value={p.first} disabled={!p.enabled} onChange={e=>setPrize(key,"first",e.target.value)}/></label><label>2nd Prize (BDT)<input type="number" min="0.01" step="0.01" value={p.second} disabled={!p.enabled} onChange={e=>setPrize(key,"second",e.target.value)}/></label><label>3rd Prize (BDT)<input type="number" min="0.01" step="0.01" value={p.third} disabled={!p.enabled} onChange={e=>setPrize(key,"third",e.target.value)}/></label></div>
     {p.enabled&&<small className="prize-sum-hint">Allocated: {money(Math.round((Number(p.first||0)+Number(p.second||0)+Number(p.third||0))*100))} / Pool: {money(Math.round(Number(p.pool||0)*100))}</small>}
    </article>;})}</div>
    <button disabled={busy||!drawName.trim()||!drawAt||!buildPrizes().length}>{busy?"Saving…":editingId?"Save Draw Changes":"Create Scheduled Draw"}</button>
   </form>
  </section>
  <section className="settings-card"><div className="draw-builder-heading"><div><h2>Draw Management</h2><p>Hold pauses sales. Resume reopens sales. Editing is locked once a draw has opened or received purchases.</p></div><button type="button" className="secondary" onClick={()=>void load()} disabled={busy}>Refresh</button></div>
   {draws.length===0?<p>No draws configured yet.</p>:draws.map(d=><article className="draw-row draw-management-row" key={d.id}>
    <div className="draw-summary"><b>{d.draw_name}</b><small>Draw ID: {d.id}</small><small>{new Date(d.draw_at).toLocaleString("en-BD",{timeZone:"Asia/Dhaka"})} · <strong className={"draw-status "+d.status}>{d.status.toUpperCase()}</strong></small>
     {(d.ticket_draw_prizes||[]).map(p=><small key={p.ticket_price_bdt_atomic}>{money(p.ticket_price_bdt_atomic)} Ticket · Pool {money(p.prize_pool_bdt_atomic)} · 1st {money(p.first_prize_bdt_atomic)} · 2nd {money(p.second_prize_bdt_atomic)} · 3rd {money(p.third_prize_bdt_atomic)}</small>)}
    </div>
    <div className="draw-actions">
     {d.status==="scheduled"&&<button type="button" disabled={busy||!rate} onClick={()=>void changeStatus(d,"open")}>Open Sales</button>}
     {d.status==="open"&&<><button type="button" disabled={busy} onClick={()=>void changeStatus(d,"hold")}>Hold Sales</button><button type="button" disabled={busy} onClick={()=>void changeStatus(d,"closed")}>Close Sales</button></>}
     {d.status==="hold"&&<><button type="button" disabled={busy||!rate} onClick={()=>void changeStatus(d,"open")}>Resume Sales</button><button type="button" disabled={busy} onClick={()=>void changeStatus(d,"closed")}>Close Draw</button></>}
     {(d.status==="scheduled"||d.status==="hold"||d.status==="open")&&<button type="button" className="secondary" disabled={busy} onClick={()=>editDraw(d)}>Edit</button>}
     {d.status!=="drawn"&&d.status!=="cancelled"&&<button type="button" className="secondary" disabled={busy} onClick={()=>void duplicate(d)}>Duplicate Next Day</button>}
     {(d.status==="scheduled"||d.status==="open"||d.status==="hold")&&<button type="button" className="danger" disabled={busy} onClick={()=>void changeStatus(d,"cancelled")}>Cancel</button>}
    </div>
   </article>)}
  </section>
  <section className="settings-card"><h2>Rate Audit History</h2>{history.length===0?<p>No rate history.</p>:history.map(h=><article className="history-row" key={h.id}><b>1 USDT = {Number(h.rate_bdt_per_usdt).toLocaleString("en-BD")} BDT</b><small>{new Date(h.created_at).toLocaleString("en-BD")}</small>{h.change_note&&<small>{h.change_note}</small>}</article>)}</section>
 </main>;
}
