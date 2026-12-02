"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {currencyRequest,type CurrencyRate} from "@/lib/currencyApi";
import {winnerRequest} from "@/lib/winnerApi";
import "./page.css";

type Tier={price_bdt_atomic:number;prize_pool_bdt_atomic:number;enabled:boolean};
type Prize={ticket_price_bdt_atomic:number;prize_pool_bdt_atomic:number;first_prize_bdt_atomic:number;second_prize_bdt_atomic:number;third_prize_bdt_atomic:number};
type Draw={id:string;draw_name:string;draw_at:string;status:string;ticket_limit:number;tickets_sold:number;tickets_remaining:number;ticket_draw_prizes:Prize[]};
type Draft={enabled:boolean;pool:string;first:string;second:string;third:string};
type WinnerTierCheck={price_bdt_atomic:number;eligible_profiles:number;safe_eligible_profiles:number;required:number;missing_ranks:string[]};
type WinnerEligibility={ready:boolean;status:string;tiers:WinnerTierCheck[];required_total:number;available_total:number;message:string};
const money=(n:number)=>"৳"+(n/100).toLocaleString("en-BD",{maximumFractionDigits:2});
const dhakaInput=(iso:string)=>{const p=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Dhaka",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(iso));const v=Object.fromEntries(p.map(x=>[x.type,x.value]));return v.year+"-"+v.month+"-"+v.day+"T"+v.hour+":"+v.minute;};
const toIso=(v:string)=>{if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v))throw new Error("invalid_draw_time");const d=new Date(v+":00+06:00");if(!Number.isFinite(d.getTime()))throw new Error("invalid_draw_time");if(d.getTime()<=Date.now())throw new Error("draw_time_must_be_future");return d.toISOString();};
const dateLabel=(iso:string)=>new Date(iso).toLocaleString("en-BD",{timeZone:"Asia/Dhaka",dateStyle:"medium",timeStyle:"short"});

