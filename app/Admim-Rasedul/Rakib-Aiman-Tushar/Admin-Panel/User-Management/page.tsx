"use client";
import "./page.css"; import "./desktop.css"; import "./mobile.css";
import {useCallback,useEffect,useState} from "react";
import {SiteShell} from "@/components/SiteShell";
import {AdminRouteGuard} from "@/components/AdminRouteGuard";
import {adminRequest,AdminUser} from "@/components/adminApi";
export default function UserManagement(){
 const [users,setUsers]=useState<AdminUser[]>([]),[search,setSearch]=useState(""),[page,setPage]=useState(1),[hasMore,setHasMore]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(""),[notice,setNotice]=useState(""),[target,setTarget]=useState<AdminUser|null>(null),[nextStatus,setNextStatus]=useState<"active"|"suspended"|"blocked">("suspended"),[reason,setReason]=useState("");
 const load=useCallback(async(nextPage=1)=>{setLoading(true);setError("");try{const r=await adminRequest<{users:AdminUser[];has_more:boolean}>({action:"users.list",page:nextPage,limit:20,search});setUsers(r.users);setHasMore(r.has_more);setPage(nextPage);}catch(e){setError(e instanceof Error?e.message:"Could not load users.");}finally{setLoading(false);}},[search]);
 useEffect(()=>{const id=window.setTimeout(()=>void load(1),250);return()=>window.clearTimeout(id);},[load]);
 async function saveStatus(){if(!target)return;setNotice("");setError("");try{await adminRequest({action:"users.update-status",user_id:target.id,status:nextStatus,reason});setNotice("Account status updated successfully.");setTarget(null);setReason("");await load(page);}catch(e){setError(e instanceof Error?e.message:"Update failed.");}}
 return <AdminRouteGuard><SiteShell><section className="um-page">
 <header className="um-heading"><div><span className="eyebrow">ADMINISTRATION</span><h1>User Management</h1><p>Review accounts and manage access status.</p></div><span className="um-secure">ADMIN ONLY</span></header>
 <div className="um-toolbar"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name or mobile number" aria-label="Search users"/><button onClick={()=>void load(1)} disabled={loading}>Refresh</button></div>
 {error&&<p className="um-error" role="alert">{error}</p>}{notice&&<p className="um-notice" role="status">{notice}</p>}
 {loading?<div className="um-empty">Loading user accounts…</div>:users.length===0?<div className="um-empty">No users found.</div>:<div className="um-user-list">{users.map(u=><article className="um-user" key={u.id}>
 <div className="um-user-main"><div className="um-avatar">{(u.full_name||"U").slice(0,1).toUpperCase()}</div><div className="um-identity"><strong>{u.full_name||"Unnamed user"}</strong><span>{u.mobile||"Mobile unavailable"}</span><small>{new Date(u.created_at).toLocaleDateString()}</small></div></div>
 <div className="um-user-meta"><span className={"um-status "+u.account_status}>{u.account_status}</span>{u.is_admin?<span className="um-admin-label">Administrator</span>:<button className="um-manage" onClick={()=>{setTarget(u);setNextStatus(u.account_status==="active"?"suspended":"active");}}>Manage status</button>}</div>
 <div className="um-last-login">Last login: {u.last_login_at?new Date(u.last_login_at).toLocaleString():"Not available"}{u.last_login_browser?" · "+u.last_login_browser:""}{u.last_login_device_model?" · "+u.last_login_device_model:""}</div>
 </article>)}</div>}
 <footer className="um-pagination"><button disabled={page<=1||loading} onClick={()=>void load(page-1)}>Previous</button><span>Page {page}</span><button disabled={!hasMore||loading} onClick={()=>void load(page+1)}>Next</button></footer>
 {target&&<div className="um-modal-backdrop"><section className="um-modal" role="dialog" aria-modal="true" aria-labelledby="um-dialog-title"><h2 id="um-dialog-title">Update account status</h2><p>{target.full_name} · {target.mobile}</p><label>New status<select value={nextStatus} onChange={e=>setNextStatus(e.target.value as typeof nextStatus)}><option value="active">Active</option><option value="suspended">Suspended</option><option value="blocked">Blocked</option></select></label><label>Reason<textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={300} placeholder="Explain why this status is changing (required)"/></label><div className="um-modal-actions"><button className="um-cancel" onClick={()=>setTarget(null)}>Cancel</button><button onClick={()=>void saveStatus()} disabled={reason.trim().length<3}>Save status</button></div></section></div>}
 </section></SiteShell></AdminRouteGuard>;
}