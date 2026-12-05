"use client";

import "./page.css";
import Link from "next/link";
import {useCallback,useEffect,useState,type FormEvent,type ChangeEvent} from "react";
import {AuthGate} from "@/components/AuthGate";
import {useLanguage} from "@/components/LanguageProvider";
import {LanguageSwitcher} from "@/components/LanguageSwitcher";
import {useAuth} from "@/components/AuthProvider";
import {financialRequest,fromAtomic} from "@/lib/financialApi";

const SUPABASE_URL="https://vdmvgafybznsdyfartfo.supabase.co";
const SUPABASE_KEY="sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";
const BUCKET="profile-verification-documents";
const MAX_NID_BYTES=409600;
const SESSION_KEY="lotto-auth-session";
type ProfileData={customer_id:string|null;full_name:string|null;mobile:string|null;email:string|null;email_verified:boolean;avatar_url:string|null;account_status:string;last_login_at:string|null};
type CardData={masked_number:string;created_at:string}|null;
type NidFields={full_name:string;father_name:string;mother_name:string;date_of_birth:string;district:string;full_address:string};
type NidApprovedDetails={full_name:string;father_name:string;mother_name:string;date_of_birth:string;district:string;full_address:string};
type VerificationData={id:string;status:string;submitted_at:string;rejection_reason:string|null;nid_details?:NidApprovedDetails;document_format?:"jpg"|"png"|"pdf"|"file"};
type Section="account"|"verification"|"login"|null;

