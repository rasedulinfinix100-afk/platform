"use client";
import {useEffect,useState,type FormEvent} from "react";
import {SiteShell} from "@/components/SiteShell";
import "./page.css";
const SUPABASE_URL="https://vdmvgafybznsdyfartfo.supabase.co";
const PUBLISHABLE_KEY="sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";
type VerifyResult={verified:boolean;reason?:string;ticket_code?:string;ticket_numbers?:number[];ticket_price_bdt_atomic?:number;ticket_source?:string;draw_id?:string;draw_name?:string;draw_at?:string;draw_status?:string;winner?:boolean;winner_rank?:string|null;prize_amount_bdt_atomic?:number|null;result_at?:string|null};
const money=(v:number)=>"৳"+(v/100).toLocaleString("en-BD",{minimumFractionDigits:2,maximumFractionDigits:2});
export default function TicketCheckPage(){
 const [drawId,setDrawId]=useState("");const [ticketCode,setTicketCode]=useState("");const [result,setResult]=useState<VerifyResult|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 useEffect(()=>{const params=new URLSearchParams(window.location.search);setDrawId(params.get("draw")||"");setTicketCode((params.get("ticket")||"").toUpperCase());},[]);
 async function verify(e:FormEvent){e.preventDefault();setBusy(true);setError("");setResult(null);try{
  const response=await fetch(SUPABASE_URL+"/rest/v1/rpc/ticket_verify_public",{method:"POST",headers:{"Content-Type":"application/json","apikey":PUBLISHABLE_KEY,"Accept":"application/json"},body:JSON.stringify({p_draw_id:drawId.trim(),p_ticket_code:ticketCode.trim().toUpperCase()}),cache:"no-store"});
  const data=await response.json().catch(()=>null);if(!response.ok)throw new Error(typeof data?.message==="string"?data.message:"Ticket verification service is unavailable.");
  setResult(data as VerifyResult);
 }catch(e){setError(e instanceof Error?e.message:"Could not verify this Ticket ID.");}finally{setBusy(false);}}
 return <SiteShell><main className="ticket-verify-page">
  <header className="ticket-verify-head"><span className="eyebrow">LOTTO · TICKET AUTHENTICITY</span><h1>Verify Ticket</h1><p>Enter the Ticket ID and Draw ID printed on your ticket to check its authenticity and result.</p></header>
  <section className="ticket-verify-card"><form onSubmit={verify}>
   <label>Ticket ID<input required maxLength={19} autoCapitalize="characters" spellCheck={false} value={ticketCode} onChange={e=>setTicketCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g,""))} placeholder="LT-0123456789ABCDEF"/></label>
   <label>Draw ID<input required maxLength={36} spellCheck={false} value={drawId} onChange={e=>setDrawId(e.target.value.trim())} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"/></label>
   <button type="submit" disabled={busy||!ticketCode.trim()||!drawId.trim()}>{busy?"Verifying…":"Verify Ticket"}</button>
  </form></section>
  {error&&<p className="ticket-verify-error" role="alert">{error}</p>}
  {result&&<section className={"ticket-verify-result "+(result.verified?"verified":"not-verified")} role="status">
   <div className="ticket-verify-status">{result.verified?"✓ Ticket Verified":"× Ticket Not Found"}</div>
   {result.verified?<><h2>{result.draw_name}</h2><div className="ticket-verify-grid">
    <div><small>Ticket ID</small><strong>{result.ticket_code}</strong></div>
    <div className="ticket-verify-numbers"><small>Selected Numbers (11)</small><strong>{(result.ticket_numbers||[]).join(" · ")}</strong></div>
    <div><small>Ticket Price</small><strong>{result.ticket_price_bdt_atomic?money(result.ticket_price_bdt_atomic):"—"}</strong></div>
    <div><small>Ticket Source</small><strong>{result.ticket_source==="manual"?"Manual":"Purchased"}</strong></div>
    <div><small>Draw Date</small><strong>{result.draw_at?new Date(result.draw_at).toLocaleString("en-BD",{timeZone:"Asia/Dhaka"}):"—"}</strong></div>
    <div><small>Draw Status</small><strong>{result.draw_status?.toUpperCase()}</strong></div>
   </div>
   <div className={"ticket-verify-prize "+(result.winner?"is-winner":"")}>{result.winner?<><small>Winner · {result.winner_rank==="first"?"1st Prize":result.winner_rank==="second"?"2nd Prize":"3rd Prize"}</small><strong>{result.prize_amount_bdt_atomic?money(result.prize_amount_bdt_atomic):"Prize confirmed"}</strong></>:<><small>Winner Status</small><strong>{result.draw_status==="drawn"?"Not selected as a winner":"Result not finalized"}</strong></>}</div>
  </>:<p>We could not find a ticket matching both references. Check the Ticket ID and Draw ID and try again.</p>}
  </section>}
  <p className="ticket-verify-note">For security, this page does not display the ticket holder’s personal information.</p>
 </main></SiteShell>;
}
