"use client";
import {useEffect,useState,type FormEvent} from "react";
import {SiteShell} from "@/components/SiteShell";
import {useLanguage} from "@/components/LanguageProvider";
import "./page.css";
const SUPABASE_URL="https://vdmvgafybznsdyfartfo.supabase.co";
const PUBLISHABLE_KEY="sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";
type VerifyResult={verified:boolean;reason?:string;ticket_code?:string;ticket_numbers?:number[];ticket_price_bdt_atomic?:number;ticket_source?:string;reference_source?:string;original_ticket_data_recovered?:boolean;historical?:boolean;winner_name?:string;draw_id?:string;draw_name?:string;draw_at?:string;draw_status?:string;winner?:boolean;winner_rank?:string|null;prize_amount_bdt_atomic?:number|null;result_at?:string|null};
const money=(v:number,locale:string)=>"৳"+(v/100).toLocaleString(locale,{minimumFractionDigits:2,maximumFractionDigits:2});
export default function TicketCheckPage(){
 const {t,language}=useLanguage();const locale=language==="bn"?"bn-BD":"en-BD";
 const drawStatusLabel=(status?:string)=>{const map:Record<string,string>={open:"drawOpen",closed:"drawClosed",drawn:"drawDrawn",cancelled:"drawCancelled"};const key=map[(status||"").toLowerCase().replace(/_/g," ")];return key?t(key):(status||"—").replace(/_/g," ").toUpperCase();};
 const [drawId,setDrawId]=useState("");const [ticketCode,setTicketCode]=useState("");const [result,setResult]=useState<VerifyResult|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 useEffect(()=>{const params=new URLSearchParams(window.location.search);setDrawId(params.get("draw")||"");setTicketCode((params.get("ticket")||"").toUpperCase());},[]);
 async function verify(e:FormEvent){e.preventDefault();setBusy(true);setError("");setResult(null);try{
  const historicalCode=ticketCode.trim().toUpperCase().startsWith("LTH-");
  const rpc=historicalCode?"historical_ticket_verify_public_v1":"ticket_verify_public";
  const payload=historicalCode?{p_ticket_code:ticketCode.trim().toUpperCase()}:{p_draw_id:drawId.trim(),p_ticket_code:ticketCode.trim().toUpperCase()};
  const response=await fetch(SUPABASE_URL+"/rest/v1/rpc/"+rpc,{method:"POST",headers:{"Content-Type":"application/json","apikey":PUBLISHABLE_KEY,"Accept":"application/json"},body:JSON.stringify(payload),cache:"no-store"});
  const data=await response.json().catch(()=>null);if(!response.ok)throw new Error(typeof data?.message==="string"?data.message:t("ticketVerifyServiceUnavailable"));
  if(historicalCode&&data?.verified){setResult({...data,draw_at:data.winner_at,draw_status:"historical",winner:true,ticket_source:"historical"} as VerifyResult);}
  else setResult(data as VerifyResult);
 }catch(e){setError(e instanceof Error?e.message:t("ticketVerifyError"));}finally{setBusy(false);}}
 return <SiteShell><main className="ticket-verify-page">
  <header className="ticket-verify-head"><span className="eyebrow">{t("ticketAuthenticity")}</span><h1>{t("verifyTicket")}</h1><p>{t("verifyTicketHelp")}</p></header>
  <section className="ticket-verify-card"><form onSubmit={verify}>
   <label>{t("ticketId")}<input required maxLength={19} autoCapitalize="characters" spellCheck={false} value={ticketCode} onChange={e=>setTicketCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g,""))} placeholder="LT-0123456789ABCDEF"/></label>
   <label>{t("drawId")} {ticketCode.trim().toUpperCase().startsWith("LTH-")?"(not required for archive reference)":"(required)"}<input required={!ticketCode.trim().toUpperCase().startsWith("LTH-")} maxLength={36} spellCheck={false} value={drawId} onChange={e=>setDrawId(e.target.value.trim())} placeholder={ticketCode.trim().toUpperCase().startsWith("LTH-")?"Not required for LTH reference":"xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"}/></label>
   <button type="submit" disabled={busy||!ticketCode.trim()||(!ticketCode.trim().toUpperCase().startsWith("LTH-")&&!drawId.trim())}>{busy?t("verifying"):t("verify")}</button>
  </form></section>
  {error&&<p className="ticket-verify-error" role="alert">{error}</p>}
  {result&&<section className={"ticket-verify-result "+(result.verified?"verified":"not-verified")} role="status">
   <div className="ticket-verify-status">{result.verified?t("ticketVerified"):t("ticketNotFound")}</div>
   {result.verified?<><h2>{result.draw_name}</h2><div className="ticket-verify-grid">
    <div><small>{t("ticketId")}</small><strong>{result.ticket_code}</strong></div>
    <div className="ticket-verify-numbers"><small>{t("selectedNumbers")}</small><strong>{(result.ticket_numbers||[]).join(" · ")}</strong></div>
    <div><small>{t("ticketPriceLabel")}</small><strong>{result.ticket_price_bdt_atomic?money(result.ticket_price_bdt_atomic,locale):"—"}</strong></div>
    <div><small>{t("ticketSource")}</small><strong>{result.historical?"Generated Historical Archive Reference":result.ticket_source==="manual"?"Manual":"Purchased"}</strong></div>
    <div><small>{t("drawDateLabel")}</small><strong>{result.draw_at?new Date(result.draw_at).toLocaleString(locale,{timeZone:"Asia/Dhaka"}):"—"}</strong></div>
    <div><small>{t("drawStatus")}</small><strong>{drawStatusLabel(result.draw_status)}</strong></div>
   </div>
   <div className={"ticket-verify-prize "+(result.winner?"is-winner":"")}>{result.winner?<><small>{t("winner")} · {result.winner_rank==="first"?t("firstPrize"):result.winner_rank==="second"?t("secondPrize"):t("thirdPrize")}</small><strong>{result.prize_amount_bdt_atomic?money(result.prize_amount_bdt_atomic,locale):t("prizeConfirmed")}</strong></>:<><small>{t("winnerStatus")}</small><strong>{result.draw_status==="drawn"?t("notWinner"):t("resultPending")}</strong></>}</div>
  </>:<p>{t("checkReferences")}</p>}
  </section>}
  {result?.historical&&<p className="ticket-verify-note">This is a system-generated archive reference. Its Ticket ID and numbers were not recovered from an original historical ticket or notebook.</p>}
  <p className="ticket-verify-note">{t("privacyTicket")}</p>
 </main></SiteShell>;
}
