import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const fail=(error:string,status=400)=>json({ok:false,error},status);
const FEE_KEYS=["lottery","maintenance","network","team","transfer_handling","ticket_management"] as const;
const FEE_LABELS:Record<string,string>={lottery:"LOTTERY FEE",maintenance:"Maintenance Fee",network:"Network Fee",team:"Team Cost",transfer_handling:"Transfer Handling Cost",ticket_management:"Ticket Management Fee"};
const PERCENT_COLUMNS:Record<string,string>={lottery:"lottery_fee_percent",maintenance:"maintenance_fee_percent",network:"network_fee_percent",team:"team_cost_percent",transfer_handling:"transfer_handling_percent",ticket_management:"ticket_management_percent"};
const METHODS=["bank","bkash1","bkash2","bkash3"];
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return fail("method_not_allowed",405);
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return fail("service_not_configured",500);
 const token=(req.headers.get("Authorization")??"").replace(/^Bearer\s+/i,"").trim();
 if(!token)return fail("unauthorized",401);
 const db=createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});
 const {data:auth,error:authError}=await db.auth.getUser(token);
 if(authError||!auth.user)return fail("unauthorized",401);
 const user=auth.user,isAdmin=user.app_metadata?.role==="admin";
 const readSettings=async()=>{const {data,error}=await db.from("service_gov_fee_settings").select("*").eq("singleton",true).single();if(error)throw error;return data;};
 const getBalance=async()=>{const {data,error}=await db.from("wallet_accounts").select("currency,available_atomic").eq("user_id",user.id).eq("currency","BDT");if(error)throw error;const bdt=Number(data?.[0]?.available_atomic??0);return {bdt,usdt:0,rate:1,total:bdt};};
 const makeFees=(settings:Record<string,unknown>,balance:number)=>FEE_KEYS.map(k=>({key:k,label:FEE_LABELS[k],percent:Number(settings[PERCENT_COLUMNS[k]]),amount_bdt_atomic:Math.round(balance*Number(settings[PERCENT_COLUMNS[k]])/100)}));
 try{
  const contentType=req.headers.get("content-type")??"";
  let body:Record<string,unknown>={},file:File|null=null;
  if(contentType.includes("multipart/form-data")){const form=await req.formData();for(const [k,v] of form.entries())if(k!=="proof"&&typeof v==="string")body[k]=v;const f=form.get("proof");if(f instanceof File)file=f;}
  else body=await req.json();
  const action=String(body.action??"");
  if(action==="status"||action==="gate.check"){
   const [settings,balance]=await Promise.all([readSettings(),getBalance()]);
   const [{data:payments,error},{data:batches,error:batchError}]=await Promise.all([
    db.from("service_gov_fee_payments").select("fee_key,status,fee_percent,fee_amount_bdt_atomic").eq("user_id",user.id),
    db.from("service_gov_fee_payment_batches").select("id,status,total_bdt_atomic,transaction_reference,created_at,review_reason").eq("user_id",user.id).order("created_at",{ascending:false}).limit(1)
   ]);
   if(error)throw error;if(batchError)throw batchError;
   const approved=new Set((payments??[]).filter(p=>p.status==="approved").map(p=>p.fee_key));
   const latest=batches?.[0]??null;
   const legacyComplete=approved.size===6;
   const required=!!settings.enabled&&balance.total>=Number(settings.threshold_bdt_atomic);
   const fees=makeFees(settings,balance.total);
   const status=latest?.status??(legacyComplete?"approved":"unpaid");
   return json({ok:true,enabled:settings.enabled,required,threshold_bdt_atomic:settings.threshold_bdt_atomic,total_bdt_atomic:balance.total,rate_bdt_per_usdt:balance.rate,complete:!required||status==="approved"||legacyComplete,terms_version:settings.terms_version,terms_content:settings.terms_content,settings:{bank_label:settings.bank_label,bank_destination:settings.bank_destination,bkash1_label:settings.bkash1_label,bkash1_destination:settings.bkash1_destination,bkash2_label:settings.bkash2_label,bkash2_destination:settings.bkash2_destination,bkash3_label:settings.bkash3_label,bkash3_destination:settings.bkash3_destination,payment_method_controls:settings.payment_method_controls??{bank:true,bkash1:true,bkash2:true,bkash3:true}},total_fee_bdt_atomic:fees.reduce((s,f)=>s+f.amount_bdt_atomic,0),fees:fees.map(f=>({...f,status:status==="approved"?"approved":status==="pending"?"pending":status==="rejected"?"rejected":payments?.find(p=>p.fee_key===f.key)?.status??"unpaid"})),batch:latest});
  }
  if(action==="terms.accept"){
   const settings=await readSettings();if(body.terms_version!==settings.terms_version)return fail("terms_version_changed",409);
   const {error}=await db.from("service_gov_fee_acceptances").upsert({user_id:user.id,terms_version:settings.terms_version},{onConflict:"user_id,terms_version"});if(error)throw error;return json({ok:true,accepted:true});
  }
  if(action==="payment.submit"){
   const method=String(body.payment_method??""),transactionReference=String(body.transaction_reference??"").trim(),paymentCurrency=String(body.payment_currency??"BDT");
   if(!METHODS.includes(method))return fail("invalid_payment_method");
   if(paymentCurrency!=="BDT")return fail("currency_not_supported");
   if(transactionReference.length<4||transactionReference.length>120)return fail("transaction_reference_required");
   if(!file)return fail("payment_proof_required");
   if(file.size<1||file.size>5*1024*1024)return fail("proof_file_size_invalid");
   const mime=file.type,ext=mime==="image/jpeg"?"jpg":mime==="image/png"?"png":mime==="image/webp"?"webp":mime==="application/pdf"?"pdf":null;
   if(!ext)return fail("proof_file_type_invalid");
   const [settings,balance]=await Promise.all([readSettings(),getBalance()]);
   const controls=settings.payment_method_controls??{bank:true,bkash1:true,bkash2:true,bkash3:true};
   if(controls[method]!==true)return fail("payment_method_unavailable",409);
   if(!settings.enabled||balance.total<Number(settings.threshold_bdt_atomic))return fail("service_gov_fee_not_required",409);
   const {data:accepted,error:acceptError}=await db.from("service_gov_fee_acceptances").select("id").eq("user_id",user.id).eq("terms_version",settings.terms_version).maybeSingle();
   if(acceptError)throw acceptError;if(!accepted)return fail("terms_acceptance_required",403);
   const {data:existing,error:existingError}=await db.from("service_gov_fee_payment_batches").select("id,status").eq("user_id",user.id).in("status",["pending","approved"]).limit(1);
   if(existingError)throw existingError;if(existing?.length)return fail(existing[0].status==="approved"?"fee_already_approved":"combined_payment_already_pending",409);
   const {data:legacy,error:legacyError}=await db.from("service_gov_fee_payments").select("fee_key,status").eq("user_id",user.id).eq("status","pending").limit(1);
   if(legacyError)throw legacyError;if(legacy?.length)return fail("legacy_fee_payment_pending_contact_admin",409);
   const fees=makeFees(settings,balance.total);
   if(fees.some(f=>!Number.isFinite(f.percent)||f.percent<0||f.percent>100||!Number.isSafeInteger(f.amount_bdt_atomic)))return fail("fee_configuration_invalid",500);
   const total=fees.reduce((s,f)=>s+f.amount_bdt_atomic,0);
   const id=crypto.randomUUID(),path=user.id+"/combined/"+id+"."+ext;
   const {error:uploadError}=await db.storage.from("service-gov-fee-proofs").upload(path,file,{contentType:mime,upsert:false});
   if(uploadError)throw uploadError;
   const {data:batch,error}=await db.from("service_gov_fee_payment_batches").insert({id,user_id:user.id,fee_items:fees.map(f=>({fee_key:f.key,fee_label:f.label,fee_percent:f.percent,amount_bdt_atomic:f.amount_bdt_atomic})),total_bdt_atomic:total,balance_bdt_atomic_snapshot:balance.total,payment_method:method,payment_currency:"BDT",payment_amount_atomic:total,transaction_reference:transactionReference,proof_path:path,status:"pending"}).select("id,status,total_bdt_atomic,created_at").single();
   if(error){await db.storage.from("service-gov-fee-proofs").remove([path]);throw error;}
   return json({ok:true,batch},201);
  }
  if(action==="admin.settings.get"){if(!isAdmin)return fail("forbidden",403);return json({ok:true,settings:await readSettings()});}
  if(action==="admin.settings.update"){
   if(!isAdmin)return fail("forbidden",403);
   const numeric=["threshold_bdt_atomic",...Object.values(PERCENT_COLUMNS)];
   for(const field of numeric){const v=Number(body[field]);if(!Number.isFinite(v)||v<0||(field!=="threshold_bdt_atomic"&&v>100))return fail("invalid_"+field);}
   const update:Record<string,unknown>={enabled:body.enabled===true,updated_by:user.id,updated_at:new Date().toISOString()};
   for(const field of numeric)update[field]=Number(body[field]);
   const controls=body.payment_method_controls;if(!controls||typeof controls!=="object"||Array.isArray(controls)||METHODS.some(k=>typeof controls[k]!=="boolean"))return fail("invalid_payment_method_controls");
   update.payment_method_controls={bank:controls.bank,bkash1:controls.bkash1,bkash2:controls.bkash2,bkash3:controls.bkash3};
   for(const field of ["terms_version","terms_content","bank_label","bank_destination","bkash1_label","bkash1_destination","bkash2_label","bkash2_destination","bkash3_label","bkash3_destination"]){if(typeof body[field]!=="string"||String(body[field]).length>(field==="terms_content"?12000:500))return fail("invalid_"+field);update[field]=String(body[field]).trim();}
   const {data,error}=await db.from("service_gov_fee_settings").update(update).eq("singleton",true).select("*").single();if(error)throw error;
   await db.from("admin_audit_log").insert({actor_user_id:user.id,action:"service_gov_fee.settings.update",entity_type:"service_gov_fee_settings",entity_id:"singleton",details:{enabled:update.enabled,threshold_bdt_atomic:update.threshold_bdt_atomic}});
   return json({ok:true,settings:data});
  }
  if(action==="admin.payments.list"){
   if(!isAdmin)return fail("forbidden",403);
   const status=typeof body.status==="string"?body.status:null;
   let q=db.from("service_gov_fee_payment_batches").select("*").order("created_at",{ascending:false}).limit(200);
   if(status&&status!=="all")q=q.eq("status",status);
   const {data,error}=await q;if(error)throw error;
   const rows=await Promise.all((data??[]).map(async p=>{const {data:signed}=await db.storage.from("service-gov-fee-proofs").createSignedUrl(p.proof_path,300);return {...p,proof_url:signed?.signedUrl??null};}));
   return json({ok:true,records:rows});
  }
  if(action==="admin.payment.review"){
   if(!isAdmin)return fail("forbidden",403);
   const id=String(body.payment_id??""),decision=String(body.decision??"");
   if(!id||!["approved","rejected"].includes(decision))return fail("invalid_review");
   const {data,error}=await db.rpc("service_gov_fee_review_batch",{p_batch_id:id,p_decision:decision,p_admin_id:user.id,p_reason:typeof body.reason==="string"?body.reason:null});
   if(error)return fail(error.message==="batch_not_pending"?"payment_not_pending":error.message,409);
   await db.from("admin_audit_log").insert({actor_user_id:user.id,action:"service_gov_fee.batch."+decision,entity_type:"service_gov_fee_payment_batch",entity_id:id,details:{status:decision}});
   return json({ok:true,result:data});
  }
  if(action==="admin.legacy.payment.review"){
   if(!isAdmin)return fail("forbidden",403);
   const id=String(body.payment_id??""),decision=String(body.decision??"");
   if(!id||!["approved","rejected"].includes(decision))return fail("invalid_review");
   const {data:record,error:recordError}=await db.from("service_gov_fee_payments").select("id,user_id,fee_key,status").eq("id",id).single();
   if(recordError)throw recordError;if(record.status!=="pending")return fail("payment_not_pending",409);
   const {data,error}=await db.from("service_gov_fee_payments").update({status:decision,review_reason:typeof body.reason==="string"?body.reason.slice(0,1000):null,reviewed_by:user.id,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",id).eq("status","pending").select("*").single();
   if(error)throw error;return json({ok:true,payment:data});
  }
  return fail("unknown_action",404);
 }catch(error){const message=error instanceof Error?error.message:"request_failed";console.error("service-gov-fee",message);return fail(message,500);}
});
