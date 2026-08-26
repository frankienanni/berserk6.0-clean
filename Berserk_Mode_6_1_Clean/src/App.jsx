import React, { useEffect, useMemo, useRef, useState } from "react";
import { storage } from "./lib/storage";
import { analyzeImages, consumeSharedImages, getSignedImageUrl, uploadImages } from "./lib/images";
import { apiJson } from "./lib/api";

const START_DATE = "2026-07-27";
const WEEK_CYCLE = ["Gym", "Gym", "SwimA", "Gym", "Gym", "SwimB", "Rest"];
const GYM_SPLIT = ["Upper Push", "Lower Body", "Upper Pull", "Push + Lower Light"];
const SWIM_A = "Swim A — Technique + Intervals";
const SWIM_B = "Swim B — Continuous + Pacing";
const ALL_TYPES = [...GYM_SPLIT, SWIM_A, SWIM_B, "Rest"];

const DEFAULT_PROGRAM = {
  "Upper Push": [
    { name: "Incline Dumbbell Press", sets: 4, reps: "6–10", cue: "Lead with chest. Controlled eccentric.", rest: 120 },
    { name: "Machine Chest Press", sets: 3, reps: "8–12", cue: "Full pain-free range.", rest: 90 },
    { name: "Shoulder Press", sets: 3, reps: "8–10", cue: "Avoid lumbar extension.", rest: 90 },
    { name: "Lateral Raise", sets: 3, reps: "12–15", cue: "Control the top and eccentric.", rest: 60 },
    { name: "Cable Triceps Pressdown", sets: 3, reps: "10–15", cue: "Elbows fixed.", rest: 60 }
  ],
  "Lower Body": [
    { name: "Leg Press", sets: 4, reps: "8–12", cue: "Controlled depth; knee-friendly range.", rest: 120 },
    { name: "Romanian Deadlift", sets: 3, reps: "8–12", cue: "Hinge, neutral spine.", rest: 120 },
    { name: "Seated Leg Curl", sets: 3, reps: "10–15", cue: "Slow eccentric.", rest: 75 },
    { name: "Calf Raise", sets: 4, reps: "10–15", cue: "Full stretch and pause.", rest: 60 }
  ],
  "Upper Pull": [
    { name: "Lat Pulldown", sets: 4, reps: "8–12", cue: "Drive elbows down.", rest: 90 },
    { name: "Chest-supported Row", sets: 4, reps: "8–12", cue: "No torso swing.", rest: 90 },
    { name: "Rear Delt Fly", sets: 3, reps: "12–15", cue: "Lead with elbows.", rest: 60 },
    { name: "Cable Curl", sets: 3, reps: "10–15", cue: "Keep shoulders still.", rest: 60 }
  ],
  "Push + Lower Light": [
    { name: "Machine Chest Press", sets: 3, reps: "10–12", cue: "Smooth, submaximal effort.", rest: 90 },
    { name: "Goblet Squat to Box", sets: 3, reps: "10–12", cue: "Comfortable knee range.", rest: 90 },
    { name: "Lateral Raise", sets: 3, reps: "12–15", cue: "No momentum.", rest: 60 },
    { name: "Seated Leg Curl", sets: 3, reps: "12–15", cue: "Controlled.", rest: 60 }
  ]
};

const CHECKS = [
  ["protein", "Protein target"], ["water", "Water target"], ["physio", "Physio / rehab"],
  ["stepsDone", "Steps target"], ["trainingDone", "Training completed"], ["recovery", "Recovery protocol"]
];

