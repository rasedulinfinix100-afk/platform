import { getStoredAccessToken } from "@/components/adminApi";

const SUPABASE_URL = "https://vdmvgafybznsdyfartfo.supabase.co";
const PUBLISHABLE_KEY = "sb_publishable_4egi-T8Chh51lQA14lCe7A_fbT9NUF8";

export type Currency = "BDT" | "USDT";
export type PaymentMethod = {
  id:string; currency:Currency; method_name:string; channel:string|null; network:string|null;
  receiving_destination:string; logo_url?:string|null; qr_image_url?:string|null; fee_atomic:number; min_amount_atomic:number; withdrawal_min_amount_atomic?:number; withdrawal_max_amount_atomic?:number; withdrawal_fee_atomic?:number; withdrawal_enabled?:boolean; max_amount_atomic:number; enabled:boolean; deposit_control_mode?:string; deposit_disabled_until?:string|null; withdrawal_control_mode?:string; withdrawal_disabled_until?:string|null; deposit_supported?:boolean; withdrawal_supported?:boolean;
};
export type WithdrawalMethod = {
  id:string; currency:Currency; method_name:string; channel:string|null; network:string|null;
  logo_url:string|null; withdrawal_fee_atomic:number; withdrawal_min_amount_atomic:number;
  withdrawal_max_amount_atomic:number; withdrawal_enabled:boolean; withdrawal_control_mode?:string; withdrawal_disabled_until?:string|null; withdrawal_supported?:boolean;
};
export type BankWithdrawalDetails = {
  bank_name:string; account_holder_name:string; account_number:string;
  branch_name:string; routing_number:string; account_type:string; district?:string|null;
};
export type FinancialRecord = {
  id:string; reference_no:string; user_id:string; currency:Currency; amount_atomic:number;
  fee_atomic?:number; payment_method:string; payment_channel:string|null; network:string|null;
  sender_number?:string|null; sender_wallet_address?:string|null; transaction_reference?:string;
  destination_account?:string; bank_details?:BankWithdrawalDetails|null;
  status:string; review_reason?:string|null; held_from_status?:string|null; reviewed_at?:string|null; paid_at?:string|null; created_at:string;
};
export async function accountSecurityRequest<T=unknown>(body:Record<string,unknown>):Promise<T>{
  const token=getStoredAccessToken();
  if(!token) throw new Error("Please sign in first.");
  const response=await fetch(SUPABASE_URL+"/functions/v1/account-security",{
    method:"POST",headers:{"Content-Type":"application/json","apikey":PUBLISHABLE_KEY,"Authorization":"Bearer "+token},
    body:JSON.stringify(body),cache:"no-store"
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(typeof result.error==="string"?result.error:"Account security request failed.");
  return result as T;
}
export async function financialRequest<T=unknown>(body:Record<string,unknown>):Promise<T>{
  const token=getStoredAccessToken();
  if(!token) throw new Error("Please sign in first.");
  const response=await fetch(SUPABASE_URL+"/functions/v1/financial",{
    method:"POST",
    headers:{"Content-Type":"application/json","apikey":PUBLISHABLE_KEY,"Authorization":"Bearer "+token},
    body:JSON.stringify(body),cache:"no-store"
  });
  const result=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(typeof result.error==="string"?result.error:"Financial request failed.");
  return result as T;
}

export async function serviceGovFeeRequest<T=unknown>(body:Record<string,unknown>|FormData):Promise<T>{
  const token=getStoredAccessToken();
  if(!token) throw new Error("Please sign in first.");
  const isForm=typeof FormData!=="undefined"&&body instanceof FormData;
  const headers:Record<string,string>={"apikey":PUBLISHABLE_KEY,"Authorization":"Bearer "+token};
  if(!isForm) headers["Content-Type"]="application/json";
  const response=await fetch(SUPABASE_URL+"/functions/v1/service-gov-fee",{method:"POST",headers,body:isForm?body:JSON.stringify(body),cache:"no-store"});
  const result=await response.json().catch(()=>({}));
  if(!response.ok) throw new Error(typeof result.error==="string"?result.error:"Service Gov Fee request failed.");
  return result as T;
}

export function toAtomic(value:string,currency:Currency):number{
  if(!/^\d+(\.\d{1,6})?$/.test(value)) throw new Error("Enter a valid amount.");
  const [whole,fraction=""]=value.split(".");
  const scale=currency==="BDT"?2:6;
  if(fraction.length>scale) throw new Error(currency==="BDT"?"BDT supports up to 2 decimal places.":"USDT supports up to 6 decimal places.");
  const amount=Number(whole)*10**scale+Number((fraction+"0".repeat(scale)).slice(0,scale));
  if(!Number.isSafeInteger(amount)||amount<=0) throw new Error("Amount is outside the supported range.");
  return amount;
}
export function fromAtomic(value:number,currency:Currency):string{
  return (value/(currency==="BDT"?100:1_000_000)).toLocaleString("en-US",{minimumFractionDigits:currency==="BDT"?2:2,maximumFractionDigits:currency==="BDT"?2:6});
}
