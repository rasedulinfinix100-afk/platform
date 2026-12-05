"use client";
import {useCallback,useEffect,useState} from "react";
import {useAuth} from "@/components/AuthProvider";
import {getStoredAccessToken} from "@/components/adminApi";
import "./NotificationBell.css";

type NotificationItem={id:string;category:string;title:string;message:string;publish_at:string;created_at:string;read_at:string|null;unread:boolean};
const URL="https://vdmvgafybznsdyfartfo.supabase.co/functions/v1/notification-center";
const KEY="sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";
async function request<T>(body:Record<string,unknown>):Promise<T>{
 const token=getStoredAccessToken();if(!token)throw new Error("Please sign in.");
 const response=await fetch(URL,{method:"POST",headers:{"Content-Type":"application/json","apikey":KEY,"Authorization":"Bearer "+token},body:JSON.stringify(body),cache:"no-store"});
 const result=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(typeof result.error==="string"?result.error:"Notification service unavailable.");
 return result as T;
}
export function NotificationBell(){
 const {isAuthenticated,isReady}=useAuth();
 const [open,setOpen]=useState(false),[items,setItems]=useState<NotificationItem[]>([]),[unread,setUnread]=useState(0),[loading,setLoading]=useState(false),[error,setError]=useState("");
 const load=useCallback(async()=>{
  if(!isAuthenticated)return;
  setLoading(true);
  try{const r=await request<{notifications:NotificationItem[];unread_count:number}>({action:"user.list"});setItems(r.notifications??[]);setUnread(r.unread_count??0);setError("");}
  catch(e){setError(e instanceof Error?e.message:"Could not load notifications.");}
  finally{setLoading(false);}
 },[isAuthenticated]);
 useEffect(()=>{if(!isReady||!isAuthenticated)return;void load();const timer=window.setInterval(()=>{if(document.visibilityState==="visible")void load()},45000);return()=>window.clearInterval(timer)},[isReady,isAuthenticated,load]);
 const markRead=async(item:NotificationItem)=>{
  if(!item.unread)return;
  try{await request({action:"user.read",notification_id:item.id});setItems(current=>current.map(x=>x.id===item.id?{...x,unread:false,read_at:new Date().toISOString()}:x));setUnread(v=>Math.max(0,v-1));}
  catch(e){setError(e instanceof Error?e.message:"Could not mark notification as read.");}
 };
 if(!isReady||!isAuthenticated)return null;
 return <div className="notification-bell-wrap">
  <button type="button" className="notification-bell-button" aria-label={unread?("Notifications, "+unread+" unread"):"Notifications"} aria-expanded={open} onClick={()=>{setOpen(v=>!v);if(!open)void load();}}>
   <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>
   {unread>0&&<span className="notification-unread-badge">{unread>99?"99+":unread}</span>}
  </button>
  {open&&<><button className="notification-dismiss" aria-label="Close notifications" onClick={()=>setOpen(false)}/><section className="notification-popover" aria-label="Notifications">
   <header><strong>Notifications</strong><span>{unread} unread</span></header>
   {loading&&items.length===0?<p className="notification-empty">Loading…</p>:null}
   {error&&<p className="notification-error" role="alert">{error}</p>}
   {!loading&&items.length===0&&!error?<p className="notification-empty">No notifications yet.</p>:null}
   <div className="notification-list">{items.map(item=><button type="button" key={item.id} className={"notification-item"+(item.unread?" is-unread":"")} onClick={()=>void markRead(item)}>
    <span className="notification-item-top"><strong>{item.title}</strong>{item.unread&&<i/>}</span>
    <span>{item.message}</span><time>{new Date(item.publish_at).toLocaleString()}</time>
   </button>)}</div>
  </section></>}
 </div>;
}
