import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (error: string, status = 400) => json({ ok: false, error }, status);
const FEE_KEYS = ["lottery","maintenance","network","team","transfer_handling","ticket_management"] as const;
const FEE_LABELS: Record<string,string> = { lottery:"LOTTERY FEE", maintenance:"Maintenance Fee", network:"Network Fee", team:"Team Cost", transfer_handling:"Transfer Handling Cost", ticket_management:"Ticket Management Fee" };
const PERCENT_COLUMNS: Record<string,string> = { lottery:"lottery_fee_percent", maintenance:"maintenance_fee_percent", network:"network_fee_percent", team:"team_cost_percent", transfer_handling:"transfer_handling_percent", ticket_management:"ticket_management_percent" };

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return fail("method_not_allowed",405);
  const url=Deno.env.get("SUPABASE_URL"), key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if(!url||!key) return fail("service_not_configured",500);
  const token=(req.headers.get("Authorization")??"").replace(/^Bearer\s+/i,"").trim();
  if(!token) return fail("unauthorized",401);
  const db=createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:auth,error:authError}=await db.auth.getUser(token);
  if(authError||!auth.user) return fail("unauthorized",401);
  const user=auth.user, isAdmin=user.app_metadata?.role==="admin";
  const readSettings=async()=>{
    const {data,error}=await db.from("service_gov_fee_settings").select("*").eq("singleton",true).single();
    if(error) throw error; return data;
  };
  const getBalance=async()=>{
    const [{data:wallet,error:we},{data:rateRow,error:re}]=await Promise.all([
      db.from("wallet_accounts").select("currency,available_atomic").eq("user_id",user.id),
      db.from("currency_rate_settings").select("active_rate_id").eq("singleton",true).single()
    ]);
    if(we) throw we; if(re) throw re;
    if(!rateRow?.active_rate_id) throw new Error("exchange_rate_unavailable");
    const {data:rate,error:rateError}=await db.from("currency_rate_history").select("rate_bdt_per_usdt").eq("id",rateRow.active_rate_id).single();
    if(rateError||!rate) throw new Error("exchange_rate_unavailable");
    const bdt=Number(wallet?.find(x=>x.currency==="BDT")?.available_atomic??0);
    const usdt=Number(wallet?.find(x=>x.currency==="USDT")?.available_atomic??0);
    const total=bdt+Math.round((usdt/1_000_000)*Number(rate.rate_bdt_per_usdt)*100);
    return {bdt,usdt,rate:Number(rate.rate_bdt_per_usdt),total};
  };
  try {
    const contentType=req.headers.get("content-type")??"";
    let body:Record<string,unknown>={}, file:File|null=null;
    if(contentType.includes("multipart/form-data")){
      const form=await req.formData();
      for(const [k,v] of form.entries()) if(k!=="proof" && typeof v==="string") body[k]=v;
      const f=form.get("proof"); if(f instanceof File) file=f;
    } else body=await req.json();
    const action=String(body.action??"");

    if(action==="status"||action==="gate.check"){
      const [settings,balance]=await Promise.all([readSettings(),getBalance()]);
      const {data:payments,error}=await db.from("service_gov_fee_payments").select("fee_key,status,fee_percent,fee_amount_bdt_atomic").eq("user_id",user.id);
      if(error) throw error;
      const approved=new Set((payments??[]).filter(p=>p.status==="approved").map(p=>p.fee_key));
      const required=!!settings.enabled && balance.total>=Number(settings.threshold_bdt_atomic);
      return json({ok:true,enabled:settings.enabled,required,threshold_bdt_atomic:settings.threshold_bdt_atomic,total_bdt_atomic:balance.total,rate_bdt_per_usdt:balance.rate,complete:!required||approved.size===6,terms_version:settings.terms_version,terms_content:settings.terms_content,settings: {bank_label:settings.bank_label,bank_destination:settings.bank_destination,bkash1_label:settings.bkash1_label,bkash1_destination:settings.bkash1_destination,bkash2_label:settings.bkash2_label,bkash2_destination:settings.bkash2_destination,bkash3_label:settings.bkash3_label,bkash3_destination:settings.bkash3_destination,payment_method_controls:settings.payment_method_controls??{bank:true,bkash1:true,bkash2:true,bkash3:true}},total_fee_bdt_atomic:FEE_KEYS.reduce((sum,k)=>sum+Math.round(balance.total*Number(settings[PERCENT_COLUMNS[k]])/100),0),fees:FEE_KEYS.map(k=>({key:k,label:FEE_LABELS[k],percent:Number(settings[PERCENT_COLUMNS[k]]),amount_bdt_atomic:Math.round(balance.total*Number(settings[PERCENT_COLUMNS[k]])/100),status:payments?.find(p=>p.fee_key===k)?.status??"unpaid"}))});
    }

    if(action==="terms.accept"){
      const settings=await readSettings();
      if(body.terms_version!==settings.terms_version) return fail("terms_version_changed",409);
      const {error}=await db.from("service_gov_fee_acceptances").upsert({user_id:user.id,terms_version:settings.terms_version},{onConflict:"user_id,terms_version"});
      if(error) throw error;
      return json({ok:true,accepted:true});
    }

    if(action==="payment.submit"){
      const feeKey=String(body.fee_key??""), method=String(body.payment_method??"");
      const paymentCurrency=String(body.payment_currency??"BDT");
      if(!["BDT","USDT"].includes(paymentCurrency)) return fail("invalid_payment_currency");
      const transactionReference=String(body.transaction_reference??"").trim();
      if(!FEE_KEYS.includes(feeKey as typeof FEE_KEYS[number])) return fail("invalid_fee_key");
      if(!["bank","bkash1","bkash2","bkash3"].includes(method)) return fail("invalid_payment_method");
      if(transactionReference.length<4||transactionReference.length>120) return fail("transaction_reference_required");
      if(!file) return fail("payment_proof_required");
      if(file.size<1||file.size>5*1024*1024) return fail("proof_file_size_invalid");
      const mime=file.type;
      const ext=mime==="image/jpeg"?"jpg":mime==="image/png"?"png":mime==="image/webp"?"webp":mime==="application/pdf"?"pdf":null;
      if(!ext) return fail("proof_file_type_invalid");
      const settings=await readSettings(), balance=await getBalance();
      const methodControls=settings.payment_method_controls??{bank:true,bkash1:true,bkash2:true,bkash3:true};
      if(methodControls[method]!==true) return fail("payment_method_unavailable",409);
      if(!settings.enabled||balance.total<Number(settings.threshold_bdt_atomic)) return fail("service_gov_fee_not_required",409);
      const {data:accepted,error:acceptError}=await db.from("service_gov_fee_acceptances").select("id").eq("user_id",user.id).eq("terms_version",settings.terms_version).maybeSingle();
      if(acceptError) throw acceptError; if(!accepted) return fail("terms_acceptance_required",403);
      const {data:old,error:oldError}=await db.from("service_gov_fee_payments").select("status").eq("user_id",user.id).eq("fee_key",feeKey).maybeSingle();
      if(oldError) throw oldError; if(old?.status==="approved") return fail("fee_already_approved",409);
      const percent=Number(settings[PERCENT_COLUMNS[feeKey]]), amount=Math.round(balance.total*percent/100);
      if(!Number.isFinite(percent)||percent<0||amount<0) return fail("fee_configuration_invalid",500);
      const path=user.id+"/"+feeKey+"/"+crypto.randomUUID()+"."+ext;
      const {error:uploadError}=await db.storage.from("service-gov-fee-proofs").upload(path,file,{contentType:mime,upsert:false});
      if(uploadError) throw uploadError;
      const {data,error}=await db.from("service_gov_fee_payments").upsert({
        user_id:user.id,fee_key:feeKey,fee_label:FEE_LABELS[feeKey],fee_percent:percent,fee_amount_bdt_atomic:amount,
        balance_bdt_atomic_snapshot:balance.total,usdt_rate_snapshot:balance.rate,payment_method:method,payment_currency:paymentCurrency,payment_amount_atomic:paymentCurrency==="BDT"?amount:Math.round((amount/100/ balance.rate)*1_000_000),transaction_reference:transactionReference,proof_path:path,status:"pending",review_reason:null,reviewed_by:null,reviewed_at:null,updated_at:new Date().toISOString()
      },{onConflict:"user_id,fee_key"}).select("id,fee_key,status,fee_amount_bdt_atomic").single();
      if(error) throw error;
      return json({ok:true,payment:data},201);
    }

    if(action==="admin.settings.get"){
      if(!isAdmin) return fail("forbidden",403);
      return json({ok:true,settings:await readSettings()});
    }
    if(action==="admin.settings.update"){
      if(!isAdmin) return fail("forbidden",403);
      const current=await readSettings();
      const numeric=["threshold_bdt_atomic",...Object.values(PERCENT_COLUMNS)];
      for(const field of numeric){const v=Number(body[field]);if(!Number.isFinite(v)||v<0||(field!=="threshold_bdt_atomic"&&v>100))return fail("invalid_"+field);}
      const update:Record<string,unknown>={enabled:body.enabled===true,updated_by:user.id,updated_at:new Date().toISOString()};
      for(const field of numeric) update[field]=Number(body[field]);
      const controls=body.payment_method_controls;
      if(!controls||typeof controls!=="object"||Array.isArray(controls)||["bank","bkash1","bkash2","bkash3"].some(k=>typeof controls[k]!=="boolean")) return fail("invalid_payment_method_controls");
      update.payment_method_controls={bank:controls.bank,bkash1:controls.bkash1,bkash2:controls.bkash2,bkash3:controls.bkash3};
      for(const field of ["terms_version","terms_content","bank_label","bank_destination","bkash1_label","bkash1_destination","bkash2_label","bkash2_destination","bkash3_label","bkash3_destination"]){
        if(typeof body[field]!=="string"||String(body[field]).length>(field==="terms_content"?12000:500)) return fail("invalid_"+field);
        update[field]=String(body[field]).trim();
      }
      const {data,error}=await db.from("service_gov_fee_settings").update(update).eq("singleton",true).select("*").single();
      if(error) throw error;
      await db.from("admin_audit_log").insert({actor_user_id:user.id,action:"service_gov_fee.settings.update",entity_type:"service_gov_fee_settings",entity_id:"singleton",details:{enabled:update.enabled,threshold_bdt_atomic:update.threshold_bdt_atomic}});
      return json({ok:true,settings:data});
    }
    if(action==="admin.payments.list"){
      if(!isAdmin) return fail("forbidden",403);
      const status=typeof body.status==="string"?body.status:null;
      let q=db.from("service_gov_fee_payments").select("*").order("created_at",{ascending:false}).limit(200);
      if(status&&status!=="all") q=q.eq("status",status);
      const {data,error}=await q; if(error) throw error;
      const rows=await Promise.all((data??[]).map(async p=>{
        const {data:signed}=await db.storage.from("service-gov-fee-proofs").createSignedUrl(p.proof_path,300);
        return {...p,proof_url:signed?.signedUrl??null};
      }));
      return json({ok:true,records:rows});
    }
    if(action==="admin.payment.review"){
      if(!isAdmin) return fail("forbidden",403);
      const id=String(body.payment_id??""), decision=String(body.decision??"");
      if(!id||!["approved","rejected"].includes(decision)) return fail("invalid_review");
      const {data:record,error:recordError}=await db.from("service_gov_fee_payments").select("id,user_id,fee_key,status").eq("id",id).single();
      if(recordError) throw recordError;
      if(record.status==="approved") return fail("already_approved",409);
      if(record.status!=="pending") return fail("payment_not_pending",409);
      const {data,error}=await db.from("service_gov_fee_payments").update({status:decision,review_reason:typeof body.reason==="string"?body.reason.slice(0,1000):null,reviewed_by:user.id,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",id).eq("status","pending").select("*").single();
      if(error) throw error;
      await db.from("admin_audit_log").insert({actor_user_id:user.id,action:"service_gov_fee.payment."+decision,entity_type:"service_gov_fee_payment",entity_id:id,details:{user_id:record.user_id,fee_key:record.fee_key}});
      return json({ok:true,payment:data});
    }
    return fail("unknown_action",404);
  } catch(error){
    const message=error instanceof Error?error.message:"request_failed";
    console.error("service-gov-fee",message);
    return fail(message,500);
  }
});
