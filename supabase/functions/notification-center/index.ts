import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ORIGINS = new Set(["https://rasedulinfinix100-afk.github.io","http://localhost:3000","http://127.0.0.1:3000"]);
const headers=(origin:string|null)=>({"Access-Control-Allow-Origin":origin&&ORIGINS.has(origin)?origin:"https://rasedulinfinix100-afk.github.io","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
const reply=(body:unknown,status=200,origin:string|null=null)=>new Response(JSON.stringify(body),{status,headers:headers(origin)});
const clean=(v:unknown,max:number)=>typeof v==="string"?v.trim().slice(0,max):"";
const db=createClient(URL,SERVICE,{auth:{autoRefreshToken:false,persistSession:false}});

Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("Origin");
 if(req.method==="OPTIONS")return new Response("ok",{headers:headers(origin)});
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405,origin);
 const token=(req.headers.get("Authorization")??"").match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token)return reply({error:"unauthorized"},401,origin);
 const {data:auth,error:authError}=await db.auth.getUser(token);
 if(authError||!auth.user)return reply({error:"unauthorized"},401,origin);
 const user=auth.user;
 const isAdmin=user.app_metadata?.role==="admin";
 let body:Record<string,unknown>;
 try{body=await req.json();if(!body||typeof body!=="object"||Array.isArray(body))return reply({error:"invalid_request"},400,origin);}catch{return reply({error:"invalid_json"},400,origin);}
 const action=clean(body.action,60);
 try{
  if(action==="user.list"){
   const now=new Date().toISOString();
   const {error:publishError}=await db.from("notifications").update({status:"published",updated_at:now}).eq("status","scheduled").lte("publish_at",now);
   if(publishError)throw publishError;
   const {data:rows,error}=await db.from("notifications")
    .select("id,category,title,message,publish_at,created_at,metadata")
    .eq("status","published").lte("publish_at",now)
    .or("expires_at.is.null,expires_at.gt."+now)
    .or("audience.eq.all,target_user_id.eq."+user.id)
    .order("publish_at",{ascending:false}).limit(50);
   if(error)throw error;
   const ids=(rows??[]).map(x=>x.id);
   const {data:reads,error:readError}=ids.length
    ?await db.from("notification_reads").select("notification_id,read_at").eq("user_id",user.id).in("notification_id",ids)
    :{data:[],error:null};
   if(readError)throw readError;
   const readMap=new Map((reads??[]).map(x=>[x.notification_id,x.read_at]));
   const notifications=(rows??[]).map(x=>({...x,read_at:readMap.get(x.id)??null,unread:!readMap.has(x.id)}));
   return reply({notifications,unread_count:notifications.filter(x=>x.unread).length},200,origin);
  }
  if(action==="user.read"){
   const id=clean(body.notification_id,36);
   if(!/^[0-9a-f-]{36}$/i.test(id))return reply({error:"invalid_notification_id"},400,origin);
   const {data:row,error:findError}=await db.from("notifications").select("id,audience,target_user_id,status,publish_at,expires_at").eq("id",id).maybeSingle();
   if(findError)throw findError;
   const now=Date.now();
   if(!row||row.status!=="published"||Date.parse(row.publish_at)>now||(row.expires_at&&Date.parse(row.expires_at)<=now)||(row.audience!=="all"&&row.target_user_id!==user.id))return reply({error:"notification_not_found"},404,origin);
   const {error}=await db.from("notification_reads").upsert({notification_id:id,user_id:user.id},{onConflict:"notification_id,user_id",ignoreDuplicates:true});
   if(error)throw error;
   return reply({ok:true},200,origin);
  }
  if(!isAdmin)return reply({error:"admin_required"},403,origin);
  if(action==="admin.list"){
   const now=new Date().toISOString();
   const {error:publishError}=await db.from("notifications").update({status:"published",updated_at:now}).eq("status","scheduled").lte("publish_at",now);
   if(publishError)throw publishError;
   const {data,error}=await db.from("notifications").select("id,source,event_key,category,title,message,audience,target_user_id,status,publish_at,expires_at,created_at,updated_at")
    .order("created_at",{ascending:false}).limit(200);
   if(error)throw error;
   return reply({notifications:data??[]},200,origin);
  }
  if(action==="admin.create"){
   const title=clean(body.title,160),message=clean(body.message,2000),category=clean(body.category,30);
   const audience=body.audience==="all"?"all":"user";
   const target=audience==="user"?clean(body.target_user_id,36):"";
   const publishAt=body.publish_at==null||body.publish_at===""?new Date().toISOString():clean(body.publish_at,50);
   const expiresAt=body.expires_at?clean(body.expires_at,50):null;
   if(title.length<1||message.length<1||!["announcement","system"].includes(category))return reply({error:"invalid_notification_content"},400,origin);
   if(audience==="user"&&!/^[0-9a-f-]{36}$/i.test(target))return reply({error:"valid_target_user_required"},400,origin);
   const publishTime=Date.parse(publishAt),expiryTime=expiresAt?Date.parse(expiresAt):null;
   if(!Number.isFinite(publishTime)||(expiryTime!==null&&(!Number.isFinite(expiryTime)||expiryTime<=publishTime)))return reply({error:"invalid_notification_schedule"},400,origin);
   const status=body.status==="draft"?"draft":body.status==="hidden"?"hidden":publishTime>Date.now()?"scheduled":"published";
   const {data,error}=await db.from("notifications").insert({source:"manual",category,title,message,audience,target_user_id:audience==="all"?null:target,status,publish_at:new Date(publishTime).toISOString(),expires_at:expiryTime===null?null:new Date(expiryTime).toISOString(),created_by:user.id})
    .select("id,source,category,title,message,audience,target_user_id,status,publish_at,expires_at,created_at").single();
   if(error)throw error;
   return reply({notification:data},201,origin);
  }
  if(action==="admin.update"){
   const id=clean(body.id,36);
   if(!/^[0-9a-f-]{36}$/i.test(id))return reply({error:"invalid_notification_id"},400,origin);
   const {data:existing,error:existingError}=await db.from("notifications").select("id,source").eq("id",id).maybeSingle();
   if(existingError)throw existingError;
   if(!existing||existing.source!=="manual")return reply({error:"manual_notification_not_found"},404,origin);
   const patch:Record<string,unknown>={updated_at:new Date().toISOString()};
   if(body.title!==undefined){const v=clean(body.title,160);if(!v) return reply({error:"title_required"},400,origin);patch.title=v;}
   if(body.message!==undefined){const v=clean(body.message,2000);if(!v)return reply({error:"message_required"},400,origin);patch.message=v;}
   if(body.status!==undefined){if(!["draft","scheduled","published","hidden"].includes(String(body.status)))return reply({error:"invalid_status"},400,origin);patch.status=body.status;}
   if(body.audience!==undefined){if(body.audience!=="all"&&body.audience!=="user")return reply({error:"invalid_audience"},400,origin);patch.audience=body.audience;if(body.audience==="all")patch.target_user_id=null;else{const target=clean(body.target_user_id,36);if(!/^[0-9a-f-]{36}$/i.test(target))return reply({error:"valid_target_user_required"},400,origin);patch.target_user_id=target;}}
   if(body.publish_at!==undefined){const v=Date.parse(String(body.publish_at));if(!Number.isFinite(v))return reply({error:"invalid_publish_at"},400,origin);patch.publish_at=new Date(v).toISOString();}
   if(body.expires_at!==undefined){if(body.expires_at===null||body.expires_at==="")patch.expires_at=null;else{const v=Date.parse(String(body.expires_at));if(!Number.isFinite(v))return reply({error:"invalid_expires_at"},400,origin);patch.expires_at=new Date(v).toISOString();}}
   const {data,error}=await db.from("notifications").update(patch).eq("id",id).select("id,source,category,title,message,audience,target_user_id,status,publish_at,expires_at,created_at,updated_at").single();
   if(error)throw error;
   return reply({notification:data},200,origin);
  }
  if(action==="admin.delete"){
   const id=clean(body.id,36);
   if(!/^[0-9a-f-]{36}$/i.test(id))return reply({error:"invalid_notification_id"},400,origin);
   const {error}=await db.from("notifications").delete().eq("id",id).eq("source","manual");
   if(error)throw error;
   return reply({ok:true},200,origin);
  }
  return reply({error:"unknown_action"},400,origin);
 }catch(error){
  const message=error instanceof Error?error.message:"request_failed";
  console.error("notification-center",action,message);
  return reply({error:"notification_request_failed"},500,origin);
 }
});
