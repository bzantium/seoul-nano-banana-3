// Music: a background loop per time of day (dawn, day, evening, night, by where the view is on the scroll),
// Cheese's theme while her day plays, and a short sting for each folk tale found (the loop dips under it).
// Made with Lyria. Sound starts at the visitor's first tap or key (browsers block sound before that) and is
// remembered as on or off. A round button under the menu button switches it. Self-contained: own strings
// and styles; files under alive/music/.
(() => {
  const S = {
    ko: { on: "소리 끄기", off: "소리 켜기" }, en: { on: "Sound off", off: "Sound on" },
    ja: { on: "音を消す", off: "音を出す" }, "zh-Hans": { on: "关闭声音", off: "打开声音" }, es: { on: "Silenciar", off: "Activar sonido" },
  };
  const L = () => { const l = document.documentElement.lang || "ko"; return S[l] || S[l.split("-")[0]] || S.en; };
  const q = new URLSearchParams(location.search);
  const LS = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const W = 87048;                                   // painting width in image pixels
  const ZONES = [[0.15, "dawn"], [0.55, "day"], [0.77, "evening"], [1.01, "night"]];   // matches the timeline's colours
  const LOOP_GAIN = 0.55, STING_GAIN = 0.9, DUCK = 0.25, FADE = 3;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC || q.get("music") === "0") return;

  let ctx = null, master = null, unlocked = false;
  let on = LS.get("seoulSound") !== "off";            // default on, after the first tap
  // Two players take turns: the one fading in gets the new file. Both are started inside the first tap, since
  // browsers (iOS above all) only let an audio element play later if it first played during a user gesture.
  const P = [];                                       // { el, gain, name }
  let cur = null, want = null, wantSince = 0, duckUntil = 0;
  const url = name => `alive/music/${name === "cheese" ? name : "bgm_" + name}.mp3`;
  const SILENT = "data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA";   // 50 ms of silence
  function player() {
    const el = new Audio(); el.loop = true; el.preload = "auto"; el.crossOrigin = "anonymous";
    const gain = ctx.createGain(); gain.gain.value = 0; ctx.createMediaElementSource(el).connect(gain).connect(master);
    return { el, gain, name: null };
  }
  const active = () => P.find(p => p.name === cur);
  function ramp(g, v, s) { const t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + s); }
  function switchTo(name) {
    if (cur === name || !P.length) return;
    const old = active(), n = P.find(p => p !== old) || P[0]; cur = name;
    if (old) { ramp(old.gain.gain, 0, FADE); setTimeout(() => { if (old.name !== cur) old.el.pause(); }, FADE * 1000 + 100); }
    if (n.name !== name) { n.name = name; n.el.src = url(name); }
    n.el.play().catch(() => {});
    ramp(n.gain.gain, duckUntil > performance.now() ? LOOP_GAIN * DUCK : LOOP_GAIN, FADE);
  }

  // which loop the view calls for: Cheese's theme during her day, otherwise the time of day under the view's centre
  function target() {
    const A = window.SeoulAlive;
    if (A && A.tour && A.tour.name === "day") return "cheese";
    let x = 0; try { x = A && A.curCam ? A.curCam().cx : 0; } catch (e) {}
    const f = x / W; for (const [z, n] of ZONES) if (f < z) return n;
    return "night";
  }
  function tick() {
    if (unlocked && on && !document.hidden) {
      const t = target(), now = performance.now();
      if (t !== want) { want = t; wantSince = now; }
      // a new time of day takes over after the view has stayed in it a moment (no flapping at a boundary)
      if (want !== cur && (cur === null || want === "cheese" || cur === "cheese" || now - wantSince > 1500)) switchTo(want);
    }
    setTimeout(tick, 500);
  }

  // stings: decoded once each (short files), played over the loop while it dips
  const stings = {};
  async function sting(id) {
    if (!unlocked || !on) return;
    const name = "tale_" + id.replace(/^sec_/, "");
    try {
      const buf = stings[name] || (stings[name] = await fetch(`alive/music/${name}.mp3`).then(r => r.arrayBuffer()).then(b => new Promise((ok, no) => ctx.decodeAudioData(b, ok, no))));
      const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; g.gain.value = STING_GAIN; s.connect(g).connect(master);
      const l = active(); duckUntil = performance.now() + buf.duration * 1000;
      if (l) ramp(l.gain.gain, LOOP_GAIN * DUCK, 0.4);
      // when the sting ends, lift whichever loop is playing then (it may have changed meanwhile); a later sting owns the lift
      setTimeout(() => { const a = active(); if (performance.now() >= duckUntil - 50 && a) ramp(a.gain.gain, LOOP_GAIN, 1.5); }, buf.duration * 1000);
      s.start();
    } catch (e) {}
  }

  function start() {
    if (unlocked) return;
    try { ctx = new AC(); } catch (e) { return; }
    ctx.onstatechange = paint; master = ctx.createGain(); master.gain.value = on ? 1 : 0; master.connect(ctx.destination);
    unlocked = true; ctx.resume && ctx.resume();
    for (let i = 0; i < 2; i++) P.push(player());
    const first = target(); cur = null; P[0].name = first; P[0].el.src = url(first);       // the first loop starts in the gesture itself
    P[0].el.play().catch(() => {}); P[1].el.src = SILENT; P[1].el.play().then(() => P[1].el.pause()).catch(() => {});
    cur = first; want = first; ramp(P[0].gain.gain, LOOP_GAIN, FADE);
    // iOS keeps a context silent until a sound starts inside the gesture: a one-sample buffer does it
    try { const b = ctx.createBuffer(1, 1, 22050), s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0); } catch (e) {}
    paint();
  }
  function setOn(v) {
    on = v; LS.set("seoulSound", v ? "on" : "off");
    if (v && !unlocked) start();
    setTimeout(paint, 400);
    if (ctx) { ramp(master.gain, v ? 1 : 0, 0.4); if (v) { ctx.resume && ctx.resume(); const a = active(); if (a) a.el.play().catch(() => {}); } else setTimeout(() => { if (!on) for (const p of P) p.el.pause(); }, 450); }
    paint();
  }
  addEventListener("visibilitychange", () => {
    if (!ctx) return;
    if (document.hidden) { for (const p of P) p.el.pause(); ctx.suspend && ctx.suspend(); }
    else if (on) { ctx.resume && ctx.resume(); const a = active(); if (a) a.el.play().catch(() => {}); }
  });
  // Sound starts at a tap or key. A touch counts as a user gesture only when the finger lifts (pointerup, touchend,
  // click), not when it lands, so listen for those too; and keep listening until sound really plays, since a drag
  // that turned into a pan may not count either.
  const running = () => !!(ctx && ctx.state === "running" && active() && !active().el.paused);
  function kick() {
    if (!on) return;
    if (!unlocked) start();
    else { ctx.resume && ctx.resume(); const a = active(); if (a && a.el.paused) a.el.play().catch(() => {}); }
    setTimeout(settle, 400);
  }
  const GESTURES = ["pointerdown", "pointerup", "touchend", "click", "keydown"];
  function settle() { paint(); if (running()) for (const g of GESTURES) removeEventListener(g, gesture, true); }
  const gesture = e => { if (e.target && e.target.closest && e.target.closest("#sound")) return; kick(); };   // the button handles its own tap
  for (const g of GESTURES) addEventListener(g, gesture, true);

  // the button: under the menu button, hidden during the unroll like the other corner buttons
  const css = document.createElement("style");
  css.textContent = `#sound{position:fixed;top:calc(62px + var(--st,0px));right:calc(10px + var(--sr,0px));z-index:8;width:44px;height:44px;border-radius:50%;border:0;padding:0;
background:rgba(28,26,23,.55);color:#efe6d2;display:grid;place-items:center;cursor:pointer;transition:opacity .5s}
#sound svg{width:20px;height:20px} body.intro #sound{opacity:0!important;pointer-events:none}
#sound:focus-visible{outline:2px solid #ffd54a;outline-offset:2px}`;
  document.head.appendChild(css);
  const b = document.createElement("button"); b.id = "sound"; b.type = "button";
  const ICON = {
    on: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10z" fill="currentColor"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
    off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
  };
  function paint() {   // before the first tap nothing plays yet: the button offers to turn sound on
    const live = on && running(); b.innerHTML = live ? ICON.on : ICON.off; const t = live ? L().on : L().off;
    b.setAttribute("aria-label", t); b.title = t; b.setAttribute("aria-pressed", live ? "true" : "false"); }
  b.onclick = e => { e.stopPropagation(); if (on && !running()) { kick(); return; } setOn(!on); };   // on but silent: this tap starts it
  document.body.appendChild(b); paint();
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });

  // tale stings: chain onto the hunt's find handler once the hunt is up
  (function hook() {
    const h = window.SeoulAlive && window.SeoulAlive.hunt;
    if (!h || !h.onFound) { setTimeout(hook, 300); return; }
    const orig = h.onFound; h.onFound = (id, x, y) => { orig(id, x, y); sting(id); };
  })();
  tick();
  window.SeoulMusic = { setOn, get on() { return on; }, get playing() { return cur; },
    get time() { const l = active(); return l ? +l.el.currentTime.toFixed(1) : null; }, get paused() { const l = active(); return l ? l.el.paused : null; },
    get gain() { const l = active(); return l ? +l.gain.gain.value.toFixed(2) : null; } };
})();
