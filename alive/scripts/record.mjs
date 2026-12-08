// Frame-exact recording of the live viewer through one headless Chrome (CDP, no deps).
// Page time is fake (see FAKE below): each frame advances it by 1/fps and the recorder waits for the visible tiles
// before capturing, so every frame is complete and the motion is exactly what a viewer sees, whatever the machine speed.
// The perf preset is the exception: real time, CPU throttled (PERF_CPU, default 4x) to stand in for a mid-range phone.
// usage: node scripts/record.mjs <preset> <outdir>
//   presets: tour-cat-phone, tour-cat-desktop, video (1920x1080, unroll + short cat tour),
//            shots (stills of each scene), perf (real-time frame intervals with life on)
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [preset = "shots", outdir = "out/rec/shots"] = process.argv.slice(2);
const HOST = process.env.ALIVE_URL || "http://localhost:8000/";
const VIDEO_TOUR = { legs: ["s1", "s3", "s4", "s5"], fly: 1.7, hold: { s3: 2.8, s5: 5.6 }, from: { s4: 1.6 } };
const PRESETS = {
  "tour-cat-phone":   { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0", tour: "cat" },
  "tour-cat-desktop": { w: 1440, h: 900, dpr: 1, mobile: false, q: "?intro=0&lang=ko&chip=0", tour: "cat" },
  "video":            { w: 1920, h: 1080, dpr: 1, mobile: false, q: "?intro=1&lang=ko&chip=0", tour: "cat", opts: VIDEO_TOUR, intro: true, hideUi: true },
  "two-phone":        { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0", tour: "cat", opts: { legs: ["s1", "s5"], hold: { s5: 7.5 } } },
  "interact":         { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0" },
  "interact2":        { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=1&lang=ko" },
  "reduced":          { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0", media: "reduce" },
  "starts":           { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0" },
  "sweep":            { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0" },
  "chip":             { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=1&lang=ko" },
  "shots":            { w: 1000, h: 800, dpr: 1, mobile: false, q: "?intro=0&lang=ko&chip=0" },
  "onecat":           { w: 1000, h: 800, dpr: 1, mobile: false, q: "?intro=0&lang=ko&chip=0" },
  "harmony":          { w: 1000, h: 800, dpr: 1, mobile: false, q: "?intro=0&lang=ko&chip=0", hideUi: true },
  "secrets":          { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0&panel=0", media: "no-preference" },
  "secrets-desk":     { w: 1440, h: 900, dpr: 1, mobile: false, q: "?intro=0&lang=ko&chip=0&panel=0", media: "no-preference" },
  "find":             { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0", media: "no-preference" },
  "cues":             { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0", media: "no-preference" },
  "bakery-phone":     { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0", media: "no-preference", tour: "cat", opts: { legs: ["s1"], hold: { s1: 16 } } },
  "story-mid-phone":  { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0", media: "no-preference" },
  "day-steps-phone":  { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0", media: "no-preference" },
  "day-steps-desktop": { w: 1440, h: 900, dpr: 1, mobile: false, q: "?intro=0&lang=ko&chip=0", media: "no-preference" },
  "day-tour-phone":   { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0&panel=0&hunt=0", media: "no-preference" },
  "day-debug":        { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0", media: "no-preference" },
  "walk-harmony":     { w: 900, h: 700, dpr: 1, mobile: false, q: "?intro=0&lang=ko&chip=0", media: "no-preference" },
  "first-visit-phone":   { w: 390, h: 844, dpr: 2, mobile: true, q: "?lang=ko", media: "no-preference", keepUi: true, lazy: true },
  "first-visit-desktop": { w: 1440, h: 900, dpr: 1, mobile: false, q: "?lang=ko", media: "no-preference", keepUi: true, lazy: true },
  "first-visit-phone-reduced": { w: 390, h: 844, dpr: 2, mobile: true, q: "?lang=ko", media: "reduce", keepUi: true, lazy: true },
  "entry-shots-phone":   { w: 390, h: 844, dpr: 2, mobile: true, q: "?lang=ko&intro=0", media: "no-preference", keepUi: true },
  "entry-shots-desktop": { w: 1440, h: 900, dpr: 1, mobile: false, q: "?lang=ko&intro=0", media: "no-preference", keepUi: true },
  "walk-clips-phone":  { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0&panel=0", media: "no-preference" },
  "probe-fonts":      { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0&panel=0", media: "no-preference", lazy: true },
  "regress":          { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0", media: "no-preference" },
  "owner-shots-phone":   { w: 390, h: 844, dpr: 2, mobile: true, q: "?lang=ko&intro=0", media: "no-preference", keepUi: true },
  "owner-shots-desktop": { w: 1440, h: 900, dpr: 1, mobile: false, q: "?lang=ko&intro=0", media: "no-preference", keepUi: true },
  "menu-shots":       { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0&panel=0", media: "no-preference" },
  "pixel":            { w: 1000, h: 800, dpr: 1, mobile: false, q: "?intro=0&lang=ko&chip=0&hunt=0&panel=0", media: "no-preference" },
  "pixel-phone":      { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0&hunt=0&panel=0", media: "no-preference" },   // life-layer invariants: hunt drawing off
  "perf":             { w: 390, h: 844, dpr: 2, mobile: true, q: "?intro=0&lang=ko&chip=0" },
};
const P = PRESETS[preset]; const FPS = 30;
mkdirSync(outdir, { recursive: true });
const port = 9300 + Math.floor(Math.random() * 400);
// a fresh profile per run: two recorders never share one (CHROME_PROFILE still pins one on purpose)
const profile = process.env.CHROME_PROFILE || mkdtempSync(join(tmpdir(), "rec-chrome-"));
const chrome = spawn("google-chrome", ["--headless=new", `--remote-debugging-port=${port}`, "--no-first-run",
  `--user-data-dir=${profile}`, "--hide-scrollbars", "--mute-audio", ...(process.env.REC_GPU ? ["--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]),
  `--window-size=${P.w},${P.h}`, "about:blank"], { stdio: "ignore", detached: true });
console.log("chrome pid", chrome.pid);
let cleaned = false;
function cleanup() {      // the whole process group, then SIGKILL if it lingers; the temp profile goes too
  if (cleaned) return; cleaned = true;
  try { process.kill(-chrome.pid, "SIGTERM"); } catch (e) {}
  setTimeout(() => { try { process.kill(-chrome.pid, "SIGKILL"); } catch (e) {} if (!process.env.CHROME_PROFILE) try { rmSync(profile, { recursive: true, force: true }); } catch (e) {} }, 1500).unref();
}
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => { cleanup(); setTimeout(() => process.exit(130), 1600); });
process.on("exit", () => { try { process.kill(-chrome.pid, "SIGKILL"); } catch (e) {} });
const withTimeout = (p, ms, what) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(`timeout ${ms} ms: ${what}`)), ms).unref())]);
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ws, id = 0; const pend = new Map(), waiters = [];
async function connect() {
  for (let i = 0; i < 80; i++) {
    try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); const pg = l.find(t => t.type === "page");
      if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); await withTimeout(new Promise(r => ws.onopen = r), 10000, "devtools socket"); break; } } catch (e) {}
    await sleep(250);
  }
  ws.onmessage = m => { const d = JSON.parse(m.data);
    if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); }
    else if (d.method) for (const w of waiters.splice(0)) if (w.m === d.method) w.r(d); else waiters.push(w); };
}
// every devtools call has a deadline: a crashed Chrome fails the run instead of hanging it
const send = (method, params = {}) => { const i = ++id; return withTimeout(new Promise(r => { pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); }), +(process.env.CDP_TIMEOUT || 120000), method).finally(() => pend.delete(i)); };
const once = m => new Promise(r => waiters.push({ m, r }));
const ev = async expr => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result?.result?.value; };
// The page runs on a fake clock: performance.now, Date.now and requestAnimationFrame are replaced before any
// script loads, and advance() moves time by ms, runs the queued frame callbacks, then keeps ticking at zero
// time until the visible tiles are in. Frames are therefore exact and complete whatever the machine speed.
const FAKE = `(()=>{let t=0,id=0;const q=new Map();const D=Date.now.bind(Date),base=D();
  performance.now=()=>t; Date.now=()=>base+Math.round(t);
  window.requestAnimationFrame=cb=>{q.set(++id,cb);return id}; window.cancelAnimationFrame=i=>q.delete(i);
  window.__tick=ms=>{t+=ms;const cbs=[...q.values()];q.clear();for(const cb of cbs){try{cb(t)}catch(e){console.error(e)}}};
  window.__loaded=()=>{const v=window.__viewer;if(!v||!v.world.getItemCount())return true;const it=v.world.getItemAt(0);return it.getFullyLoaded()}})()`;
async function advance(ms, waitTiles = true) {
  await ev(`__tick(${ms})`);
  if (!waitTiles) return;
  for (let k = 0; k < 400; k++) {
    if (await ev("__loaded()")) { await ev("__tick(0)"); return; }
    await sleep(25); await ev("__tick(0)");
  }
}
async function shot(file, fmt = "jpeg") {
  const s = await send("Page.captureScreenshot", fmt === "png" ? { format: "png" } : { format: "jpeg", quality: 92 });
  writeFileSync(file, Buffer.from(s.result.data, "base64"));
}
try {
  await connect();
  await send("Emulation.setDeviceMetricsOverride", { width: P.w, height: P.h, deviceScaleFactor: P.dpr, mobile: P.mobile });
  await send("Page.enable"); await send("Network.enable"); await send("Network.setCacheDisabled", { cacheDisabled: true });
  if (preset === "perf") {
    const rate = +(process.env.PERF_CPU || 4);
    await send("Emulation.setCPUThrottlingRate", { rate });
    const t0 = Date.now();
    await send("Page.navigate", { url: HOST + P.q + "&preload=1" });
    for (let i = 0; i < 400 && !(await ev("!!(window.SeoulAlive&&SeoulAlive.ready)").catch(() => false)); i++) await sleep(100);
    const readyMs = Date.now() - t0;
    await sleep(1500);
    // time spent inside the add-on's frame callback (draw + tour step)
    await ev("window.__aliveMs=[]");
    if (process.env.PERF_NODRAW) await ev("SeoulAlive.noDraw=true");
    if (process.env.PERF_SKIP) await ev(`SeoulAlive.skip=${JSON.stringify(process.env.PERF_SKIP)}`);
    await ev("SeoulAlive.startTour('day',{k:0}); SeoulAlive.dayAuto(true)");
    const r = await ev(`new Promise(res=>{const fr=[];let last=0;const f=t=>{if(last)fr.push(t-last);last=t;if(fr.length<1500)requestAnimationFrame(f);else{fr.sort((a,b)=>a-b);res({cpu_throttle:${rate},ready_ms:${readyMs},n:fr.length,frame_ms_p50:fr[750].toFixed(2),frame_ms_p95:fr[1425].toFixed(2),frame_ms_p99:fr[1485].toFixed(2),over20ms:fr.filter(x=>x>20).length,alive_ms:window.__aliveStat&&window.__aliveStat()})}};requestAnimationFrame(f)})`);
    console.log(JSON.stringify(r)); writeFileSync(`${outdir}/perf.json`, JSON.stringify(r, null, 1));
  } else {
    // start paused virtual time before navigation, so the page clock only moves when we advance it
    await send("Page.addScriptToEvaluateOnNewDocument", { source: FAKE });
    if (process.env.LOGEXC) { await send("Runtime.enable"); ws.addEventListener("message", m => { const d = JSON.parse(m.data);
      if (d.method === "Runtime.exceptionThrown") console.log("EXC", (d.params.exceptionDetails.exception?.description || "").slice(0, 300)); }); }
    if (process.env.BEFORE) {     // serve the pre-change viewer (backups) in place of the live index.html and alive.js
      const { readFileSync } = await import("node:fs");
      const body = { doc: readFileSync(process.env.BEFORE + "/index.before_day.html"), js: readFileSync(process.env.BEFORE + "/alive.before_day.js") };
      await send("Fetch.enable", { patterns: [{ urlPattern: "*alive/alive.js*" }, { urlPattern: HOST + "\\?*", resourceType: "Document" }] });
      ws.addEventListener("message", m => { const d = JSON.parse(m.data); if (d.method !== "Fetch.requestPaused") return;
        if (process.env.LOGEXC) console.log("PAUSED", d.params.request.url, d.params.resourceType);
        const u = d.params.request.url, isJs = u.includes("alive/alive.js"), isDoc = u.split("?")[0] === HOST;
        if (!isJs && !isDoc) { send("Fetch.continueRequest", { requestId: d.params.requestId }); return; }
        const b = isJs ? body.js : body.doc;
        send("Fetch.fulfillRequest", { requestId: d.params.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: isJs ? "text/javascript" : "text/html; charset=utf-8" }], body: b.toString("base64") }); });
    }
    if (P.media) await send("Storage.clearDataForOrigin", { origin: HOST.replace(/\/$/, ""), storageTypes: "local_storage,session_storage" });
    if (P.media) await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: P.media }] });
    await send("Page.navigate", { url: HOST + P.q + (process.env.EXTRA_Q || "") + (P.lazy ? "" : "&preload=1") });
    let ok = false;
    for (let i = 0; i < 600 && !ok; i++) { await advance(100, false); await sleep(20); if (i % 20 === 0) console.log("wait", i, await ev("[document.readyState, !!window.__viewer, !!window.SeoulAlive, window.SeoulAlive && SeoulAlive.ready, performance.now()|0].join(' ')").catch(e => String(e).slice(0, 80))); ok = await ev(`!!(window.SeoulAlive&&(SeoulAlive.ready${P.lazy ? "||SeoulAlive.inited" : ""})&&window.__viewer&&__viewer.world.getItemCount())`).catch(() => false); }
    if (!ok) throw new Error("viewer not ready");
    if (P.hideUi) await ev(`(()=>{const s=document.createElement('style');s.textContent='#bar,#menu,#fs,#sbtn,#title,#hint,#alivePill,#aliveChip,#cap{display:none!important}';document.head.appendChild(s);return 1})()`);
    else if (!P.keepUi) await ev(`(()=>{const s=document.createElement('style');s.textContent='#hint,#title{display:none!important}';document.head.appendChild(s);return 1})()`);
    if (preset === "shots") {
      const S = [["s1_0", 10400, 9250, 1800, "s1", 0.1], ["s1_mid", 10400, 9250, 1800, "s1", 3.2], ["s1_end", 10500, 9300, 1800, "s1", 7.5],
        ["s2", 23700, 9900, 1800, "s2", 4.5], ["s3", 40350, 8950, 1400, "s3", 2.0], ["s4_0", 51600, 10050, 1300, "s4", 1.0], ["s4_walk", 51600, 10050, 1300, "s4", 5.5],
        ["s5_0", 76750, 10050, 1500, "s5", 0.5], ["s5_walk", 76750, 10050, 1500, "s5", 2.4], ["s5_hug", 76750, 10050, 1500, "s5", 5.5],
        ["rider", 37300, 9600, 2600, null, 3.0], ["bus", 13600, 8600, 1800, null, 0], ["tower", 62000, 1500, 1400, null, 0]];
      for (const [name, cx, cy, h, sid, t] of S) {
        await ev(`(()=>{const v=__viewer,W=innerWidth*${h}/innerHeight; v.viewport.fitBounds(v.viewport.imageToViewportRectangle(${cx}-W/2,${cy}-${h}/2,W,${h}),true);
          ${sid ? `const s=SeoulAlive.scenes.find(x=>x.id==='${sid}'); s.forced=true; SeoulAlive.tour={name:'x'}; s.state='play'; s.t=${t};` : ""}
          ${name === "rider" ? `SeoulAlive.rider.state='play'; SeoulAlive.rider.t=${t};` : ""} return 1})()`);
        await advance(120); await advance(120);
        await shot(`${outdir}/${name}.png`, "png"); console.log(name);
      }
    } else if (preset === "harmony") {
      // Each actor at three zooms (whole height, story framing, 1:1): the frame as seen, and the actor alone
      // (overlay canvas with patches, occluders, shadows and weather left out) as its mask, for scripts/harmony.py.
      const ACT = [["s1", 3.2], ["s2", 9.0], ["s3", 2.0], ["s4", 1.0], ["s5", 2.4], ["balloon", 9.0], ["rider", 2.6]];
      const Z = [["full", 10880], ["story", 1800], ["px1", 800]];
      for (const [zn, h] of Z) {   // the painting's own cat (in the girl's arms at night), as the reference figure
        await ev(`(()=>{const A=SeoulAlive; A.tour={name:'x'}; for (const s of A.scenes) { s.state='idle'; s.forced=true; } A.cheeseAt=null; return 1})()`);
        const cy = h >= 10880 ? 5440 : 10070, cx = 76555;
        await ev(`(()=>{const v=__viewer,W=innerWidth*${h}/innerHeight; v.viewport.fitBounds(v.viewport.imageToViewportRectangle(${cx}-W/2,${cy}-${h}/2,W,${h}),true); return 1})()`);
        await advance(0); await advance(0); await shot(`${outdir}/ref_${zn}.png`, "png");
        writeFileSync(`${outdir}/ref_${zn}.json`, JSON.stringify({ box: [76390, 9920, 330, 300], cx, cy, h, W: P.w, H: P.h }));
      }
      for (const [zn, h] of [["story", 1800], ["px1", 800]]) {   // the walker on the Cheonggyecheon path, S2 at rest
        await ev(`(()=>{const A=SeoulAlive; A.tour={name:'x'}; for (const s of A.scenes) { s.state='idle'; s.forced=true; }
          const s=A.scenes.find(x=>x.id==='s2'); s.state='play'; s.t=9; A.cheeseAt='s2';
          const v=__viewer,W=innerWidth*${h}/innerHeight; v.viewport.fitBounds(v.viewport.imageToViewportRectangle(23800-W/2,9600-${h}/2,W,${h}),true); return 1})()`);
        await advance(0); await advance(0); await shot(`${outdir}/spot_${zn}.png`, "png");
      }
      for (const [id, t] of ACT) {
        const c = JSON.parse(await ev(`(()=>{const A=SeoulAlive; A.tour={name:'x'}; A.skip='';
          for (const s of A.scenes) { s.state='idle'; s.forced=true; }
          if ('${id}'==='balloon') { const b=A.balloon; b.state='fly'; b.t=${t}; const st=b.at(${t}); return JSON.stringify({x:st.p.x,y:st.p.y+150}); }
          if ('${id}'==='rider') { A.rider.state='play'; A.rider.t=${t}; const R=A.assets().rider, st=A.riderAt(${t}); return JSON.stringify({x:R.x+R.w/2+st.dx,y:R.y+R.h/2+st.dy}); }
          const s=A.scenes.find(x=>x.id==='${id}'); s.state='play'; s.t=${t}; A.cheeseAt='${id}'; const st=s.script.at(${t}); return JSON.stringify({x:st.x,y:st.y-110*s.k}); })()`));
        for (const [zn, h] of Z) {
          const cy = h >= 10880 ? 5440 : c.y;
          await ev(`(()=>{const v=__viewer,W=innerWidth*${h}/innerHeight; v.viewport.fitBounds(v.viewport.imageToViewportRectangle(${c.x}-W/2,${cy}-${h}/2,W,${h}),true); return 1})()`);
          await advance(0); await advance(0);
          await shot(`${outdir}/${id}_${zn}.png`, "png");
          const url = await ev(`(()=>{SeoulAlive.skip='patch,occ,shadow,rain,steam'; SeoulAlive.render(); const u=document.getElementById('alive').toDataURL('image/png'); SeoulAlive.skip=''; SeoulAlive.render(); return u})()`);
          writeFileSync(`${outdir}/${id}_${zn}_mask.png`, Buffer.from(url.split(",")[1], "base64"));
          console.log(id, zn);
        }
      }
    } else if (preset === "interact") {
      // Scripted interaction pass: stories while life is on, tour start / stop / restart, language switch mid-tour,
      // life off and on mid-scene, a hidden tab, a rotation, pan and zoom mid-scene. Logs console errors, one-Cheese
      // violations and appear/vanish events, and saves a still after each step.
      const errs = [], bad = [], log = [];
      await send("Runtime.enable");
      ws.addEventListener("message", m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text + " " + (d.params.exceptionDetails.exception?.description || "").slice(0, 300));
        if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errs.push(d.params.args.map(a => a.value || a.description).join(" ").slice(0, 300)); });
      let n = 0;
      const run = async (tag, sec) => { for (let i = 0; i < sec * 10; i++) { await advance(100, i % 10 === 9);
        const c = JSON.parse(await ev("JSON.stringify(SeoulAlive.cheeseSeen||[])")); if (c.length > 1) bad.push({ tag, i, c }); } };
      const snap = async tag => { await advance(0); await shot(`${outdir}/${String(n++).padStart(2, "0")}_${tag}.jpg`); log.push(tag); };
      const view = (cx, cy, h) => ev(`(()=>{const v=__viewer,W=innerWidth*${h}/innerHeight;v.viewport.fitBounds(v.viewport.imageToViewportRectangle(${cx}-W/2,${cy}-${h}/2,W,${h}),true);return 1})()`);
      await run("start", 2); await snap("home");
      for (const i of [0, 3, 7]) { await ev(`document.querySelectorAll('#slist button')[${i}].click()`); await run("story" + i, 4); await snap("story" + i); }
      await ev("document.getElementById('bHome').click()"); await run("home", 2);
      await ev("SeoulAlive.startTour('cat')"); await run("tour-a", 5); await snap("tour-5s");
      await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))"); await run("tour-stopped", 2); await snap("tour-stopped");
      await ev("SeoulAlive.startTour('cat')"); await run("tour-b", 14); await snap("tour-restart-14s");
      await ev(`[...document.querySelectorAll('#langs button')].find(b=>b.lang==='en').click()`); await run("lang", 4); await snap("lang-en");
      await send("Emulation.setDeviceMetricsOverride", { width: 844, height: 390, deviceScaleFactor: 2, mobile: true }); await ev("dispatchEvent(new Event('resize'))");
      await run("rotate", 4); await snap("landscape");
      await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await ev("dispatchEvent(new Event('resize'))");
      await run("tour-c", 40); await snap("tour-end");
      await view(76800, 10060, 1700); await run("s5", 3); await snap("s5-3s");
      await ev("SeoulAlive.setOn(false)"); await run("off", 1); await snap("life-off");
      await ev("SeoulAlive.setOn(true)"); await run("on", 6); await snap("life-on-6s");
      await view(76300, 10060, 1700); await run("pan", 1); await view(76800, 10060, 900); await run("zoom", 2); await snap("zoom-in");
      await view(76800, 10060, 6000); await run("zoom-out", 2); await snap("zoom-out");
      await ev(`(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});document.dispatchEvent(new Event('visibilitychange'));return 1})()`);
      await run("hidden", 5);
      await ev(`(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});document.dispatchEvent(new Event('visibilitychange'));return 1})()`);
      await run("visible", 2); await snap("tab-back");
      await ev("SeoulAlive.startTour('balloon')"); await run("balloon", 20); await snap("balloon-20s");
      await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))"); await run("balloon-stop", 1);
      const events = await ev("JSON.stringify(SeoulAlive.events||[])");
      const r = { violations: bad.length, first: bad.slice(0, 10), errors: errs, events: JSON.parse(events), steps: log };
      console.log(JSON.stringify({ violations: r.violations, errors: errs.length, events: r.events.length }));
      writeFileSync(`${outdir}/interact.json`, JSON.stringify(r, null, 1));
    } else if (preset === "interact2" || preset === "reduced") {
      // The rest of the interaction list: the ?intro=1 chip and its tour, a story opened while a scene plays, rotation
      // and a desktop resize mid-scene, and (preset reduced) prefers-reduced-motion. Checks one Cheese and one balloon.
      const errs = [], bad = [], log = [], facts = {};
      await send("Runtime.enable");
      ws.addEventListener("message", m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text + " " + (d.params.exceptionDetails.exception?.description || "").slice(0, 300));
        if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errs.push(d.params.args.map(a => a.value || a.description).join(" ").slice(0, 300)); });
      let n = 0;
      const run = async (tag, sec) => { for (let i = 0; i < sec * 10; i++) { await advance(100, i % 10 === 9);
        const c = JSON.parse(await ev("JSON.stringify([SeoulAlive.cheeseSeen||[],SeoulAlive.balloonSeen||[]])")); if (c[0].length > 1 || c[1].length > 1) bad.push({ tag, i, c }); } };
      const snap = async tag => { await advance(0); await shot(`${outdir}/${String(n++).padStart(2, "0")}_${tag}.jpg`); log.push(tag); };
      const view = (cx, cy, h) => ev(`(()=>{const v=__viewer,W=innerWidth*${h}/innerHeight;v.viewport.fitBounds(v.viewport.imageToViewportRectangle(${cx}-W/2,${cy}-${h}/2,W,${h}),true);return 1})()`);
      if (preset === "reduced") {
        facts.on_default = await ev("SeoulAlive.on"); await view(23650, 9950, 1700); await run("reduced-off", 4); await snap("reduced-default");
        facts.s2_state_off = await ev("SeoulAlive.scenes[1].state");
        await ev("document.getElementById('bLife').click()"); await run("reduced-on", 6); await snap("reduced-life-on");
        facts.on_after = await ev("SeoulAlive.on"); facts.s2_state_on = await ev("SeoulAlive.scenes[1].state");
      } else {
        let shown = false;
        for (let i = 0; i < 600 && !shown; i++) { await advance(100, i % 10 === 9); await sleep(10); shown = await ev("(()=>{const c=document.getElementById('aliveChip');return !!c&&c.style.display!=='none'&&c.style.opacity==='1'})()"); }
        facts.chip_shown_after_s = await ev("performance.now()/1000|0"); await run("chip-settle", 1); facts.chip_text = await ev("(document.getElementById('aliveChip')||{}).textContent||''");
        facts.state = await ev("JSON.stringify({intro:document.body.className,ss:sessionStorage.getItem('seoulAliveChip'),on:SeoulAlive.on,ready:SeoulAlive.ready,tr:SeoulAlive.chipTrace,url:location.search})");
        facts.chip_dom = await ev("(()=>{const c=document.getElementById('aliveChip');const r=c.getBoundingClientRect();const cs=getComputedStyle(c);return [c.outerHTML.slice(0,600),JSON.stringify(r),cs.display,cs.visibility,cs.opacity,document.querySelectorAll('#aliveChip').length].join(' | ')})()");
        await snap("chip"); if (process.env.CHIP_ONLY) { console.log(JSON.stringify(facts)); throw new Error("chip only"); }
        await ev("document.querySelector('#aliveChip button').click()"); await run("chip-tour", 6); await snap("chip-tour-6s");
        facts.tour_after_chip = await ev("SeoulAlive.tour&&SeoulAlive.tour.name"); facts.chip_gone = await ev("document.getElementById('aliveChip').style.opacity");
        await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))"); await run("stop", 1);
        await view(23650, 9950, 1700); await run("s2-play", 3); await snap("s2-playing");
        await ev("document.querySelectorAll('#slist button')[2].click()"); await run("story-mid-scene", 4); await snap("story-opened-mid-scene");
        await ev("document.getElementById('bHome').click()"); await run("home", 2);
        await view(40420, 8850, 1700); await run("s3-play", 2);
        await send("Emulation.setDeviceMetricsOverride", { width: 844, height: 390, deviceScaleFactor: 2, mobile: true }); await ev("dispatchEvent(new Event('resize'))");
        await run("rotate-mid-scene", 3); await snap("s3-landscape");
        await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false }); await ev("dispatchEvent(new Event('resize'))");
        await view(51600, 10200, 1700); await ev("SeoulAlive.startTour('cat')"); await run("desktop-tour", 6);
        await send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 700, deviceScaleFactor: 1, mobile: false }); await ev("dispatchEvent(new Event('resize'))");
        await run("resize-mid-tour", 5); await snap("resized-mid-tour");
        await ev("SeoulAlive.startTour('balloon')"); await run("balloon-tour", 26); await snap("balloon-tour-end");
        await view(13700, 7600, 3000); await run("balloon-free", 16); await snap("balloon-free-16s");
      }
      const r = { violations: bad.length, first: bad.slice(0, 10), errors: errs, facts, events: JSON.parse(await ev("JSON.stringify(SeoulAlive.events||[])")), steps: log };
      console.log(JSON.stringify({ violations: r.violations, errors: errs.length, facts }));
      writeFileSync(`${outdir}/${preset}.json`, JSON.stringify(r, null, 1));
    } else if (preset === "starts") {   // each scene's first second, framed as the tour frames it
      for (const id of ["s1", "s2", "s3", "s4", "s5"]) for (const t of [0, 0.3, 0.7, 1.2, 2.0]) {
        await ev(`(()=>{const A=SeoulAlive; A.tour={name:'x'}; for (const s of A.scenes) { s.state='idle'; s.forced=true; }
          const s=A.scenes.find(x=>x.id==='${id}'); s.state='play'; s.t=${t}; A.cheeseAt='${id}'; const c=s.cam(s.script.at(${t}),${t});
          const v=__viewer,h=c.h,W=innerWidth*h/innerHeight; v.viewport.fitBounds(v.viewport.imageToViewportRectangle(c.cx-W/2,c.cy-h/2,W,h),true); return 1})()`);
        await advance(0); await advance(0); await shot(`${outdir}/${id}_${t}.jpg`);
      }
    } else if (preset === "sweep") {
      // Free exploration, no forcing: park the camera on each actor at three zooms, let life run on its own, and keep
      // a frame every 0.5 s for review. Console errors and appear/vanish events go to sweep.json.
      const errs = [];
      await send("Runtime.enable");
      ws.addEventListener("message", m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text + " " + (d.params.exceptionDetails.exception?.description || "").slice(0, 300));
        if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errs.push(d.params.args.map(a => a.value || a.description).join(" ").slice(0, 300)); });
      const view = (cx, cy, h) => ev(`(()=>{const v=__viewer,W=innerWidth*${h}/innerHeight;v.viewport.fitBounds(v.viewport.imageToViewportRectangle(${cx}-W/2,${cy}-${h}/2,W,${h}),true);return 1})()`);
      const T = [["s1", 10350, 9350, 16], ["s2", 23650, 9950, 14], ["s3", 40420, 8850, 10], ["s4", 51600, 10200, 12], ["s5", 76800, 10080, 12],
                 ["rider", 37000, 9600, 10], ["bus", 13700, 7600, 18], ["tower", 62000, 1300, 6], ["boat", 83000, 5900, 12]];
      const Z = [["wide", 4200], ["story", 1700], ["close", 800]];
      const only = (process.env.SWEEP_ONLY || "").split(",").filter(Boolean);
      for (const [name, cx, cy, sec] of T.filter(t => !only.length || only.includes(t[0]))) for (const [zn, h] of Z) {
        await view(cx - 30000, cy, h); for (let i = 0; i < 20; i++) await advance(100, false);   // away > 1.2 s: scenes reset
        await view(cx, cy, h);
        for (let i = 0; i < sec * 10; i++) { await advance(100, i % 5 === 4); if (i % 5 === 4) await shot(`${outdir}/${name}_${zn}_${String((i + 1) / 10).padStart(4, "0")}.jpg`); }
      }
      const events = JSON.parse(await ev("JSON.stringify(SeoulAlive.events||[])"));
      writeFileSync(`${outdir}/sweep.json`, JSON.stringify({ errors: errs, events }, null, 1));
      console.log(JSON.stringify({ errors: errs.length, events: events.length }));
    } else if (preset.startsWith("owner-shots")) {
      // 12/09 capture set, fresh profile: start panel, menu open, album, a find effect mid-play, the balloon at step 2
      const run = async sec => { for (let i = 0; i < Math.round(sec * 20); i++) await advance(50, i % 10 === 9); await advance(0); };
      const boot = async url => { await send("Page.navigate", { url }); let ok = false;
        for (let i = 0; i < 400 && !ok; i++) { await advance(100, false); await sleep(20); ok = await ev("!!(window.SeoulAlive&&SeoulAlive.inited&&SeoulAlive.ready)").catch(() => false); } await run(2); };
      await run(3); const R = {};
      R.panel = await ev("(()=>{const p=document.getElementById('startPanel');return !!(p&&p.style.display!=='none'&&p.classList.contains('on'))})()");
      await shot(`${outdir}/start_panel.png`, "png");
      await boot(HOST + "?lang=ko&intro=0&panel=0&chip=0");
      await ev("document.getElementById('menu').click();1"); await run(0.8); await shot(`${outdir}/menu_open.png`, "png");
      await ev("document.getElementById('menu').click();1"); await run(0.6);
      await ev("localStorage.setItem('seoulHuntIntro','1');localStorage.setItem('seoulHuntTaught','1');['magpie','sansin','dokk','dragon','paw','turtle'].forEach(i=>SeoulAlive.hunt.found.add(i));SeoulAlive.huntUI.render&&SeoulAlive.huntUI.render();SeoulAlive.huntUI.open();1");
      await run(1); await shot(`${outdir}/album.png`, "png"); await ev("SeoulAlive.huntUI.close();SeoulAlive.hunt.found.clear();1"); await run(0.5);
      const id = process.env.FIND || "magpie", b = JSON.parse(await ev(`JSON.stringify(SeoulAlive.secretBox('${id}'))`)), band = JSON.parse(await ev("JSON.stringify(SeoulAlive.revealBand())"));
      await ev(`SeoulAlive.camFit({cx:${b.x + b.w / 2},cy:Math.min(Math.max(${b.y + b.h / 2},innerHeight/${band[1] * 1.3}/2),10880-innerHeight/${band[1] * 1.3}/2),h:innerHeight/${band[1] * 1.3}});1`);
      for (let t = 0; t < 80 && !(await ev(`SeoulAlive.hunt.found.has('${id}')`)); t++) await advance(50, t % 10 === 9);
      for (const [k, d] of [[1, 0.15], [2, 0.25], [3, 0.3]]) { await run(d); await shot(`${outdir}/findfx_${k}.png`, "png"); }
      await run(3); await shot(`${outdir}/find_after.png`, "png"); R.fx_gone = await ev("!SeoulAlive.hunt.fx");
      await ev("document.querySelectorAll('#huntCard .x, #huntCard button').forEach(x=>{});SeoulAlive.hunt.found.clear();1");
      await ev("SeoulAlive.startTour('day',{k:1});1"); await run(3.2); await shot(`${outdir}/balloon_step2_start.png`, "png");
      await run(5); await shot(`${outdir}/balloon_step2_flying.png`, "png"); await run(7); await shot(`${outdir}/balloon_step2_flown.png`, "png");
      await ev("SeoulAlive.goDay(0);1"); await run(4); await ev("SeoulAlive.goDay(1);1"); await run(3.2); await shot(`${outdir}/balloon_step2_reenter.png`, "png");
      R.balloon_reenter = await ev("SeoulAlive.balloon.state+' '+SeoulAlive.balloon.t.toFixed(2)");
      await ev("SeoulAlive.endTour(true);1"); await run(1);
      R.ink_after_exit = await ev("(()=>{const c=document.getElementById('alive'),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let k=0;for(let i=3;i<a.length;i+=4)if(a[i])k++;return k})()");
      console.log("owner-shots", JSON.stringify(R)); writeFileSync(`${outdir}/owner_shots.json`, JSON.stringify(R, null, 1));
    } else if (preset === "menu-shots") {
      // the open menu (with its close X) on phone and desktop, ko and en: menu_<phone|desktop>_<lang>.png
      for (const [vw, vh, dpr, mob, tag] of [[390, 844, 2, true, "phone"], [1280, 800, 1, false, "desktop"]]) for (const lang of ["ko", "en"]) {
        await send("Emulation.setDeviceMetricsOverride", { width: vw, height: vh, deviceScaleFactor: dpr, mobile: mob });
        await send("Emulation.setEmulatedMedia", { features: mob ? [] : [{ name: "hover", value: "hover" }, { name: "pointer", value: "fine" }] });
        await send("Page.navigate", { url: HOST + P.q.replace("lang=ko", "lang=" + lang) });
        for (let i = 0; i < 400 && !(await ev("!!(window.SeoulAlive&&SeoulAlive.inited&&window.SeoulMenu)").catch(() => false)); i++) { await advance(100, false); await sleep(20); }
        for (let i = 0; i < 30; i++) await advance(100, false);
        await ev("document.getElementById('menu').click();1"); for (let i = 0; i < 20; i++) await advance(50, false); await sleep(600); await advance(0);
        await shot(`${outdir}/menu_${tag}_${lang}.png`, "png"); console.log("shot", tag, lang);
      }
    } else if (preset === "regress") {
      // Regressions from the code review: corrupt storage, a stale secret id, a reduced-motion tour frame with Cheese,
      // Esc during the tour not flying home, a missing asset at init. Writes regress.json.
      const errs = []; const R = {};
      await send("Runtime.enable");
      ws.addEventListener("message", m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.exception?.description?.slice(0, 200) || d.params.exceptionDetails.text); });
      const reload = async (q = P.q) => { await send("Page.navigate", { url: HOST + q + "&preload=1" }); let ok = false;
        for (let i = 0; i < 400 && !ok; i++) { await advance(100, false); await sleep(20); ok = await ev("!!(window.SeoulAlive&&(SeoulAlive.ready||SeoulAlive.failed)&&window.__viewer)").catch(() => false); } return ok; };
      const camH = () => ev("SeoulAlive.curCam ? SeoulAlive.curCam().h : (()=>{const b=__viewer.viewport.viewportToImageRectangle(__viewer.viewport.getBounds(true));return b.height})()");
      // 1 and 2: corrupt storage must not break startup (alive or the base viewer)
      await ev("localStorage.setItem('seoulSecrets','{}');localStorage.setItem('seoulSecretHints','{bad');1"); await reload();
      R.corrupt_storage = { ready: await ev("!!SeoulAlive.ready"), ui: await ev("!!document.getElementById('aliveChip')||!!document.getElementById('bFollowCat')"),
        fs_wired: await ev("typeof document.getElementById('fs').onclick==='function'"), errors: errs.splice(0).length };
      // 3: a stale id from a retired secret is dropped
      await ev("localStorage.setItem('seoulSecrets',JSON.stringify(['otter','bolt','magpie']));1"); await reload();
      R.stale_ids = { found: await ev("JSON.stringify([...SeoulAlive.hunt.found])") };
      await ev("localStorage.removeItem('seoulSecrets');localStorage.removeItem('seoulSecretHints');1");
      // 5: Esc during the tour ends it and is consumed (no home() flight to dawn); Space does not open story 1
      await reload(); await ev("SeoulAlive.startTour('cat',{legs:['s2']})"); for (let i = 0; i < 120; i++) await advance(33, i % 30 === 0);
      const h0 = await camH();
      await ev("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));1"); for (let i = 0; i < 60; i++) await advance(33, false);
      R.esc_in_tour = { tour_after: await ev("!!SeoulAlive.tour"), cam_h_before: Math.round(h0), cam_h_after: Math.round(await camH()), story: await ev("document.body.classList.contains('story')") };
      await ev("SeoulAlive.startTour('cat',{legs:['s2']})"); for (let i = 0; i < 60; i++) await advance(33, i % 30 === 0);
      await ev("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true}));1"); for (let i = 0; i < 30; i++) await advance(33, false);
      R.space_in_tour = { tour_after: await ev("!!SeoulAlive.tour"), story_opened: await ev("document.body.classList.contains('story')") };
      // 4: reduced motion: a tour frame per chapter shows Cheese (or, in s5, the painted hug)
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] }); await reload();
      await ev("SeoulAlive.idbuf=true;1"); R.reduced = {};
      for (const sc of ["s1", "s2", "s3", "s4"]) { await ev(`SeoulAlive.startTour('cat',{legs:['${sc}']})`); for (let i = 0; i < 40; i++) await advance(50, i % 20 === 19);
        R.reduced[sc] = await ev("(()=>{const c=SeoulAlive.idCanvases&&SeoulAlive.idCanvases.cat;if(!c)return 0;const a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let k=0;for(let i=3;i<a.length;i+=16)if(a[i]>40)k++;return k})()");
        await shot(`${outdir}/reduced_${sc}.jpg`); await ev("SeoulAlive.endTour(true);1"); }
      await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "no-preference" }] });
      // 7: Cheese's day entries: the story button opens step 1, a menu story opens its step, Esc leaves to a pristine canvas
      {
        const dst = () => ev("JSON.stringify({name:SeoulAlive.tour&&SeoulAlive.tour.name,k:SeoulAlive.tour&&SeoulAlive.tour.k,story:document.body.classList.contains('story'),nav:__viewer.isMouseNavEnabled()})");
        await ev("document.getElementById('sbtn').click();1"); for (let i = 0; i < 20; i++) await advance(50, false); const a = JSON.parse(await dst());
        await ev("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));1"); for (let i = 0; i < 10; i++) await advance(50, false); const b = JSON.parse(await dst());
        await ev("document.querySelectorAll('#slist button')[5].click();1"); for (let i = 0; i < 20; i++) await advance(50, false); const c = JSON.parse(await dst());
        await ev("SeoulAlive.endTour(true)"); for (let i = 0; i < 4; i++) await advance(50, false);
        R.day_entries = { sbtn: a, esc: b, list_chicken: c };
      }
      // 8: code review (12/08): idle free exploration, lazy assets, no CJK font fetch, card keys, bar tap, focus
      {
        const RV = {}, res = pat => ev(`performance.getEntriesByType('resource').filter(r=>${pat}).length`);
        await send("Page.navigate", { url: HOST + P.q + "&panel=0&hunt=0" }); let ok = false;
        for (let i = 0; i < 400 && !ok; i++) { await advance(100, false); await sleep(20); ok = await ev("!!(window.SeoulAlive&&SeoulAlive.inited&&window.__viewer)").catch(() => false); }
        for (let i = 0; i < 20; i++) await advance(100, false);
        RV.lazy_not_loaded = await ev("!SeoulAlive.ready") && (await res("r.name.includes('/alive/')&&r.name.includes('.webp')")) === 0;
        RV.no_cjk_font = (await res("r.name.includes('NotoSans')")) === 0;
        await ev("window.__aliveMs=[];1"); for (let i = 0; i < 30; i++) await advance(33, false);
        RV.idle_frames = await ev("window.__aliveMs.length");
        await ev("SeoulAlive.startTour('day',{k:2});1");
        for (let i = 0; i < 400 && !(await ev("SeoulAlive.tour&&SeoulAlive.tour.name==='day'")); i++) { await advance(100, false); await sleep(20); }
        for (let i = 0; i < 40; i++) await advance(50, false);
        RV.lazy_started = await ev("JSON.stringify(SeoulAlive.tour&&[SeoulAlive.tour.name,SeoulAlive.tour.k])") === '["day",2]';
        RV.no_secrets_without_hunt = (await res("r.name.includes('/alive/sec_')")) === 0;
        RV.card_focused = await ev("document.activeElement&&document.activeElement.id==='dayCard'");
        const before = await ev("document.querySelector('#dayCard .tx').textContent");
        await ev("dispatchEvent(new Event('resize'));1"); for (let i = 0; i < 4; i++) await advance(50, false);
        RV.measure_keeps_text = before.length > 0 && before === await ev("document.querySelector('#dayCard .tx').textContent");
        await ev("(()=>{const b=document.querySelector('#dayCard .nx');b.focus();b.dispatchEvent(new KeyboardEvent('keydown',{key:' ',bubbles:true}));return 1})()");
        for (let i = 0; i < 10; i++) await advance(50, false);
        RV.space_on_next_k = await ev("SeoulAlive.tour&&SeoulAlive.tour.k");
        { const r = JSON.parse(await ev("JSON.stringify((()=>{const r=document.getElementById('bar').getBoundingClientRect();return {x:r.left+r.width*0.3,y:r.top+r.height/2}})())"));
          await send("Input.dispatchMouseEvent", { type: "mousePressed", x: r.x, y: r.y, button: "left", clickCount: 1 });
          await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r.x, y: r.y, button: "left", clickCount: 1 }); }   // a real tap, not a synthetic event
        for (let i = 0; i < 10; i++) await advance(50, false);
        RV.bar_tap_keeps_day = await ev("!!(SeoulAlive.tour&&SeoulAlive.tour.name==='day')");
        await ev("document.querySelector('#dayCard .x').click();1"); for (let i = 0; i < 10; i++) await advance(50, false);
        RV.focus_after_exit = await ev("document.activeElement&&document.activeElement!==document.body?document.activeElement.id||document.activeElement.className:'body'");
        R.review = RV;
      }
      // 9: changes 12/09: the panel on every visit, the 12-step day, old saved steps remapped, the retired store story plain
      {
        const W = {}, boot = async url => { await send("Page.navigate", { url }); let ok = false;
          for (let i = 0; i < 400 && !ok; i++) { await advance(100, false); await sleep(20); ok = await ev("!!(window.SeoulAlive&&SeoulAlive.inited&&window.__viewer)").catch(() => false); }
          for (let i = 0; i < 30; i++) await advance(100, false); };
        const panelOn = () => ev("(()=>{const p=document.getElementById('startPanel');return !!(p&&p.classList.contains('on'))})()");
        await boot(HOST + "?intro=0&lang=ko&chip=0"); W.panel_first = await panelOn();
        await ev("localStorage.setItem('seoulPanelSeen','1');1"); await boot(HOST + "?intro=0&lang=ko&chip=0"); W.panel_second_load = await panelOn();
        await boot(HOST + "?intro=0&lang=ko&chip=0&panel=0"); W.panel_off_param = !(await panelOn());
        await boot(HOST + "?intro=0&lang=ko&chip=0&scene=s1"); W.panel_deeplink_off = !(await panelOn());
        W.day_len = await ev("SeoulAlive.DAY.length");
        await ev("localStorage.setItem('seoulDayStep','12');localStorage.removeItem('seoulDayV');localStorage.removeItem('seoulDayDone');1");
        await boot(HOST + "?intro=0&lang=ko&chip=0&panel=0"); W.old_step_remapped = await ev("localStorage.getItem('seoulDayStep')");
        const ix = await ev("(()=>{const b=[...document.querySelectorAll('#slist button')];return b.findIndex(x=>/야간|새벽 근무/.test(x.textContent))})()");
        W.store_list_index = ix;
        if (ix >= 0) { await ev(`document.querySelectorAll('#slist button')[${ix}].click();1`); for (let i = 0; i < 20; i++) await advance(50, false);
          W.store_story = JSON.parse(await ev("JSON.stringify({story:document.body.classList.contains('story'),tour:SeoulAlive.tour&&SeoulAlive.tour.name})"));
          await ev("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));1"); for (let i = 0; i < 10; i++) await advance(50, false); }
        R.r1209 = W;
      }
      // 10: 12/09: the menu closes: the button toggles (and shows an X), the header X, Esc (no home), a tap outside, focus back on the button
      {
        const M = {}, boot = async url => { await send("Page.navigate", { url }); let ok = false;
          for (let i = 0; i < 400 && !ok; i++) { await advance(100, false); await sleep(20); ok = await ev("!!(window.SeoulAlive&&SeoulAlive.inited&&window.__viewer&&window.SeoulMenu)").catch(() => false); }
          for (let i = 0; i < 30; i++) await advance(100, false); };
        const tick = async n => { for (let i = 0; i < n; i++) await advance(50, false); };
        const isOpen = () => ev("document.getElementById('sheet').classList.contains('open')");
        const tapEl = async sel => { const r = JSON.parse(await ev(`JSON.stringify((()=>{const r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})())`));
          await tapAt(r.x, r.y); };
        const tapAt = async (x, y) => { await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
          await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 }); await tick(10); };
        const focusId = () => ev("(()=>{const a=document.activeElement;return a?(a.id||a.className||a.tagName):'none'})()");
        const camX = () => ev("(()=>{const b=__viewer.viewport.getBounds(true);return Math.round(b.x*1e5)/1e5})()");
        for (const [vw, vh, dpr, mob, tag] of [[390, 844, 2, true, "phone"], [1280, 800, 1, false, "desktop"]]) {
          await send("Emulation.setDeviceMetricsOverride", { width: vw, height: vh, deviceScaleFactor: dpr, mobile: mob });
          await boot(HOST + "?intro=0&lang=ko&chip=0&panel=0");
          const m = {};
          await ev("(()=>{const v=__viewer.viewport;v.zoomTo(v.getZoom()*3,null,true);v.panBy(new OpenSeadragon.Point(v.getBounds().width*0.7,0),true);v.applyConstraints(true);return 1})()"); await tick(20);
          await tapEl("#menu"); await sleep(450); await tick(2); m.open = await isOpen(); m.aria_open = await ev("document.getElementById('menu').getAttribute('aria-expanded')");
          m.menu_x_icon = await ev("getComputedStyle(document.querySelector('#menu .mIc')).display!=='none'");
          m.menu_btn_reachable = await ev("(()=>{const r=document.getElementById('menu').getBoundingClientRect();const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return !!(e&&e.closest('#menu'))})()");
          m.x_visible = await ev("(()=>{const x=document.querySelector('#sheet .mX');if(!x)return false;const r=x.getBoundingClientRect();return r.width>=40&&r.height>=40&&r.top>=0&&r.bottom<=innerHeight})()");
          await tapEl("#menu"); m.toggle_closed = !(await isOpen()); m.aria_closed = await ev("document.getElementById('menu').getAttribute('aria-expanded')"); m.focus_after_toggle = await focusId();
          await tapEl("#menu"); await tapEl("#sheet .mX"); m.x_closed = !(await isOpen()); m.focus_after_x = await focusId();
          await tapEl("#menu"); const cx = await camX();
          await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
          await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); await tick(30);
          m.esc_closed = !(await isOpen()); m.esc_no_home = Math.abs((await camX()) - cx) < 1e-4; m.focus_after_esc = await focusId();
          await tapEl("#menu"); await tapAt(Math.round(vw * (mob ? 0.5 : 0.25)), Math.round(vh * (mob ? 0.15 : 0.5))); m.outside_closed = !(await isOpen());
          if (mob) {
            await tapEl("#menu");
            const r = JSON.parse(await ev("JSON.stringify((()=>{const r=document.getElementById('sheet').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+40}})())"));
            await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
            await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: r.x, y: r.y }] });
            for (let k = 1; k <= 5; k++) await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: r.x, y: r.y + k * 30 }] });
            await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await tick(10);
            m.swipe_closed = !(await isOpen());
          }
          if (tag === "phone") {     // 12/09: the hunt row opens the album and closes the menu; no separate album button
            await ev("localStorage.setItem('seoulHuntTaught','1');1");
            await tapEl("#menu"); await sleep(450); await tick(2);
            m.album_btn_gone = await ev("!document.querySelector('#sheet .mAlbum')");
            m.hunt_row_aria = await ev("(document.querySelector('#sheet .mHunt .mBig')||{}).getAttribute?.('aria-label')||''");
            await tapEl("#sheet .mHunt .mBig"); await tick(10);
            m.row_opens_album = await ev("!!document.querySelector('#huntBook.open')"); m.row_closes_menu = !(await isOpen());
            await ev("(()=>{const c=document.querySelector('#huntBook .close');c&&c.click();return 1})()"); await tick(10);
            const pn = await ev("(()=>{const p=document.getElementById('startPanel');if(!p||!SeoulAlive.panel)return null;SeoulAlive.panel.show();return 1})()"); await tick(20);
            if (pn) { await ev("document.querySelector('#startPanel .hunt').click();1"); await tick(10);
              m.panel_hunt_opens_album = await ev("!!document.querySelector('#huntBook.open')");
              m.panel_closed = await ev("!document.getElementById('startPanel').classList.contains('on')");
              await ev("(()=>{const c=document.querySelector('#huntBook .close');c&&c.click();return 1})()"); await tick(10); }
            // 12/09: hidden -> the menu row turns the hunt back on and opens the album; the album toggle shows its state
            await ev("(()=>{SeoulAlive.huntUI.open();return 1})()"); await tick(5);
            await ev("document.querySelector('#huntBook .off').click();1"); await tick(5);
            m.hide_toggle_label = await ev("document.querySelector('#huntBook .off').textContent");
            m.hidden_after_hide = await ev("!!SeoulAlive.hunt.off&&localStorage.getItem('seoulHuntOff')==='1'");
            await ev("SeoulAlive.huntUI.close();1"); await tick(5);
            await tapEl("#menu"); await sleep(450); await tick(2);
            m.menu_row_hidden_tag = await ev("document.querySelector('#sheet .mHunt .mBig i').textContent");
            await tapEl("#sheet .mHunt .mBig"); await tick(10);
            m.unhide_hunt_on = await ev("!SeoulAlive.hunt.off&&localStorage.getItem('seoulHuntOff')==='0'");
            m.unhide_album_open = await ev("!!document.querySelector('#huntBook.open')");
            m.unhide_chip = await ev("getComputedStyle(document.getElementById('huntChip')).display!=='none'");
            // restart: only the hunt's progress goes
            await ev("SeoulAlive.hunt.find('magpie');SeoulAlive.hunt.find('moon');localStorage.setItem('seoulDayStep','5');localStorage.setItem('seoulSecretHints','{\"moon\":2}');1"); await tick(10);
            await ev("SeoulAlive.huntUI.close();__viewer.viewport.goHome(true);1"); await tick(10);
            m.restart_drawn_before = await ev("JSON.stringify(SeoulAlive.hunt.drawnNow||[])");
            await ev("SeoulAlive.huntUI.open();1"); await tick(5);
            m.restart_found_before = await ev("SeoulAlive.hunt.found.size");
            await ev("window.__cf=window.confirm;window.confirm=()=>true;document.querySelector('#huntBook .restart').click();window.confirm=window.__cf;1"); await tick(10);
            m.restart_found = await ev("SeoulAlive.hunt.found.size");
            m.restart_counter = await ev("document.querySelector('#huntBook h2 .n').textContent");
            m.restart_day_kept = await ev("localStorage.getItem('seoulDayStep')");
            m.restart_ls_cleared = await ev("localStorage.getItem('seoulSecrets')===null&&localStorage.getItem('seoulSecretHints')===null");
            await ev("SeoulAlive.huntUI.close();1"); await tick(10);
            m.restart_drawn = await ev("JSON.stringify(SeoulAlive.hunt.drawnNow||[])");
          }
          M[tag] = m;
        }
        await send("Emulation.setTouchEmulationEnabled", { enabled: false });
        await send("Emulation.setDeviceMetricsOverride", { width: P.w, height: P.h, deviceScaleFactor: P.dpr, mobile: P.mobile });
        const ok = m => m.open && m.aria_open === "true" && m.menu_x_icon && m.menu_btn_reachable && m.x_visible && m.toggle_closed && m.aria_closed === "false"
          && m.focus_after_toggle === "menu" && m.x_closed && m.focus_after_x === "menu" && m.esc_closed && m.esc_no_home && m.focus_after_esc === "menu" && m.outside_closed;
        M.pass = ok(M.phone) && ok(M.desktop) && M.phone.swipe_closed !== false
          && M.phone.album_btn_gone && !!M.phone.hunt_row_aria && M.phone.row_opens_album && M.phone.row_closes_menu && M.phone.panel_hunt_opens_album && M.phone.panel_closed
          && M.phone.hidden_after_hide && M.phone.hide_toggle_label === "설화 찾기 다시 보이기" && /숨김/.test(M.phone.menu_row_hidden_tag || "")
          && M.phone.unhide_hunt_on && M.phone.unhide_album_open && M.phone.unhide_chip
          && M.phone.restart_found_before === 2 && M.phone.restart_found === 0 && M.phone.restart_counter === "0/10" && M.phone.restart_day_kept === "5"
          && M.phone.restart_ls_cleared && M.phone.restart_drawn === "[]";
        R.menu_1209 = M;
        console.log("menu_1209", JSON.stringify(M)); writeFileSync(`${outdir}/menu_1209.json`, JSON.stringify(M, null, 1));
      }
      // 11: 12/09: one-shot actors go home when their day step is entered again (the balloon back in the kids'
      // hands, the rider at the kerb); leaving the day leaves an empty canvas. A still of the flown balloon's patch for the
      // pixel check (out/balloon_fix/check_patch.py compares it with the painting).
      {
        const B = {}; await send("Page.navigate", { url: HOST + "?intro=0&lang=ko&chip=0&panel=0&hunt=0" }); let ok = false;
        for (let i = 0; i < 400 && !ok; i++) { await advance(100, false); await sleep(20); ok = await ev("!!(window.SeoulAlive&&SeoulAlive.inited&&SeoulAlive.ready)").catch(() => false); }
        const run = async sec => { for (let i = 0; i < Math.round(sec * 20); i++) await advance(50, i % 10 === 0); };
        const bs = () => ev("JSON.stringify({st:SeoulAlive.balloon.state,t:+SeoulAlive.balloon.t.toFixed(2),a:SeoulAlive.balloon.wp[0].a,k:SeoulAlive.tour&&SeoulAlive.tour.k,rider:SeoulAlive.rider.state})").then(JSON.parse);
        const ink = () => ev("(()=>{const c=document.getElementById('alive'),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let k=0;for(let i=3;i<a.length;i+=4)if(a[i])k++;return k})()");
        await ev("SeoulAlive.startTour('day',{k:0});1"); await run(5); B.step1 = await bs();
        await ev("SeoulAlive.goDay(1);1"); await run(0.2); B.step2_start = await bs();
        await run(14); B.step2_flown = await bs(); await shot(`${outdir}/balloon_flown.png`);
        await ev("SeoulAlive.goDay(2);1"); await run(3); await ev("document.querySelector('#dayCard .pv').click();1"); await run(0.2); B.prev_from_step3 = await bs();
        await run(14); B.prev_flown = await bs();
        await ev("SeoulAlive.goDay(1);1"); await run(0.2); B.same_step_jump = await bs();
        await ev("SeoulAlive.goDay(0);1"); await run(4); B.back_step1 = await bs();
        await ev("SeoulAlive.goDay(1);1"); await run(0.2); B.reenter_step2 = await bs(); await run(1.0); await shot(`${outdir}/balloon_reenter.png`);
        await ev("SeoulAlive.goDay(4);1"); await run(9); B.rider_step = await bs();
        await ev("SeoulAlive.goDay(3);1"); await run(0.2); B.rider_back = await bs();
        await ev("SeoulAlive.goDay(2);1"); await run(3); B.after_balloon_step = await bs();
        await ev("SeoulAlive.endTour(true);1"); await run(1); B.exit = await bs(); B.exit_ink = await ink();
        await ev("SeoulAlive.startTour('day',{k:1});1"); await run(0.2); B.restart_step2 = await bs(); await ev("SeoulAlive.endTour(true);1"); await run(1);
        const home = b => b.st === "idle" || (b.st === "fly" && b.t < 1.2);
        B.pass = home(B.step1) && home(B.step2_start) && (B.step2_flown.st === "done" || (B.step2_flown.st === "fly" && B.step2_flown.t > 1.2)) && B.step2_flown.a < 0.05
          && home(B.prev_from_step3) && B.prev_from_step3.a === 1 && B.prev_from_step3.k === 1 && B.prev_flown.st !== "idle" && home(B.same_step_jump) && B.back_step1.st === "idle" && B.back_step1.a === 1 && home(B.reenter_step2) && B.reenter_step2.a === 1 && B.rider_back.rider === "idle"
           && B.exit.st === "idle" && B.exit.rider === "idle" && B.exit_ink === 0 && home(B.restart_step2);
        R.balloon_1209 = B; console.log("balloon_1209", JSON.stringify(B)); writeFileSync(`${outdir}/balloon_1209.json`, JSON.stringify(B, null, 1));
      }
      // 12: 12/09: the find effect plays and leaves nothing; a found secret stays drawn when zoomed out, is hidden
      // inside the day, and goes again after a progress reset
      {
        const F = {}; await send("Page.navigate", { url: HOST + "?intro=0&lang=ko&chip=0&panel=0&hunt=1" }); let ok = false;
        for (let i = 0; i < 400 && !ok; i++) { await advance(100, false); await sleep(20); ok = await ev("!!(window.SeoulAlive&&SeoulAlive.inited&&SeoulAlive.ready)").catch(() => false); }
        await ev("localStorage.setItem('seoulHuntIntro','1');localStorage.setItem('seoulHuntTaught','1');SeoulAlive.hunt.found.clear();1");
        const run = async sec => { for (let i = 0; i < Math.round(sec * 20); i++) await advance(50, i % 10 === 0); };
        const id = "magpie", b = JSON.parse(await ev(`JSON.stringify(SeoulAlive.secretBox('${id}'))`)), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        F.band = JSON.parse(await ev("JSON.stringify(SeoulAlive.revealBand())"));
        const cam = css => ev(`SeoulAlive.camFit({cx:${cx},cy:Math.min(Math.max(${cy},innerHeight/${css}/2),10880-innerHeight/${css}/2),h:innerHeight/${css}});1`);
        // ink outside the secret's own box (the effect's rings and flecks live there)
        const inkOut = () => ev(`(()=>{const c=document.getElementById('alive'),x=c.getContext('2d'),T=SeoulAlive.lastT,a=x.getImageData(0,0,c.width,c.height).data,W=c.width;
          const bx0=${b.x}*T.s+T.ox-4,by0=${b.y}*T.s+T.oy-4,bx1=(${b.x + b.w})*T.s+T.ox+4,by1=(${b.y + b.h})*T.s+T.oy+4;let k=0;
          for(let i=3,p=0;i<a.length;i+=4,p++){if(!a[i])continue;const X=p%W,Y=(p/W)|0;if(X<bx0||X>bx1||Y<by0||Y>by1)k++}return k})()`);
        const drawn = () => ev(`SeoulAlive.hunt.drawnNow.includes('${id}')`);
        // nothing unfound shows at the whole-scroll view or just under the band (every story framing sits at least 12% under it)
        F.guard = { overview: [], under_band: [] };
        for (const sid of JSON.parse(await ev("JSON.stringify(SeoulAlive.SEC)"))) {
          const sb = JSON.parse(await ev(`JSON.stringify(SeoulAlive.secretBox('${sid}'))`));
          for (const [tag, css] of [["overview", await ev("innerHeight/10880")], ["under_band", F.band[0] * 0.98]]) {
            await ev(`SeoulAlive.camFit({cx:${sb.x + sb.w / 2},cy:Math.min(Math.max(${sb.y + sb.h / 2},innerHeight/${css}/2),10880-innerHeight/${css}/2),h:innerHeight/${css}});1`); await run(0.3);
            if ((await ev("SeoulAlive.hunt.drawnNow.length")) > 0) F.guard[tag].push(sid);
          }
        }
        F.story_css_max = await ev("(()=>{const r=SeoulAlive.revealBand();return +(r[0]/1.12).toFixed(3)})()");
        F.guard_ok = !F.guard.overview.length && !F.guard.under_band.length && (await ev("SeoulAlive.hunt.found.size")) === 0;
        await cam(F.band[1] * 1.3); let t = 0; for (; t < 60 && !(await ev(`SeoulAlive.hunt.found.has('${id}')`)); t++) await run(0.1);
        F.found = await ev(`SeoulAlive.hunt.found.has('${id}')`); await run(0.3); F.fx_ink_during = await inkOut(); await shot(`${outdir}/findfx_mid.png`);
        await run(2.0); F.fx_done = await ev("!SeoulAlive.hunt.fx"); F.fx_ink_after = await inkOut();
        await cam(F.band[0] * 0.4); await run(1); F.zoomed_out_drawn = await drawn(); F.zoomed_out_css = await ev("+SeoulAlive.lastT.css.toFixed(3)");
        await cam(await ev("innerHeight/10880")); await run(1); F.overview_drawn_or_tiny = (await drawn()) || (await ev("SeoulAlive.lastT.css")) * 410 < 6;
        await ev("SeoulAlive.startTour('day',{k:0});1"); await run(3); F.day_hidden = !(await drawn()) && !(await ev("SeoulAlive.hunt.drawnNow.length"));
        await ev("SeoulAlive.endTour(true);1"); await run(0.5);
        await cam(F.band[0] * 0.4); await run(0.5); F.back_drawn = await drawn();
        // 12/09: "go to this tale" on a phone puts the tiger above the tale card, even at the painting's bottom edge
        await ev("SeoulAlive.huntUI.flyTo('paw');1"); await run(3.5);
        F.paw_fly = JSON.parse(await ev(`JSON.stringify((()=>{const b=SeoulAlive.secretBox('paw'),T=SeoulAlive.lastT,d=window.devicePixelRatio||1,c=document.getElementById('huntCard');
          const vis=c&&getComputedStyle(c).display!=='none';return {bottom:Math.round(((b.y+b.h)*T.s+T.oy)/d),top:Math.round(((b.y)*T.s+T.oy)/d),card_top:Math.round(vis?c.getBoundingClientRect().top:innerHeight*0.64),card_visible:!!vis}})())`));
        F.paw_above_card = F.paw_fly.bottom <= F.paw_fly.card_top + 2 && F.paw_fly.top >= 0;
        await ev("SeoulAlive.resetProgress&&SeoulAlive.resetProgress();1"); await run(0.5); F.reset_hidden = !(await drawn());
        F.pass = F.found && F.fx_ink_during > 0 && F.fx_done && F.fx_ink_after === 0 && F.zoomed_out_drawn && F.overview_drawn_or_tiny && F.day_hidden && F.back_drawn && F.reset_hidden && F.paw_above_card && F.guard_ok;
        R.hunt_1209 = F; console.log("hunt_1209", JSON.stringify(F)); writeFileSync(`${outdir}/hunt_1209.json`, JSON.stringify(F, null, 1));
      }
      // 13: 12/09: the day card's caption shows on a phone from the first show of a fresh page load (steps 1, 2, 12),
      // entered from the start panel's day row and from the story button
      {
        const D = {}, run = async sec => { for (let i = 0; i < Math.round(sec * 20); i++) await advance(50, i % 10 === 9); };
        const boot = async url => { await send("Page.navigate", { url }); let ok = false;
          for (let i = 0; i < 400 && !ok; i++) { await advance(100, false); await sleep(20); ok = await ev("!!(window.SeoulAlive&&SeoulAlive.inited&&SeoulAlive.ready)").catch(() => false); } await run(2); };
        const card = () => ev("JSON.stringify((()=>{const c=document.getElementById('dayCard'),t=c.querySelector('.tx');return {k:SeoulAlive.tour&&SeoulAlive.tour.k,h:Math.round(c.getBoundingClientRect().height),tx:Math.round(t.getBoundingClientRect().height),text:t.textContent.length}})())").then(JSON.parse);
        await boot(HOST + "?intro=0&lang=ko&chip=0"); await run(1.5);
        await ev("(()=>{const b=document.querySelector('#startPanel .day');b&&b.click();return 1})()"); await run(4); D.panel_step1 = await card();
        await boot(HOST + "?intro=0&lang=ko&chip=0&panel=0");
        await ev("document.getElementById('sbtn').click();1"); await run(4); D.sbtn_step1 = await card(); await shot(`${outdir}/daycard_step1.png`);
        await ev("SeoulAlive.goDay(1);1"); await run(3); D.step2 = await card();
        await ev("SeoulAlive.goDay(11);1"); await run(3); D.step12 = await card(); await shot(`${outdir}/daycard_step12.png`);
        await ev("SeoulAlive.endTour(true);1"); await run(0.5);
        const ok = c => c && c.h > 60 && c.tx > 20 && c.text > 10;
        D.pass = ok(D.panel_step1) && D.panel_step1.k === 0 && ok(D.sbtn_step1) && ok(D.step2) && D.step2.k === 1 && ok(D.step12) && D.step12.k === 11;
        R.daycard_1209 = D; console.log("daycard_1209", JSON.stringify(D)); writeFileSync(`${outdir}/daycard_1209.json`, JSON.stringify(D, null, 1));
      }
      // 6: a missing asset at init: an error state, no half-working tour, no endless polling
      await send("Fetch.enable", { patterns: [{ urlPattern: "*cheese_walk*" }] });
      const onPause = m => { const d = JSON.parse(m.data); if (d.method === "Fetch.requestPaused") send("Fetch.failRequest", { requestId: d.params.requestId, errorReason: "Failed" }); };
      ws.addEventListener("message", onPause); await reload();
      R.missing_asset = { failed: await ev("!!SeoulAlive.failed"), ready: await ev("!!SeoulAlive.ready"), entry_hidden: await ev("(()=>{const b=document.getElementById('bFollowCat');return !b||b.style.display==='none'})()") };
      await ev("SeoulAlive.startTour('cat');1"); for (let i = 0; i < 20; i++) await advance(100, false);
      R.missing_asset.tour_started = await ev("!!SeoulAlive.tour");
      await ev("document.getElementById('sbtn').click();1"); for (let i = 0; i < 10; i++) await advance(50, false);
      R.missing_asset.sbtn_plain_story = await ev("document.body.classList.contains('story')");
      ws.removeEventListener("message", onPause); await send("Fetch.disable");
      R.page_errors = errs.slice(0, 10);
      const pass = R.corrupt_storage.ready && R.corrupt_storage.fs_wired && R.stale_ids.found === '["magpie"]' && !R.esc_in_tour.tour_after && R.esc_in_tour.cam_h_after < 4000 && !R.esc_in_tour.story
        && !R.space_in_tour.tour_after && !R.space_in_tour.story_opened && Object.values(R.reduced).every(n => n > 50) && R.missing_asset.failed && R.missing_asset.entry_hidden && !R.missing_asset.tour_started && R.missing_asset.sbtn_plain_story
        && R.day_entries.sbtn.name === "day" && R.day_entries.sbtn.k === 0 && !R.day_entries.sbtn.story && !R.day_entries.sbtn.nav
        && !R.day_entries.esc.name && R.day_entries.esc.nav && R.day_entries.list_chicken.name === "day" && R.day_entries.list_chicken.k === 6
        && R.review.lazy_not_loaded && R.review.no_cjk_font && R.review.idle_frames === 0 && R.review.lazy_started && R.review.no_secrets_without_hunt
        && R.review.card_focused && R.review.measure_keeps_text && R.review.space_on_next_k === 2 && R.review.bar_tap_keeps_day && R.review.focus_after_exit !== "body"
        && R.r1209.panel_first && R.r1209.panel_second_load && R.r1209.panel_off_param && R.r1209.panel_deeplink_off
        && R.r1209.day_len === 12 && R.r1209.old_step_remapped === "11" && R.r1209.store_story && R.r1209.store_story.story && !R.r1209.store_story.tour
        && R.menu_1209.pass && R.balloon_1209.pass && R.hunt_1209.pass && R.daycard_1209.pass;
      R.pass = pass; console.log(JSON.stringify(R, null, 1)); writeFileSync(`${outdir}/regress.json`, JSON.stringify(R, null, 1));
    } else if (preset.startsWith("day-steps")) {
      // Cheese's day: enter from the story button, step through all 12 with the next button, a still of each step once
      // it has settled; then back, swipe, keys, exit. Writes day_steps.json.
      const errs = []; await send("Runtime.enable");
      ws.addEventListener("message", m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push((d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 300));
        if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errs.push(d.params.args.map(a => a.value || a.description).join(" ").slice(0, 300)); });
      const st = () => ev("JSON.stringify({k:SeoulAlive.tour&&SeoulAlive.tour.k,ph:SeoulAlive.tour&&SeoulAlive.tour.phase,name:SeoulAlive.tour&&SeoulAlive.tour.name,cheese:SeoulAlive.cheeseAt,seen:SeoulAlive.cheeseSeen,body:document.body.className,hd:document.querySelector('#dayCard .hd')?.textContent,cardH:Math.round(SeoulAlive.dayCardH())})");
      const run = async s => { for (let i = 0; i < Math.round(s * FPS); i++) await advance(1000 / FPS, i % 15 === 0); await advance(0); };
      const R = { steps: [] };
      await ev("document.getElementById('sbtn').click();1"); await run(4);
      for (let k = 0; k < 12; k++) {
        const hold = (await ev("SeoulAlive.DAY[SeoulAlive.tour.k][1]")) === "c" ? 9 : 2.5; await run(hold);
        const s = JSON.parse(await st()); R.steps.push(s); await shot(`${outdir}/step${String(k + 1).padStart(2, "0")}.jpg`);
        if (k < 12) { await ev("document.querySelector('#dayCard .nx').click();1"); await run(0.2); }
      }
      await ev("document.querySelector('#dayCard .pv').click();1"); await run(3); R.after_prev = JSON.parse(await st());
      await ev("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));1"); await run(3); R.after_right = JSON.parse(await st());
      await ev("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));1"); await run(3); R.after_left = JSON.parse(await st());
      const swipe = async (x0, x1) => { for (const [type, x] of [["mousePressed", x0], ["mouseMoved", (x0 + x1) / 2], ["mouseReleased", x1]]) await send("Input.dispatchMouseEvent", { type, x, y: 300, button: "left", clickCount: 1 }); };
      await swipe(300, 120); await run(3); R.after_swipe_left = JSON.parse(await st());
      await ev("document.querySelector('#dayCard .au').click();1"); await run(30); R.after_auto_30s = JSON.parse(await st());
      await ev("document.querySelector('#dayCard .au').click();1"); await run(1);
      await ev("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));1"); await run(2); R.after_esc = JSON.parse(await st()); R.cam_after_esc = await ev('JSON.stringify(SeoulAlive.curCam())'); 
      R.ink_after_exit = await ev("(()=>{const c=document.getElementById('alive'),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let k=0;for(let i=3;i<a.length;i+=4)if(a[i])k++;return k})()");
      R.mouse_nav_back = await ev("__viewer.isMouseNavEnabled()");
      await shot(`${outdir}/after_exit.jpg`);
      R.errors = errs.slice(0, 10); R.dayLength = await ev("SeoulAlive.dayLength()");
      console.log(JSON.stringify(R, null, 1)); writeFileSync(`${outdir}/day_steps.json`, JSON.stringify(R, null, 1));
    } else if (preset === "day-tour-phone") {
      // the full 치즈의 하루 on a phone: tap the story button, turn on auto-advance, record to the final card
      let n = 0; const dt = 1000 / FPS, f = () => `${outdir}/f${String(n++).padStart(5, "0")}.jpg`;
      await ev("document.getElementById('sbtn').click();1"); await advance(0);
      await ev("document.querySelector('#dayCard .au').click();1");
      if (process.env.DAY_K) { await ev(`SeoulAlive.goDay(${+process.env.DAY_K});1`); await advance(0); }   // a clip: start at step DAY_K, DAY_S seconds
      const len = process.env.DAY_S ? +process.env.DAY_S - 4 : await ev("SeoulAlive.dayLength()"); console.log("day length", len);
      for (let i = 0; i < Math.round((len + 4) * FPS); i++) { await advance(dt, i % 6 === 0); await shot(f()); }
      console.log("frames", n, "end", await ev("JSON.stringify({k:SeoulAlive.tour&&SeoulAlive.tour.k,auto:SeoulAlive.tour&&SeoulAlive.tour.auto})"));
    } else if (preset === "day-debug") {
      await ev("SeoulAlive.idbuf=true;SeoulAlive.startTour('day',{k:7})");
      for (let i = 0; i < 330; i++) await advance(33, i % 30 === 0);
      for (let k = 0; k < 4; k++) { await ev("SeoulAlive.dayNext()"); for (let i = 0; i < 150; i++) await advance(33, i % 30 === 0); }
      await ev("SeoulAlive.dayNext()");
      for (let i = 0; i < 80; i++) { await advance(33, false); await advance(0, false);
        if (i >= 24 && i <= 50 && i % 2 === 0) { console.log(i, await ev("JSON.stringify({c:SeoulAlive.cheeseAt,seen:SeoulAlive.cheeseSeen,sc:SeoulAlive.scenes.map(s=>s.id+':'+s.state+':'+s.t.toFixed(2)+':'+(s._drawn?1:0)),st5:(()=>{const s=SeoulAlive.scenes[4].last;return s&&{x:s.x|0,y:s.y|0,sh:s.sh,hide:s.hide,a:s.a,under:!!s.under,blend:!!s.blend}})()})"));
          { const u = await ev("SeoulAlive.idCanvases.cat.toDataURL()"); writeFileSync(`${outdir}/id${i}.png`, Buffer.from(u.split(",")[1], "base64")); }
          if (i === 34) { await shot(`${outdir}/f34.png`, "png"); const u = await ev("SeoulAlive.idCanvases.cat.toDataURL()"); writeFileSync(`${outdir}/id34.png`, Buffer.from(u.split(",")[1], "base64")); } } }
    } else if (preset === "walk-harmony") {
      // each walk-past: mid-walk and sitting, close up (about 1:1), with the card hidden; then the same view without her
      const errs = []; await send("Runtime.enable");
      ws.addEventListener("message", m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push((d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 300)); });
      await ev("(()=>{const s=document.createElement('style');s.textContent='#dayCard,#bar,#menu,#fs,#title{visibility:hidden!important}';document.head.appendChild(s);return 1})()");
      const W = { w1: [1, 14800, 9985, 1.05], w2: [4, 36850, 10600, 1.0], w3: [10, 69330, 10080, 0.85], w4: [11, 78950, 10300, 0.95] };
      for (const [id, [k, x, y, sc]] of Object.entries(W)) {
        await ev(`SeoulAlive.startTour('day',{k:${k}})`);
        const lock = `(()=>{const A=SeoulAlive;A.tour.phase='hold';A.tour.t=0;A.tour.auto=false;return 1})()`;
        let walked = 0; const walkT = await ev(`SeoulAlive.scenes.find(s=>s.id==='${id}').hold`) - 3.5;   // includes any wait
        for (const [tag, t] of [["walk", walkT * 0.6], ["sit", walkT + 3]]) {
          for (; walked < t; walked += 0.1) await advance(100, false);
          const st = JSON.parse(await ev(`JSON.stringify(SeoulAlive.scenes.find(s=>s.id==='${id}').last)`));
          // freeze the camera on her at about 1:1 (900 css px = 900 image px wide)
          await ev(`(()=>{SeoulAlive.tour.name='hold';const v=__viewer;v.viewport.fitBounds(v.viewport.imageToViewportRectangle(${"${st.x}"}-450,${"${st.y}"}-450,900,700),true);return 1})()`.replace("${st.x}", st.x).replace("${st.y}", st.y));
          await advance(0); await advance(0); await shot(`${outdir}/${id}_${tag}.png`, "png");
          await ev("SeoulAlive.noDraw=true;1"); await advance(0); await shot(`${outdir}/${id}_${tag}_painting.png`, "png"); await ev("SeoulAlive.noDraw=false;SeoulAlive.tour.name='day';1");
        }
        await ev("SeoulAlive.endTour(true)"); await advance(100);
      }
      console.log(JSON.stringify({ errors: errs }));
    } else if (preset.startsWith("first-visit")) {
      // a first visit: the unroll, the start panel, then (at TAP s) a tap on "Cheese's Day"; FIRST_S seconds in all.
      // Stills every STILL_S seconds go to the blind first-30-second review.
      let n = 0; const dt = 1000 / FPS, f = () => `${outdir}/f${String(n++).padStart(5, "0")}.jpg`;
      const total = +(process.env.FIRST_S || 30), tap = +(process.env.TAP_S || 16), still = 2;
      let tapped = false;
      for (let i = 0; i < total * FPS; i++) {
        await advance(dt, i % 6 === 0); await shot(f());
        if (i % (still * FPS) === 0) await shot(`${outdir}/still_${String(i / FPS).padStart(2, "0")}s.jpg`);
        if (i % 6 === 0 && !globalThis.__panelAt) { const v = await ev("(()=>{const p=document.getElementById('startPanel');return !!(p&&p.style.display!=='none'&&p.classList.contains('on'))})()");
          if (v) { globalThis.__panelAt = (i / FPS).toFixed(2); console.log("panel shown at", globalThis.__panelAt, "s"); } }
        if (!tapped && i / FPS >= tap && tap > 0) { tapped = true;
          const r = JSON.parse(await ev("JSON.stringify((()=>{const b=document.querySelector('#startPanel .day');if(!b||!b.offsetParent)return null;const q=b.getBoundingClientRect();return {x:q.x+q.width/2,y:q.y+q.height/2}})())"));
          if (r) for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: "left", clickCount: 1 });
          console.log("tap", JSON.stringify(r)); }
      }
      console.log("frames", n, "panel_at", globalThis.__panelAt || null, await ev("JSON.stringify({tour:SeoulAlive.tour&&SeoulAlive.tour.name,k:SeoulAlive.tour&&SeoulAlive.tour.k,hunt:!!document.getElementById('huntChip')})"));
    } else if (preset.startsWith("entry-shots")) {
      // the first screen once settled, and the menu open
      for (let i = 0; i < 60; i++) await advance(100, i % 10 === 0);
      await shot(`${outdir}/first_screen.png`, "png");
      await ev("document.getElementById('menu').click();1"); for (let i = 0; i < 10; i++) await advance(100, i % 5 === 0);
      await shot(`${outdir}/menu.png`, "png");
    } else if (preset === "probe-fonts") {
      for (let i = 0; i < 20; i++) await advance(100, false);
      console.log(await ev("JSON.stringify(performance.getEntriesByType('resource').filter(r=>r.name.includes('font')).map(r=>r.name.split('/').pop()))"));
      console.log(await ev("JSON.stringify([...new Set([...document.querySelectorAll('body *')].flatMap(e=>[...(e.childNodes)].filter(n=>n.nodeType===3).map(n=>n.textContent)).join(''))].filter(c=>c.charCodeAt(0)>126).join(''))"));
      console.log(await ev("JSON.stringify([...new Set([...document.querySelectorAll('*')].map(e=>getComputedStyle(e,'::before').content+getComputedStyle(e,'::after').content).join(''))].filter(c=>c.charCodeAt(0)>126).join(''))"));
    } else if (preset === "walk-clips-phone") {
      // the four walk-past stops, each from the step before it: press next, record the flight and the walk
      const ks = (process.env.WALK_KS || "1,4,10,11").split(",").map(Number);
      for (const k of ks) {
        let n = 0; const dir = `${outdir}/step${k + 1}`; mkdirSync(dir, { recursive: true });
        await ev(`SeoulAlive.startTour('day',{k:${k - 1}})`); for (let i = 0; i < 120; i++) await advance(33, i % 30 === 0);
        await ev("SeoulAlive.dayNext()");
        const len = 2.4 + await ev(`SeoulAlive.scenes.find(s=>s.id===SeoulAlive.DAY[${k}][2]).hold`) + 1;
        for (let i = 0; i < Math.round(len * FPS); i++) { await advance(1000 / FPS, i % 6 === 0); await shot(`${dir}/f${String(n++).padStart(5, "0")}.jpg`); }
        await ev("SeoulAlive.endTour(true)"); await advance(100);
        console.log("step", k + 1, "frames", n);
      }
    } else if (preset === "story-mid-phone") {
      // the Cheese tour at the dawn bakery; the hidden-story card opened mid-scene (life clears and freezes), then closed
      let n = 0; const dt = 1000 / FPS, f = () => `${outdir}/f${String(n++).padStart(5, "0")}.jpg`;
      const rec = async s => { for (let i = 0; i < Math.round(s * FPS); i++) { await advance(dt, i % 10 === 0); await shot(f()); } };
      const life = async tag => { const r = await ev("(()=>{const c=document.getElementById('alive'),a=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let k=0;for(let i=3;i<a.length;i+=16)if(a[i])k++;return k})()"); console.log(tag, "life ink", r); return r; };
      await send("Runtime.enable");
      ws.addEventListener("message", m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") console.log("EXC", JSON.stringify(d.params.exceptionDetails).slice(0, 600));
        if (d.method === "Runtime.consoleAPICalled" && (d.params.type === "error" || d.params.type === "warning")) console.log("CONSOLE", d.params.args.map(a => a.value || a.description).join(" ").slice(0, 600)); });
      await ev("SeoulAlive.startTour('cat',{legs:['s1'],hold:{s1:30}})");
      const tourState = async tag => console.log(tag, "tour", await ev("JSON.stringify(SeoulAlive.tour&&{name:SeoulAlive.tour.name,i:SeoulAlive.tour.i,phase:SeoulAlive.tour.phase,t:SeoulAlive.tour.t})"));
      await rec(6); await life("before story"); await tourState("before story");
      await ev("document.getElementById('sbtn').click();1"); await rec(4); await life("in story"); await tourState("in story");
      await ev("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));1"); await rec(6); await life("after story"); await tourState("after story"); console.log("body", await ev("document.body.className"), "cap", await ev("getComputedStyle(document.getElementById('cap')).display"));
      console.log("frames", n);
    } else if (preset === "pixel" || preset === "pixel-phone") {
      // Pixel-level stability. Counts what is on the life canvas, not what the state says:
      //  - leftover: each sampled frame is diffed against a fresh clear render of the same state (same fake clock);
      //    any pixel left over from an earlier frame (trail, ghost, doubled actor, piled glow) fails
      //  - cat blobs: every Cheese draw is mirrored into its own buffer; more than one blob fails
      //  - pristine: outside the Cheese tour the life canvas must be empty
      // across the tour, mid-scene exits and re-entries, story mode, pans and zooms, a tab hide and a resize.
      const errs = []; const fails = []; let samples = 0;
      await send("Runtime.enable");
      ws.addEventListener("message", m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text + " " + (d.params.exceptionDetails.exception?.description || "").slice(0, 200));
        if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errs.push(d.params.args.map(a => a.value || a.description).join(" ").slice(0, 200)); });
      const view = (cx, cy, h) => ev(`(()=>{const v=__viewer,W=innerWidth*${h}/innerHeight;v.viewport.fitBounds(v.viewport.imageToViewportRectangle(${cx}-W/2,${cy}-${h}/2,W,${h}),true);return 1})()`);
      await ev(`(()=>{SeoulAlive.idbuf=true;
        const blobs=c=>{if(!c)return 0;const W=c.width,H=c.height,a=c.getContext('2d').getImageData(0,0,W,H).data,G=6,gw=Math.ceil(W/G),gh=Math.ceil(H/G),g=new Uint8Array(gw*gh);
          for(let y=0;y<H;y+=2)for(let x=0;x<W;x+=2)if(a[(y*W+x)*4+3]>40)g[((y/G)|0)*gw+((x/G)|0)]=1;
          const d=new Uint8Array(gw*gh);for(let y=0;y<gh;y++)for(let x=0;x<gw;x++)if(g[y*gw+x])for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){const X=x+i,Y=y+j;if(X>=0&&Y>=0&&X<gw&&Y<gh)d[Y*gw+X]=1;}
          /* fragments of one cat clipped by the same screen edge (an ear and a paw) count once: edge blobs within 40 cells vertically merge */
          let n=0;const st=[],B=[];for(let k=0;k<d.length;k++)if(d[k]===1){n++;d[k]=2;st.push(k);const b={e:0,y0:1e9,y1:-1};B.push(b);while(st.length){const q=st.pop(),x=q%gw,y=(q/gw)|0;b.y0=Math.min(b.y0,y);b.y1=Math.max(b.y1,y);if(x===0)b.e|=1;if(x===gw-1)b.e|=2;if(y===0)b.e|=4;if(y===gh-1)b.e|=8;for(const [i,j] of [[1,0],[-1,0],[0,1],[0,-1]]){const X=x+i,Y=y+j;if(X>=0&&Y>=0&&X<gw&&Y<gh&&d[Y*gw+X]===1){d[Y*gw+X]=2;st.push(Y*gw+X);}}}}
          for(let i=0;i<B.length;i++)for(let j=0;j<i;j++)if(B[i].e&B[j].e&3&&!B[j].m&&!B[i].m&&Math.max(B[i].y0,B[j].y0)-Math.min(B[i].y1,B[j].y1)<40){B[i].m=1;n--;break;}
          return n;};
        window.__px=(diff)=>{const c=document.getElementById('alive'),x=c.getContext('2d'),W=c.width,H=c.height,A=x.getImageData(0,0,W,H).data;let ink=0;for(let i=3;i<A.length;i+=16)if(A[i]>0)ink++;
          const cats=blobs(SeoulAlive.idCanvases&&SeoulAlive.idCanvases.cat);let left=0;
          if(diff){SeoulAlive.renderSame();const B=x.getImageData(0,0,W,H).data;let subpx=0;for(let i=0;i<A.length;i+=4){const pa=A[i+3]/255,pb=B[i+3]/255;   /* premultiplied: getImageData un-premultiplies */
          if(Math.abs(A[i]*pa-B[i]*pb)>3||Math.abs(A[i+1]*pa-B[i+1]*pb)>3||Math.abs(A[i+2]*pa-B[i+2]*pb)>3||Math.abs(A[i+3]-B[i+3])>3)subpx++;}
          /* a leftover is ink the fresh render has nowhere within 2 px (a trail, a ghost, a doubled actor) or alpha piled far above it;
             sub-pixel differences between two renders of the same state are reported as subpx, not failed */
          if(subpx>0){let D=new Uint8Array(W*H);for(let i=0;i<W*H;i++)D[i]=B[i*4+3];
          for(let pass=0;pass<2;pass++){const E=new Uint8Array(W*H);for(let y=0;y<H;y++)for(let x=0;x<W;x++){let m=0;for(let j=-1;j<=1;j++){const Y=y+j;if(Y<0||Y>=H)continue;for(let k=-1;k<=1;k++){const X=x+k;if(X<0||X>=W)continue;const v=D[Y*W+X];if(v>m)m=v;}}E[y*W+x]=m;}D=E;}
          for(let i=0;i<W*H;i++)if(A[i*4+3]-D[i]>48)left++;}window.__subpx=subpx;if(left>0&&(window.__nd=(window.__nd||0))<2){window.__nd++;const cc=document.createElement('canvas');cc.width=W;cc.height=H;const cx=cc.getContext('2d');cx.putImageData(new ImageData(new Uint8ClampedArray(A),W,H),0,0);const da=cc.toDataURL();cx.clearRect(0,0,W,H);cx.putImageData(new ImageData(new Uint8ClampedArray(B),W,H),0,0);(window.__dumps=window.__dumps||[]).push([da,cc.toDataURL()]);}}
          const canv=document.querySelectorAll('canvas#alive').length,scripts=document.querySelectorAll('script[src*="alive/alive.js"]').length;return JSON.stringify({subpx:window.__subpx||0,ink,cats,left,canv,scripts,tour:!!SeoulAlive.tour,story:document.body.classList.contains('story')});};return 1})()`);
      // the compared frame comes from a zero-dt tick through the real loop, so no state changes between it and the reference
      const probe = async (tag, steps, o = {}) => { for (let i = 0; i < steps; i++) { await advance(33, false); const diff = i % (o.every || 4) === 0; if (diff) { await advance(0, false); await advance(0, false); }   // the first zero-dt tick settles transitions that happen inside a draw
        const r = JSON.parse(await ev(`__px(${diff})`)); samples++;
        const why = []; if (r.left > 0) why.push("leftover " + r.left); if (r.cats > 1) why.push("cats " + r.cats); if (r.canv !== 1 || r.scripts !== 1) why.push(`engines ${r.canv}/${r.scripts}`);
        if (o.pristine && r.ink > 0) why.push("not pristine " + r.ink); if (o.empty && r.ink > 0) why.push("story not empty " + r.ink);
        if (why.length) fails.push({ tag, i, ...r, why: why.join(", ") });
        if (r.cats > 1) { const u = await ev("SeoulAlive.idCanvases.cat.toDataURL()"); writeFileSync(`${outdir}/cats_${tag.replace(/\W+/g, "_")}_${i}.png`, Buffer.from(u.split(",")[1], "base64")); await shot(`${outdir}/cats_${tag.replace(/\W+/g, "_")}_${i}_screen.png`, "png"); }
        if (r.left > 0) { const d = await ev("JSON.stringify((window.__dumps||[]).splice(0))"); for (const [k, [x, y]] of JSON.parse(d).entries()) {
          writeFileSync(`${outdir}/leftover_${tag.replace(/\W+/g, "_")}_${i}_frame.png`, Buffer.from(x.split(",")[1], "base64"));
          writeFileSync(`${outdir}/leftover_${tag.replace(/\W+/g, "_")}_${i}_fresh.png`, Buffer.from(y.split(",")[1], "base64")); } } }
        console.log(`[px] ${tag}: samples ${samples} fails ${fails.length}`); };
      const quick = process.env.PX_QUICK === "tour" || process.env.PX_QUICK === "day", dayOnly = process.env.PX_QUICK === "day";
      // free exploration: pristine everywhere, three zooms
      if (!quick) for (const h of [10880, 3000, 1200]) { const W = Math.round(1000 * h / 800);
        for (let cx = W / 2; cx < 87048; cx += W * (h < 3000 ? 3 : 1)) { await view(cx, 10880 - h / 2 - (h < 10880 ? 300 : 0), h); await advance(0); await probe(`free h${h} x${cx | 0}`, 3, { pristine: true }); } }
      // the whole tour
      if (!dayOnly) { await ev("SeoulAlive.startTour('cat')"); const len = await ev("SeoulAlive.tourLength('cat')");
      await probe("tour", Math.ceil(len * 30) + 30, { every: 3 }); }
      await probe("after tour end", 10, { pristine: true });
      // Cheese's day: every step forward (each held long enough for its scene), a jump back, a jump into a stop, exit
      await ev("SeoulAlive.startTour('day',{k:0})");
      for (let k = 0; k < 12; k++) { if (k) await ev(`SeoulAlive.dayNext()`); const c = (await ev("SeoulAlive.DAY[SeoulAlive.tour.k][1]")) === "c";
        await probe(`day ${k + 1}`, c ? 90 + 240 : 90 + 60, { every: 4 }); }
      await ev("SeoulAlive.goDay(2)"); await probe("day back to 3", 150, { every: 4 });
      await ev("SeoulAlive.goDay(9)"); await probe("day jump to 10", 120, { every: 4 });
      await ev("SeoulAlive.goDay(7)"); await probe("day back to 8", 90, { every: 3 });
      await ev("SeoulAlive.endTour(true)"); await probe("after day exit", 10, { pristine: true });
      if (quick) { writeFileSync(`${outdir}/pixel.json`, JSON.stringify({ samples, fails: fails.length, first: fails.slice(0, 30) }, null, 1)); console.log(JSON.stringify({ samples, fails: fails.length })); } else {
      // mid-scene exit and re-entry, several times, with pans and zooms in between
      for (const [k, at] of [[0, 4], [1, 9], [2, 3], [3, 12]]) {
        await ev("SeoulAlive.startTour('cat')"); await probe(`re-enter ${k}`, Math.round(at * 30), { every: 6 });
        await ev("SeoulAlive.endTour(true)"); await probe(`exit ${k}`, 6, { pristine: true });
        await view(10000 + k * 20000, 9000, 1500 + k * 900); await probe(`pan ${k}`, 6, { pristine: true });
        await view(10000 + k * 20000, 5440, 10880); await probe(`zoom out ${k}`, 3, { pristine: true });
      }
      // story mode in the middle of a scene: empty while it shows, clean when it closes
      await ev("SeoulAlive.startTour('cat')"); await probe("tour before story", 150, { every: 5 });
      await ev("document.body.classList.add('story');1"); await probe("story", 30, { empty: true });
      await ev("document.body.classList.remove('story');1"); await probe("after story", 90, { every: 2 });
      // tab hidden for a while mid-scene
      await ev("Object.defineProperty(document,'hidden',{configurable:true,get:()=>true});1"); await probe("hidden", 30, { every: 100 });
      await ev("Object.defineProperty(document,'hidden',{configurable:true,get:()=>false});1"); await probe("visible again", 60, { every: 2 });
      // resize mid-scene
      await send("Emulation.setDeviceMetricsOverride", { width: 760, height: 900, deviceScaleFactor: 1, mobile: false }); await ev("dispatchEvent(new Event('resize'));1");
      await probe("resized", 60, { every: 2 });
      await ev("SeoulAlive.endTour(true)"); await probe("final", 6, { pristine: true });
      const r = { samples, fails: fails.length, first: fails.slice(0, 30), errors: errs.slice(0, 20) };
      console.log(JSON.stringify({ samples, fails: fails.length, errors: errs.length })); writeFileSync(`${outdir}/pixel.json`, JSON.stringify(r, null, 1));
      }
    } else if (preset === "onecat") {
      // Sweep the whole scroll at three zooms, then jump between scenes, then a cat tour; at every 100 ms step at
      // most one Cheese may be visible. Writes onecat.json with the violations and console errors.
      const errs = []; const bad = [];
      await send("Runtime.enable");
      ws.addEventListener("message", m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text + " " + (d.params.exceptionDetails.exception?.description || "").slice(0, 200));
        if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errs.push(d.params.args.map(a => a.value || a.description).join(" ").slice(0, 200)); });
      const view = (cx, cy, h) => ev(`(()=>{const v=__viewer,W=innerWidth*${h}/innerHeight;v.viewport.fitBounds(v.viewport.imageToViewportRectangle(${cx}-W/2,${cy}-${h}/2,W,${h}),true);return 1})()`);
      const check = async (tag, steps) => { for (let i = 0; i < steps; i++) { await advance(100, false);
        const c = await ev("JSON.stringify(SeoulAlive.cheeseSeen||[])"); if (JSON.parse(c).length > 1) bad.push({ tag, i, seen: c }); } };
      for (const h of [10880, 3000, 1500]) {
        const W = Math.round(1000 * h / 800);
        for (let cx = W / 2; cx < 87048; cx += W) { await view(cx, 10880 - h / 2 - (h < 10880 ? 300 : 0), h); await check(`sweep h${h} x${cx}`, h < 10880 ? 40 : 10); }
        for (let cx = 87048 - W / 2; cx > 0; cx -= W * 1.7) { await view(cx, 10880 - h / 2 - (h < 10880 ? 300 : 0), h); await check(`back h${h} x${cx}`, 15); }
      }
      const SC = { s1: [10300, 9250], s2: [23700, 9950], s3: [40420, 8950], s4: [51700, 10120], s5: [76800, 10060] };
      const order = ["s1", "s5", "s2", "s4", "s3", "s1", "s3", "s5", "s5", "s2", "s1"];
      for (const id of order) { await view(SC[id][0], SC[id][1], 1800); await check("jump " + id, 120); await view(SC[id][0], SC[id][1], 9000); await check("out " + id, 10); }
      await ev("SeoulAlive.startTour('cat')");
      const len = await ev("SeoulAlive.tourLength('cat')");
      await check("tour", Math.ceil(len * 10) + 10);
      await view(40420, 8950, 1800); await ev("SeoulAlive.setOn(false)"); await check("off", 5); await ev("SeoulAlive.setOn(true)"); await check("on", 80);
      const r = { violations: bad.length, first: bad.slice(0, 20), errors: errs.slice(0, 20) };
      console.log(JSON.stringify(r, null, 1)); writeFileSync(`${outdir}/onecat.json`, JSON.stringify(r, null, 1));
    } else if (preset === "secrets" || preset === "secrets-desk") {
      // Each secret: hidden at the default and story zoom, revealed close up, collected by a tap (zooming only reveals).
      // Then the boat, then the album. Writes secrets.json (found order, errors, visibility per zoom).
      const errs = []; await send("Runtime.enable");
      ws.addEventListener("message", m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text + " " + (d.params.exceptionDetails.exception?.description || "").slice(0, 300));
        if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errs.push(d.params.args.map(a => a.value || a.description).join(" ").slice(0, 300)); });
      const view = (cx, cy, h) => ev(`(()=>{const v=__viewer,W=innerWidth*${h}/innerHeight;v.viewport.fitBounds(v.viewport.imageToViewportRectangle(${cx}-W/2,${cy}-${h}/2,W,${h}),true);return 1})()`);
      await ev("localStorage.setItem('seoulHuntIntro','1');1");
      await ev("(()=>{const s=document.createElement('style');s.id='noStamp';s.textContent='.pose .huntStamp,.pose #huntToast,.pose #huntCard{display:none!important}';document.head.appendChild(s);return 1})()");
      for (let i = 0; i < 30; i++) await advance(100, false);
      await shot(`${outdir}/chip.png`, "png");
      await ev("SeoulAlive.huntUI.open();1"); await advance(300);
      await ev("(()=>{const b=[...document.querySelectorAll('#huntBook .hb')];b[1]&&b[1].click();const c=[...document.querySelectorAll('#huntBook .hb')];c[3]&&c[3].click();return 1})()");
      await ev("(()=>{const c=[...document.querySelectorAll('#huntBook .hb')];c[3]&&c[3].click();return 1})()"); await advance(300);
      await shot(`${outdir}/album_empty.png`, "png"); await ev("SeoulAlive.huntUI.close();1"); await advance(300);
      const only = (process.env.SEC_ONLY || "").split(",").filter(Boolean);
      const ids = JSON.parse(await ev("JSON.stringify(SeoulAlive.SEC)")).filter(i => !only.length || only.includes(i)); const rep = {};
      for (const id of ids) {
        const b = JSON.parse(await ev(`JSON.stringify(SeoulAlive.secretBox('${id}'))`)), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        // story: the closest story framing for this window (the reveal band starts 12% above it, or at 0.275 CSS px per image px)
        const band = JSON.parse(await ev("JSON.stringify(SeoulAlive.revealBand())")), hStory = Math.min(10880, P.h * 1.12 / band[0]);
        const hClose = P.h / Math.max(band[1] * 1.15, 0.5), out = [];
        for (const [zn, h] of [["default", 10880], ["story", hStory], ["close", hClose]]) {
          await view(cx, Math.min(Math.max(cy, h / 2), 10880 - h / 2), h);
          if (zn === "close") { for (let i = 0; i < 14; i++) await advance(100, i % 7 === 6); await shot(`${outdir}/${id}_reveal.png`, "png"); }
          for (let i = 0; i < (zn === "close" ? 10 : 6); i++) await advance(100, i % 5 === 4);
          await shot(`${outdir}/${id}_${zn}.png`, "png");
          out.push([zn, await ev(`SeoulAlive.hunt.found.has('${id}')`)]);
        }
        // a posed frame for the strip: page clock nudged to a moment where the secret shows well
        const POSE = { moon: 0.5, sansin: 6, dragon: 6.75, paw: 2.5, robe: 7, turtle: 3.1, imugi: 6, dokk: 3.5, magpie: 0.5, gumiho: 4.0 };
        await ev(`(()=>{SeoulAlive.ambientT=${POSE[id]}-performance.now()/1000;return 1})()`);
        await ev("document.body.classList.add('pose');1"); await advance(0); await shot(`${outdir}/${id}_pose.png`, "png");
        await ev("document.body.classList.remove('pose');SeoulAlive.ambientT=0;1");
        rep[id] = out; console.log(id, JSON.stringify(out));
      }
      await view(83000, 5900, 1500); for (let i = 0; i < 60; i++) { await advance(100, i % 30 === 29); if (i % 30 === 29) await shot(`${outdir}/boat_${i}.png`, "png"); }
      await view(43500, 5440, 10880); await advance(100);
      await ev("SeoulAlive.huntUI.open();1"); await advance(800); await shot(`${outdir}/album.png`, "png");
      const r = { found: JSON.parse(await ev("JSON.stringify([...SeoulAlive.hunt.found])")), rep, errors: errs.slice(0, 20) };
      console.log(JSON.stringify({ found: r.found.length, errors: errs.length })); writeFileSync(`${outdir}/secrets.json`, JSON.stringify(r, null, 1));
    } else if (preset === "find") {
      // A player's find, as frames: from the opening view, zoom in on a secret (FIND, default sansin), hold until the
      // stamp, open the album from the chip, then tap the found slot to fly back.
      let n = 0; const dt = 1000 / FPS, f = () => `${outdir}/f${String(n++).padStart(5, "0")}.jpg`;
      const id = process.env.FIND || "sansin";
      await ev("localStorage.setItem('seoulHuntIntro','1');1");
      const b = JSON.parse(await ev(`JSON.stringify(SeoulAlive.secretBox('${id}'))`)), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const from = JSON.parse(await ev("JSON.stringify(SeoulAlive.curCam())")), to = { cx, cy, h: P.h / 0.95 };
      for (let i = 0; i < FPS * 1.2; i++) { await advance(dt); await shot(f()); }
      const N = FPS * 4.5;
      for (let i = 0; i <= N; i++) {
        const u = i / N, e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2, h = Math.exp(Math.log(from.h) + (Math.log(to.h) - Math.log(from.h)) * e);
        const k = (from.h - h) / (from.h - to.h); const c = { cx: from.cx + (to.cx - from.cx) * k, cy: Math.min(Math.max(from.cy + (to.cy - from.cy) * k, h / 2), 10880 - h / 2), h };
        await ev(`SeoulAlive.camFit(${JSON.stringify(c)});1`); await advance(dt); await shot(f());
      }
      for (let i = 0; i < FPS * 3.6; i++) { await advance(dt); await shot(f()); }
      await ev("document.getElementById('huntChip').click();1");
      for (let i = 0; i < FPS * 3; i++) { await advance(dt); await shot(f()); }
      await ev("(()=>{const g=document.querySelector('#huntBook .slot.got');g&&g.scrollIntoView({block:'center'});return 1})()");
      for (let i = 0; i < FPS * 1; i++) { await advance(dt); await shot(f()); }
      await ev("document.querySelector('#huntBook .slot.got').click();1");
      for (let i = 0; i < FPS * 3.5; i++) { await advance(dt); await shot(f()); }
      console.log("frames", n, "found", await ev(`SeoulAlive.hunt.found.has('${id}')`));
    } else if (preset === "cues") {
      // Every cue state, and a luminance check: each view is shot with the life layer and without it (same page
      // time), for scripts/lum_check.py. Views: each secret at mid zoom with the near-miss cue running, each secret
      // close up at its find (stamp), and the album with hints.
      const view = (cx, cy, h) => ev(`(()=>{const v=__viewer,W=innerWidth*${h}/innerHeight;v.viewport.fitBounds(v.viewport.imageToViewportRectangle(${cx}-W/2,${cy}-${h}/2,W,${h}),true);return 1})()`);
      await ev("(()=>{const s=document.createElement('style');s.textContent='.huntStamp,.huntBig,#huntToast,#huntCard{display:none!important}';document.head.appendChild(s);return 1})()");
      // the secret's own drawing is allowed to differ from the painting: its box (device px) goes next to the pair
      const boxOut = async (name, id) => { if (!id) return; const r = await ev(`(()=>{const b=SeoulAlive.secretBox('${id}'),v=__viewer,d=devicePixelRatio;
        const p=v.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(b.x,b.y)),q=v.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(b.x+b.w,b.y+b.h));
        return JSON.stringify([p.x*d,p.y*d,q.x*d,q.y*d])})()`); writeFileSync(`${outdir}/${name}_box.json`, r); };
      const pair = async (name, id) => { await boxOut(name, id); await advance(0); await sleep(150); await shot(`${outdir}/${name}_on.png`, "png"); await ev("document.getElementById('alive').style.visibility='hidden';1"); await sleep(250); await ev("__tick(0)"); await sleep(150); await shot(`${outdir}/${name}_off.png`, "png"); await ev("document.getElementById('alive').style.visibility='';1"); await advance(0); };
      await ev("localStorage.setItem('seoulHuntIntro','1');1"); for (let i = 0; i < 20; i++) await advance(100, false);
      // the rest of the life layer, at story and close zoom, as it runs on its own
      for (const [name, cx, cy] of [["s1", 10350, 9350], ["s3", 40420, 8850], ["s5", 76800, 10080], ["boat", 83000, 5900], ["bus", 13700, 7600], ["tower", 62000, 1300]])
        for (const [zn, h] of [["story", 1700], ["close", 800]]) { await view(cx, Math.min(cy, 10880 - h / 2), h); for (let i = 0; i < 40; i++) await advance(100, i % 10 === 9); await pair(`life_${name}_${zn}`); }
      const ids = JSON.parse(await ev("JSON.stringify(SeoulAlive.SEC)"));
      for (const id of ids) {
        const b = JSON.parse(await ev(`JSON.stringify(SeoulAlive.secretBox('${id}'))`)), cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        const hm = P.h / 0.3; await view(cx, Math.min(Math.max(cy, hm / 2), 10880 - hm / 2), hm);
        for (let i = 0; i < 25; i++) await advance(100, i % 5 === 4);          // camera at rest: the cue fires
        await ev(`(()=>{const h=SeoulAlive.hunt;h.cueShown['${id}']=performance.now()/1000+(SeoulAlive.ambientT||0)-0.5;return 1})()`);
        await pair(`${id}_near`, id);
        await view(cx, Math.min(Math.max(cy, P.h / 1.9), 10880 - P.h / 1.9), P.h / 0.95);
        for (let i = 0; i < 12; i++) await advance(100, i % 6 === 5);
        await ev(`SeoulAlive.hunt.find('${id}');1`); for (let i = 0; i < 4; i++) await advance(100);
        await shot(`${outdir}/${id}_found.png`, "png");
        for (let i = 0; i < 25; i++) await advance(100, i % 5 === 4);
        await pair(`${id}_close`, id);
      }
      await ev("localStorage.removeItem('seoulSecrets');SeoulAlive.hunt.found.clear();SeoulAlive.hunt.warm={sansin:true};SeoulAlive.huntUI.open();1"); await advance(400);
      await shot(`${outdir}/album_hint.png`, "png"); await ev("SeoulAlive.huntUI.close();1");
      console.log("cues done");
    } else if (preset === "chip") {
      for (let i = 0; i < 140; i++) { await advance(100); if (i % 10 === 0) await shot(`${outdir}/c${String(i).padStart(3, "0")}.jpg`); }
    } else {
      let n = 0; const dt = 1000 / FPS; const f = i => `${outdir}/f${String(i).padStart(5, "0")}.jpg`;
      if (P.intro) {   // the unroll runs on its own clock; capture until it hands over
        while (await ev("document.body.classList.contains('intro')") && n < FPS * 12) { await advance(dt); await shot(f(n++)); }
        console.log("intro frames", n);
      }
      // video: put the balloon in the sky over the S3 -> S4 flight
      const len = await ev(`SeoulAlive.tourLength('${P.tour}', ${JSON.stringify(P.opts || null)})`);
      if (P.opts && P.intro) await ev(`(()=>{const b=SeoulAlive.balloon; b.state='fly'; b.t=${P.opts.balloonT || 22.5}; return 1})()`);
      await ev(`SeoulAlive.startTour('${P.tour}', ${JSON.stringify(P.opts || null)})`);
      const N = Math.round((len + 0.6) * FPS);
      for (let i = 0; i < N; i++) { await advance(dt); await shot(f(n++)); if (i % 150 === 0) console.log(i, "/", N); }
      console.log("frames", n, "tour seconds", len);
    }
  }
} finally { try { ws?.close(); } catch (e) {} cleanup(); }
