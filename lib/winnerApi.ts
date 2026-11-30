import {getStoredAccessToken} from "@/components/adminApi";
const URL="https://vdmvgafybznsdyfartfo.supabase.co";
const KEY="sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";
export async function winnerRequest<T=unknown>(body:Record<string,unknown>):Promise<T>{
 const token=getStoredAccessToken();if(!token)throw new Error("Please sign in first.");
 const response=await fetch(URL+"/functions/v1/winner-management",{method:"POST",headers:{"Content-Type":"application/json","apikey":KEY,"Authorization":"Bearer "+token},body:JSON.stringify(body),cache:"no-store"});
 const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(typeof data.error==="string"?data.error:"Winner request failed.");return data as T;
}