function todayISO() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Malta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
function daysBetween(a, b) { return Math.floor((new Date(b + "T00:00:00") - new Date(a + "T00:00:00")) / 86400000); }
function daySlot(date) {
  const diff = daysBetween(START_DATE, date);
  const idx = ((diff % 7) + 7) % 7;
  const slot = WEEK_CYCLE[idx];
  if (slot === "Gym") {
    const fullCycles = Math.floor(diff / 7);
    const before = fullCycles * 4 + WEEK_CYCLE.slice(0, idx).filter((x) => x === "Gym").length;
    return { kind: "Gym", label: GYM_SPLIT[((before % 4) + 4) % 4] };
  }
  if (slot === "SwimA") return { kind: "Swim", label: SWIM_A };
  if (slot === "SwimB") return { kind: "Swim", label: SWIM_B };
  return { kind: "Rest", label: "Rest" };
}
function emptyDaily() {
  return { dayType: null, weight: "", waist: "", sleep: "", steps: "", energy: "", notes: "", checks: {}, gymLog: {}, swimLog: {}, media: [], thirdPartyData: [] };
}
function normalizeDaily(value) {
  const v = { ...emptyDaily(), ...(value || {}) };
  v.checks = {
    ...(v.checks || {}),
    protein: v.checks?.protein ?? !!v.protein,
    water: v.checks?.water ?? !!v.water,
    physio: v.checks?.physio ?? (typeof v.physio === "boolean" ? v.physio : false),
    stepsDone: v.checks?.stepsDone ?? !!v.stepsDone,
    trainingDone: v.checks?.trainingDone ?? !!v.trainingDone,
    recovery: v.checks?.recovery ?? !!v.recovery,
  };
  return v;
}
function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  const [tab, setTab] = useState("today");
  const [date, setDate] = useState(todayISO());
  const [daily, setDaily] = useState(() => normalizeDaily(storage.getCached(`berserk:daily:${todayISO()}`, emptyDaily())));
  const [program, setProgram] = useState(() => storage.getCached("berserk:currentProgram", DEFAULT_PROGRAM));
  const [saveState, setSaveState] = useState("ready");
  const [error, setError] = useState("");
  const [queued, setQueued] = useState(storage.queuedCount());
  const [sharedFiles, setSharedFiles] = useState([]);
  const dailyRef = useRef(daily);
  const slot = useMemo(() => daySlot(date), [date]);
  const type = daily.dayType || slot.label;

  useEffect(() => { dailyRef.current = daily; }, [daily]);
  useEffect(() => {
    const key = `berserk:daily:${date}`;
    const cached = storage.getCached(key, emptyDaily());
    setDaily(normalizeDaily(cached));
    storage.get(key, emptyDaily()).then((remote) => setDaily(normalizeDaily(remote))).catch(() => {});
  }, [date]);
  useEffect(() => {
    storage.get("berserk:currentProgram", DEFAULT_PROGRAM).then((x) => setProgram(Object.keys(x || {}).length ? x : DEFAULT_PROGRAM));
    storage.flushQueue().then(() => setQueued(storage.queuedCount())).catch(() => {});
    const online = () => storage.flushQueue().then(() => setQueued(storage.queuedCount()));
    window.addEventListener("online", online); return () => window.removeEventListener("online", online);
  }, []);
  useEffect(() => {
    consumeSharedImages().then((files) => {
      if (files.length) { setSharedFiles(files); setTab("media"); }
    }).catch(() => {});
  }, []);

  async function updateDaily(patch) {
    const next = { ...dailyRef.current, ...patch };
    dailyRef.current = next; setDaily(next); setSaveState("saving"); setError("");
    const result = await storage.set(`berserk:daily:${date}`, next);
    setQueued(storage.queuedCount()); setSaveState(result.remote ? "saved" : "queued");
    if (result.error) setError("Saved locally and queued for Supabase sync: " + result.error.message);
    setTimeout(() => setSaveState("ready"), 1600);
  }
  async function saveProgram(next) { setProgram(next); await storage.set("berserk:currentProgram", next); setQueued(storage.queuedCount()); }

  return <div className="app">
    <header className="header">
      <div className="header-inner">
        <div className="brand-row">
          <div><div className="brand"><b>BERSERK</b> MODE 6.1</div><div className="tiny">Clean build · local-first · Supabase-backed</div></div>
          <div className={`status ${saveState === "saved" ? "good" : saveState === "queued" ? "bad" : ""}`}>
            {saveState === "saving" ? "saving…" : saveState === "saved" ? "saved" : saveState === "queued" ? "queued" : queued ? `${queued} queued` : "ready"}
          </div>
        </div>
        <div className="date-row"><button className="btn" onClick={() => setDate(shift(date,-1))}>‹</button><input type="date" value={date} onChange={(e)=>setDate(e.target.value)} /><button className="btn" onClick={() => setDate(shift(date,1))}>›</button><button className="btn" onClick={()=>setDate(todayISO())}>Today</button></div>
      </div>
      <nav className="tabs">{[["today","Today"],["gym","Gym"],["swim","Swim"],["media","Media"],["reviews","Reviews"],["settings","Settings"]].map(([id,label])=><button key={id} className={`tab ${tab===id?"active":""}`} onClick={()=>setTab(id)}>{label}</button>)}</nav>
    </header>
    <main>
      {error && <div className="notice error">{error}</div>}
      {tab === "today" && <Today daily={daily} update={updateDaily} slot={slot} type={type} />}
      {tab === "gym" && <Gym daily={daily} update={updateDaily} type={type} program={program} saveProgram={saveProgram} />}
      {tab === "swim" && <Swim daily={daily} update={updateDaily} />}
      {tab === "media" && <Media daily={daily} update={updateDaily} date={date} sharedFiles={sharedFiles} clearShared={()=>setSharedFiles([])} />}
      {tab === "reviews" && <Reviews />}
      {tab === "settings" && <Settings program={program} saveProgram={saveProgram} setError={setError} />}
    </main>
  </div>;
}

