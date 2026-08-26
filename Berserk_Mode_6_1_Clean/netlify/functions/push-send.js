const webpush = require("web-push");
const { json, bearer, safeEqual, supabaseEnv, sbHeaders } = require("./lib/_lib");

const START_DATE = "2026-07-27";
const WEEK_CYCLE = ["Gym", "Gym", "SwimA", "Gym", "Gym", "SwimB", "Rest"];

function daysBetween(a, b) { return Math.floor((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000); }
function todayKind(date) { const slot = WEEK_CYCLE[((daysBetween(START_DATE,date)%7)+7)%7]; return slot === "Gym" ? "Gym" : slot === "Rest" ? "Rest" : "Swim"; }
function todayISO() { return new Intl.DateTimeFormat("en-CA", { timeZone: process.env.APP_TIMEZONE || "Europe/Malta", year:"numeric", month:"2-digit", day:"2-digit" }).format(new Date()); }
const MESSAGES = {
  Gym_pending:["⚔️ The forge is still open. Get today's session done.","🔥 The iron will not lift itself. Today's session is still pending."],
  Swim_pending:["🌊 Today's swim is still waiting.","🏊 Pool work pending. Tick-tock."],
  Rest_pending:["🛡️ Recovery day: physio and protocol still count.","🧘 Rest day is part of the program."],
  done:["✅ Today's session is in the vault.","🔒 Done. Keep the machine moving."]
};
function pick(kind,done){const b=MESSAGES[done?"done":`${kind}_pending`]; return b[new Date().getUTCDate()%b.length];}

async function sbGet(url,key,k){
  const r=await fetch(`${url}/rest/v1/bm5_kv?key=eq.${encodeURIComponent(k)}&select=value`,{headers:sbHeaders(key)});
  const rows=await r.json().catch(()=>null); if(!r.ok) throw new Error(rows?.message||`Supabase read failed (${r.status})`); return rows?.[0]?.value ?? null;
}

exports.handler = async (event) => {
  if (event.httpMethod !== "GET" && event.httpMethod !== "POST") return json(405,{error:"Method not allowed"});
  const force = String(event.queryStringParameters?.force || "") === "1";
  const localHour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: process.env.APP_TIMEZONE || "Europe/Malta", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  if (!force && localHour !== 20) return json(200, { ok: true, sent: false, message: `Skipped: local hour is ${localHour}, target is 20.` });

  const expected=String(process.env.PUSH_SECRET||"").trim();
  if(!expected) return json(500,{error:"PUSH_SECRET is not configured in Netlify."});
  const provided=bearer(event) || String(event.queryStringParameters?.secret||"").trim();
  if(!safeEqual(provided,expected)) return json(401,{error:"Unauthorized push trigger"});

  const vapidPublic=String(process.env.VAPID_PUBLIC_KEY||"");
  const vapidPrivate=String(process.env.VAPID_PRIVATE_KEY||"");
  if(!vapidPublic||!vapidPrivate) return json(500,{error:"VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY is not configured."});
  let sb; try{sb=supabaseEnv();}catch(e){return json(500,{error:e.message});}

  try{
    const raw=await sbGet(sb.url,sb.key,"berserk:pushSubscription");
    if(!raw) return json(200,{ok:true,sent:false,message:"No push subscription saved yet."});
    let subscription; try{subscription=JSON.parse(raw);}catch{return json(500,{error:"Saved push subscription is not valid JSON. Re-enable notifications in the app."});}
    const date=todayISO(); const dailyRaw=await sbGet(sb.url,sb.key,`berserk:daily:${date}`);
    let daily=null; if(dailyRaw){try{daily=JSON.parse(dailyRaw);}catch{}}
    const done=!!(daily?.checks?.trainingDone || daily?.trainingDone);
    const body=pick(todayKind(date),done);
    webpush.setVapidDetails(process.env.VAPID_SUBJECT||"mailto:admin@example.com",vapidPublic,vapidPrivate);
    await webpush.sendNotification(subscription,JSON.stringify({title:"BERSERK MODE",body,url:"/"}));
    return json(200,{ok:true,sent:true,message:body});
  }catch(err){
    if(err?.statusCode===404||err?.statusCode===410) return json(410,{error:"Push subscription expired. Re-enable notifications in the app."});
    return json(500,{error:err?.message||String(err)});
  }
};
