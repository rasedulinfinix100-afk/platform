"use client";
import {useCallback,useEffect,useState} from "react";
import {getStoredAccessToken} from "@/components/adminApi";
import "./page.css";
type Item={id:string;source:string;category:string;title:string;message:string;audience:string;target_user_id:string|null;status:string;publish_at:string;expires_at:string|null;created_at:string};
const URL="https://vdmvgafybznsdyfartfo.supabase.co/functions/v1/notification-center";
const KEY="sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";
async function call<T>(body:Record<string,unknown>):Promise<T>{const token=getStoredAccessToken();if(!token)throw new Error("Admin session required.");const r=await fetch(URL,{method:"POST",headers:{"Content-Type":"application/json","apikey":KEY,"Authorization":"Bearer "+token},body:JSON.stringify(body),cache:"no-store"});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(typeof d.error==="string"?d.error:"Notification request failed.");return d as T;}
export default function AdminNotificationsPage(){
 const [items,setItems]=useState<Item[]>([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const [title,setTitle]=useState(""),[message,setMessage]=useState(""),[audience,setAudience]=useState("all"),[target,setTarget]=useState(""),[publishAt,setPublishAt]=useState(""),[expiresAt,setExpiresAt]=useState("");
 const load=useCallback(async()=>{setLoading(true);try{const r=await call<{notifications:Item[]}>({action:"admin.list"});setItems(r.notifications??[]);setError("");}catch(e){setError(e instanceof Error?e.message:"Could not load notifications.");}finally{setLoading(false);}},[]);
 useEffect(()=>{void load();},[load]);
 const create=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError("");setNotice("");try{await call({action:"admin.create",title,message,category:"announcement",audience,target_user_id:audience==="user"?target:undefined,publish_at:publishAt?new Date(publishAt).toISOString():new Date().toISOString(),expires_at:expiresAt?new Date(expiresAt).toISOString():null});setTitle("");setMessage("");setTarget("");setPublishAt("");setExpiresAt("");setNotice("Notification saved.");await load();}catch(e){setError(e instanceof Error?e.message:"Could not create notification.");}finally{setBusy(false);}};
 const changeStatus=async(item:Item,status:string)=>{setBusy(true);setError("");try{await call({action:"admin.update",id:item.id,status});setNotice("Notification status updated.");await load();}catch(e){setError(e instanceof Error?e.message:"Could not update notification.");}finally{setBusy(false);}};
 const remove=async(item:Item)=>{if(!window.confirm("Permanently delete this manual notification?"))return;setBusy(true);setError("");try{await call({action:"admin.delete",id:item.id});setNotice("Notification deleted.");await load();}catch(e){setError(e instanceof Error?e.message:"Could not delete notification.");}finally{setBusy(false);}};
 return <div className="notify-admin">
  <section className="notify-admin-hero"><span>COMMUNICATION CENTER</span><h1>Notifications</h1><p>Create announcements and manage automatic event notifications.</p></section>
  <section className="notify-admin-card"><h2>Create notification</h2><form onSubmit={create} className="notify-admin-form">
   <label>Title<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={160} required placeholder="Notification title"/></label>
   <label>Message<textarea value={message} onChange={e=>setMessage(e.target.value)} maxLength={2000} required rows={4} placeholder="Write your notification message"/></label>
   <label>Audience<select value={audience} onChange={e=>setAudience(e.target.value)}><option value="all">All users</option><option value="user">One user</option></select></label>
   {audience==="user"&&<label>Target User UUID<input value={target} onChange={e=>setTarget(e.target.value)} required placeholder="User profile ID"/></label>}
   <div className="notify-admin-dates"><label>Publish at (optional)<input type="datetime-local" value={publishAt} onChange={e=>setPublishAt(e.target.value)}/></label><label>Expires at (optional)<input type="datetime-local" value={expiresAt} onChange={e=>setExpiresAt(e.target.value)}/></label></div>
   <button type="submit" disabled={busy}>{busy?"Saving…":"Publish / Schedule"}</button>
  </form></section>
  {error&&<p className="notify-admin-error" role="alert">{error}</p>}{notice&&<p className="notify-admin-notice" role="status">{notice}</p>}
  <section className="notify-admin-card"><div className="notify-admin-list-head"><h2>Notification history</h2><button type="button" onClick={()=>void load()} disabled={loading}>Refresh</button></div>
   {loading?<p className="notify-admin-muted">Loading notifications…</p>:items.length===0?<p className="notify-admin-muted">No notifications created yet.</p>:<div className="notify-admin-table-wrap"><table><thead><tr><th>Notification</th><th>Source</th><th>Audience</th><th>Status</th><th>Publish time</th><th>Actions</th></tr></thead><tbody>{items.map(item=><tr key={item.id}><td><strong>{item.title}</strong><small>{item.message}</small></td><td>{item.source}</td><td>{item.audience==="all"?"All users":"One user"}</td><td><span className={"notify-status status-"+item.status}>{item.status}</span></td><td>{new Date(item.publish_at).toLocaleString()}</td><td><div className="notify-row-actions">{item.source==="manual"&&<><button disabled={busy} onClick={()=>void changeStatus(item,item.status==="hidden"?"published":"hidden")}>{item.status==="hidden"?"Unhide":"Hide"}</button><button className="danger" disabled={busy} onClick={()=>void remove(item)}>Delete</button></>}</div></td></tr>)}</tbody></table></div>}
  </section>
 </div>;
}
