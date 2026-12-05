"use client";
import "./AdminShell.css";
import Link from "next/link";
import {useEffect,useState} from "react";
import {usePathname,useRouter} from "next/navigation";
import {useAuth} from "@/components/AuthProvider";
const root="/Admim-Rasedul/Rakib-Aiman-Tushar/Admin-Panel/";
const links=[["Dashboard",root],["User Management",root+"User-Management/"],["NID Verification",root+"NID-Verification/"],["Audit Logs",root+"Audit-Logs/"],["System Logs",root+"System-Logs/"],["Deposit Manager",root+"Deposit-Management/"],["Withdrawal Manager",root+"Withdrawal-Management/"],["App Settings",root+"App-Settings/"],["Draw Management",root+"Create-Draws-management/"],["Winner Management",root+"Winner-Management/"],["Notifications",root+"Notifications/"],["Game Lobby",root+"Game-Lobby/"]] as const;
export function AdminShell({children}:{children:React.ReactNode}){
 const [open,setOpen]=useState(false);const [logoutError,setLogoutError]=useState("");
 const path=usePathname();const router=useRouter();const {user,logout}=useAuth();
 useEffect(()=>{if(!open)return;const old=document.body.style.overflow;document.body.style.overflow="hidden";const key=(e:KeyboardEvent)=>{if(e.key==="Escape")setOpen(false)};window.addEventListener("keydown",key);return()=>{document.body.style.overflow=old;window.removeEventListener("keydown",key)}},[open]);
 async function signOut(){setLogoutError("");try{await logout();router.push("/Client/Auth/Login/")}catch(e){setLogoutError(e instanceof Error?e.message:"Could not log out.")}}
 const active=(href:string)=>path===href||(href!==root&&path.startsWith(href));
 return <div className="admin-shell"><header className="admin-header"><Link href={root} className="admin-brand">LOTTO <span>ADMIN</span></Link><div className="admin-header-actions"><span className="admin-user-chip">{user?.fullName||"Administrator"}</span><button className="admin-icon-button" type="button" aria-label="Open Admin menu" aria-expanded={open} onClick={()=>setOpen(true)}>☰</button></div></header>
 {open&&<div className="admin-drawer-backdrop" role="presentation" onMouseDown={()=>setOpen(false)}><aside className="admin-drawer" role="dialog" aria-modal="true" aria-label="Admin navigation" onMouseDown={e=>e.stopPropagation()}><div className="admin-drawer-head"><span className="admin-brand">LOTTO <span>ADMIN</span></span><button className="admin-icon-button" type="button" onClick={()=>setOpen(false)} aria-label="Close menu">×</button></div><nav className="admin-drawer-nav">{links.map(([label,href])=><Link key={href} href={href} onClick={()=>setOpen(false)} className={active(href)?"active":""}>{label}</Link>)}</nav><div className="admin-drawer-foot">{logoutError&&<p role="alert">{logoutError}</p>}<button type="button" onClick={()=>void signOut()}>Sign out</button></div></aside></div>}
 <main className="admin-content">{children}</main><footer className="admin-footer"><span>LOTTO · ADMIN WORKSPACE</span><span>Protected administration interface</span></footer>
 <nav className="admin-bottom-nav" aria-label="Admin quick navigation">{[links[0],links[1],links[5],links[6]].map(([label,href])=><Link key={href} href={href} className={active(href)?"active":""}><span>{label==="User Management"?"Users":label==="Deposit Manager"?"Deposits":label==="Withdrawal Manager"?"Withdrawals":"Home"}</span></Link>)}</nav></div>
}
