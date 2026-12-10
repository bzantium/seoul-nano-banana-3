// Music: one cheerful piece that walks through the day (sunrise, busy day, golden evening, cozy night) and repeats,
// Cheese's theme while her day plays, a short sting for each folk tale found (the music dips under it), and a cue as
// the scroll opens. Made with Lyria. The piece starts at the part for the time of day in view and then plays straight
// through; moving the view never restarts or jumps it. Sound starts at the visitor's first tap or key (browsers block
// sound before that) and is remembered as on or off. A button under the menu button switches it. Self-contained: own
// strings and styles; files under alive/music/.
(() => {
  const S = {
    ko: { on: "음소거", off: "소리 켜기", tap: "탭해서 두루마리 펼치기", isOn: "소리 켜짐", isOff: "소리 꺼짐" }, en: { on: "Mute", off: "Sound on", tap: "Tap to unroll the scroll", isOn: "Sound on", isOff: "Sound off" },
    ja: { on: "ミュート", off: "音を出す", tap: "タップして巻物を広げる", isOn: "音あり", isOff: "音なし" }, "zh-Hans": { on: "静音", off: "打开声音", tap: "点击展开画卷", isOn: "声音开", isOff: "声音关" }, es: { on: "Silenciar", off: "Activar sonido", tap: "Toca para desenrollar el pergamino", isOn: "Sonido activado", isOff: "Sonido desactivado" },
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
  // Two players take turns: the one fading in gets the new file or the new place in the piece. Both are started
  // inside the first tap, since browsers (iOS above all) only let an audio element play later if it first played
  // during a user gesture.
  const SEC = { dawn: 0, day: 30, evening: 62, night: 97 };      // where each time of day starts in day.mp3 (s)
  const P = [];                                       // { el, gain, name }
  let act = null, cur = null, duckUntil = 0;
  const url = name => `alive/music/${name}.mp3`;
  const SILENT = "data:audio/wav;base64,UklGRrQBAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YZABAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA";   // 50 ms of silence
  function player() {
    const el = new Audio(); el.loop = true; el.preload = "auto"; el.crossOrigin = "anonymous";
    const gain = ctx.createGain(); gain.gain.value = 0; ctx.createMediaElementSource(el).connect(gain).connect(master);
    return { el, gain, name: null };
  }
  const active = () => act;
  function ramp(g, v, s) { const t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(v, t + s); }
  function seek(el, t) { if (el.readyState >= 1) el.currentTime = t; else el.addEventListener("loadedmetadata", () => { el.currentTime = t; }, { once: true }); }
  // fade the playing part out and the given file, from t seconds, in on the other player
  function playAt(name, t, fade = FADE) {
    if (!P.length) return;
    const old = act, n = P.find(p => p !== old) || P[0];
    if (old) { ramp(old.gain.gain, 0, fade); setTimeout(() => { if (old !== act) old.el.pause(); }, fade * 1000 + 100); }
    if (n.name !== name) { n.name = name; n.el.src = url(name); }
    seek(n.el, t); n.el.play().catch(() => {});
    ramp(n.gain.gain, duckUntil > performance.now() ? LOOP_GAIN * DUCK : LOOP_GAIN, fade);
    act = n; cur = name;
  }

  // the time of day under the view's centre, and which part of the piece is playing
  function zone() {
    const A = window.SeoulAlive;
    let x = 0; try { x = A && A.curCam ? A.curCam().cx : 0; } catch (e) {}
    const f = x / W; for (const [z, n] of ZONES) if (f < z) return n;
    return "night";
  }
  const partAt = t => t >= SEC.night ? "night" : t >= SEC.evening ? "evening" : t >= SEC.day ? "day" : "dawn";
  const cheese = () => { const A = window.SeoulAlive; return !!(A && A.tour && A.tour.name === "day"); };
  // The day's piece plays straight through and repeats; moving the view never moves the music (owner 12/10). Cheese's
  // theme takes over during her day, and the piece then picks up where it left off.
  let dayPos = 0;
  function tick() {
    if (unlocked && on && !document.hidden && act) {
      if (cheese()) { if (cur !== "cheese") { if (cur === "day") dayPos = act.el.currentTime; playAt("cheese", 0); } }
      else if (cur !== "day") playAt("day", dayPos);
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

  function start(delay = 0) {
    if (unlocked) return;
    try { ctx = new AC(); } catch (e) { return; }
    ctx.onstatechange = paint; master = ctx.createGain(); master.gain.value = on ? 1 : 0; master.connect(ctx.destination);
    unlocked = true; ctx.resume && ctx.resume();
    for (let i = 0; i < 2; i++) P.push(player());
    // the first part starts in the gesture itself: Cheese's theme if her day is on, else the time of day in view
    const z = zone(), ch = cheese(); P[0].name = ch ? "cheese" : "day"; P[0].el.src = url(P[0].name); seek(P[0].el, ch ? 0 : SEC[z]);
    P[0].el.play().catch(() => {}); P[1].el.src = SILENT; P[1].el.play().then(() => P[1].el.pause()).catch(() => {});
    act = P[0]; cur = P[0].name;
    if (delay) { const g = P[0].gain.gain, t = ctx.currentTime; g.setValueAtTime(0, t); g.setValueAtTime(0, t + delay); g.linearRampToValueAtTime(LOOP_GAIN, t + delay + FADE); }
    else ramp(P[0].gain.gain, LOOP_GAIN, FADE);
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
  const gesture = e => { const t = e.target;
    if (t && t.closest && (t.closest("#sound") || t.closest("#startPanel .snd") || t.closest("#introLangs"))) return;   // the opening's languages don't start sound   // these buttons handle their own tap
    if (document.getElementById("intro") && !unlocked) return;   // during the opening, only the roll's own tap starts sound (SeoulMusic.begin)
    kick(); };
  for (const g of GESTURES) addEventListener(g, gesture, true);

  // the button: under the menu button, hidden during the unroll like the other corner buttons
  const css = document.createElement("style");
  css.textContent = `#sound{position:fixed;top:calc(62px + var(--st,0px));right:calc(10px + var(--sr,0px));z-index:8;height:44px;border-radius:22px;border:0;padding:0 14px 0 12px;gap:6px;font:500 14px "ScrollUI","NotoJPSub","NotoSCSub",system-ui,sans-serif;white-space:nowrap;
background:rgba(28,26,23,.55);color:#efe6d2;display:flex;align-items:center;cursor:pointer;transition:opacity .5s}
#sound svg{width:20px;height:20px} body.intro #sound{opacity:0!important;pointer-events:none}
#sound:focus-visible{outline:2px solid #ffd54a;outline-offset:2px}`;
  document.head.appendChild(css);
  const b = document.createElement("button"); b.id = "sound"; b.type = "button";
  const ICON = {
    on: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10z" fill="currentColor"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
    off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>',
  };
  function paint() {   // before the first tap nothing plays yet: the button offers to turn sound on
    const live = on && running(); const t = live ? L().on : L().off; b.innerHTML = (live ? ICON.on : ICON.off) + "<span></span>"; b.lastChild.textContent = t;   // owner 12/10: the word beside the icon
    b.setAttribute("aria-label", t); b.title = t; b.setAttribute("aria-pressed", live ? "true" : "false");
    dispatchEvent(new Event("seoulsound")); }   // the start panel's music row follows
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
  // ---------- the opening cue (Lyria): a gayageum sweep up as the roll opens; fetched while the roll waits ----------
  let cueBytes = null, cueBuf = null;
  const fetchCue = () => cueBytes || (cueBytes = fetch("alive/music/unroll.mp3").then(r => r.arrayBuffer()).catch(() => null));
  async function playCue() {
    const t0 = performance.now();
    try {
      if (!cueBuf) { const b = await fetchCue(); if (!b) return; cueBuf = await new Promise((ok, no) => ctx.decodeAudioData(b.slice(0), ok, no)); }
      if (performance.now() - t0 > 1500) return;           // too late to match the unroll: skip it
      const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = cueBuf; g.gain.value = STING_GAIN; s.connect(g).connect(master); s.start();
    } catch (e) {}
  }

  window.SeoulMusic = {
    wantsIntro: () => { const w = on && !unlocked; if (w) fetchCue(); return w; },
    tapLabel: () => L().tap,
    // the opening's own switch (owner 12/10: sound must not surprise anyone): it only sets the choice; sound starts
    // with the roll's tap, and only if the choice is on
    introToggle() {
      const t = document.createElement("button"); t.type = "button"; t.id = "introSound";
      t.style.cssText = "display:flex;align-items:center;gap:7px;height:44px;padding:0 16px 0 13px;border-radius:22px;border:1px solid rgba(246,239,225,.3);background:rgba(246,239,225,.08);color:#f6efe1;font:500 14px 'ScrollUI','NotoJPSub','NotoSCSub',system-ui,sans-serif;cursor:pointer;white-space:nowrap";
      const draw = () => { t.innerHTML = (on ? ICON.on : ICON.off) + "<span></span>"; t.lastChild.textContent = on ? L().isOn : L().isOff;
        t.querySelector("svg").style.cssText = "width:19px;height:19px"; t.setAttribute("aria-pressed", on ? "true" : "false"); };
      t.onclick = e => { e.stopPropagation(); on = !on; LS.set("seoulSound", on ? "on" : "off"); draw(); paint(); };
      new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
      draw(); return t;
    },
    // in the opening tap: sound on, the cue plays as the roll opens, the day's music fades in behind it
    begin() { if (!on) return; start(1.2); if (ctx) playCue(); },
    unroll() {}, setOn, get on() { return on; }, get playing() { return cur; }, get part() { return act && cur === "day" ? partAt(act.el.currentTime) : null; },
    get time() { const l = active(); return l ? +l.el.currentTime.toFixed(1) : null; }, get paused() { const l = active(); return l ? l.el.paused : null; },
    get gain() { const l = active(); return l ? +l.gain.gain.value.toFixed(2) : null; } };
})();