function shift(date, n) { const d = new Date(date + "T12:00:00"); d.setDate(d.getDate()+n); return d.toISOString().slice(0,10); }

function Today({ daily, update, slot, type }) {
  const checks = daily.checks || {};
  return <>
    <section className="card"><div className="between"><div><h2>{type}</h2><div className="muted">Scheduled: {slot.label}</div></div>{type!==slot.label&&<span className="pill bad">override</span>}</div>
      <label style={{marginTop:10}}>Day type<select value={daily.dayType || ""} onChange={(e)=>update({dayType:e.target.value||null})}><option value="">Use schedule</option>{ALL_TYPES.map(x=><option key={x}>{x}</option>)}</select></label>
    </section>
    <section className="card"><h2>Daily metrics</h2><div className="grid3">
      <Field label="Weight (kg)" value={daily.weight} onChange={(v)=>update({weight:v})}/><Field label="Waist (cm)" value={daily.waist} onChange={(v)=>update({waist:v})}/><Field label="Sleep (h)" value={daily.sleep} onChange={(v)=>update({sleep:v})}/><Field label="Steps" value={daily.steps} onChange={(v)=>update({steps:v})}/><Field label="Energy 1–10" value={daily.energy} onChange={(v)=>update({energy:v})}/>
    </div></section>
    <section className="card"><h2>Protocol</h2><div className="grid2">{CHECKS.map(([id,label])=><label className="check" key={id}><input type="checkbox" checked={!!checks[id]} onChange={()=>update({checks:{...checks,[id]:!checks[id]}})}/><span>{label}</span></label>)}</div></section>
    <section className="card"><h2>Notes</h2><textarea value={daily.notes||""} onChange={(e)=>update({notes:e.target.value})} placeholder="Pain, recovery, food, performance, observations…"/></section>
  </>;
}

function Field({label,value,onChange,type="number",placeholder=""}) { return <label>{label}<input type={type} value={value ?? ""} placeholder={placeholder} onChange={(e)=>onChange(e.target.value)} /></label>; }

