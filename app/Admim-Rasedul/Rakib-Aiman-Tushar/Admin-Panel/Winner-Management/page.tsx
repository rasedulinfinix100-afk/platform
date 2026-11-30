"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {winnerRequest} from "@/lib/winnerApi";
import "./page.css";
type Prize={ticket_price_bdt_atomic:number;prize_pool_bdt_atomic:number;first_prize_bdt_atomic:number;second_prize_bdt_atomic:number;third_prize_bdt_atomic:number};
type Draw={id:string;draw_name:string;draw_at:string;status:string;ticket_draw_prizes:Prize[]};
type Ticket={id:string;ticket_code:string;ticket_numbers:number[];ticket_source:string}|null;
type Winner={id:string;winner_type:"manual"|"random";ticket_price_bdt_atomic:number;winner_at:string;result_at:string|null;winner_rank:string|null;prize_amount_bdt_atomic:number|null;notes:string|null;ticket:Ticket;profile:{id:string;full_name:string;mobile:string|null;email:string|null;customer_id:string;profile_source:string;created_at:string}|null;draw:{draw_name:string;draw_at:string}|null};
type Guard={allowed:boolean;level:string;message:string};
const money=(atomic:number)=>"৳"+(Number(atomic)/100).toLocaleString("en-BD",{minimumFractionDigits:2,maximumFractionDigits:2});
const rankLabel=(rank:string|null)=>rank==="first"?"1st":rank==="second"?"2nd":rank==="third"?"3rd":"—";
const toBangladeshIso=(value:string,label:string)=>{
 const match=value.trim().match(/^([0-9]{2})\/([0-9]{2})\/([0-9]{4})\s+([0-9]{2}):([0-9]{2})$/);
 if(!match)throw new Error(label+" ফরম্যাট DD/MM/YYYY HH:MM দিন।");
 const [,dd,mm,yyyy,hh,minute]=match;
 const day=Number(dd),month=Number(mm),year=Number(yyyy),hour=Number(hh),mins=Number(minute);
 const check=new Date(Date.UTC(year,month-1,day));
 if(check.getUTCFullYear()!==year||check.getUTCMonth()!==month-1||check.getUTCDate()!==day||hour>23||mins>59)throw new Error(label+" সঠিক তারিখ ও সময় দিন।");
 return new Date(`${yyyy}-${mm}-${dd}T${hh}:${minute}:00+06:00`).toISOString();
};
export default function WinnerManagement(){
 const [draws,setDraws]=useState<Draw[]>([]);const [winners,setWinners]=useState<Winner[]>([]);
 const [name,setName]=useState("");const [mobile,setMobile]=useState("");const [email,setEmail]=useState("");const [winnerRank,setWinnerRank]=useState("first");const [profileCreatedAt,setProfileCreatedAt]=useState("");const [winnerAt,setWinnerAt]=useState("");const [resultAt,setResultAt]=useState("");const [drawId,setDrawId]=useState("");const [notes,setNotes]=useState("");
 const [sql,setSql]=useState("");const [guard,setGuard]=useState<Guard|null>(null);
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{try{const [d,w]=await Promise.all([winnerRequest<{draws:Draw[]}>({action:"draws.list"}),winnerRequest<{winners:Winner[]}>({action:"winners.list"})]);setDraws(d.draws||[]);setWinners(w.winners||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load winner data.");}},[]);
 useEffect(()=>{void load();},[load]);
 const manualDraw=draws.find(d=>d.id===drawId);
 async function createManual(e:FormEvent){e.preventDefault();if(!manualDraw)return;setBusy(true);setError("");setNotice("");try{const profileDate=toBangladeshIso(profileCreatedAt,"Profile Created Date & Time");const winnerDate=toBangladeshIso(winnerAt,"Winner Date & Time");const resultDate=toBangladeshIso(resultAt,"Draw / Result Date & Time");const r=await winnerRequest<{winner:{ticket_code:string;ticket_numbers:number[];ticket_price_bdt_atomic:number;winner_rank:string;prize_amount_bdt_atomic:number}}>({action:"winner.manual.create",full_name:name,mobile,email,winner_rank:winnerRank,profile_created_at:profileDate,winner_at:winnerDate,result_at:resultDate,draw_id:drawId,notes});setNotice("Manual Winner saved · Ticket ID: "+r.winner.ticket_code+" · Numbers: "+(r.winner.ticket_numbers||[]).join(", ")+" · Ticket Price: "+money(r.winner.ticket_price_bdt_atomic)+" · "+rankLabel(r.winner.winner_rank)+" Prize: "+money(r.winner.prize_amount_bdt_atomic));setName("");setMobile("");setEmail("");setWinnerRank("first");setProfileCreatedAt("");setWinnerAt("");setResultAt("");setDrawId("");setNotes("");await load();}catch(e){setError(e instanceof Error?e.message:"Manual winner could not be saved.");}finally{setBusy(false);}}
 async function checkSql(){setBusy(true);setGuard(null);try{const r=await winnerRequest<Guard>({action:"sql.guard",sql});setGuard(r);}catch(e){setError(e instanceof Error?e.message:"SQL safety check failed.");}finally{setBusy(false);}}
 return <main className="winner-page">
  <header className="winner-head"><span className="winner-eyebrow">ADMINISTRATION · WINNER CONTROL</span><h1>Winner Management</h1><p>Every new winner is linked to a Draw, a unique Ticket ID, a ticket number, a rank and the configured prize amount.</p></header>
  {error&&<div className="winner-alert error" role="alert">{error}</div>}{notice&&<div className="winner-alert" role="status">{notice}</div>}
  <section className="winner-card"><h2>Manual Profile + Winner</h2><p>নতুন Manual Winner-এর জন্য Full Name, Mobile, Profile Created Date, Related Draw, Winner Rank, Winner Date এবং Draw / Result Date দিন। Ticket Price Tier ও ১১টি ইউনিক Ticket Number সার্ভার নিজে নির্বাচন করবে। একজন ব্যক্তিকে একবারের বেশি Winner করা যাবে না।</p>
   <form className="winner-form" onSubmit={createManual}>
    <label>Full Name<input required minLength={2} maxLength={120} value={name} onChange={e=>setName(e.target.value)} /></label>
    <label>Mobile (required)<input required inputMode="tel" placeholder="+8801XXXXXXXXX" value={mobile} onChange={e=>setMobile(e.target.value)} /></label>
    <label>Email (optional)<input type="email" value={email} onChange={e=>setEmail(e.target.value)} /></label>
    <label>Related Draw<select required value={drawId} onChange={e=>setDrawId(e.target.value)}><option value="">Select configured Draw</option>{draws.filter(d=>d.status!=="cancelled"&&d.ticket_draw_prizes?.length).map(d=><option key={d.id} value={d.id}>{d.draw_name} · {d.status}</option>)}</select></label>
    <label>Winner Rank<select value={winnerRank} onChange={e=>setWinnerRank(e.target.value)}><option value="first">1st Prize</option><option value="second">2nd Prize</option><option value="third">3rd Prize</option></select></label>
    <p className="wide">তারিখ ও সময় সরাসরি টাইপ করুন: DD/MM/YYYY HH:MM (২৪ ঘণ্টা, বাংলাদেশ সময়)। যেমন 30/11/2026 18:30। Server selects the tier with the highest configured prize for this rank. If prizes tie, the lower Ticket Price tier is selected. Eleven unused numbers are generated automatically.</p>
    <label>Profile Created Date & Time (Bangladesh)<input required type="text" inputMode="text" autoComplete="off" maxLength={16} placeholder="DD/MM/YYYY HH:MM" value={profileCreatedAt} onChange={e=>setProfileCreatedAt(e.target.value)} /></label>
    <label>Winner Date & Time (Bangladesh)<input required type="text" inputMode="text" autoComplete="off" maxLength={16} placeholder="DD/MM/YYYY HH:MM" value={winnerAt} onChange={e=>setWinnerAt(e.target.value)} /></label>
    <label>Draw / Result Date & Time (Bangladesh)<input required type="text" inputMode="text" autoComplete="off" maxLength={16} placeholder="DD/MM/YYYY HH:MM" value={resultAt} onChange={e=>setResultAt(e.target.value)} /></label>
    <label className="wide">Admin Notes (optional)<textarea maxLength={1000} value={notes} onChange={e=>setNotes(e.target.value)} /></label>
    <button disabled={busy||!name.trim()||!mobile.trim()||!manualDraw||!manualDraw.ticket_draw_prizes?.length||!profileCreatedAt||!winnerAt||!resultAt}>Create Manual Winner + Auto Ticket</button>
   </form>
  </section>
  <section className="winner-card"><h2>Random Winner Selection</h2><p>Random Winner নির্বাচন এখন সংশ্লিষ্ট Closed Draw-এর Draw Management → Manage → Winner Control থেকে হবে। এখানে Manual Winner এবং Winner History থাকবে।</p><button type="button" className="winner-secondary" onClick={()=>window.location.assign("../Create-Draws-management/")}>Open Draw Management</button></section>
  <section className="winner-card"><div className="winner-section-title"><h2>Winner History</h2><button type="button" className="winner-secondary" onClick={()=>void load()} disabled={busy}>Refresh</button></div>
   {winners.length===0?<p>No winner history yet.</p>:<div className="winner-table-wrap"><table className="winner-table"><thead><tr><th>Winner</th><th>Type</th><th>Rank</th><th>Prize</th><th>Ticket ID / Number</th><th>Ticket Price</th><th>Draw</th><th>Profile Created</th><th>Winner Date</th><th>Draw / Result Date</th><th>Customer ID</th></tr></thead><tbody>{winners.map(w=><tr key={w.id}><td><b>{w.profile?.full_name??"Unknown"}</b><small>{w.profile?.mobile??"No mobile"} · {w.profile?.profile_source}</small></td><td><span className={w.winner_type==="manual"?"manual-tag":"random-tag"}>{w.winner_type}</span></td><td>{rankLabel(w.winner_rank)}</td><td>{w.prize_amount_bdt_atomic?money(w.prize_amount_bdt_atomic):"Legacy / not assigned"}</td><td>{w.ticket?.ticket_code??"Legacy ticket"}<small>{w.ticket?("Numbers: "+(w.ticket.ticket_numbers||[]).join(", ")):"No Ticket ID"}</small></td><td>{money(w.ticket_price_bdt_atomic)}</td><td>{w.draw?.draw_name??"—"}</td><td>{w.profile?.created_at?new Date(w.profile.created_at).toLocaleString("en-BD",{timeZone:"Asia/Dhaka"}):"—"}</td><td>{new Date(w.winner_at).toLocaleString("en-BD",{timeZone:"Asia/Dhaka"})}</td><td>{(w.result_at||w.draw?.draw_at)?new Date(w.result_at||w.draw!.draw_at).toLocaleString("en-BD",{timeZone:"Asia/Dhaka"}):"—"}</td><td>{w.profile?.customer_id??"—"}</td></tr>)}</tbody></table></div>}
  </section>
  <section className="winner-card sql-guard-card"><h2>Winner SQL Safety Guard</h2><p>এই বক্স SQL-এর ঝুঁকি পরীক্ষা করে; এটি SQL চালায় না। Function/Procedure বা schema পরিবর্তনের ইঙ্গিত পেলেই Warning/Block হবে। Raw SQL execution এবং Force Run বন্ধ।</p><label>SQL to inspect<textarea rows={5} spellCheck={false} value={sql} onChange={e=>{setSql(e.target.value);setGuard(null);}} placeholder="SQL paste করুন — শুধু safety inspection, execution নয়..." /></label><button type="button" disabled={busy||!sql.trim()} onClick={()=>void checkSql()}>Check SQL Safety</button>
   {guard&&<div className={"guard-result "+(guard.level==="warning"?"warning":"blocked")} role="alert"><b>{guard.level==="warning"?"Warning · Execution blocked":"Execution blocked"}</b><p>{guard.message}</p><small>No SQL was executed.</small></div>}
  </section>
  {guard&&guard.level==="warning"&&<div className="winner-modal-backdrop" role="presentation"><section className="winner-modal" role="alertdialog" aria-modal="true" aria-labelledby="winner-warning-title"><span>⚠</span><h2 id="winner-warning-title">Protected Function Warning</h2><p>{guard.message}</p><button type="button" onClick={()=>setGuard(null)}>Close · Do not run</button></section></div>}
 </main>;
}