function getAccessToken():string|null{
  try{const raw=localStorage.getItem(SESSION_KEY);const parsed=raw?JSON.parse(raw):null;return parsed?.session?.access_token??null;}catch{return null;}
}
async function api(path:string,token:string,init:RequestInit={}){
  const response=await fetch(SUPABASE_URL+path,{...init,headers:{apikey:SUPABASE_KEY,Authorization:"Bearer "+token,...(init.headers??{})},cache:"no-store"});
  const text=await response.text();let data:unknown=null;try{data=text?JSON.parse(text):null;}catch{data=text;}
  if(!response.ok){const message=typeof data==="object"&&data&&"message" in data?String((data as {message:unknown}).message):typeof data==="object"&&data&&"error" in data?String((data as {error:unknown}).error):"Request failed. Please try again.";throw new Error(message);}
  return data;
}
function Icon({name}:{name:"settings"|"user"|"shield"|"clock"|"lock"|"chevron"|"close"|"chip"}) {
  const common={width:22,height:22,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:1.8,strokeLinecap:"round" as const,strokeLinejoin:"round" as const, "aria-hidden":true as const};
  if(name==="settings")return <svg {...common} width="25" height="25" viewBox="0 0 24 24"><path d="M12 2.75 13.35 4.8a7.7 7.7 0 0 1 1.55.65l2.35-.55 1.55 2.7-1.55 1.85c.1.55.1 1.1 0 1.65l1.55 1.85-1.55 2.7-2.35-.55a7.7 7.7 0 0 1-1.55.65L12 17.8l-1.35-2.05a7.7 7.7 0 0 1-1.55-.65l-2.35.55-1.55-2.7 1.55-1.85a5.5 5.5 0 0 1 0-1.65L5.2 7.6l1.55-2.7 2.35.55a7.7 7.7 0 0 1 1.55-.65L12 2.75Z" transform="translate(0 1) scale(1 .9)"/><circle cx="12" cy="11" r="2.65"/></svg>;
  if(name==="user")return <svg {...common}><circle cx="12" cy="8" r="3.4"/><path d="M5 20c.6-3.3 3.1-5 7-5s6.4 1.7 7 5"/></svg>;
  if(name==="shield")return <svg {...common}><path d="M12 3 19 6v5c0 4.5-2.8 7.8-7 10-4.2-2.2-7-5.5-7-10V6l7-3Z"/><path d="m9 12 2 2 4-4"/></svg>;
  if(name==="clock")return <svg {...common}><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>;
  if(name==="lock")return <svg {...common}><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/></svg>;
  if(name==="close")return <svg {...common}><path d="m6 6 12 12M18 6 6 18"/></svg>;
  if(name==="chip")return <svg {...common}><rect x="5" y="5" width="14" height="14" rx="2"/><path d="M9 5V3m6 2V3M9 21v-2m6 2v-2M5 9H3m2 6H3m18-6h-2m2 6h-2"/></svg>;
  return <svg {...common}><path d="m9 18 6-6-6-6"/></svg>;
}
function maskContactEmail(value:string){
  const [local,domain]=value.split("@");
  if(!domain)return value;
  const visible=local.length<=2?local.slice(0,1):local.slice(0,2);
  const tail=local.length>4?local.slice(-2):"";
  return visible+"*".repeat(Math.max(3,local.length-visible.length-tail.length))+tail+"@"+domain;
}
function ProfileContent(){
  const {t,language}=useLanguage();
  const {user,isReady}=useAuth();
  const [walletBalance,setWalletBalance]=useState<number|null>(null);
  const [walletBalanceLoading,setWalletBalanceLoading]=useState(true);
  const [token,setToken]=useState<string|null>(null);
  const [profile,setProfile]=useState<ProfileData|null>(null);
  const [verification,setVerification]=useState<VerificationData|null>(null);
  const [email,setEmail]=useState("");
  const [file,setFile]=useState<File|null>(null);
  const [card,setCard]=useState<CardData>(null);
  const [cardNumber,setCardNumber]=useState<string|null>(null);
  const [cardPin,setCardPin]=useState<string|null>(null);
  const [cardPinInput,setCardPinInput]=useState("");
  const [cardBusy,setCardBusy]=useState(false);
  const [cardReauthPassword,setCardReauthPassword]=useState("");
  const [nidFields,setNidFields]=useState<NidFields>({full_name:"",father_name:"",mother_name:"",date_of_birth:"",district:"",full_address:""});
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [saving,setSaving]=useState(false);
  const [uploading,setUploading]=useState(false);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [section,setSection]=useState<Section>(null);
  useEffect(()=>{setToken(getAccessToken());},[isReady,user?.id]);
  useEffect(()=>{
    if(!isReady||!user){setWalletBalance(null);setWalletBalanceLoading(false);return;}
    let active=true;
    setWalletBalanceLoading(true);
    financialRequest<{wallet:Array<{currency:"BDT"|"USDT";available_atomic:number}>}>({action:"wallet.get"})
      .then(result=>{if(active)setWalletBalance(result.wallet?.find(item=>item.currency==="BDT")?.available_atomic??0);})
      .catch(()=>{if(active)setWalletBalance(null);})
      .finally(()=>{if(active)setWalletBalanceLoading(false);});
    return()=>{active=false;};
  },[isReady,user?.id]);
  const load=useCallback(async()=>{
    if(!token||!user?.id)return;
    try{
      const [profiles,verificationResult,cardResult]=await Promise.all([
        api("/functions/v1/account-security",token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"profile.get"})}),
        api("/functions/v1/account-security",token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"verification.get"})}),
        api("/functions/v1/account-security",token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"card.get"})})
      ]);
      const row=(profiles as {profile:ProfileData|null}).profile??undefined;
      setProfile(row??null);setEmail(row?.email?maskContactEmail(row.email):"");
      setVerification((verificationResult as {verification:VerificationData|null}).verification??null);
      setCard((cardResult as {card:CardData}).card??null);
    }catch(e){setError(e instanceof Error?e.message:t("profileLoadError"));}
  },[token,user?.id]);
  useEffect(()=>{void load();},[load]);
  async function saveProfile(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!token||!user?.id)return;setSaving(true);setError("");setMessage("");
    try{await api("/functions/v1/account-security",token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"profile.email.update",email:email.trim()})});setMessage(t("profileUpdated"));await load();}
    catch(e){setError(e instanceof Error?e.message:t("saveProfileError"));}finally{setSaving(false);}
  }
  function chooseFile(event:ChangeEvent<HTMLInputElement>){
    const selected=event.target.files?.[0]??null;setError("");setMessage("");
    if(!selected){setFile(null);return;}
    if(!["image/jpeg","image/png","application/pdf"].includes(selected.type)){setFile(null);event.target.value="";setError(t("onlyNidFiles"));return;}
    if(selected.size>MAX_NID_BYTES){setFile(null);event.target.value="";setError(t("nidMaxSize"));return;}setFile(selected);
  }
  async function submitNid(){
    if(!token||!user?.id||!file)return;
    if(file.size>MAX_NID_BYTES){setError(t("nidMaxSize"));return;}
    setUploading(true);setError("");setMessage("");
    const extension=file.type==="image/jpeg"?"jpg":file.type==="image/png"?"png":"pdf";
    const objectPath=user.id+"/"+crypto.randomUUID()+"."+extension;let uploaded=false;
    try{
      await api("/storage/v1/object/"+BUCKET+"/"+objectPath,token,{method:"POST",headers:{"Content-Type":file.type,"x-upsert":"false"},body:file});uploaded=true;
      await api("/functions/v1/account-security",token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"nid.submit",...nidFields,document_path:objectPath})});
      setFile(null);setNidFields({full_name:"",father_name:"",mother_name:"",date_of_birth:"",district:"",full_address:""});
      const input=document.getElementById("nid-file") as HTMLInputElement|null;if(input)input.value="";
      setMessage(t("nidSubmitted"));await load();
    }catch(e){
      if(uploaded){try{await api("/storage/v1/object/"+BUCKET,token,{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({prefixes:[objectPath]})});}catch{/* Private orphan cleanup may be required. */}}
      setError(e instanceof Error?e.message:t("nidUploadFailed"));
    }finally{setUploading(false);}
  }
  async function createCard(){
    setError("");setMessage("");
    if(!token){setError(t("sessionNotReady"));return;}
    if(!/^\d{4}$/.test(cardPinInput)){setError(t("fourDigitPinError"));return;}
    setCardBusy(true);
    try{
      const result=await api("/functions/v1/account-security",token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"card.create",pin:cardPinInput})}) as {card?:CardData;message?:string};
      if(!result.card)throw new Error(t("cardCreateError"));
      setCard(result.card);setCardPinInput("");setMessage(result.message||t("cardReady"));
    }catch(e){setError(e instanceof Error?e.message:t("cardCreateError"));}
    finally{setCardBusy(false);}
  }
  async function revealCard(){
    if(!token)return;
    if(!cardReauthPassword){setError(t("passwordToReveal"));return;}
    setCardBusy(true);setError("");setMessage("");
    try{const result=await api("/functions/v1/account-security",token,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"card.reveal",password:cardReauthPassword})});setCardNumber((result as {card_number:string}).card_number);setCardPin((result as {pin:string}).pin);setCardReauthPassword("");}
    catch(e){setError(e instanceof Error?e.message:t("cardRevealError"));}finally{setCardBusy(false);}
  }
  if(!isReady||!user)return <main className="profile-page"><p className="profile-muted">{t("loadingProfile")}</p></main>;
  const statusText=(value?:string|null)=>{const key:Record<string,string>={active:"activeStatus",pending:"pendingStatus",approved:"approvedStatus",rejected:"rejectedStatus",suspended:"suspendedStatus",disabled:"disabledStatus",needs_resubmission:"resubmissionRequired",not_submitted:"notSubmitted"};const found=key[(value||"").toLowerCase()];return found?t(found):(value||"—").replace(/_/g," ");};
  const holder=profile?.full_name||user.fullName||"LOTTO MEMBER";
  const mobile=profile?.mobile||user.mobile||"";
  return <main className="profile-page">
    <header className="profile-topbar">
      <Link className="profile-brand" href="/" aria-label="Lotto BD home"><span className="profile-brand-mark">L</span><span>LOTTO<span>BD</span></span></Link>
      <div className="profile-header-balance" aria-label={t("availableWalletTitle")}><span className="profile-header-balance-label">{t("availableBalance")}</span>{walletBalanceLoading?<span className="profile-balance-skeleton" aria-label="Loading balance"/>:<strong>{walletBalance===null?"৳ —":"৳ "+fromAtomic(walletBalance,"BDT")}</strong>}</div><button className="profile-settings-trigger" type="button" aria-label={t("openSettings")} aria-expanded={settingsOpen} onClick={()=>setSettingsOpen(true)}><Icon name="settings"/></button>
    </header>
    <section className="profile-card-stage" aria-label={t("accountCard")}>
      <div className="profile-account-card">
        <div className="profile-card-shine"/>
        <div className="profile-card-top"><span className="profile-card-chip"><Icon name="chip"/></span></div>
        <div className="profile-card-number">{cardNumber?cardNumber.replace(/(.{4})/g,"$1 ").trim():card?.masked_number??"•••• •••• •••• ••••"}</div>
        <div className="profile-card-bottom"><div><span className="profile-card-caption">{t("accountHolderLabel")}</span><strong>{holder.toUpperCase()}</strong></div><div className="profile-card-pin"><span className="profile-card-caption">PIN</span><strong>{cardPin??"••••"}</strong></div></div>
        <div className="profile-card-controls">{card?(cardNumber?<button type="button" disabled={cardBusy} onClick={()=>{setCardNumber(null);setCardPin(null);setCardReauthPassword("");}}>{t("hideDetails")}</button>:<div className="profile-card-create"><input aria-label={t("confirmPasswordRevealCard")} type="password" autoComplete="current-password" value={cardReauthPassword} onChange={e=>setCardReauthPassword(e.target.value)} placeholder={t("accountPassword")}/><button type="button" disabled={cardBusy||!cardReauthPassword} onClick={()=>void revealCard()}>{cardBusy?t("verifying"):t("verifyReveal")}</button></div>):<div className="profile-card-create"><input aria-label={t("chooseFourDigitPin")} inputMode="numeric" autoComplete="off" maxLength={4} value={cardPinInput} onChange={e=>setCardPinInput(e.target.value.replace(/\D/g,"").slice(0,4))} placeholder={t("fourDigitPin")}/><button type="button" disabled={cardBusy||cardPinInput.length!==4} onClick={()=>void createCard()}>{cardBusy?t("creating"):t("createCard")}</button></div>}</div>
      </div>
    </section>
    {!section&&message&&<p className="profile-success" role="status">{message}</p>}
    {!section&&error&&<p className="profile-error" role="alert">{error}</p>}
    {settingsOpen&&<div className="profile-drawer-backdrop" role="presentation" onClick={()=>setSettingsOpen(false)}>
      <aside className="profile-drawer" role="dialog" aria-modal="true" aria-labelledby="profile-drawer-title" onClick={e=>e.stopPropagation()}>
        <div className="profile-drawer-heading"><div><span className="profile-eyebrow">LOTTO BD</span><h2 id="profile-drawer-title">{t("settings")}</h2></div><button type="button" className="profile-settings-close" aria-label={t("closeSettings")} onClick={()=>setSettingsOpen(false)}><Icon name="close"/></button></div>
        <nav className="profile-settings-nav" aria-label={t("profileSections")}>
          <button type="button" onClick={()=>{setSection("account");setSettingsOpen(false);setMessage("");setError("");}}><Icon name="user"/><span><strong>{t("accountInfo")}</strong></span><Icon name="chevron"/></button>
          <button type="button" onClick={()=>{setSection("verification");setSettingsOpen(false);setMessage("");setError("");}}><Icon name="shield"/><span><strong>{t("verification")}</strong></span><Icon name="chevron"/></button>
          <button type="button" onClick={()=>{setSection("login");setSettingsOpen(false);setMessage("");setError("");}}><Icon name="clock"/><span><strong>{t("lastLogin")}</strong></span><Icon name="chevron"/></button>
        </nav>
        <div className="profile-drawer-language"><span>{t("language")}</span><LanguageSwitcher/></div>
      </aside>
    </div>}
    {section&&<div className="profile-fullscreen-modal" role="presentation">
      <section className="profile-fullscreen-content" role="dialog" aria-modal="true" aria-labelledby="profile-section-title">
        <header className="profile-fullscreen-header"><button type="button" className="profile-back-button" onClick={()=>{setSection(null);setSettingsOpen(true);}}>{t("backSettings")}</button><h2 id="profile-section-title">{section==="account"?t("accountInfo"):section==="verification"?t("verification"):t("lastLogin")}</h2><button type="button" className="profile-settings-close" aria-label={t("closeSection")} onClick={()=>setSection(null)}><Icon name="close"/></button></header>
        <div className="profile-fullscreen-body">
          {section==="account"&&<section className="profile-info-section"><span className="profile-kicker">{t("personalInformation")}</span><h3>{t("accountDetails")}</h3><div className="profile-detail"><span>{t("customerId")}</span><strong>{profile?.customer_id??"—"}</strong></div><div className="profile-detail"><span>{t("fullNameLabel")}</span><strong>{holder}</strong></div><div className="profile-detail"><span>{t("mobileNumber")}</span><strong>{mobile||"—"}</strong></div><div className="profile-detail"><span>{t("accountStatus")}</span><strong>{statusText(profile?.account_status)}</strong></div><form onSubmit={saveProfile} className="profile-form"><label htmlFor="contact-email">{t("contactEmail")} <small>{t("optional")}</small></label><input id="contact-email" type={profile?.email?"text":"email"} maxLength={254} value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" disabled={Boolean(profile?.email)}/><p className="profile-hint">{profile?.email?t("lockedEmail"):t("enterEmail")} {t("emailVerificationDisabled")}</p>{!profile?.email&&<button type="submit" disabled={saving||!email.trim()}>{saving?t("saving"):t("saveEmail")}</button>}</form></section>}
          {section==="verification"&&<section className="profile-info-section"><span className="profile-kicker">{t("identityCheck")}</span><h3>{t("nidVerification")}</h3><div className="profile-verification-badge">{statusText(verification?.status??"not_submitted")}</div>{verification?<div className="profile-verification-state"><p>{t("submitted")} {new Date(verification.submitted_at).toLocaleString(language==="bn"?"bn-BD":"en-BD")}</p>{verification.rejection_reason&&<p className="profile-error">{verification.rejection_reason}</p>}{verification.status==="pending"&&<p>{t("pendingReview")}</p>}{verification.status==="approved"&&verification.nid_details&&<div className="profile-approved-record"><div className="profile-locked-heading"><Icon name="lock"/><strong>{t("verifiedLocked")}</strong><span>{t("readOnly")}</span></div><p className="profile-locked-note">{t("lockedNid")}</p><div className="profile-approved-fields">{([{key:"full_name",label:t("fullNameNid")},{key:"father_name",label:t("fatherName")},{key:"mother_name",label:t("motherName")},{key:"date_of_birth",label:t("dateOfBirth")},{key:"district",label:t("district")},{key:"full_address",label:t("fullAddress")}] as const).map(field=><div className="profile-approved-field" key={field.key}><span>{field.label}</span><strong>{verification.nid_details?.[field.key]||"—"}</strong><Icon name="lock"/></div>)}</div><div className="profile-approved-document"><div className="profile-locked-heading"><Icon name="lock"/><strong>{t("approvedDocument")}</strong><span>{t("locked")}</span></div><p className="profile-locked-note">{t("lockedDocument")}</p></div></div>}</div>:<p className="profile-hint">{t("uploadNidHelp")}</p>}{(!verification||verification.status==="rejected"||verification.status==="needs_resubmission")&&<><div className="profile-nid-fields">{([{key:"full_name",label:t("fullNameNid"),type:"text"},{key:"father_name",label:t("fatherName"),type:"text"},{key:"mother_name",label:t("motherName"),type:"text"},{key:"date_of_birth",label:t("dateOfBirth"),type:"date"},{key:"district",label:t("district"),type:"text"},{key:"full_address",label:t("fullAddress"),type:"text"}] as const).map(field=><label key={field.key}>{field.label}<input type={field.type} maxLength={field.key==="full_address"?500:120} value={nidFields[field.key]} onChange={e=>setNidFields(current=>({...current,[field.key]:e.target.value}))} /></label>)}</div><label className="profile-upload-label" htmlFor="nid-file">{t("chooseNidFile")}</label><input id="nid-file" className="profile-file" type="file" accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf" onChange={chooseFile}/><p className="profile-hint">{t("nidFileLimit")}</p>{file&&<p className="profile-file-name">{file.name} · {(file.size/1024).toFixed(1)} KB</p>}<button className="profile-primary" type="button" disabled={!file||uploading||Object.values(nidFields).some(value=>!value.trim())} onClick={()=>void submitNid()}>{uploading?t("uploadingSecurely"):t("submitVerification")}</button></>}</section>}
          {section==="login"&&<section className="profile-info-section"><span className="profile-kicker">{t("securityInformation")}</span><h3>{t("lastLogin")}</h3><div className="profile-detail"><span>{t("time")}</span><strong>{profile?.last_login_at?new Date(profile.last_login_at).toLocaleString(language==="bn"?"bn-BD":"en-BD"):t("notAvailable")}</strong></div><p className="profile-hint">{t("loginMetadata")}</p></section>}
          {message&&<p className="profile-success" role="status">{message}</p>}{error&&<p className="profile-error" role="alert">{error}</p>}
        </div>
      </section>
    </div>}
  </main>;
}
export default function UserProfilePage(){return <AuthGate><ProfileContent/></AuthGate>;}