export default function DrawManagement(){
 const [draws,setDraws]=useState<Draw[]>([]),[tiers,setTiers]=useState<Tier[]>([]),[rate,setRate]=useState<CurrencyRate>(null);
 const [name,setName]=useState(""),[at,setAt]=useState(""),[editing,setEditing]=useState(""),[drafts,setDrafts]=useState<Record<string,Draft>>({});
 const [selected,setSelected]=useState<Draw|null>(null),[showForm,setShowForm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [drawBusy,setDrawBusy]=useState(false),[drawFeedback,setDrawFeedback]=useState<Record<string,{kind:"success"|"error"|"info";message:string}>>({}),[eligibility,setEligibility]=useState<Record<string,Partial<Record<"BDT",WinnerEligibility>>>>({});\n const [ticketLimit,setTicketLimit]=useState("5000"),[limitBusy,setLimitBusy]=useState(false),[limitHistory,setLimitHistory]=useState<Array<{id:number;old_limit:number;new_limit:number;changed_at:string;changed_by_name:string}>>([]),[limitError,setLimitError]=useState("");
 const load=useCallback(async()=>{try{const [d,t,r]=await Promise.all([currencyRequest<{draws:Draw[]}>({action:"admin.ticket.draws.manage.list"}),currencyRequest<{tiers:Tier[]}>({action:"admin.ticket.tiers.list"}),currencyRequest<{rate:CurrencyRate}>({action:"currency.rate.get"})]);setDraws(d.draws||[]);setSelected(current=>current?(d.draws||[]).find(x=>x.id===current.id)||current:null);setTiers(t.tiers||[]);setRate(r.rate);}catch(e){setError(e instanceof Error?e.message:"Could not load Draws.");}},[]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  if(!selected)return;
  setTicketLimit(String(selected.ticket_limit??5000));setLimitError("");setLimitHistory([]);
  let active=true;
  currencyRequest<{history:Array<{id:number;old_limit:number;new_limit:number;changed_at:string;changed_by_name:string}>}>({action:"admin.ticket.draw.limit.history",draw_id:selected.id})
   .then(r=>{if(active)setLimitHistory(r.history||[]);})
   .catch(e=>{if(active)setLimitError(e instanceof Error?e.message:"Could not load limit history.");});
  return()=>{active=false;};
 },[selected?.id]);
 function initDrafts(source?:Draw){const old=new Map((source?.ticket_draw_prizes||[]).map(p=>[String(p.ticket_price_bdt_atomic),p]));const next:Record<string,Draft>={};for(const t of tiers){const p=old.get(String(t.price_bdt_atomic));const price=t.price_bdt_atomic/100;const first=p?String(p.first_prize_bdt_atomic/100):(price*10000).toFixed(2);const second=p?String(p.second_prize_bdt_atomic/100):(price*1000).toFixed(2);const third=p?String(p.third_prize_bdt_atomic/100):(price*100).toFixed(2);next[String(t.price_bdt_atomic)]={enabled:!!p,pool:String((Number(first)+Number(second)+Number(third)).toFixed(2)),first,second,third};}setDrafts(next);}
 function openCreate(){setSelected(null);setEditing("");setName("");setAt("");initDrafts();setError("");setNotice("");setShowForm(true);}
 function startEdit(d:Draw){setSelected(null);setEditing(d.id);setName(d.draw_name);setAt(dhakaInput(d.draw_at));initDrafts(d);setError("");setNotice("");setShowForm(true);}
 function closeForm(){setShowForm(false);setEditing("");setName("");setAt("");setError("");}
 function reset(){setEditing("");setName("");setAt("");initDrafts();}
 function prizes(){return Object.entries(drafts).filter(([,p])=>p.enabled).map(([price,p])=>{const first=Math.round(Number(p.first)*100),second=Math.round(Number(p.second)*100),third=Math.round(Number(p.third)*100);return {ticket_price_bdt_atomic:Number(price),prize_pool_bdt_atomic:first+second+third,first_prize_bdt_atomic:first,second_prize_bdt_atomic:second,third_prize_bdt_atomic:third};});}
 async function save(e:FormEvent){e.preventDefault();setBusy(true);setError("");setNotice("");try{const payload={draw_name:name.trim(),draw_at:toIso(at),prizes:prizes()};if(!payload.draw_name||payload.draw_name.length<3||payload.draw_name.length>100)throw new Error("invalid_draw_name");if(!payload.prizes.length)throw new Error("draw_prize_configuration_required");if(payload.prizes.some(p=>![p.first_prize_bdt_atomic,p.second_prize_bdt_atomic,p.third_prize_bdt_atomic].every(v=>Number.isSafeInteger(v)&&v>0)))throw new Error("প্রতিটি চালু Ticket Tier-এর 1st, 2nd ও 3rd Prize সঠিকভাবে পূরণ করুন।");await currencyRequest(editing?{action:"admin.ticket.draw.update",draw_id:editing,...payload}:{action:"admin.ticket.draw.create",...payload});setNotice(editing?"Draw updated successfully.":"Draw created as Scheduled.");closeForm();await load();}catch(e){setError(e instanceof Error?e.message:"Draw could not be saved.");}finally{setBusy(false);}}
 async function saveTicketLimit(d:Draw){
  const value=Number(ticketLimit);
  if(!Number.isInteger(value)||value<1||value>1000000){setLimitError("Ticket Limit must be a whole number from 1 to 1,000,000.");return;}
  setLimitBusy(true);setLimitError("");
  try{
   await currencyRequest({action:"admin.ticket.draw.limit.set",draw_id:d.id,ticket_limit:value});
   setDrawFeedback(old=>({...old,[d.id]:{kind:"success",message:"Ticket Limit saved. Capacity updated."}}));
   await load();
   const history=await currencyRequest<{history:Array<{id:number;old_limit:number;new_limit:number;changed_at:string;changed_by_name:string}>}>({action:"admin.ticket.draw.limit.history",draw_id:d.id});
   setLimitHistory(history.history||[]);
  }catch(e){setLimitError(e instanceof Error?e.message:"Ticket Limit could not be saved.");}
  finally{setLimitBusy(false);}
 }
 async function status(d:Draw,s:string){setDrawBusy(true);setDrawFeedback(old=>({...old,[d.id]:{kind:"info",message:"Updating Draw status…"}}));try{await currencyRequest({action:"admin.ticket.draw.status",draw_id:d.id,status:s});setDrawFeedback(old=>({...old,[d.id]:{kind:"success",message:s==="closed"?"Sales closed. Winner selection is still pending.":"Draw status updated successfully."}}));await load();}catch(e){setDrawFeedback(old=>({...old,[d.id]:{kind:"error",message:e instanceof Error?e.message:"Status update failed."}}));}finally{setDrawBusy(false);}}
 async function duplicate(d:Draw){setDrawBusy(true);try{await currencyRequest({action:"admin.ticket.draw.duplicate",draw_id:d.id});setDrawFeedback(old=>({...old,[d.id]:{kind:"success",message:"A separate Scheduled Draw was created for the next day."}}));await load();}catch(e){setDrawFeedback(old=>({...old,[d.id]:{kind:"error",message:e instanceof Error?e.message:"Duplicate failed."}}));}finally{setDrawBusy(false);}}
 async function nextDay(d:Draw){setDrawBusy(true);try{const next=new Date(new Date(d.draw_at).getTime()+86400000).toISOString();await currencyRequest({action:"admin.ticket.draw.update",draw_id:d.id,draw_name:d.draw_name,draw_at:next,prizes:(d.ticket_draw_prizes||[]).map(p=>({...p}))});setDrawFeedback(old=>({...old,[d.id]:{kind:"success",message:"This Draw was moved forward by 24 hours."}}));await load();}catch(e){setDrawFeedback(old=>({...old,[d.id]:{kind:"error",message:e instanceof Error?e.message:"Next Day failed."}}));}finally{setDrawBusy(false);}}
 async function checkWinnerEligibility(d:Draw,currency:"BDT"){setDrawBusy(true);setDrawFeedback(old=>({...old,[d.id]:{kind:"info",message:"Checking "+currency+" eligible tickets…"}}));try{const r=await winnerRequest<{eligibility:WinnerEligibility}>({action:"winner.random.precheck",draw_id:d.id,currency});setEligibility(old=>({...old,[d.id]:{...(old[d.id]||{}),[currency]:r.eligibility}}));setDrawFeedback(old=>({...old,[d.id]:{kind:r.eligibility.ready?"success":"error",message:r.eligibility.message}}));}catch(e){setDrawFeedback(old=>({...old,[d.id]:{kind:"error",message:e instanceof Error?e.message:"Eligibility check failed."}}));}finally{setDrawBusy(false);}}
 async function pickRandomWinner(d:Draw,currency:"BDT"){const check=eligibility[d.id]?.[currency];if(!check?.ready){setDrawFeedback(old=>({...old,[d.id]:{kind:"error",message:"Run "+currency+" Pre-check and resolve missing eligible profiles first."}}));return;}setDrawBusy(true);setDrawFeedback(old=>({...old,[d.id]:{kind:"info",message:"Selecting "+currency+" winners…"}}));try{const r=await winnerRequest<{result:{winner_count:number;currency:string}}>({action:"winner.random.pick",draw_id:d.id,currency});setDrawFeedback(old=>({...old,[d.id]:{kind:"success",message:r.result.winner_count+" "+currency+" winners selected and credited to "+currency+" wallets."}}));setEligibility(old=>({...old,[d.id]:{...(old[d.id]||{}),[currency]:{...check,ready:false}}}));await load();}catch(e){setDrawFeedback(old=>({...old,[d.id]:{kind:"error",message:e instanceof Error?e.message:"Random winner selection failed."}}));}finally{setDrawBusy(false);}}
 const canEdit=(d:Draw)=>["scheduled","hold","open"].includes(d.status);
 const statusLabel=(s:string)=>s==="open"?"OPEN":s==="hold"?"ON HOLD":s==="closed"?"SALES CLOSED":s==="drawn"?"DRAWN":s.toUpperCase();
 return <main className="draw-admin">
  <header className="draw-dashboard-head"><div><span className="draw-eyebrow">ADMINISTRATION · DRAW CONTROL</span><h1>Draw Management</h1><p>প্রতিটি Draw আলাদাভাবে তৈরি, সময় নির্ধারণ ও পরিচালনা করুন। সব তারিখ ও সময় বাংলাদেশ সময় অনুযায়ী।</p></div><button className="draw-create-trigger" onClick={openCreate}><span aria-hidden="true">＋</span> Create Draw</button></header>
  {error&&!showForm&&<p className="draw-alert error" role="alert">{error}</p>}{notice&&!showForm&&<p className="draw-alert" role="status">{notice}</p>}
  <section className="draw-board">
   <div className="draw-board-head"><div><h2>All Draws</h2><p>{draws.length} individual Draw{draws.length===1?"":"s"} · Select a card to manage</p></div><button className="draw-secondary" onClick={()=>void load()} disabled={busy||drawBusy}><span aria-hidden="true">↻</span> Refresh</button></div>
   {!draws.length?<div className="draw-empty"><span aria-hidden="true">▦</span><b>No Draws yet</b><p>Create your first Draw to start managing its schedule and prizes.</p><button onClick={openCreate}>＋ Create First Draw</button></div>:<div className="draw-grid">{draws.map(d=><article className="draw-card" key={d.id}>
    <div className="draw-card-top"><span className="draw-card-symbol" aria-hidden="true">♧</span><span className={"draw-state "+d.status}>{statusLabel(d.status)}</span></div>
    <h3>{d.draw_name}</h3><div className="draw-card-date"><span aria-hidden="true">◷</span>{dateLabel(d.draw_at)}</div><div className="draw-card-capacity"><span>{d.tickets_sold??0} tickets sold</span><b>{d.tickets_remaining??d.ticket_limit??5000} remaining / {d.ticket_limit??5000}</b></div>
    <div className="draw-card-prizes">{(d.ticket_draw_prizes||[]).map(p=><div key={p.ticket_price_bdt_atomic}><span>{money(p.ticket_price_bdt_atomic)} Ticket</span><b>Pool {money(p.prize_pool_bdt_atomic)}</b></div>)}</div>
    <button className="draw-manage-trigger" onClick={()=>setSelected(d)}><span aria-hidden="true">⚙</span> Manage Draw <span aria-hidden="true">→</span></button>
   </article>)}</div>}
  </section>
  {showForm&&<div className="draw-modal-backdrop" onMouseDown={closeForm}><section className="draw-modal draw-form-modal" role="dialog" aria-modal="true" aria-labelledby="draw-form-title" onMouseDown={e=>e.stopPropagation()}>
   <div className="draw-modal-head"><div><span className="draw-eyebrow">{editing?"EDIT DRAW CONFIGURATION":"NEW DRAW CONFIGURATION"}</span><h2 id="draw-form-title">{editing?"Edit Draw":"Create New Draw"}</h2><small>প্রতিটি Draw-এর সময় ও Prize Configuration আলাদা থাকবে।</small></div><button className="draw-close" onClick={closeForm} aria-label="Close">×</button></div>
   {error&&<p className="draw-alert error" role="alert">{error}</p>}
   <form onSubmit={save}><label>Draw Name<input required minLength={3} maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. BD Mega Draw"/></label><label>Draw Date & Time · Bangladesh<input required type="datetime-local" value={at} onChange={e=>setAt(e.target.value)}/></label>
    <div className="draw-form-section-title"><span>▤</span><div><b>Ticket tiers & prize distribution</b><small>যে Ticket Price চালু করতে চান সেটি নির্বাচন করুন। Prize Pool স্বয়ংক্রিয়ভাবে হিসাব হবে।</small></div></div>
    <div className="draw-tier-list">{tiers.map(t=>{const k=String(t.price_bdt_atomic),price=t.price_bdt_atomic/100,p=drafts[k]||{enabled:false,pool:"",first:(price*10000).toFixed(2),second:(price*1000).toFixed(2),third:(price*100).toFixed(2)};return <article className={"draw-tier "+(p.enabled?"is-enabled":"")} key={k}><label className="draw-tier-check"><input type="checkbox" checked={p.enabled} onChange={()=>setDrafts(old=>({...old,[k]:{...p,enabled:!p.enabled}}))}/><b>{money(t.price_bdt_atomic)} Ticket</b><span>{p.enabled?"Enabled":"Disabled"}</span></label><div className="draw-prize-fields"><label>Prize Pool · Auto Total (BDT)<input type="number" value={(Number(p.first||0)+Number(p.second||0)+Number(p.third||0)).toFixed(2)} readOnly disabled={!p.enabled}/></label>{(["first","second","third"] as const).map((f,i)=><label key={f}>{["1st Prize","2nd Prize","3rd Prize"][i]} (BDT)<input type="number" min="0.01" step="0.01" disabled={!p.enabled} value={p[f]} onChange={e=>setDrafts(old=>({...old,[k]:{...p,[f]:e.target.value}}))}/></label>)}</div></article>})}</div>
    <div className="draw-form-actions"><button type="button" className="draw-secondary" onClick={closeForm}>Cancel</button><button type="submit" disabled={busy||!name.trim()||!at||!prizes().length}>{busy?"Saving…":editing?"Save Draw Changes":"＋ Create Scheduled Draw"}</button></div>
   </form>
  </section></div>}
  {selected&&<div className="draw-modal-backdrop" onMouseDown={()=>setSelected(null)}><section className="draw-modal draw-manage-modal" role="dialog" aria-modal="true" aria-labelledby="draw-modal-title" onMouseDown={e=>e.stopPropagation()}>
   <div className="draw-modal-head"><div><span className="draw-eyebrow">INDIVIDUAL DRAW CONTROL</span><h2 id="draw-modal-title">{selected.draw_name}</h2><small><span className={"draw-state "+selected.status}>{statusLabel(selected.status)}</span> · {dateLabel(selected.draw_at)}</small></div><button className="draw-close" onClick={()=>setSelected(null)} aria-label="Close">×</button></div>
   <div className="draw-manage-summary"><div><span>DRAW DATE & TIME</span><b>◷ {dateLabel(selected.draw_at)}</b></div><div><span>TICKET CAPACITY</span><b>{selected.tickets_sold??0} sold · {selected.tickets_remaining??selected.ticket_limit??5000} remaining / {selected.ticket_limit??5000}</b></div>{(selected.ticket_draw_prizes||[]).map(p=><div key={p.ticket_price_bdt_atomic}><span>{money(p.ticket_price_bdt_atomic)} TICKET</span><b>Prize Pool {money(p.prize_pool_bdt_atomic)}</b></div>)}</div>
   {drawFeedback[selected.id]&&<p className={"draw-alert "+(drawFeedback[selected.id].kind==="error"?"error":drawFeedback[selected.id].kind==="info"?"info":"")} role={drawFeedback[selected.id].kind==="error"?"alert":"status"}>{drawFeedback[selected.id].message}</p>}
   <section className="draw-capacity-control">
    <div><b>Ticket Capacity</b><small>একটি Draw-তে সর্বোচ্চ কতটি Ticket বিক্রি হবে। একই নম্বর একাধিক Ticket-এ ব্যবহার করা যাবে।</small></div>
    <div className="draw-capacity-input"><label htmlFor="draw-ticket-limit">Ticket Limit</label><input id="draw-ticket-limit" type="number" min="1" max="1000000" step="1" value={ticketLimit} onChange={e=>setTicketLimit(e.target.value)}/><button type="button" disabled={limitBusy||drawBusy} onClick={()=>void saveTicketLimit(selected)}>{limitBusy?"Saving…":"Save Limit"}</button></div>
    {limitError&&<p className="draw-alert error" role="alert">{limitError}</p>}
    <div className="draw-limit-history"><b>Limit Change History</b>{limitHistory.length?limitHistory.map(item=><div key={item.id}><span>{item.old_limit.toLocaleString("en-US")} → {item.new_limit.toLocaleString("en-US")}</span><small>{item.changed_by_name} · {dateLabel(item.changed_at)}</small></div>):<small>No limit changes recorded.</small>}</div>
   </section>
   <div className="draw-action-heading"><b>Draw Actions</b><small>এই বাটনগুলো শুধু {selected.draw_name} Draw-এ কাজ করবে।</small></div>
   <div className="draw-modal-actions">
    {selected.status==="scheduled"&&<button className="action-open" disabled={drawBusy||!rate} onClick={()=>void status(selected,"open")}><span>▶</span>Open Sales</button>}
    {selected.status==="open"&&<button className="action-hold" onClick={()=>void status(selected,"hold")} disabled={drawBusy}><span>Ⅱ</span>Hold Sales</button>}
    {selected.status==="hold"&&<button className="action-open" onClick={()=>void status(selected,"open")} disabled={drawBusy||!rate}><span>▶</span>Resume / Open</button>}
    {["open","hold"].includes(selected.status)&&<button className="action-close-sales" onClick={()=>void status(selected,"closed")} disabled={drawBusy}><span>▣</span>Sales Close</button>}
    {canEdit(selected)&&<button className="action-edit" disabled={drawBusy||busy} onClick={()=>startEdit(selected)}><span>✎</span>Edit Date & Prizes</button>}
    {canEdit(selected)&&<button className="action-duplicate" disabled={drawBusy||busy} onClick={()=>void duplicate(selected)}><span>▣</span>Duplicate Draw</button>}
    {canEdit(selected)&&<button className="action-nextday" disabled={drawBusy||busy} onClick={()=>void nextDay(selected)}><span>◷</span>Next Day</button>}
    {["scheduled","open","hold"].includes(selected.status)&&<button className="action-cancel" disabled={drawBusy} onClick={()=>{if(window.confirm("Cancel "+selected.draw_name+"?"))void status(selected,"cancelled");}}><span>×</span>Cancel Draw</button>}
   </div>
   {["closed","drawn"].includes(selected.status)&&<section className="draw-winner-control"><h3>🏆 BDT Winner Pool</h3><p>All active tickets and prize payouts are handled in BDT.</p>{(["BDT"] as const).map(currency=><div className="draw-eligibility" key={currency}><b>{currency} Prize Pool</b><button className="draw-secondary" disabled={drawBusy} onClick={()=>void checkWinnerEligibility(selected,currency)}>⌕ Check {currency} Eligibility</button>{eligibility[selected.id]?.[currency]&&<><small>{eligibility[selected.id]![currency]!.available_total} / {eligibility[selected.id]![currency]!.required_total} eligible profiles</small>{eligibility[selected.id]![currency]!.tiers.map(t=><small key={t.price_bdt_atomic}>{money(t.price_bdt_atomic)} BDT ticket · {t.safe_eligible_profiles} eligible / {t.required} required{t.missing_ranks.length?" · Missing "+t.missing_ranks.join(", "):""}</small>)}</>}<button disabled={drawBusy||!eligibility[selected.id]?.[currency]?.ready} onClick={()=>void pickRandomWinner(selected,currency)}>🏆 Select {currency} Winners & Credit Wallet</button></div>)}</section>}
   <div className="draw-modal-footer"><span>Sales Close stops new ticket sales. It does not select winners.</span><button className="draw-secondary" onClick={()=>setSelected(null)}>Done</button></div>
  </section></div>}
 </main>;
}
