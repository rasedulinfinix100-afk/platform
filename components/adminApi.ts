const SUPABASE_URL = "https://vdmvgafybznsdyfartfo.supabase.co";
const PUBLISHABLE_KEY = "sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";
const SESSION_KEY = "lotto-auth-session";
export type AdminUser = {
  id:string; full_name:string; mobile:string; email:string; account_status:"active"|"suspended"|"blocked";
  created_at:string; last_login_at:string|null; last_login_browser:string|null;
  last_login_device_model:string|null; is_admin:boolean;
};
export function getStoredAccessToken():string|null {
  try { const value=JSON.parse(localStorage.getItem(SESSION_KEY)??"null"); return value?.session?.access_token??null; }
  catch { return null; }
}
export async function adminRequest<T>(body:Record<string,unknown>):Promise<T> {
  const token=getStoredAccessToken();
  if(!token) throw new Error("Please sign in with the administrator account.");
  const response=await fetch(SUPABASE_URL+"/functions/v1/admin-user-management",{
    method:"POST",
    headers:{"Content-Type":"application/json","apikey":PUBLISHABLE_KEY,"Authorization":"Bearer "+token},
    body:JSON.stringify(body),cache:"no-store"
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(typeof result.error==="string"?result.error:"Administrator request failed.");
  return result as T;
}
