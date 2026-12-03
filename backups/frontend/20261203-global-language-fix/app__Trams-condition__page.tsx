"use client";
import {useEffect,useState} from "react";
import {useRouter} from "next/navigation";
import {AuthGate} from "@/components/AuthGate";
import {SiteShell} from "@/components/SiteShell";
import {serviceGovFeeRequest} from "@/lib/financialApi";
import "./page.css";
type Gate={required:boolean;complete:boolean;terms_version:string;terms_content:string;total_bdt_atomic:number;threshold_bdt_atomic:number};
export default function TermsConditionPage(){
 const router=useRouter();const [gate,setGate]=useState<Gate|null>(null);const [accepted,setAccepted]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState("");
 useEffect(()=>{serviceGovFeeRequest<{ok:boolean}&Gate>({action:"gate.check"}).then(x=>{setGate(x);if(!x.required||x.complete)router.replace("/Client/Wallets/Withdrawal/");}).catch(e=>setError(e.message));},[router]);
 async function proceed(){if(!gate||!accepted||busy)return;setBusy(true);setError("");try{await serviceGovFeeRequest({action:"terms.accept",terms_version:gate.terms_version});router.push("/Client/ServiceGovfee/");}catch(e){setError(e instanceof Error?e.message:"Could not save acceptance.");}finally{setBusy(false);}}
 return <AuthGate><SiteShell><section className="sgf-wrap"><div className="sgf-card"><span className="sgf-eyebrow">SERVICE GOV FEE · TERMS</span><h1>Terms & Conditions</h1>{!gate&&!error?<p>Loading terms…</p>:null}{gate&&<><div className="sgf-amount"><span>Combined wallet value</span><strong>৳ {(gate.total_bdt_atomic/100).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}</strong><small>Eligibility threshold: ৳ {(gate.threshold_bdt_atomic/100).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2})}</small></div><div className="sgf-terms">{gate.terms_content}</div><label className="sgf-check"><input type="checkbox" checked={accepted} onChange={e=>setAccepted(e.target.checked)}/><span>I have read and agree to the Terms & Conditions.</span></label><button className="sgf-primary" disabled={!accepted||busy} onClick={()=>void proceed()}>{busy?"Please wait…":"Continue to Service Fee"}</button></>}{error&&<p className="sgf-error">{error}</p>}</div></section></SiteShell></AuthGate>;
}
