"use client";
import {useCallback,useEffect,useState,type FormEvent} from "react";
import {winnerRequest} from "@/lib/winnerApi";
import "./page.css";
type Prize={ticket_price_bdt_atomic:number;prize_pool_bdt_atomic:number;first_prize_bdt_atomic:number;second_prize_bdt_atomic:number;third_prize_bdt_atomic:number};
type Draw={id:string;draw_name:string;draw_at:string;status:string;ticket_draw_prizes:Prize[]};
type Ticket={id:string;ticket_code:string;ticket_numbers:number[];ticket_source:string}|null;
type Winner={id:string;winner_type:"manual"|"random";ticket_price_bdt_atomic:number;winner_at:string;result_at:string|null;winner_rank:string|null;prize_amount_bdt_atomic:number|null;notes:string|null;ticket:Ticket;profile:{id:string;full_name:string;mobile:string|null;email:string|null;customer_id:string;profile_source:string;created_at:string}|null;draw:{draw_name:string;draw_at:string}|null};
type Guard={allowed:boolean;level:string;message:string};
type HistoricalInput={winner_name:string;mobile:string;draw_name:string;winner_rank:string;ticket_price_bdt:string;winner_at:string};
type HistoricalPreviewRow={row_number:number;winner_name:string;mobile:string;draw_name:string;winner_rank:string;ticket_price_bdt_atomic:number;prize_amount_bdt_atomic:number|null;winner_at:string;status:string;error_message:string|null};
type HistoricalPreview={batch:{id:string;status:string;row_count:number};rows:HistoricalPreviewRow[];ready:boolean};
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
const initialHistoricalRows:HistoricalInput[]=[
 {winner_name:"Turikul Muzumdar",mobile:"01468562748",draw_name:"BANGLADESH SUPER MEGA",winner_rank:"first",ticket_price_bdt:"1000",winner_at:"01/01/2025 12:30 am"},
 {winner_name:"Sabbir Noyan",mobile:"01735627548",draw_name:"BANGLADESH SUPER MEGA",winner_rank:"first",ticket_price_bdt:"1000",winner_at:"07/01/2025 12:30 am"},
 {winner_name:"Tawhid Mia",mobile:"01978562754",draw_name:"BANGLADESH SUPER MEGA",winner_rank:"first",ticket_price_bdt:"1000",winner_at:"14/01/2025 12:30 am"}
];
const parseHistoricalDate=(value:string)=>{
 const m=value.trim().match(/^([0-9]{2})\/([0-9]{2})\/([0-9]{4})\s+([0-9]{1,2}):([0-9]{2})\s*(am|pm)$/i);
 if(!m)throw new Error("Winner Date format: DD/MM/YYYY hh:mm am/pm");
 const [,dd,mm,yyyy,hh,mi,ampm]=m;let hour=Number(hh);
 if(hour<1||hour>12||Number(mi)>59)throw new Error("Invalid Winner Date time.");
 hour=hour%12+(ampm.toLowerCase()==="pm"?12:0);
 const date=new Date(Date.UTC(Number(yyyy),Number(mm)-1,Number(dd)));
 if(date.getUTCFullYear()!==Number(yyyy)||date.getUTCMonth()!==Number(mm)-1||date.getUTCDate()!==Number(dd))throw new Error("Invalid Winner Date.");
 return new Date(yyyy+"-"+mm+"-"+dd+"T"+String(hour).padStart(2,"0")+":"+mi+":00+06:00").toISOString();
};
const parseHistoricalCsv=(source:string):HistoricalInput[]=>{
 const text=source.replace(/^\uFEFF/,"");
 const records:string[][]=[];let row:string[]=[];let field="";let quoted=false;
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if(quoted){if(ch==='"'&&text[i+1]==='"'){field+='"';i++;}else if(ch==='"'){quoted=false;}else{field+=ch;}continue;}
  if(ch==='"'){if(field.length)throw new Error("CSV format error: unexpected quote.");quoted=true;}
  else if(ch===','){row.push(field);field="";}
  else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(field);records.push(row);row=[];field="";}
  else field+=ch;
 }
 if(quoted)throw new Error("CSV format error: unclosed quoted field.");
 if(field.length||row.length){row.push(field);records.push(row);}
 const nonEmpty=records.filter(r=>r.some(v=>v.trim()!==""));
 if(nonEmpty.length<2)throw new Error("CSV-তে Header এবং অন্তত একটি data row থাকতে হবে।");
 const headers=nonEmpty[0].map(v=>v.trim().toLowerCase());
 const required=["winner_name","mobile","draw_name","winner_rank","ticket_price_bdt","winner_at"];
 if(headers.length!==required.length||required.some((h,i)=>headers[i]!==h))throw new Error("CSV Header অবশ্যই এই ক্রমে হতে হবে: "+required.join(", "));
 const data=nonEmpty.slice(1);
 if(data.length>200)throw new Error("একটি CSV ফাইলে সর্বোচ্চ ২০০টি data row দেওয়া যাবে।");
 return data.map((values,index)=>{
  if(values.length!==required.length)throw new Error("CSV row "+(index+2)+"-এ "+required.length+"টি column থাকতে হবে।");
  return {winner_name:values[0].trim(),mobile:values[1].trim(),draw_name:values[2].trim(),winner_rank:values[3].trim().toLowerCase(),ticket_price_bdt:values[4].trim(),winner_at:values[5].trim()};
 });
};
export default function WinnerManagement(){
 const [draws,setDraws]=useState<Draw[]>([]);const [winners,setWinners]=useState<Winner[]>([]);
 const [name,setName]=useState("");const [mobile,setMobile]=useState("");const [email,setEmail]=useState("");const [winnerRank,setWinnerRank]=useState("first");const [profileCreatedAt,setProfileCreatedAt]=useState("");const [winnerAt,setWinnerAt]=useState("");const [resultAt,setResultAt]=useState("");const [drawId,setDrawId]=useState("");const [notes,setNotes]=useState("");
 const [sql,setSql]=useState("");const [guard,setGuard]=useState<Guard|null>(null);
 const [historicalRows,setHistoricalRows]=useState<HistoricalInput[]>(initialHistoricalRows);
 const [csvFileName,setCsvFileName]=useState("");const [csvMessage,setCsvMessage]=useState("");
 const [historicalPreview,setHistoricalPreview]=useState<HistoricalPreview|null>(null);
 const [historicalWinners,setHistoricalWinners]=useState<Array<{id:string;winner_name:string;draw_name:string;winner_rank:string;ticket_price_bdt_atomic:number;prize_amount_bdt_atomic:number;winner_at:string;ticket:{ticket_code:string;ticket_numbers:number[];reference_source:string}|null}>>([]);
 const [historicalBatchId,setHistoricalBatchId]=useState("");
 const [showHistoricalHistory,setShowHistoricalHistory]=useState(false);
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const load=useCallback(async()=>{try{const [d,w]=await Promise.all([winnerRequest<{draws:Draw[]}>({action:"draws.list"}),winnerRequest<{winners:Winner[]}>({action:"winners.list"})]);setDraws(d.draws||[]);setWinners(w.winners||[]);}catch(e){setError(e instanceof Error?e.message:"Could not load winner data.");}},[]);
 useEffect(()=>{void load();void winnerRequest<{winners:typeof historicalWinners}>({action:"historical.winners.list"}).then(r=>setHistoricalWinners(r.winners||[])).catch(()=>{});},[load]);
 const manualDraw=draws.find(d=>d.id===drawId);
 async function createManual(e:FormEvent){e.preventDefault();if(!manualDraw)return;setBusy(true);setError("");setNotice("");try{const profileDate=toBangladeshIso(profileCreatedAt,"Profile Created Date & Time");const winnerDate=toBangladeshIso(winnerAt,"Winner Date & Time");const resultDate=toBangladeshIso(resultAt,"Draw / Result Date & Time");const r=await winnerRequest<{winner:{ticket_code:string;ticket_numbers:number[];ticket_price_bdt_atomic:number;winner_rank:string;prize_amount_bdt_atomic:number}}>({action:"winner.manual.create",full_name:name,mobile,email,winner_rank:winnerRank,profile_created_at:profileDate,winner_at:winnerDate,result_at:resultDate,draw_id:drawId,notes});setNotice("Manual Winner saved · Ticket ID: "+r.winner.ticket_code+" · Numbers: "+(r.winner.ticket_numbers||[]).join(", ")+" · Ticket Price: "+money(r.winner.ticket_price_bdt_atomic)+" · "+rankLabel(r.winner.winner_rank)+" Prize: "+money(r.winner.prize_amount_bdt_atomic));setName("");setMobile("");setEmail("");setWinnerRank("first");setProfileCreatedAt("");setWinnerAt("");setResultAt("");setDrawId("");setNotes("");await load();}catch(e){setError(e instanceof Error?e.message:"Manual winner could not be saved.");}finally{setBusy(false);}}
 async function createHistoricalPreview(){
  setBusy(true);setError("");setNotice("");setHistoricalPreview(null);
  try{
   const rows=historicalRows.map((r)=>({winner_name:r.winner_name,mobile:r.mobile,draw_name:r.draw_name,winner_rank:r.winner_rank,ticket_price_bdt:Number(r.ticket_price_bdt),winner_at:parseHistoricalDate(r.winner_at)}));
   const created=await winnerRequest<{batch:{id:string}}>({action:"historical.batch.create",rows});
   setHistoricalBatchId(created.batch.id);
   const preview=await winnerRequest<HistoricalPreview>({action:"historical.batch.preview",batch_id:created.batch.id});
   setHistoricalPreview(preview);
  }catch(e){setError(e instanceof Error?e.message:"Historical preview could not be prepared.");}
  finally{setBusy(false);}
 }
 async function importHistorical(){
  if(!historicalBatchId||!historicalPreview?.ready)return;
  if(!window.confirm("সব "+historicalPreview.rows.length+"টি Valid historical record একসাথে Import করবেন? এই কাজ Profile ও Historical Winner record তৈরি করবে।"))return;
  setBusy(true);setError("");setNotice("");
  try{
   const r=await winnerRequest<{result:{imported_count:number;status:string}}>({action:"historical.batch.import",batch_id:historicalBatchId});
   setNotice("Historical import completed: "+r.result.imported_count+" records.");
   setHistoricalPreview(null);setHistoricalBatchId("");
   const h=await winnerRequest<{winners:typeof historicalWinners}>({action:"historical.winners.list"});setHistoricalWinners(h.winners||[]);
   await load();
  }catch(e){setError(e instanceof Error?e.message:"Historical import failed. No partial batch should be committed.");}
  finally{setBusy(false);}
 }
 async function checkSql(){setBusy(true);setGuard(null);try{const r=await winnerRequest<Guard>({action:"sql.guard",sql});setGuard(r);}catch(e){setError(e instanceof Error?e.message:"SQL safety check failed.");}finally{setBusy(false);}}
 return <main className="winner-page">
  <header className="winner-head"><span className="winner-eyebrow">ADMINISTRATION · WINNER CONTROL</span><h1>Winner Management</h1><p>Every new winner is linked to a Draw, a unique Ticket ID, a ticket number, a rank and the configured prize amount.</p></header>
  {error&&<div className="winner-alert error" role="alert">{error}</div>}{notice&&<div className="winner-alert" role="status">{notice}</div>}
  <section className="winner-card historical-import-card">
   <div className="winner-section-title"><h2>Historical Winner Import</h2><span className="historical-note">Handwritten notebook · Pilot batch</span></div>
   <p>পুরোনো খাতার তথ্য একসাথে যোগ করুন। প্রথমে Preview করে প্রতিটি রেকর্ড যাচাই হবে; সবগুলো Valid না হলে Import চালু হবে না। পুরোনো Ticket Number দেওয়া না থাকলে কোনো কৃত্রিম নম্বর তৈরি হবে না।</p>
  <section className="winner-card historical-import-card">
   <div className="winner-section-title"><h2>Historical Winner Import</h2><span className="historical-note">Handwritten notebook · Pilot batch</span></div>
   <p>Error ও Duplicate রেকর্ড তালিকার উপরে চলে আসবে। সেগুলো edit করে আবার validate করতে অথবা Remove করতে পারবেন।</p>
   <div className="historical-top-actions">
    <label className="historical-file-label">Choose CSV File<input type="file" accept=".csv,text/csv" disabled={busy} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;setCsvMessage("");setCsvFileName("");if(file.size>1024*1024){setCsvMessage("CSV ফাইল ১ MB-এর বেশি হতে পারবে না।");e.target.value="";return;}try{const parsed=parseHistoricalCsv(await file.text());setHistoricalRows(parsed);setHistoricalPreview(null);setHistoricalBatchId("");setCsvFileName(file.name);setCsvMessage(parsed.length+"টি row পড়া হয়েছে। নিচে Preview & Validate Batch চাপুন।");}catch(err){setCsvMessage(err instanceof Error?err.message:"CSV পড়া যায়নি।");e.target.value="";}}}/></label>
    <button type="button" className="winner-secondary" onClick={()=>{const csv="winner_name,mobile,draw_name,winner_rank,ticket_price_bdt,winner_at\r\nExample Winner,01712345678,BANGLADESH SUPER MEGA,first,1000,01/01/2025 12:30 am\r\n";const url=URL.createObjectURL(new Blob(["\uFEFF",csv],{type:"text/csv;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download="historical-winner-template.csv";a.click();URL.revokeObjectURL(url);}}>Download CSV Template</button>
    <button type="button" className="winner-secondary history-toggle" aria-expanded={showHistoricalHistory} onClick={()=>setShowHistoricalHistory(v=>!v)}>◷ Imported History ({historicalWinners.length})</button>
   </div>
   <div className="historical-csv">
    <div><b>CSV File Import</b><small>UTF-8 CSV · সর্বোচ্চ ২০০টি row · সর্বোচ্চ ১ MB</small></div>
    <p>Template Header: winner_name, mobile, draw_name, winner_rank, ticket_price_bdt, winner_at. Date format: DD/MM/YYYY hh:mm am/pm. Rank: first / second / third.</p>

    {csvFileName&&<small className="csv-filename">Selected: {csvFileName}</small>}{csvMessage&&<div className="csv-message" role="status">{csvMessage}</div>}
    {csvFileName&&<small className="csv-filename">Selected: {csvFileName}</small>}{csvMessage&&<div className="csv-message" role="status">{csvMessage}</div>}
    <div className="historical-csv-actions">
     <button type="button" className="winner-secondary" disabled={busy||historicalRows.length>=200} onClick={()=>{setHistoricalRows(rows=>[...rows,{winner_name:"",mobile:"",draw_name:"BANGLADESH SUPER MEGA",winner_rank:"first",ticket_price_bdt:"1000",winner_at:""}]);setHistoricalPreview(null);}}>+ Add Record</button>
     <button type="button" disabled={busy||historicalRows.length===0} onClick={()=>void createHistoricalPreview()}>{busy?"Please wait…":"Preview & Validate Batch"}</button>
    </div>
   </div>
   <div className="historical-rows">
    {[...historicalRows].map((row,index)=>({row,index,validation:historicalPreview?.rows.find(r=>r.row_number===index+1)})).sort((a,b)=>Number(!!(b.validation&&b.validation.status!=="valid"))-Number(!!(a.validation&&a.validation.status!=="valid"))).map(({row,index,validation})=><div className={"historical-row "+(validation&&validation.status!=="valid"?"historical-row-error":"")} key={index}>
     {validation&&validation.status!=="valid"&&<div className="historical-row-error-note">⚠ {validation.status}: {validation.error_message||"Please correct this record."}</div>}
     <div className="historical-row-title"><b>Record {index+1}</b><button type="button" className="winner-secondary" disabled={busy||historicalRows.length<=1} onClick={()=>{setHistoricalRows(rows=>rows.filter((_,i)=>i!==index));setHistoricalPreview(null);}}>Remove</button></div>
     <label>Winner Name<input value={row.winner_name} onChange={e=>{setHistoricalRows(rows=>rows.map((x,i)=>i===index?{...x,winner_name:e.target.value}:x));setHistoricalPreview(null);}} /></label>
     <label>Mobile<input inputMode="tel" value={row.mobile} onChange={e=>{setHistoricalRows(rows=>rows.map((x,i)=>i===index?{...x,mobile:e.target.value}:x));setHistoricalPreview(null);}} /></label>
     <label>Draw Name<input value={row.draw_name} onChange={e=>{setHistoricalRows(rows=>rows.map((x,i)=>i===index?{...x,draw_name:e.target.value}:x));setHistoricalPreview(null);}} /></label>
     <label>Winner Rank<select value={row.winner_rank} onChange={e=>{setHistoricalRows(rows=>rows.map((x,i)=>i===index?{...x,winner_rank:e.target.value}:x));setHistoricalPreview(null);}}><option value="first">1st</option><option value="second">2nd</option><option value="third">3rd</option></select></label>
     <label>Ticket Price (BDT)<input inputMode="numeric" value={row.ticket_price_bdt} onChange={e=>{setHistoricalRows(rows=>rows.map((x,i)=>i===index?{...x,ticket_price_bdt:e.target.value}:x));setHistoricalPreview(null);}} /></label>
     <label>Winner Date & Time (Bangladesh)<input placeholder="DD/MM/YYYY hh:mm am/pm" value={row.winner_at} onChange={e=>{setHistoricalRows(rows=>rows.map((x,i)=>i===index?{...x,winner_at:e.target.value}:x));setHistoricalPreview(null);}} /></label>
    </div>)}
   </div>
   {historicalPreview&&<div className="historical-preview">
    <h3>Import Preview · {historicalPreview.rows.length} records</h3>
    <p>Status: <b>{historicalPreview.batch.status}</b> · Prize is calculated from the current configured rank prize for the exact supplied ticket price.</p>
    <div className="winner-table-wrap"><table className="winner-table"><thead><tr><th>Name</th><th>Rank</th><th>Ticket Price</th><th>Prize</th><th>Winner Date</th><th>Validation</th></tr></thead><tbody>{historicalPreview.rows.map(r=><tr key={r.row_number}><td>{r.winner_name}</td><td>{rankLabel(r.winner_rank)}</td><td>{money(r.ticket_price_bdt_atomic)}</td><td>{r.prize_amount_bdt_atomic?money(r.prize_amount_bdt_atomic):"—"}</td><td>{new Date(r.winner_at).toLocaleString("en-BD",{timeZone:"Asia/Dhaka"})}</td><td><span className={r.status==="valid"?"manual-tag":"random-tag"}>{r.status}</span><small>{r.error_message||""}</small></td></tr>)}</tbody></table></div>
    {historicalPreview.ready?<button type="button" disabled={busy} onClick={()=>void importHistorical()}>Import All {historicalPreview.rows.length} Valid Records</button>:<p className="historical-warning">Import is locked. Resolve every duplicate or validation error, then create a fresh preview.</p>}
   </div>}
   {showHistoricalHistory&&historicalWinners.length>0&&<div className="historical-history"><div className="winner-section-title"><h3>Imported Historical Records</h3></div><p>Each successful import now creates an LTH Ticket ID and 11 generated archive reference numbers in the same database transaction. These are system-generated references, not original ticket details recovered from the notebook.</p><div className="winner-table-wrap"><table className="winner-table"><thead><tr><th>Winner</th><th>Draw</th><th>Rank</th><th>Ticket ID</th><th>Generated Numbers (11)</th><th>Ticket Price</th><th>Prize</th><th>Winner Date</th></tr></thead><tbody>{historicalWinners.map(w=><tr key={w.id}><td>{w.winner_name}</td><td>{w.draw_name}</td><td>{rankLabel(w.winner_rank)}</td><td>{w.ticket?.ticket_code??"Not generated"}</td><td>{w.ticket?.ticket_numbers?.join(", ")??"—"}</td><td>{money(w.ticket_price_bdt_atomic)}</td><td>{money(w.prize_amount_bdt_atomic)}</td><td>{new Date(w.winner_at).toLocaleString("en-BD",{timeZone:"Asia/Dhaka"})}</td></tr>)}</tbody></table></div></div>}
  </section>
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
