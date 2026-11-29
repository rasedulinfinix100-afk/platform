import {getStoredAccessToken} from "@/components/adminApi";
import type {Currency} from "@/lib/financialApi";
const URL="https://vdmvgafybznsdyfartfo.supabase.co";
const KEY="sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";
export type CurrencyRate={id:string;rate_bdt_per_usdt:number;updated_at:string}|null;
export async function currencyRequest<T=unknown>(body:Record<string,unknown>):Promise<T>{
 const token=getStoredAccessToken();if(!token)throw new Error("Please sign in first.");
 const response=await fetch(URL+"/functions/v1/currency-system",{method:"POST",headers:{"Content-Type":"application/json","apikey":KEY,"Authorization":"Bearer "+token},body:JSON.stringify(body),cache:"no-store"});
 const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(typeof data.error==="string"?data.error:"Currency request failed.");return data as T;
}
export function convertBdtAtomicToDisplay(amount:number,currency:Currency,rate:CurrencyRate){
 if(currency==="BDT")return amount/100;
 if(!rate)return null;
 return amount/100/(rate.rate_bdt_per_usdt);
}
export function formatCurrencyAmount(amount:number,currency:Currency,locale="en-BD"){
 return new Intl.NumberFormat(locale,{minimumFractionDigits:currency==="BDT"?2:2,maximumFractionDigits:currency==="BDT"?2:6}).format(amount);
}
