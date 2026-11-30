import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ORIGINS = new Set(["https://rasedulinfinix100-afk.github.io","http://localhost:3000","http://127.0.0.1:3000"]);
const db = createClient(URL,SERVICE,{auth:{autoRefreshToken:false,persistSession:false}});
const headers=(origin:string|null)=>({"Access-Control-Allow-Origin":origin&&ORIGINS.has(origin)?origin:"https://rasedulinfinix100-afk.github.io","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Vary":"Origin","Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"});
const reply=(body:unknown,status=200,origin:string|null=null)=>new Response(JSON.stringify(body),{status,headers:headers(origin)});
const clean=(v:unknown,max:number)=>typeof v==="string"?v.trim().replace(/\s+/g," ").slice(0,max):"";
const normalizeBangladeshMobile=(value:string)=>{
 const digits=value.replace(/[^0-9]/g,"");
 let national=digits;
 if(digits.startsWith("880"))national=digits.slice(3);
 else if(digits.startsWith("0"))national=digits.slice(1);
 if(!/^1[3-9][0-9]{8}$/.test(national))return null;
 return "+880"+national;
};
const validEmail=(value:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
Deno.serve(async(req:Request)=>{
 const origin=req.headers.get("Origin");
 if(req.method==="OPTIONS")return new Response("ok",{headers:headers(origin)});
 if(req.method!=="POST")return reply({error:"method_not_allowed"},405,origin);
 let body:Record<string,unknown>;
 try{body=await req.json();if(!body||typeof body!=="object"||Array.isArray(body))return reply({error:"invalid_request"},400,origin);}catch{return reply({error:"invalid_json"},400,origin);}
 const action=clean(body.action,50);
 if(action==="public.winners.list"){
  const price=body.ticket_price_bdt_atomic;
  const rank=clean(body.winner_rank,10);
  const page=body.page===undefined?0:body.page;
  const allowedPrices=new Set([1000,2000,5000,10000,20000,50000,100000]);
  if(typeof price!=="number"||!Number.isSafeInteger(price)||!allowedPrices.has(price))return reply({error:"invalid_ticket_price"},400,origin);
  if(!["first","second","third"].includes(rank))return reply({error:"invalid_winner_rank"},400,origin);
  if(typeof page!=="number"||!Number.isSafeInteger(page)||page<0||page>100000)return reply({error:"invalid_page"},400,origin);
  try{
   const pageSize=100;
   const end=(page+1)*pageSize-1;
   const [{data:winners,error,count},{data:historicalRows,error:historicalError,count:historicalCount}]=await Promise.all([
    db.from("ticket_winners").select("id,draw_id,profile_id,ticket_issue_id,ticket_price_bdt_atomic,winner_rank,winner_at,result_at,prize_amount_bdt_atomic",{count:"exact"})
     .eq("ticket_price_bdt_atomic",price).eq("winner_rank",rank).order("result_at",{ascending:true}).order("winner_at",{ascending:true}).range(0,end),
    db.from("historical_winners").select("id,winner_name,draw_name,ticket_price_bdt_atomic,winner_rank,winner_at,prize_amount_bdt_atomic",{count:"exact"})
     .eq("ticket_price_bdt_atomic",price).eq("winner_rank",rank).order("winner_at",{ascending:true}).range(0,end)
   ]);
   if(error)throw error;if(historicalError)throw historicalError;
   const rows=winners??[];
   const profileIds=[...new Set(rows.map(x=>x.profile_id).filter(Boolean))] as string[];
   const drawIds=[...new Set(rows.map(x=>x.draw_id).filter(Boolean))] as string[];
   const ticketIds=[...new Set(rows.map(x=>x.ticket_issue_id).filter(Boolean))] as string[];
   const [{data:profiles,error:pe},{data:draws,error:de},{data:tickets,error:te}]=await Promise.all([
    profileIds.length?db.from("profiles").select("id,full_name").in("id",profileIds):Promise.resolve({data:[],error:null}),
    drawIds.length?db.from("ticket_draws").select("id,draw_name,draw_at").in("id",drawIds):Promise.resolve({data:[],error:null}),
    ticketIds.length?db.from("ticket_issues").select("id,ticket_code,ticket_numbers").in("id",ticketIds):Promise.resolve({data:[],error:null})
   ]);
   if(pe)throw pe;if(de)throw de;if(te)throw te;
   const pm=new Map((profiles??[]).map(x=>[x.id,x]));
   const dm=new Map((draws??[]).map(x=>[x.id,x]));
   const tm=new Map((tickets??[]).map(x=>[x.id,x]));
   const livePublicWinners=rows.map(x=>{
    const profile=pm.get(x.profile_id);
    const draw=x.draw_id?dm.get(x.draw_id):null;
    const ticket=x.ticket_issue_id?tm.get(x.ticket_issue_id):null;
    return {
     winner_name:profile?.full_name??"Winner",
     ticket_numbers:Array.isArray(ticket?.ticket_numbers)?ticket.ticket_numbers:[],
     ticket_id:ticket?.ticket_code??"",
     ticket_price_bdt_atomic:x.ticket_price_bdt_atomic,
     prize_amount_bdt_atomic:x.prize_amount_bdt_atomic,
     winner_rank:x.winner_rank,
     draw_name:draw?.draw_name??"Draw",
     draw_at:draw?.draw_at??x.result_at??x.winner_at
    };
   });
   const historicalIds=(historicalRows??[]).map(x=>x.id);
   const {data:historicalTickets,error:historicalTicketError}=historicalIds.length
    ?await db.from("historical_winner_tickets").select("historical_winner_id,ticket_code,ticket_numbers,reference_source").in("historical_winner_id",historicalIds)
    :{data:[],error:null};
   if(historicalTicketError)throw historicalTicketError;
   const historicalTicketMap=new Map((historicalTickets??[]).map(x=>[x.historical_winner_id,x]));
   const oldPublicWinners=(historicalRows??[]).map(x=>{
    const ticket=historicalTicketMap.get(x.id);
    return {
     winner_name:x.winner_name,
     ticket_numbers:Array.isArray(ticket?.ticket_numbers)?ticket.ticket_numbers:[],
     ticket_id:ticket?.ticket_code??"",
     ticket_price_bdt_atomic:x.ticket_price_bdt_atomic,
     prize_amount_bdt_atomic:x.prize_amount_bdt_atomic,
     winner_rank:x.winner_rank,
     draw_name:x.draw_name,
     draw_at:x.winner_at,
     historical:true,
     generated_reference:Boolean(ticket),
     reference_source:ticket?.reference_source??null
    };
   });
   const combined=[...livePublicWinners,...oldPublicWinners].sort((a,b)=>new Date(a.draw_at).getTime()-new Date(b.draw_at).getTime());
   const publicWinners=combined.slice(page*pageSize,(page+1)*pageSize);
   const hasMore=(count??0)+(historicalCount??0)>combined.length;
   return reply({winners:publicWinners,has_more:hasMore,page},200,origin);
  }catch(error){
   const message=error instanceof Error?error.message:"request_failed";
   console.error("winner-management public.winners.list",message);
   return reply({error:"public_results_unavailable"},500,origin);
  }
 }
 const token=(req.headers.get("Authorization")??"").match(/^Bearer\s+(.+)$/i)?.[1];
 if(!token)return reply({error:"unauthorized"},401,origin);
 const {data:auth,error:authError}=await db.auth.getUser(token);
 if(authError||!auth.user)return reply({error:"unauthorized"},401,origin);
 const user=auth.user;
 if(user.app_metadata?.role!=="admin")return reply({error:"admin_required"},403,origin);
 try{
  if(action==="historical.batch.create"){
   const inputRows=Array.isArray(body.rows)?body.rows:[];
   if(inputRows.length<1||inputRows.length>200)return reply({error:"Provide between 1 and 200 historical rows per batch."},400,origin);
   const staged=[] as Record<string,unknown>[];
   for(let i=0;i<inputRows.length;i++){
    const row=inputRows[i] as Record<string,unknown>;
    const name=clean(row.winner_name,120);
    const rawMobile=clean(row.mobile,30);
    const mobile=rawMobile?normalizeBangladeshMobile(rawMobile):null;
    const drawName=clean(row.draw_name,120);
    const rank=clean(row.winner_rank,12).toLowerCase();
    const winnerRank=rank==="1st"?"first":rank==="2nd"?"second":rank==="3rd"?"third":rank;
    const ticketPrice=Number(row.ticket_price_bdt);
    const winnerAt=typeof row.winner_at==="string"?new Date(row.winner_at):new Date(Number.NaN);
    if(name.length<2||!mobile||drawName.length<2||!["first","second","third"].includes(winnerRank)||!Number.isSafeInteger(ticketPrice)||ticketPrice<=0||!Number.isSafeInteger(ticketPrice*100)||!Number.isFinite(winnerAt.getTime())){
     return reply({error:"Row "+(i+1)+" has invalid name, Bangladesh mobile, draw name, rank, ticket price, or winner date/time."},400,origin);
    }
    staged.push({row_number:i+1,raw_input:row,winner_name:name,mobile,draw_name:drawName,winner_rank:winnerRank,ticket_price_bdt_atomic:ticketPrice*100,winner_at:winnerAt.toISOString(),status:"pending"});
   }
   const {data:batch,error:batchError}=await db.from("historical_winner_import_batches").insert({created_by:user.id,source_label:"handwritten_notebook",row_count:staged.length,status:"draft"}).select("id,status,row_count").single();
   if(batchError)throw batchError;
   const {error:rowsError}=await db.from("historical_winner_import_rows").insert(staged.map(row=>({...row,batch_id:batch.id})));
   if(rowsError){await db.from("historical_winner_import_batches").delete().eq("id",batch.id);throw rowsError;}
   return reply({batch,created:true},201,origin);
  }
  if(action==="historical.batch.preview"){
   const batchId=clean(body.batch_id,36);
   if(!/^[0-9a-f-]{36}$/i.test(batchId))return reply({error:"Select a valid import batch."},400,origin);
   const {data:batch,error:batchError}=await db.from("historical_winner_import_batches").select("id,status,row_count,imported_count").eq("id",batchId).maybeSingle();
   if(batchError)throw batchError;if(!batch)return reply({error:"historical_batch_not_found"},404,origin);
   if(batch.status==="imported")return reply({batch,rows:[],ready:false},200,origin);
   const {data:rows,error:rowsError}=await db.from("historical_winner_import_rows").select("*").eq("batch_id",batchId).order("row_number");
   if(rowsError)throw rowsError;
   const mobiles=[...new Set((rows??[]).map(r=>r.mobile).filter(Boolean))] as string[];
   const {data:profiles,error:profileError}=mobiles.length?await db.from("profiles").select("id,mobile").in("mobile",mobiles):{data:[],error:null};
   if(profileError)throw profileError;
   const existingMobiles=new Set((profiles??[]).map(p=>p.mobile));
   const batchMobiles=new Set<string>();
   const updates=[] as Record<string,unknown>[];
   for(const row of rows??[]){
    let status="valid",message:string|null=null,prizeAmount:number|null=null;
    if(batchMobiles.has(row.mobile)){status="duplicate";message="Duplicate mobile appears more than once in this batch.";}
    batchMobiles.add(row.mobile);
    if(status==="valid"&&existingMobiles.has(row.mobile)){status="duplicate";message="A profile already uses this mobile. Review manually; automatic profile merging is disabled.";}
    if(status==="valid"){
     const {data:draws,error:drawError}=await db.from("ticket_draws").select("id,draw_name,draw_at,ticket_draw_prizes(ticket_price_bdt_atomic,first_prize_bdt_atomic,second_prize_bdt_atomic,third_prize_bdt_atomic)").eq("draw_name",row.draw_name).order("draw_at",{ascending:false}).limit(10);
     if(drawError)throw drawError;
     const configured=(draws??[]).flatMap(d=>d.ticket_draw_prizes??[]).find(t=>Number(t.ticket_price_bdt_atomic)===Number(row.ticket_price_bdt_atomic));
     if(!configured){status="error";message="No current prize configuration matches this Draw Name and Ticket Price.";}
     else{
      prizeAmount=Number(row.winner_rank==="first"?configured.first_prize_bdt_atomic:row.winner_rank==="second"?configured.second_prize_bdt_atomic:configured.third_prize_bdt_atomic);
      if(!Number.isSafeInteger(prizeAmount)||prizeAmount<=0){status="error";message="Configured prize for this rank is invalid.";}
     }
    }
    updates.push({id:row.id,status,error_message:message,prize_amount_bdt_atomic:prizeAmount});
   }
   for(const update of updates){const {id,...values}=update;const {error}=await db.from("historical_winner_import_rows").update(values).eq("id",id);if(error)throw error;}
   const ready=updates.length===batch.row_count&&updates.every(r=>r.status==="valid");
   const {data:updatedBatch,error:updateError}=await db.from("historical_winner_import_batches").update({status:ready?"validated":"draft"}).eq("id",batchId).select("id,status,row_count").single();
   if(updateError)throw updateError;
   const {data:previewRows,error:previewError}=await db.from("historical_winner_import_rows").select("row_number,winner_name,mobile,draw_name,winner_rank,ticket_price_bdt_atomic,prize_amount_bdt_atomic,winner_at,status,error_message").eq("batch_id",batchId).order("row_number");
   if(previewError)throw previewError;
   return reply({batch:updatedBatch,rows:previewRows??[],ready},200,origin);
  }
  if(action==="historical.batch.import"){
   const batchId=clean(body.batch_id,36);
   if(!/^[0-9a-f-]{36}$/i.test(batchId))return reply({error:"Select a valid import batch."},400,origin);
   const {data,error:resultError}=await db.rpc("historical_winner_import_commit_v2",{p_batch_id:batchId,p_actor_user_id:user.id});
   if(resultError)throw resultError;
   return reply({result:data},200,origin);
  }
  if(action==="historical.tickets.generate"){
   const {data,error}=await db.rpc("historical_winner_ticket_generate_v1",{p_actor_user_id:user.id});
   if(error)throw error;
   return reply({result:data},200,origin);
  }
  if(action==="historical.winners.list"){
   const {data,error}=await db.from("historical_winners").select("id,winner_name,draw_name,winner_rank,ticket_price_bdt_atomic,prize_amount_bdt_atomic,winner_at,created_at,profile_id").order("winner_at",{ascending:false}).limit(500);
   if(error)throw error;
   const ids=(data??[]).map(x=>x.id);
   const {data:tickets,error:ticketError}=ids.length?await db.from("historical_winner_tickets").select("historical_winner_id,ticket_code,ticket_numbers,reference_source").in("historical_winner_id",ids):{data:[],error:null};
   if(ticketError)throw ticketError;
   const ticketMap=new Map((tickets??[]).map(x=>[x.historical_winner_id,x]));
   return reply({winners:(data??[]).map(x=>({...x,ticket:ticketMap.get(x.id)??null}))},200,origin);
  }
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
   const name=clean(body.full_name,120);const rawMobile=clean(body.mobile,30);const mobile=rawMobile?normalizeBangladeshMobile(rawMobile):null;const email=clean(body.email,254).toLowerCase();
   if(name.length<2)return reply({error:"Provide a valid full name."},400,origin);
   if(rawMobile&&!mobile)return reply({error:"Use a valid Bangladesh mobile number, e.g. +8801XXXXXXXXX or 01XXXXXXXXX."},400,origin);
   if(email&&!validEmail(email))return reply({error:"Invalid email."},400,origin);
   const createdAt=typeof body.profile_created_at==="string"?new Date(body.profile_created_at):new Date(Number.NaN);
   if(!Number.isFinite(createdAt.getTime()))return reply({error:"Profile Created Date & Time is required."},400,origin);
   const {data,error}=await db.rpc("winner_admin_create_manual_profile",{p_actor_user_id:user.id,p_full_name:name,p_mobile:mobile||null,p_email:email||null,p_profile_created_at:createdAt.toISOString()});
   if(error)throw error;return reply({profile:data},201,origin);
  }
  if(action==="winner.manual.create"){
   const name=clean(body.full_name,120);const rawMobile=clean(body.mobile,30);const mobile=rawMobile?normalizeBangladeshMobile(rawMobile):null;const email=clean(body.email,254).toLowerCase();const winnerRank=clean(body.winner_rank,10);
   if(name.length<2||!mobile)return reply({error:"Provide a valid full name and mobile number."},400,origin);
   if(!mobile)return reply({error:"Use a valid Bangladesh mobile number, e.g. +8801XXXXXXXXX or 01XXXXXXXXX."},400,origin);
   if(email&&!validEmail(email))return reply({error:"Invalid email."},400,origin);
   if(!["first","second","third"].includes(winnerRank))return reply({error:"Select a valid Winner Rank."},400,origin);
   const toDate=(value:unknown)=>typeof value==="string"?new Date(value):new Date(Number.NaN);
   const profileCreatedAt=toDate(body.profile_created_at);const winnerAt=toDate(body.winner_at);const resultAt=toDate(body.result_at);
   if(!Number.isFinite(profileCreatedAt.getTime())||!Number.isFinite(winnerAt.getTime())||!Number.isFinite(resultAt.getTime()))return reply({error:"Profile Created, Winner, and Draw/Result dates are all required and must be valid."},400,origin);
   const drawId=clean(body.draw_id,36);
   if(!/^[0-9a-f-]{36}$/i.test(drawId))return reply({error:"A configured Draw is required for every new Manual Winner."},400,origin);
   const {data,error}=await db.rpc("winner_admin_create_manual_v6",{p_actor_user_id:user.id,p_full_name:name,p_mobile:mobile,p_email:email||null,p_profile_created_at:profileCreatedAt.toISOString(),p_winner_at:winnerAt.toISOString(),p_result_at:resultAt.toISOString(),p_draw_id:drawId,p_winner_rank:winnerRank,p_notes:clean(body.notes,1000)||null});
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
   for(let offset=0;offset<100000;offset+=1000){
    const {data,error}=await db.from("ticket_winners").select("profile_id").order("id",{ascending:true}).range(offset,offset+999);
    if(error)throw error;for(const row of data??[])if(row.profile_id)winnerProfiles.add(row.profile_id);
    if(!data||data.length<1000)break;
   }
   const tierSets:{price_bdt_atomic:number;eligible_profiles:number;required:number;missing_ranks:string[];profiles:Set<string>;safe_eligible_profiles?:number}[]=[];
   for(const tier of [...tiers].sort((a,b)=>a.ticket_price_bdt_atomic-b.ticket_price_bdt_atomic)){
    const present=new Set((drawWinners??[]).filter(w=>w.ticket_price_bdt_atomic===tier.ticket_price_bdt_atomic).map(w=>w.winner_rank));
    const missingRanks=["first","second","third"].filter(rank=>!present.has(rank));
    const profiles=new Set<string>();
    for(let offset=0;offset<100000;offset+=1000){
     const {data,error}=await db.from("ticket_issues").select("profile_id").eq("draw_id",drawId).eq("ticket_price_bdt_atomic",tier.ticket_price_bdt_atomic).eq("ticket_source","purchase").not("profile_id","is",null).order("id",{ascending:true}).range(offset,offset+999);
     if(error)throw error;
     for(const ticket of data??[])if(ticket.profile_id&&!winnerProfiles.has(ticket.profile_id))profiles.add(ticket.profile_id);
     if(!data||data.length<1000)break;
    }
    tierSets.push({price_bdt_atomic:tier.ticket_price_bdt_atomic,eligible_profiles:profiles.size,required:missingRanks.length,missing_ranks:missingRanks,profiles});
   }
   const priorTierProfiles=new Set<string>();
   let required=0;let available=0;let ready=true;
   for(const tier of tierSets){
    const safeProfiles=[...tier.profiles].filter(profileId=>!priorTierProfiles.has(profileId));
    tier.safe_eligible_profiles=safeProfiles.length;
    required+=tier.required;
    available+=Math.min(safeProfiles.length,tier.required);
    if(safeProfiles.length<tier.required)ready=false;
    if(tier.required>0)for(const profileId of tier.profiles)priorTierProfiles.add(profileId);
   }
   const summary=tierSets.map(({profiles,...tier})=>tier);
   ready=ready&&required>0;
   const message=required===0?"All prize ranks already have winners; there is nothing to select.":ready?"Pre-check passed. "+required+" profiles are available with a conservative no-overlap safety check.":"The conservative pre-check found "+available+" of "+required+" safe eligible profiles. Some profiles may hold tickets in multiple price tiers; resolve the shortfall before selection.";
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
