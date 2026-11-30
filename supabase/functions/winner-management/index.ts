import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ORIGINS = new Set(["https://rasedulinfinix100-afk.github.io","http://localhost:3000","http://127.0.0.1:3000"]);
const db = createClient(URL,SERVICE,{auth:{autoRefreshToken:false,persistSession:false}});
const headers=(origin:string|null)=>({"Access-Control-Allow-Origin":origin&&ORIGINS.has(origin)?origin:"https://rasedulinfinix100-afk.github.io","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
const reply=(body:unknown,status=200,origin:string|null=null)=>new Response(JSON.stringify(body),{status,headers:headers(origin)});
const clean=(v:unknown,max:number)=>typeof v==="string"?v.trim().replace(/\s+/g," ").slice(0,max):"";
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("Origin");
 if(req.method==="OPTIONS")return new Response("ok",{headers:headers(origin)});
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405,origin);
 const token=(req.headers.get("Authorization")??"").match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token)return reply({error:"unauthorized"},401,origin);
 const {data:auth,error:authError}=await db.auth.getUser(token);
 if(authError||!auth.user)return reply({error:"unauthorized"},401,origin);
 const user=auth.user;
 if(user.app_metadata?.role!=="admin")return reply({error:"admin_required"},403,origin);
 let body:Record<string,unknown>;
 try{body=await req.json();if(!body||typeof body!=="object"||Array.isArray(body))return reply({error:"invalid_request"},400,origin);}catch{return reply({error:"invalid_json"},400,origin);}
 const action=clean(body.action,50);
 try{
  if(action==="winners.list"){
   const {data:winners,error}=await db.from("ticket_winners").select("id,draw_id,profile_id,winner_type,purchase_id,ticket_price_bdt_atomic,winner_at,result_at,notes,created_at,ticket_issue_id,winner_rank,prize_amount_bdt_atomic").order("winner_at",{ascending:false}).limit(200);
   if(error)throw error;
   const profileIds=[...new Set((winners??[]).map(x=>x.profile_id))];
   const drawIds=[...new Set((winners??[]).map(x=>x.draw_id).filter(Boolean))] as string[];
   const ticketIds=[...new Set((winners??[]).map(x=>x.ticket_issue_id).filter(Boolean))] as string[];
   const [{data:profiles,error:pe},{data:draws,error:de},{data:tickets,error:te}]=await Promise.all([
    profileIds.length?db.from("profiles").select("id,full_name,mobile,email,customer_id,profile_source,created_at").in("id",profileIds):Promise.resolve({data:[],error:null}),
    drawIds.length?db.from("ticket_draws").select("id,draw_name,draw_at,status").in("id",drawIds):Promise.resolve({data:[],error:null}),
    ticketIds.length?db.from("ticket_issues").select("id,ticket_code,ticket_numbers,ticket_source").in("id",ticketIds):Promise.resolve({data:[],error:null})
   ]);
   if(pe)throw pe;if(de)throw de;if(te)throw te;
   const pm=new Map((profiles??[]).map(x=>[x.id,x]));const dm=new Map((draws??[]).map(x=>[x.id,x]));const tm=new Map((tickets??[]).map(x=>[x.id,x]));
   return reply({winners:(winners??[]).map(x=>({...x,profile:pm.get(x.profile_id)??null,draw:x.draw_id?dm.get(x.draw_id)??null:null,ticket:x.ticket_issue_id?tm.get(x.ticket_issue_id)??null:null}))},200,origin);
  }
  if(action==="draws.list"){
   const {data,error}=await db.from("ticket_draws").select("id,draw_name,draw_at,status,ticket_draw_prizes(ticket_price_bdt_atomic,prize_pool_bdt_atomic,first_prize_bdt_atomic,second_prize_bdt_atomic,third_prize_bdt_atomic)").order("draw_at",{ascending:false}).limit(100);
   if(error)throw error;return reply({draws:data??[]},200,origin);
  }
  if(action==="profile.manual.create"){
   const name=clean(body.full_name,120);const mobile=clean(body.mobile,20);const email=clean(body.email,254).toLowerCase();
   if(name.length<2)return reply({error:"Provide a valid full name."},400,origin);
   if(mobile&&!/^\\+8801[3-9][0-9]{8}$/.test(mobile))return reply({error:"Use Bangladesh mobile format +8801XXXXXXXXX."},400,origin);
   if(email&&!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email))return reply({error:"Invalid email."},400,origin);
   const createdAt=typeof body.profile_created_at==="string"?new Date(body.profile_created_at):new Date(Number.NaN);
   if(!Number.isFinite(createdAt.getTime()))return reply({error:"Profile Created Date & Time is required."},400,origin);
   const {data,error}=await db.rpc("winner_admin_create_manual_profile",{p_actor_user_id:user.id,p_full_name:name,p_mobile:mobile||null,p_email:email||null,p_profile_created_at:createdAt.toISOString()});
   if(error)throw error;return reply({profile:data},201,origin);
  }
  if(action==="winner.manual.create"){
   const name=clean(body.full_name,120);const mobile=clean(body.mobile,20);const email=clean(body.email,254).toLowerCase();
   const price=Number(body.ticket_price_bdt);
   const ticketNumbers=Array.isArray(body.ticket_numbers)?body.ticket_numbers.map(Number):[];const winnerRank=clean(body.winner_rank,10);
   if(name.length<2||(!mobile&&!email)||!Number.isFinite(price)||price<=0||price>1000000000)return reply({error:"Provide a name, at least one contact detail (mobile or email), and valid ticket price."},400,origin);
   if(ticketNumbers.length!==11||ticketNumbers.some(n=>!Number.isInteger(n)||n<1||n>72)||new Set(ticketNumbers).size!==11||!["first","second","third"].includes(winnerRank))return reply({error:"Enter exactly 11 unique ticket numbers between 1 and 72, and select a valid rank."},400,origin);
   if(mobile&&!/^\+8801[3-9][0-9]{8}$/.test(mobile))return reply({error:"Use Bangladesh mobile format +8801XXXXXXXXX."},400,origin);
   if(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return reply({error:"Invalid email."},400,origin);
   const toDate=(value:unknown)=>typeof value==="string"?new Date(value):new Date(Number.NaN);
   const profileCreatedAt=toDate(body.profile_created_at);const winnerAt=toDate(body.winner_at);const resultAt=toDate(body.result_at);
   if(!Number.isFinite(profileCreatedAt.getTime())||!Number.isFinite(winnerAt.getTime())||!Number.isFinite(resultAt.getTime()))return reply({error:"Profile Created, Winner, and Draw/Result dates are all required and must be valid."},400,origin);
   const drawId=clean(body.draw_id,36);
   if(!/^[0-9a-f-]{36}$/i.test(drawId))return reply({error:"A configured Draw is required for every new Manual Winner."},400,origin);
   const {data,error}=await db.rpc("winner_admin_create_manual_v5",{p_actor_user_id:user.id,p_full_name:name,p_mobile:mobile||null,p_email:email||null,p_ticket_price_bdt_atomic:Math.round(price*100),p_profile_created_at:profileCreatedAt.toISOString(),p_winner_at:winnerAt.toISOString(),p_result_at:resultAt.toISOString(),p_draw_id:drawId,p_ticket_numbers:ticketNumbers,p_winner_rank:winnerRank,p_notes:clean(body.notes,1000)||null});
   if(error)throw error;return reply({winner:data},201,origin);
  }
  if(action==="winner.random.precheck"){
   const drawId=clean(body.draw_id,36);
   if(!/^[0-9a-f-]{36}$/i.test(drawId))return reply({error:"Select a valid Draw."},400,origin);
   const {data:draw,error:drawError}=await db.from("ticket_draws").select("id,draw_name,status,ticket_draw_prizes(ticket_price_bdt_atomic,first_prize_bdt_atomic,second_prize_bdt_atomic,third_prize_bdt_atomic)").eq("id",drawId).maybeSingle();
   if(drawError)throw drawError;if(!draw)return reply({error:"draw_not_found"},404,origin);
   const tiers=draw.ticket_draw_prizes??[];
   if(draw.status!=="closed")return reply({eligibility:{ready:false,status:draw.status,tiers:[],required_total:0,available_total:0,message:"Draw must be Sales Closed before Winner Pre-check."}},200,origin);
   if(!tiers.length)return reply({eligibility:{ready:false,status:draw.status,tiers:[],required_total:0,available_total:0,message:"This Draw has no configured prize tiers."}},200,origin);
   const {data:drawWinners,error:winnerError}=await db.from("ticket_winners").select("profile_id,ticket_price_bdt_atomic,winner_rank,winner_type").eq("draw_id",drawId);
   if(winnerError)throw winnerError;
   if((drawWinners??[]).some(w=>w.winner_type==="random"))return reply({eligibility:{ready:false,status:draw.status,tiers:[],required_total:0,available_total:0,message:"Random winners have already been selected for this Draw."}},200,origin);
   const winnerProfiles=new Set<string>();
   for(let offset=0;offset<10000;offset+=1000){
    const {data,error}=await db.from("ticket_winners").select("profile_id").range(offset,offset+999);
    if(error)throw error;for(const row of data??[])if(row.profile_id)winnerProfiles.add(row.profile_id);
    if(!data||data.length<1000)break;
   }
   const tierSets:{price_bdt_atomic:number;eligible_profiles:number;required:number;missing_ranks:string[];profiles:Set<string>}[]=[];
   for(const tier of [...tiers].sort((a,b)=>a.ticket_price_bdt_atomic-b.ticket_price_bdt_atomic)){
    const present=new Set((drawWinners??[]).filter(w=>w.ticket_price_bdt_atomic===tier.ticket_price_bdt_atomic).map(w=>w.winner_rank));
    const missingRanks=["first","second","third"].filter(rank=>!present.has(rank));
    const profiles=new Set<string>();
    for(let offset=0;offset<10000;offset+=1000){
     const {data,error}=await db.from("ticket_issues").select("profile_id").eq("draw_id",drawId).eq("ticket_price_bdt_atomic",tier.ticket_price_bdt_atomic).eq("ticket_source","purchase").not("profile_id","is",null).range(offset,offset+999);
     if(error)throw error;
     for(const ticket of data??[])if(ticket.profile_id&&!winnerProfiles.has(ticket.profile_id))profiles.add(ticket.profile_id);
     if(!data||data.length<1000)break;
    }
    tierSets.push({price_bdt_atomic:tier.ticket_price_bdt_atomic,eligible_profiles:profiles.size,required:missingRanks.length,missing_ranks:missingRanks,profiles});
   }
   const slots:{tierIndex:number;rank:string;profiles:string[]}[]=[];
   tierSets.forEach((tier,index)=>tier.missing_ranks.forEach(rank=>slots.push({tierIndex:index,rank,profiles:[...tier.profiles]})));
   slots.sort((a,b)=>a.profiles.length-b.profiles.length);
   const matched=new Map<string,number>();
   const assign=(slotIndex:number,seen:Set<string>):boolean=>{
    for(const profileId of slots[slotIndex].profiles){if(seen.has(profileId))continue;seen.add(profileId);const prior=matched.get(profileId);if(prior===undefined||assign(prior,seen)){matched.set(profileId,slotIndex);return true;}}
    return false;
   };
   let available=0;for(let i=0;i<slots.length;i++)if(assign(i,new Set()))available++;
   const required=slots.length;const ready=available===required&&required>0;
   const summary=tierSets.map(({profiles,...tier})=>tier);
   const message=required===0?"All prize ranks already have winners; there is nothing to select.":ready?"Pre-check passed. "+required+" distinct eligible profiles can fill all remaining ranks.":"Not enough distinct eligible profiles. "+available+" of "+required+" remaining ranks can be filled; no winners were created.";
   return reply({eligibility:{ready,status:draw.status,tiers:summary,required_total:required,available_total:available,message}},200,origin);
  }
  if(action==="winner.random.pick"){
   const drawId=clean(body.draw_id,36);
   if(!/^[0-9a-f-]{36}$/i.test(drawId))return reply({error:"Select a valid Draw."},400,origin);
   const {data,error}=await db.rpc("winner_admin_pick_random_v4",{p_actor_user_id:user.id,p_draw_id:drawId});
   if(error)throw error;return reply({result:data},200,origin);
  }
  if(action==="sql.guard"){
   const sql=typeof body.sql==="string"?body.sql:"";
   if(!sql.trim()||sql.length>20000)return reply({allowed:false,level:"blocked",message:"SQL text is empty or exceeds the safety limit. Nothing was executed."},200,origin);
   const normalized=sql.replace(/--[^\n]*|\/\*[\s\S]*?\*\//g," ").toLowerCase();
   const protectedFunctionDdl=/\b(create\s+(or\s+replace\s+)?(function|procedure|aggregate|operator)|alter\s+(function|procedure|routine)|drop\s+(function|procedure|routine)|comment\s+on\s+(function|procedure|routine)|rename\s+to)\b/.test(normalized);
   const destructive=/\b(drop\s+(table|schema|type|trigger|policy|extension)|truncate\s+|alter\s+table|create\s+trigger|create\s+policy)\b/.test(normalized);
   if(protectedFunctionDdl)return reply({allowed:false,level:"warning",message:"নিরাপত্তা সতর্কতা: এই SQL বিদ্যমান Function/Procedure তৈরি, পরিবর্তন বা মুছে ফেলতে পারে। Run বন্ধ করা হয়েছে। Force Run নেই; কোনো SQL Execute হয়নি।"},200,origin);
   if(destructive)return reply({allowed:false,level:"blocked",message:"এই SQL-এ Schema/Trigger/Policy পরিবর্তনের নির্দেশ আছে। নিরাপত্তার জন্য Run বন্ধ; কোনো SQL Execute হয়নি।"},200,origin);
   return reply({allowed:false,level:"blocked",message:"Raw SQL execution is disabled in the Admin Panel. Use the approved Manual Profile/Winner actions. Nothing was executed."},200,origin);
  }
  return reply({error:"unknown_action"},404,origin);
 }catch(error){
  const message=error instanceof Error?error.message:"request_failed";
  console.error("winner-management",action,message);
  return reply({error:message},500,origin);
 }
});
