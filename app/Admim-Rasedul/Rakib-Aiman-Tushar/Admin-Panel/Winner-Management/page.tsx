"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {winnerRequest} from "@/lib/winnerApi";
import "./page.css";
type Draw={id:string;draw_name:string;draw_at:string;status:string};
type Winner={id:string;winner_type:"manual"|"random";ticket_price_bdt_atomic:number;winner_at:string;result_at:string|null;notes:string|null;profile:{id:string;full_name:string;mobile:string|null;email:string|null;customer_id:string;profile_source:string;created_at:string}|null;draw:{draw_name:string}|null};
type Guard={allowed:boolean;level:string;message:string};
const money=(atomic:number)=>"৳"+(Number(atomic)/100).toLocaleString("en-BD",{minimumFractionDigits:2,maximumFractionDigits:2});
export default function WinnerManagement(){
 const [draws,setDraws]=useState<Draw[]>([]);const [winners,setWinners]=useState<Winner[]>([]);
 const [name,setName]=useState("");const [mobile,setMobile]=useState("");const [email,setEmail]=useState("");const [price,setPrice]=useState("");const [profileCreatedAt,setProfileCreatedAt]=useState("");const [winnerAt,setWinnerAt]=useState("");const [resultAt,setResultAt]=useState("");const [drawId,setDrawId]=useState("");const [notes,setNotes]=useState("");
 const [randomDraw,setRandomDraw]=useState("");const [count,setCount]=useState("1");const [sql,setSql]=useState("");const [guard,setGuard]=useState<Guard|null>(null);
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{try{const [d,w]=await Promise.all([winnerRequest<{draws:Draw[]}>({action:"draws.list"}),winnerRequest<{winners:Winner[]}>({action:"winners.list"})]);setDraws(d.draws||[]);setWinners(w.winners||[]);if(!randomDraw&&d.draws?.length){const firstClosed=d.draws.find(x=>x.status==="closed");if(firstClosed)setRandomDraw(firstClosed.id);}}catch(e){setError(e instanceof Error?e.message:"Could not load winner data.");}},[randomDraw]);
 useEffect(()=>{void load();},[load]);
 async function createManual(e:FormEvent){e.preventDefault();setBusy(true);setError("");setNotice("");try{await winnerRequest({action:"winner.manual.create",full_name:name,mobile,email,ticket_price_bdt:price,profile_created_at:new Date(profileCreatedAt+":00+06:00").toISOString(),winner_at:new Date(winnerAt+":00+06:00").toISOString(),result_at:new Date(resultAt+":00+06:00").toISOString(),draw_id:drawId||null,notes});setName("");setMobile("");setEmail("");setPrice("");setProfileCreatedAt("");setWinnerAt("");setResultAt("");setDrawId("");setNotes("");setNotice("Manual Profile and Winner History saved successfully.");await load();}catch(e){setError(e instanceof Error?e.message:"Manual winner could not be saved.");}finally{setBusy(false);}}
 async function pickRandom(){if(!randomDraw)return;setBusy(true);setError("");setNotice("");try{const r=await winnerRequest<{result:{winner_count:number}}>({action:"winner.random.pick",draw_id:randomDraw,winner_count:Number(count)});setNotice("Random winners selected: "+r.result.winner_count);await load();}catch(e){setError(e instanceof Error?e.message:"Random selection failed.");}finally{setBusy(false);}}
 async function checkSql(){setBusy(true);setGuard(null);try{const r=await winnerRequest<Guard>({action:"sql.guard",sql});setGuard(r);}catch(e){setError(e instanceof Error?e.message:"SQL safety check failed.");}finally{setBusy(false);}}
 return <main className="winner-page">
  <header className="winner-head"><span className="winner-eyebrow">ADMINISTRATION · WINNER CONTROL</span><h1>Winner Management</h1><p>Manual winners and random ticket-based winners share one Winner History table.</p></header>
  {error&&<div className="winner-alert error" role="alert">{error}</div>}{notice&&<div className="winner-alert" role="status">{notice}</div>}
  <section className="winner-card"><h2>Manual Profile + Winner</h2><p>Manual winner-এর জন্য Website Registration, Auth Login বা Ticket Purchase বাধ্যতামূলক নয়। Admin নিজের নির্ধারিত Ticket Price ও Winner Date দিতে পারবেন।</p>
   <form className="winner-form" onSubmit={createManual}>
    <label>Full Name<input required minLength={2} maxLength={120} value={name} onChange={e=>setName(e.target.value)} /></label>
    <label>Mobile (optional)<input inputMode="tel" placeholder="+8801XXXXXXXXX" value={mobile} onChange={e=>setMobile(e.target.value)} /></label>
    <label>Email (optional)<input type="email" value={email} onChange={e=>setEmail(e.target.value)} /></label>
    <label>Ticket Price (BDT)<input required type="number" min="0.01" step="0.01" value={price} onChange={e=>setPrice(e.target.value)} /></label>
    <label>Profile Created Date & Time (Bangladesh)<input required type="datetime-local" value={profileCreatedAt} onChange={e=>setProfileCreatedAt(e.target.value)} /></label>
    <label>Winner Date & Time (Bangladesh)<input required type="datetime-local" value={winnerAt} onChange={e=>setWinnerAt(e.target.value)} /></label>
    <label>Draw / Result Date & Time (Bangladesh)<input required type="datetime-local" value={resultAt} onChange={e=>setResultAt(e.target.value)} /></label>
    <label>Related Draw (optional)<select value={drawId} onChange={e=>setDrawId(e.target.value)}><option value="">No draw linked</option>{draws.map(d=><option key={d.id} value={d.id}>{d.draw_name} · {d.status}</option>)}</select></label>
    <label className="wide">Admin Notes (optional)<textarea maxLength={1000} value={notes} onChange={e=>setNotes(e.target.value)} /></label>
    <button disabled={busy||!name.trim()||!price||!profileCreatedAt||!winnerAt||!resultAt}>Create Manual Profile + Winner</button>
   </form>
  </section>
  <section className="winner-card"><h2>Random Winner Selection</h2><p>শুধুমাত্র নির্বাচিত Draw-এর registered profiles এবং valid ticket purchases থেকে Winner নির্বাচন হবে। Draw অবশ্যই Closed হতে হবে।</p>
   <div className="winner-form"><label>Closed Draw<select value={randomDraw} onChange={e=>setRandomDraw(e.target.value)}><option value="">Select draw</option>{draws.filter(d=>d.status==="closed").map(d=><option key={d.id} value={d.id}>{d.draw_name}</option>)}</select></label><label>Winner Count<input type="number" min="1" max="100" value={count} onChange={e=>setCount(e.target.value)} /></label><button disabled={busy||!randomDraw||!draws.some(d=>d.id===randomDraw&&d.status==="closed")} onClick={()=>void pickRandom()}>Pick Random Winners</button></div>
  </section>
  <section className="winner-card"><div className="winner-section-title"><h2>Winner History</h2><button type="button" className="winner-secondary" onClick={()=>void load()} disabled={busy}>Refresh</button></div>
   {winners.length===0?<p>No winner history yet.</p>:<div className="winner-table-wrap"><table className="winner-table"><thead><tr><th>Winner</th><th>Type</th><th>Ticket Price</th><th>Draw</th><th>Profile Created</th><th>Winner Date</th><th>Draw / Result Date</th><th>Customer ID</th></tr></thead><tbody>{winners.map(w=><tr key={w.id}><td><b>{w.profile?.full_name??"Unknown"}</b><small>{w.profile?.mobile??"No mobile"} · {w.profile?.profile_source}</small></td><td><span className={w.winner_type==="manual"?"manual-tag":"random-tag"}>{w.winner_type}</span></td><td>{money(w.ticket_price_bdt_atomic)}</td><td>{w.draw?.draw_name??"—"}</td><td>{w.profile?.created_at?new Date(w.profile.created_at).toLocaleString("en-BD",{timeZone:"Asia/Dhaka"}):"—"}</td><td>{new Date(w.winner_at).toLocaleString("en-BD",{timeZone:"Asia/Dhaka"})}</td><td>{w.result_at?new Date(w.result_at).toLocaleString("en-BD",{timeZone:"Asia/Dhaka"}):"—"}</td><td>{w.profile?.customer_id??"—"}</td></tr>)}</tbody></table></div>}
  </section>
  <section className="winner-card sql-guard-card"><h2>Manual Profile & Winner SQL Safety Guard</h2><p>এই বক্স SQL-এর ঝুঁকি পরীক্ষা করে; এটি SQL চালায় না। Profile + Winner তৈরির অনুমোদিত ও transactional অপারেশনটি উপরের ফর্ম দিয়ে হবে। Function/Procedure বা schema পরিবর্তনের ইঙ্গিত পেলেই Warning/Block হবে। Raw SQL execution এবং Force Run বন্ধ। Supabase Table Editor থেকে সরাসরি Row edit আলাদা privileged dashboard action; সেটি এই ফর্মের transaction/audit-এর বিকল্প নয়।</p><label>SQL to inspect<textarea rows={5} spellCheck={false} value={sql} onChange={e=>{setSql(e.target.value);setGuard(null);}} placeholder="SQL paste করুন — শুধু safety inspection, execution নয়..." /></label><button type="button" disabled={busy||!sql.trim()} onClick={()=>void checkSql()}>Check SQL Safety</button>
   {guard&&<div className={"guard-result "+(guard.level==="warning"?"warning":"blocked")} role="alert"><b>{guard.level==="warning"?"Warning · Execution blocked":"Execution blocked"}</b><p>{guard.message}</p><small>No SQL was executed.</small></div>}
  </section>
  {guard&&guard.level==="warning"&&<div className="winner-modal-backdrop" role="presentation"><section className="winner-modal" role="alertdialog" aria-modal="true" aria-labelledby="winner-warning-title"><span>⚠</span><h2 id="winner-warning-title">Protected Function Warning</h2><p>{guard.message}</p><button type="button" onClick={()=>setGuard(null)}>Close · Do not run</button></section></div>}
 </main>;
}