function Gym({ daily, update, type, program, saveProgram }) {
  const split = GYM_SPLIT.includes(type) ? type : GYM_SPLIT[0];
  const exercises = program[split] || [];
  const gymLog = daily.gymLog || {};
  function updateSet(exName, i, field, value) {
    const old = gymLog[exName] || [];
    const rows = [...old]; while (rows.length <= i) rows.push({load:"",reps:"",rpe:"",pain:false});
    rows[i] = {...rows[i],[field]:value}; update({gymLog:{...gymLog,[exName]:rows}});
  }
  function editExercise(i, field, value) {
    const next={...program,[split]:exercises.map((x,idx)=>idx===i?{...x,[field]:field==="sets"?Number(value)||1:value}:x)}; saveProgram(next);
  }
  return <section className="card"><div className="between"><div><h2>{split}</h2><div className="muted">Logs are saved per day. Program edits persist globally.</div></div></div>
    {exercises.map((ex,ei)=><div className="exercise" key={`${ex.name}-${ei}`}><div className="grid3"><Field type="text" label="Exercise" value={ex.name} onChange={(v)=>editExercise(ei,"name",v)}/><Field label="Sets" value={ex.sets} onChange={(v)=>editExercise(ei,"sets",v)}/><Field type="text" label="Target reps" value={ex.reps} onChange={(v)=>editExercise(ei,"reps",v)}/></div><div className="tiny" style={{marginTop:6}}>{ex.cue}</div>
      {Array.from({length:ex.sets||1},(_,i)=><div className="setrow" key={i}><span>#{i+1}</span><input inputMode="decimal" placeholder="kg" value={gymLog[ex.name]?.[i]?.load||""} onChange={(e)=>updateSet(ex.name,i,"load",e.target.value)}/><input inputMode="numeric" placeholder="reps" value={gymLog[ex.name]?.[i]?.reps||""} onChange={(e)=>updateSet(ex.name,i,"reps",e.target.value)}/><input className="secondary" inputMode="decimal" placeholder="RPE" value={gymLog[ex.name]?.[i]?.rpe||""} onChange={(e)=>updateSet(ex.name,i,"rpe",e.target.value)}/><label className="secondary check"><input type="checkbox" checked={!!gymLog[ex.name]?.[i]?.pain} onChange={(e)=>updateSet(ex.name,i,"pain",e.target.checked)}/>pain</label></div>)}
    </div>)}</section>;
}

function Swim({ daily, update }) {
  const s = daily.swimLog || {};
  const set=(k,v)=>update({swimLog:{...s,[k]:v}});
  return <section className="card"><h2>Swimming log</h2><div className="grid3"><Field label="Distance (m)" value={s.distance} onChange={(v)=>set("distance",v)}/><Field label="Longest continuous (m)" value={s.longest} onChange={(v)=>set("longest",v)}/><Field type="text" label="Average pace" value={s.pace} onChange={(v)=>set("pace",v)}/><Field label="Average HR" value={s.avgHR} onChange={(v)=>set("avgHR",v)}/><Field label="Max HR" value={s.maxHR} onChange={(v)=>set("maxHR",v)}/><Field label="SWOLF" value={s.swolf} onChange={(v)=>set("swolf",v)}/><Field label="RPE" value={s.rpe} onChange={(v)=>set("rpe",v)}/></div><label style={{marginTop:10}}>Notes<textarea value={s.notes||""} onChange={(e)=>set("notes",e.target.value)} /></label></section>;
}

function Media({ daily, update, date, sharedFiles, clearShared }) {
  const [files,setFiles]=useState([]); const [kind,setKind]=useState("thirdparty"); const [busy,setBusy]=useState(false); const [progress,setProgress]=useState(""); const [msg,setMsg]=useState(""); const [ai,setAi]=useState(null);
  const selected = sharedFiles.length ? sharedFiles : files;
  useEffect(()=>{ if(sharedFiles.length) setMsg(`${sharedFiles.length} image(s) received from another app.`); },[sharedFiles]);
  async function doUpload(){ if(!selected.length)return; setBusy(true);setMsg("");try{const uploaded=await uploadImages(selected,{kind,date},(n,t)=>setProgress(`${n}/${t}`)); const rows=uploaded.map((u)=>({path:u.path,name:u.name,kind,uploadedAt:new Date().toISOString()})); await update({media:[...(daily.media||[]),...rows]});setFiles([]);clearShared();setMsg(`Uploaded ${rows.length} image(s) to private Supabase Storage.`);}catch(e){setMsg(e.message)}finally{setBusy(false);setProgress("");}}
  async function doAI(){ if(!selected.length)return;setBusy(true);setMsg("");try{const mode=kind==="meal"?"extract_meal":kind==="progress"?"extract_progress":"extract_thirdparty";const result=await analyzeImages(selected,mode);setAi(result.result||result);await update({thirdPartyData:[...(daily.thirdPartyData||[]),{kind,result:result.result||result,loggedAt:new Date().toISOString()}]});}catch(e){setMsg("AI analysis failed: "+e.message)}finally{setBusy(false)}}
  return <><section className="card"><h2>Images & screenshots</h2><p className="muted">Choose one or many images at once from Photos/Files. On supported Android PWAs you can also use Share → Berserk from another app.</p><div className="grid2"><label>Image type<select value={kind} onChange={(e)=>setKind(e.target.value)}><option value="thirdparty">Third-party screenshot / fitness app</option><option value="progress">Progress photo</option><option value="meal">Meal / nutrition photo</option></select></label><label>Select images<input type="file" accept="image/*" multiple onChange={(e)=>{setFiles(Array.from(e.target.files||[]));clearShared();}}/></label></div>{selected.length>0&&<div className="notice" style={{marginTop:10}}>{selected.length} image(s) ready: {selected.map(f=>f.name).join(", ")}</div>}<div className="row" style={{marginTop:10}}><button className="btn primary" disabled={busy||!selected.length} onClick={doUpload}>Upload batch {progress&&`(${progress})`}</button><button className="btn steel" disabled={busy||!selected.length} onClick={doAI}>Analyse batch with AI</button></div>{msg&&<div className="notice" style={{marginTop:10}}>{msg}</div>}{ai&&<pre>{JSON.stringify(ai,null,2)}</pre>}</section><Gallery rows={daily.media||[]}/></>;
}

function Gallery({rows}) { return <section className="card"><h2>Saved media</h2>{!rows.length?<div className="muted">No media for this date.</div>:<div className="media-grid">{rows.map((r,i)=><MediaThumb key={`${r.path}-${i}`} row={r}/>)}</div>}</section>; }
function MediaThumb({row}){const [url,setUrl]=useState("");useEffect(()=>{getSignedImageUrl(row.path).then(setUrl).catch(()=>{});},[row.path]);return <div className="media-item">{url?<img src={url} alt={row.name||"Berserk upload"}/>:<div style={{height:120,display:"grid",placeItems:"center"}} className="tiny">loading…</div>}<div className="meta">{row.kind}<br/>{row.name}</div></div>}

function Reviews(){const [rows,setRows]=useState([]);const [busy,setBusy]=useState(true);useEffect(()=>{(async()=>{try{const keys=(await storage.list("berserk:daily:")).sort().slice(-30);const vals=await Promise.all(keys.map(async k=>({date:k.replace("berserk:daily:",""),...(await storage.get(k,{}))})));setRows(vals.reverse());}finally{setBusy(false)}})()},[]);return <section className="card"><div className="between"><h2>Last 30 logs</h2><button className="btn" onClick={()=>downloadJson(`berserk-review-${todayISO()}.json`,rows)}>Download</button></div>{busy?<div className="muted">Loading…</div>:rows.map(r=><div className="exercise" key={r.date}><div className="between"><b>{r.date}</b><span className="pill">{r.dayType||daySlot(r.date).label}</span></div><div className="tiny">Weight {r.weight||"—"} kg · Waist {r.waist||"—"} cm · Swim {r.swimLog?.distance||"—"} m · Training {r.checks?.trainingDone?"done":"not marked"}</div></div>)}</section>}

function Settings({program,saveProgram,setError}) {
  const [health,setHealth]=useState(null); const [msg,setMsg]=useState(""); const [push,setPush]=useState("");
  async function check(){setMsg("");try{setHealth(await apiJson("/api/health"));}catch(e){setHealth({ok:false,error:e.message})}}
  async function backup(){try{const data=await storage.exportAll("berserk:");downloadJson(`berserk-backup-${todayISO()}.json`,{version:"6.1.0",exportedAt:new Date().toISOString(),data});}catch(e){setMsg(e.message)}}
  async function restore(file){try{const text=await file.text();const parsed=JSON.parse(text);const payload=parsed.data&&typeof parsed.data==="object"?parsed.data:parsed;const n=await storage.importAll(payload);setMsg(`Imported ${n} Berserk keys. Reload the app.`);}catch(e){setMsg("Restore failed: "+e.message)}}
  async function recoverLegacy(){try{const n=await storage.importLegacyLocalStorage();setMsg(`Recovered ${n} legacy bm5_ keys and queued/synced them to Supabase. Reload the app.`);}catch(e){setMsg("Legacy recovery failed: "+e.message)}}
  async function enablePush(){try{if(!("serviceWorker" in navigator)||!("PushManager" in window))throw new Error("Push notifications are not supported on this browser.");const cfg=await apiJson("/api/config");const reg=await navigator.serviceWorker.register("/sw.js");await navigator.serviceWorker.ready;const permission=await Notification.requestPermission();if(permission!=="granted")throw new Error("Notification permission not granted.");let sub=await reg.pushManager.getSubscription();if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlB64(cfg.vapidPublicKey)});await storage.set("berserk:pushSubscription",JSON.stringify(sub));setPush("Push subscription saved.");}catch(e){setPush(e.message)}}
  return <><section className="card"><h2>System health</h2><div className="row"><button className="btn primary" onClick={check}>Run connection test</button><button className="btn" onClick={()=>storage.flushQueue().then(n=>setMsg(`Synced ${n} queued write(s).`))}>Sync queued writes</button></div>{health&&<pre>{JSON.stringify(health,null,2)}</pre>}</section><section className="card"><h2>Backup & restore</h2><div className="row"><button className="btn" onClick={backup}>Download full JSON backup</button><label className="btn">Restore JSON<input style={{display:"none"}} type="file" accept="application/json,.json" onChange={(e)=>e.target.files?.[0]&&restore(e.target.files[0])}/></label><button className="btn" disabled={!storage.legacyLocalCount()} onClick={recoverLegacy}>Recover old browser data ({storage.legacyLocalCount()})</button></div>{msg&&<div className="notice" style={{marginTop:10}}>{msg}</div>}</section><section className="card"><h2>Push notifications</h2><button className="btn steel" onClick={enablePush}>Enable / refresh push subscription</button>{push&&<div className="notice" style={{marginTop:10}}>{push}</div>}</section><section className="card"><h2>Program JSON</h2><p className="muted">Emergency editor. Invalid JSON is rejected.</p><ProgramEditor program={program} saveProgram={saveProgram} setError={setError}/></section></>;
}
function ProgramEditor({program,saveProgram,setError}){const [text,setText]=useState(JSON.stringify(program,null,2));useEffect(()=>setText(JSON.stringify(program,null,2)),[program]);return <><textarea style={{minHeight:260,fontFamily:"monospace",fontSize:11}} value={text} onChange={(e)=>setText(e.target.value)}/><button className="btn" style={{marginTop:8}} onClick={()=>{try{const p=JSON.parse(text);saveProgram(p);setError("")}catch(e){setError("Program JSON invalid: "+e.message)}}}>Save program JSON</button></>}
function urlB64(s){const pad="=".repeat((4-s.length%4)%4);const raw=atob((s+pad).replace(/-/g,"+").replace(/_/g,"/"));return Uint8Array.from([...raw].map(c=>c.charCodeAt(0)))}
