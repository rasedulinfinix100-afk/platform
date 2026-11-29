"use client";
import "./page.css";
import "./desktop.css";
import "./mobile.css";
import {useCallback,useEffect,useState} from "react";
import {adminRequest,AdminUser} from "@/components/adminApi";

export default function UserManagement(){
 const [users,setUsers]=useState<AdminUser[]>([]);
 const [search,setSearch]=useState("");
 const [page,setPage]=useState(1);
 const [hasMore,setHasMore]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const [notice,setNotice]=useState("");
 const [canManageRoles,setCanManageRoles]=useState(false);
 const [target,setTarget]=useState<AdminUser|null>(null);
 const [nextStatus,setNextStatus]=useState<"active"|"suspended"|"blocked">("suspended");
 const [statusMenuOpen,setStatusMenuOpen]=useState(false);
 const [reason,setReason]=useState("");
 const [mobileTarget,setMobileTarget]=useState<AdminUser|null>(null);
 const [mobileValue,setMobileValue]=useState("");
 const [mobileReason,setMobileReason]=useState("");
 const [savingMobile,setSavingMobile]=useState(false);
 const [emailTarget,setEmailTarget]=useState<AdminUser|null>(null);
 const [emailValue,setEmailValue]=useState("");
 const [emailReason,setEmailReason]=useState("");
 const [savingEmail,setSavingEmail]=useState(false);
 const [roleTarget,setRoleTarget]=useState<AdminUser|null>(null);
 const [nextRole,setNextRole]=useState<"admin"|"user">("admin");
 const [roleReason,setRoleReason]=useState("");
 const [savingRole,setSavingRole]=useState(false);
 const load=useCallback(async(nextPage=1)=>{
  setLoading(true);setError("");
  try{
   const r=await adminRequest<{users:AdminUser[];has_more:boolean;can_manage_roles:boolean}>({action:"users.list",page:nextPage,limit:20,search});
   setUsers(r.users);setHasMore(r.has_more);setCanManageRoles(r.can_manage_roles);setPage(nextPage);
  }catch(e){setError(e instanceof Error?e.message:"Could not load users.");}
  finally{setLoading(false);}
 },[search]);
 useEffect(()=>{const id=window.setTimeout(()=>void load(1),250);return()=>window.clearTimeout(id);},[load]);
 async function saveStatus(){
  if(!target)return;setNotice("");setError("");
  try{await adminRequest({action:"users.update-status",user_id:target.id,status:nextStatus,reason});setNotice("Account status updated successfully.");setTarget(null);setReason("");await load(page);}
  catch(e){setError(e instanceof Error?e.message:"Update failed.");}
 }
 async function saveMobile(){
  if(!mobileTarget)return;setSavingMobile(true);setError("");setNotice("");
  try{await adminRequest({action:"users.update-mobile",user_id:mobileTarget.id,mobile:mobileValue,reason:mobileReason});setNotice("Mobile number and login identity updated.");setMobileTarget(null);setMobileValue("");setMobileReason("");await load(page);}
  catch(e){setError(e instanceof Error?e.message:"Mobile update failed.");}
  finally{setSavingMobile(false);}
 }
 async function saveContactEmail(){
  if(!emailTarget)return;setSavingEmail(true);setError("");setNotice("");
  try{await adminRequest({action:"users.update-contact-email",user_id:emailTarget.id,email:emailValue,reason:emailReason});setNotice("Contact email updated successfully.");setEmailTarget(null);setEmailValue("");setEmailReason("");await load(page);}
  catch(e){setError(e instanceof Error?e.message:"Contact email update failed.");}
  finally{setSavingEmail(false);}
 }
 async function saveRole(){
  if(!roleTarget)return;setSavingRole(true);setNotice("");setError("");
  try{await adminRequest({action:"users.update-role",user_id:roleTarget.id,role:nextRole,reason:roleReason});setNotice(nextRole==="admin"?"Administrator role granted.":"Administrator role removed.");setRoleTarget(null);setRoleReason("");await load(page);}
  catch(e){setError(e instanceof Error?e.message:"Role update failed.");}
  finally{setSavingRole(false);}
 }
 return <section className="um-page">
  <header className="um-heading"><div><span className="eyebrow">ADMINISTRATION</span><h1>User Management</h1><p>Review accounts and manage access status and administrator roles.</p></div><span className="um-secure">ADMIN ONLY</span></header>
  {canManageRoles&&<aside className="um-role-help"><strong>Administrator Role Control</strong><p>Promote trusted users or remove their administrator role. Changes use trusted Auth app_metadata and are recorded in the admin audit log. Your primary administrator account is protected.</p><details><summary>Dashboard manual method (emergency fallback)</summary><ol><li>Open Supabase Dashboard → Authentication → Users.</li><li>Select the intended user and edit <code>app_metadata</code>, not <code>user_metadata</code>.</li><li>To grant Admin, preserve existing fields and set <code>&quot;role&quot;: &quot;admin&quot;</code>.</li><li>To remove Admin, remove only the <code>role</code> field and preserve all other app_metadata fields.</li></ol><p className="um-role-warning">Dashboard edits do not automatically create an entry in this app&apos;s admin_audit_log. Record operator, target, reason and time separately. Never change the protected primary administrator account.</p></details></aside>}
  <div className="um-toolbar"><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name or mobile number" aria-label="Search users"/><button onClick={()=>void load(1)} disabled={loading}>Refresh</button></div>
  {error&&<p className="um-error" role="alert">{error}</p>}{notice&&<p className="um-notice" role="status">{notice}</p>}
  {loading?<div className="um-empty">Loading user accounts…</div>:users.length===0?<div className="um-empty">No users found.</div>:<div className="um-user-list">{users.map(u=><article className="um-user" key={u.id}>
   <div className="um-user-main"><div className="um-avatar">{(u.full_name||"U").slice(0,1).toUpperCase()}</div><div className="um-identity"><strong>{u.full_name||"Unnamed user"}</strong><span>{u.mobile||"Mobile unavailable"}</span><small>Email: {u.email||"Not provided"}</small><small>Joined: {new Date(u.created_at).toLocaleString()}</small></div></div>
   <div className="um-user-meta"><span className={"um-status "+u.account_status}>{u.account_status}</span>{u.is_admin?<span className="um-admin-label">Administrator</span>:null}{canManageRoles&&u.id!=="aa3e1a19-c944-4c93-b916-adf5d23dc9b1"&&!u.is_admin&&<button className="um-role-button" onClick={()=>{setRoleTarget(u);setNextRole("admin");setRoleReason("");}}>Promote to Admin</button>}{canManageRoles&&u.is_admin&&u.id!=="aa3e1a19-c944-4c93-b916-adf5d23dc9b1"&&<button className="um-role-remove" onClick={()=>{setRoleTarget(u);setNextRole("user");setRoleReason("");}}>Remove Admin</button>}{!u.is_admin&&<button className="um-manage" onClick={()=>{setTarget(u);setNextStatus(u.account_status==="active"?"suspended":"active");}}>Manage status</button>}<button className="um-mobile-edit" onClick={()=>{setMobileTarget(u);setMobileValue(u.mobile||"");setMobileReason("");}}>Edit mobile</button><button className="um-mobile-edit" onClick={()=>{setEmailTarget(u);setEmailValue("");setEmailReason("");}}>Edit email</button></div>
   <div className="um-last-login">Last login: {u.last_login_at?new Date(u.last_login_at).toLocaleString():"Not available"}{u.last_login_browser?" · "+u.last_login_browser:""}{u.last_login_device_model?" · "+u.last_login_device_model:""}</div>
  </article>)}</div>}
  <footer className="um-pagination"><button disabled={page<=1||loading} onClick={()=>void load(page-1)}>Previous</button><span>Page {page}</span><button disabled={!hasMore||loading} onClick={()=>void load(page+1)}>Next</button></footer>
  {mobileTarget&&<div className="um-modal-backdrop"><section className="um-modal" role="dialog" aria-modal="true" aria-labelledby="um-mobile-title"><h2 id="um-mobile-title">Change mobile number</h2><p>{mobileTarget.full_name} · {mobileTarget.mobile}</p><label>New Bangladesh mobile number<input value={mobileValue} onChange={e=>setMobileValue(e.target.value)} placeholder="+8801XXXXXXXXX" maxLength={14}/></label><label>Reason<textarea value={mobileReason} onChange={e=>setMobileReason(e.target.value)} maxLength={300} placeholder="Required audit reason (at least 5 characters)"/></label><p className="um-role-warning">This also updates the internal login identity. The user must sign in with the new mobile number and existing password.</p><div className="um-modal-actions"><button className="um-cancel" onClick={()=>setMobileTarget(null)} disabled={savingMobile}>Cancel</button><button onClick={()=>void saveMobile()} disabled={savingMobile||mobileReason.trim().length<5||!mobileValue.trim()}>{savingMobile?"Saving…":"Confirm mobile change"}</button></div></section></div>}
  {emailTarget&&<div className="um-modal-backdrop"><section className="um-modal" role="dialog" aria-modal="true" aria-labelledby="um-email-title"><h2 id="um-email-title">Change contact email</h2><p>{emailTarget.full_name} · {emailTarget.mobile}</p><p>Current: {emailTarget.email||"Not provided"}</p><label>New contact email<input type="email" value={emailValue} onChange={e=>setEmailValue(e.target.value)} maxLength={254} placeholder="name@example.com"/></label><label>Reason<textarea value={emailReason} onChange={e=>setEmailReason(e.target.value)} maxLength={300} placeholder="Required audit reason (at least 5 characters)"/></label><p className="um-role-warning">This change is recorded in the admin audit log. The user will not be able to change the email afterwards.</p><div className="um-modal-actions"><button className="um-cancel" onClick={()=>setEmailTarget(null)} disabled={savingEmail}>Cancel</button><button onClick={()=>void saveContactEmail()} disabled={savingEmail||!emailValue.trim()||emailReason.trim().length<5}>{savingEmail?"Saving…":"Confirm email change"}</button></div></section></div>}
  {target&&<div className="um-modal-backdrop"><section className="um-modal" role="dialog" aria-modal="true" aria-labelledby="um-dialog-title"><h2 id="um-dialog-title">Update account status</h2><p>{target.full_name} · {target.mobile}</p><div className="um-status-picker"><span className="um-field-label">New status</span><button type="button" className="um-status-trigger" aria-haspopup="listbox" aria-expanded={statusMenuOpen} onClick={()=>setStatusMenuOpen(v=>!v)}><span className={"um-status "+nextStatus}>{nextStatus}</span><span aria-hidden="true">⌄</span></button>{statusMenuOpen&&<div className="um-status-options" role="listbox" aria-label="Choose account status">{(["active","suspended","blocked"] as const).map(status=><button type="button" role="option" aria-selected={nextStatus===status} className={nextStatus===status?"selected":""} key={status} onClick={()=>{setNextStatus(status);setStatusMenuOpen(false);}}><span className={"um-status "+status}>{status}</span><span>{status==="active"?"Account can use normal features":status==="suspended"?"Temporarily restrict account":"Block account access"}</span></button>)}</div>}</div><label>Reason<textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={300} placeholder="Explain why this status is changing (required)"/></label><div className="um-modal-actions"><button className="um-cancel" onClick={()=>setTarget(null)}>Cancel</button><button onClick={()=>void saveStatus()} disabled={reason.trim().length<3}>Save status</button></div></section></div>}
  {roleTarget&&<div className="um-modal-backdrop"><section className="um-modal" role="dialog" aria-modal="true" aria-labelledby="um-role-dialog-title"><h2 id="um-role-dialog-title">{nextRole==="admin"?"Promote to Administrator?":"Remove Administrator Role?"}</h2><p>{roleTarget.full_name} · {roleTarget.mobile}</p><p className="um-role-confirm-copy">{nextRole==="admin"?"This grants access to protected Admin Panel features.":"This removes trusted administrator access from this account."}</p><label>Reason for role change<textarea value={roleReason} onChange={e=>setRoleReason(e.target.value)} maxLength={300} placeholder="Required audit reason (at least 5 characters)"/></label><div className="um-modal-actions"><button className="um-cancel" onClick={()=>setRoleTarget(null)} disabled={savingRole}>Cancel</button><button onClick={()=>void saveRole()} disabled={savingRole||roleReason.trim().length<5}>{savingRole?"Saving…":nextRole==="admin"?"Confirm Promote":"Confirm Remove"}</button></div></section></div>}
 </section>;
}
