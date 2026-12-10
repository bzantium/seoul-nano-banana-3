/* A Day in Seoul, Alive.
 * Actors lifted out of the painting move on one canvas layered over the OpenSeadragon drawer and synced to its viewport
 * every animation frame. Everything is in 8K image coordinates of the stitched scroll.
 *   patches   : clean background drawn exactly over a lifted actor's painted pixels (only while it is away)
 *   occluders : the painting's own pixels with a matte, drawn over an actor that walks behind them (clouds, bins, poles)
 *   sprites   : cut-outs and aligned sheet atlases, stored at 2x image scale and mip-mapped on load
 * Scenes play when they come into view at a legible zoom and reset once they have been off screen. Two follow tours
 * fly the camera along Cheese's day and the balloon's flight. */
(function () {
  "use strict";
  const BASE = "alive/";
  const q = new URLSearchParams(location.search);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const LS = { get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } };
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, t) => a + (b - a) * t;
  const ease = t => t * t * (3 - 2 * t);
  const easeIO = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  const Alive = window.SeoulAlive = {
    on: true,      // the life layer runs only inside the Cheese tour (owner); free exploration is the pristine painting
    manual: false, ready: false, tour: null,
  };

  // ---------- icons: inline SVG (no subset font holds ✕ or ❚, and the browser fetched the CJK fonts looking for them) ----------
  const SVG = { x: '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" style="vertical-align:-0.5px"><path d="M1.6 1.6l6.8 6.8M8.4 1.6l-6.8 6.8" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    pause: '<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true" style="vertical-align:-0.5px"><rect x="2" y="1.5" width="2" height="7" rx=".5" fill="currentColor"/><rect x="6" y="1.5" width="2" height="7" rx=".5" fill="currentColor"/></svg>' };
  SVG.prev = '<svg width="9" height="10" viewBox="0 0 9 10" aria-hidden="true" style="vertical-align:-0.5px"><path d="M7 1.2L2 5l5 3.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  SVG.next = '<svg width="9" height="10" viewBox="0 0 9 10" aria-hidden="true" style="vertical-align:-0.5px"><path d="M2 1.2L7 5 2 8.8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  SVG.play = '<svg width="9" height="10" viewBox="0 0 9 10" aria-hidden="true" style="vertical-align:-0.5px"><path d="M2 1.2v7.6L8 5z" fill="currentColor"/></svg>';
  SVG.check = '<svg width="1em" height="1em" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.4l2.6 2.6L10 3.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const textIcon = (el, text, icon) => { el.textContent = text ? text + " " : ""; el.insertAdjacentHTML("beforeend", SVG[icon]); };
  const iconText = (el, icon, text) => { el.innerHTML = SVG[icon] + (text ? " " : ""); if (text) el.append(text); };
  // ---------- assets ----------
  let MF;
  const img = src => new Promise((res, rej) => { const i = new Image(); i.decoding = "async"; i.onload = () => res(i); i.onerror = rej; i.src = BASE + src + (MF && MF.v ? "?v=" + MF.v : ""); });
  async function mips(src) {           // halvings down to ~48 px so far-out views don't shimmer
    const lv = [{ img: src, s: 1 }];
    let w = src.width, h = src.height, s = 1, cur = src;
    while (Math.max(w, h) > 96 && lv.length < 7) {
      w = Math.max(1, Math.round(w / 2)); h = Math.max(1, Math.round(h / 2)); s /= 2;
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(cur, 0, 0, w, h);
      lv.push({ img: c, s }); cur = c;
    }
    // hand the levels over as ImageBitmaps: a graded canvas was read back on the CPU, and drawing a CPU canvas
    // re-uploads it to the GPU on every frame; a bitmap is uploaded once
    if (window.createImageBitmap) for (const l of lv) { try { l.img = await createImageBitmap(l.img); } catch (e) {} }
    return lv;
  }
  const MIPB = +(q.get("mip") || 1);    // < 1 draws Cheese from a softer mip level (tuning)
  const pick = (lv, need) => { let b = lv[0]; for (const l of lv) if (l.s >= need) b = l; return b; };
  // per-scene colour grade baked into a copy of the sprite (no ctx.filter: Safari lacks it)
  const GRADES = {
    none: null,
    dawn: { m: [0.90, 0.92, 1.0], sat: 0.85, lift: [4, 6, 12] },
    day: { m: [0.97, 0.96, 0.95], sat: 0.92, lift: [0, 0, 0] },
    rain: { m: [0.88, 0.89, 0.92], sat: 0.80, lift: [6, 8, 10] },
    late: { m: [1.0, 0.94, 0.86], sat: 0.95, lift: [6, 2, 0] },
    night: { m: [0.80, 0.70, 0.66], sat: 0.85, lift: [8, 6, 14] },
  };
  function grade(src, g) {
    if (!g) return src;
    const c = document.createElement("canvas"); c.width = src.width; c.height = src.height;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(src, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
    for (let i = 0; i < p.length; i += 4) {
      if (!p[i + 3]) continue;
      const l = 0.3 * p[i] + 0.59 * p[i + 1] + 0.11 * p[i + 2];
      for (let k = 0; k < 3; k++) p[i + k] = clamp((l + (p[i + k] - l) * g.sat) * g.m[k] + g.lift[k], 0, 255);
    }
    x.putImageData(d, 0, 0); return c;
  }
  const cache = {};
  async function sheet(name, g = "none") {
    const key = name + ":" + g;
    if (cache[key]) return cache[key];
    return (cache[key] = bake(name, g, key));
  }
  async function bake(name, g, key) {
    // per-scene atlases (name@scene) are relit offline by scripts/painted.py to the scene's light
    const m = MF.atlases[name + "@" + g] || MF.atlases[name];
    const raw = await (cache[m.src] || (cache[m.src] = img(m.src)));      // one fetch per file, even with parallel bakes
    const legacy = { s1: "dawn", s2: "day", s3: "rain", s4: "late", s5: "night" };   // atlases without a baked scene version
    return ({ lv: await mips(grade(raw, MF.atlases[name + "@" + g] ? null : GRADES[legacy[g] || g])), n: m.frames, cw: m.cell[0], ch: m.cell[1], ax: m.anchor[0], ay: m.anchor[1], st: m.scale_to_image || 0.5 });
  }
  async function still(kind, name) {
    const m = MF[kind][name];
    return { ...m, lv: await mips(await img(m.src)) };
  }

  // ---------- drawing ----------
  let v, cv, ctx, dpr = 1, T = null;
  function viewXf() {
    const O = new OpenSeadragon.Point(0, 0), X = new OpenSeadragon.Point(10000, 0);
    const p0 = v.viewport.imageToViewerElementCoordinates(O), p1 = v.viewport.imageToViewerElementCoordinates(X);
    return { s: (p1.x - p0.x) / 10000 * dpr, ox: p0.x * dpr, oy: p0.y * dpr, css: (p1.x - p0.x) / 10000 };
  }
  const onScreen = (b, m = 0) => {
    const x = b.x * T.s + T.ox, y = b.y * T.s + T.oy, w = b.w * T.s, h = b.h * T.s, M = m * cv.width;
    return x < cv.width + M && y < cv.height + M && x + w > -M && y + h > -M;
  };
  function drawStill(S, alpha = 1) {
    if (alpha <= 0) return;
    const L = pick(S.lv, T.s * S.w / S.lv[0].img.width);
    ctx.globalAlpha = alpha; ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy);
    ctx.drawImage(L.img, S.x, S.y, S.w, S.h); ctx.globalAlpha = 1;
  }
  // a sheet frame with its anchor (feet) at x,y; k = actor scale; flip = facing left
  function drawFrame(sh, f, x, y, k, o = {}) {
    const a = o.a == null ? 1 : o.a; if (a <= 0 || !sh) return;
    // below 1:1 the painting is shown from its softer pyramid levels; draw her from a level that is as soft
    const need = T.s * sh.st * k, L = pick(sh.lv, need * clamp(need, 0.5, 1) * MIPB), z = L.s;
    const sw = sh.cw * z, shh = sh.ch * z;
    ctx.save(); ctx.globalAlpha = a; ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy);
    ctx.translate(x, y); if (o.rot) ctx.rotate(o.rot);
    ctx.scale((o.flip ? -1 : 1) * k * (o.sx || 1) * sh.st, k * (o.sy || 1) * sh.st);
    ctx.drawImage(L.img, f * sw, 0, sw, shh, -sh.ax, -sh.ay, sh.cw, sh.ch);
    ctx.restore();
  }
  // contact shadow cast the way the painting's own figures cast theirs in that scene (L: offset along the ground as a
  // fraction of r, stretch, strength, softness); the painted shadows are grey-violet washes, not black
  function shadow(x, y, r, a, L = {}) {
    ctx.save(); ctx.globalAlpha = a * (L.a || 1); ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy);
    ctx.translate(x + (L.dx || 0) * r, y + (L.dy || 0) * r); ctx.scale(L.sx || 1, 0.18 * (L.sy || 1));
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r); g.addColorStop(0, "rgba(70,62,78,.9)"); g.addColorStop(L.soft || 0.35, "rgba(70,62,78,.75)"); g.addColorStop(1, "rgba(70,62,78,0)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, 7); ctx.fill(); ctx.restore();
  }

  // ---------- Cheese: a tiny keyframe language ----------
  // Each scene script is a list of segments; a segment maps local u in [0,1] to the cat's state.
  function Script() { this.segs = []; this.t = 0; }
  Script.prototype.add = function (dur, f) { this.segs.push({ t0: this.t, t1: this.t + dur, f }); this.t += dur; return this; };
  Script.prototype.at = function (t) {
    const st = { x: 0, y: 0, sh: null, f: 0, a: 1, sx: 1, sy: 1, rot: 0, flip: false, hide: false };
    const tt = clamp(t, 0, this.t - 1e-6);
    const s = this.segs.find(s => tt >= s.t0 && tt < s.t1) || this.segs[this.segs.length - 1];
    s.f(clamp((tt - s.t0) / (s.t1 - s.t0), 0, 1), st, tt - s.t0);
    return st;
  };
  const SPEED = 205, STRIDE = 200;      // image px per second and per 8-frame cycle, at actor scale 1
  function catTools(sc, k) {           // helpers bound to a script and actor scale
    let dist = 0;
    return {
      walk(a, b, flip = false) {
        const d = Math.hypot(b.x - a.x, b.y - a.y), d0 = dist; dist += d;
        sc.add(d / (SPEED * Math.sqrt(k)), (u, st) => { st.x = lerp(a.x, b.x, u); st.y = lerp(a.y, b.y, u); st.sh = "walk"; st.flip = flip;
          st.f = Math.floor(((d0 + u * d) / (STRIDE * k)) * 8) % 8; });
      },
      hop(a, b, dur, peak, sheets = ["step"], flip = false) {
        sc.add(dur, (u, st) => { st.x = lerp(a.x, b.x, u); st.y = lerp(a.y, b.y, u) - peak * 4 * u * (1 - u);
          st.sh = sheets[0]; st.f = 3; st.flip = flip; st.rot = (u - 0.45) * 0.3 * (b.y > a.y ? 1 : -1) * (flip ? -1 : 1);
          if (sheets[1]) { st.blend = { sh: sheets[1], f: 3, a: ease(clamp((u - 0.15) / 0.7, 0, 1)) }; } });
      },
      land(p, dur, flip = false) {
        sc.add(dur, (u, st) => { st.x = p.x; st.y = p.y; st.sh = "walk"; st.f = 0; st.flip = flip;
          const s = Math.sin(Math.PI * u); st.sy = 1 - 0.09 * s; st.sx = 1 + 0.05 * s; });
      },
      idle(p, dur, seq, flip = false) {   // seq: [[frame, seconds], ...] looped over dur
        const tot = seq.reduce((s, x) => s + x[1], 0);
        sc.add(dur, (u, st, e) => { st.x = p.x; st.y = p.y; st.sh = "idle"; st.flip = flip;
          let r = e % tot; for (const [f, s] of seq) { if (r < s) { st.f = f; break; } r -= s; }
          st.sy = 1 + 0.012 * Math.sin(e * 2.4); });       // breathing
      },
      stand(p, dur, sheet = "step", f = 1, flip = false) { sc.add(dur, (u, st) => { st.x = p.x; st.y = p.y; st.sh = sheet; st.f = f; st.flip = flip; }); },
      gone(dur) { sc.add(dur, (u, st) => { st.hide = true; }); },
    };
  }

  // ---------- scenes ----------
  // bbox: where the scene lives (visibility); minCss: cat must be at least this many css px tall to start
  const scenes = [];
  function catScene(o) { const s = { kind: "cat", state: "idle", t: 0, off: 0, ...o }; scenes.push(s); return s; }

  // walk to sit: the walk frame melts into the first sit frame while the body settles, instead of a one-frame pop
  function sitDown(sc, p, k, flip = false) {
    sc.add(0.42, (u, st) => { st.x = p.x; st.y = p.y; st.sh = "walk"; st.f = 0; st.flip = flip; st.blend = { sh: "idle", f: 0, a: ease(clamp(u / 0.8, 0, 1)) };
      st.sy = 1 - 0.05 * Math.sin(Math.PI * u); st.sx = 1 + 0.02 * Math.sin(Math.PI * u); });
  }
  // 치즈의 하루 walk-pasts at four street stops. Each starts as the camera sets off towards the stop, from a spot
  // the view it leaves cannot see, so the arriving camera finds her already walking; she sits facing the story.
  function buildWalks(A) {
    const W = [
      // bus stop: along the pavement in front of the shelter, sits to watch the balloon float away
      { id: "w1", k: 1.05, from: { x: 16000, y: 9985 }, to: { x: 14800, y: 9985 }, light: { dx: -0.4, sx: 1.3, a: 1.0, soft: 0.45 }, bbox: { x: 14300, y: 9500, w: 2200, h: 700 } },
      // wet street: out from behind the parked scooter on the near lane, clear of the rider's lane, sits on the far side
      { id: "w2", k: 1.0, from: { x: 38150, y: 10600 }, to: { x: 36850, y: 10600 }, light: { a: 0.55, sx: 1.1, soft: 0.1 }, bbox: { x: 36500, y: 10150, w: 1900, h: 650 },
        occ: [{ o: A.occ.occ_blue, base: 10713 }] },
      // the stall at closing time
      { id: "w3", k: 0.85, from: { x: 69780, y: 10080 }, to: { x: 69330, y: 10080 }, wait: 1.4, light: { dx: -0.3, sx: 1.2, a: 0.9, soft: 0.3 }, bbox: { x: 69100, y: 9750, w: 900, h: 450 },
        occ: [{ o: A.occ.occ_w3_man, base: 10600 }] },     // waits behind the passer-by, steps out and sits between him and the student
      // night street: along the road below the running dog, sits facing the rider with his ramen
      { id: "w4", k: 0.95, from: { x: 79900, y: 10300 }, to: { x: 78950, y: 10300 }, light: { dx: 0.15, sx: 1.2, a: 1.1, soft: 0.3 }, bbox: { x: 78700, y: 9950, w: 1400, h: 500 } },
    ];
    for (const w of W) {
      const sc = new Script(), C = catTools(sc, w.k);
      if (w.wait) sc.add(w.wait, (u, st) => { st.x = w.from.x; st.y = w.from.y; st.sh = "walk"; st.f = 0; st.flip = true; });
      C.walk(w.from, w.to, true);
      sitDown(sc, w.to, w.k, true);
      C.idle(w.to, 120, [[0, 1.6], [1, 1.8], [0, 0.8], [2, 1.4], [3, 1.2]], true);
      const walkT = Math.hypot(w.to.x - w.from.x, w.to.y - w.from.y) / (SPEED * Math.sqrt(w.k));
      catScene({ id: w.id, walk: true, script: sc, k: w.k, grade: w.id, light: w.light, bbox: w.bbox, occ: w.occ || [], hold: (w.wait || 0) + walkT + 3.5,
        cam: () => ({ cx: w.bbox.x + w.bbox.w / 2, cy: w.bbox.y, h: 2000 }) });
    }
  }
  function buildScenes(A) {
    // S1 dawn: the poster cat steps out, walks the crates and leaps into the morning mist
    {
      const k = 1.0, sc = new Script(), C = catTools(sc, k);
      const sit = A.sit, feet = { x: sit.x + 118, y: sit.y + 214 };
      sc.add(1.4, (u, st) => { st.sh = "sit"; st.x = feet.x; st.y = feet.y; st.sy = 1 + 0.025 * Math.sin(Math.PI * clamp((u - 0.55) / 0.45, 0, 1)); });
      sc.add(0.45, (u, st) => { st.x = feet.x; st.y = feet.y; st.sh = "stepP"; st.f = 1; st.under = { sh: "sit", a: 1 - ease(clamp(u / 0.35, 0, 1)) };
        const s = Math.sin(Math.PI * u); st.sx = 1 + 0.05 * s; st.sy = 1 + 0.05 * s; });
      sc.add(0.32, (u, st) => { st.x = feet.x + 6; st.y = feet.y; st.sh = "stepP"; st.f = 2; st.sy = 1 - 0.04 * Math.sin(Math.PI * u); });
      const P = [{ x: 9700, y: 9302 }, { x: 9925, y: 9302 }, { x: 10075, y: 9252 }, { x: 10720, y: 9252 }, { x: 11040, y: 10070 }];
      C.hop({ x: feet.x + 6, y: feet.y }, P[0], 0.55, 70, ["stepP", "step"]);   // poster style melts into the painted cat mid-leap
      C.land(P[0], 0.16);
      C.walk(P[0], P[1]); C.hop(P[1], P[2], 0.36, 40); C.land(P[2], 0.12);
      C.walk(P[2], P[3]);
      C.stand(P[3], 0.35, "step", 2);
      C.hop(P[3], P[4], 0.7, 120);
      C.gone(0.5);
      catScene({ id: "s1", script: sc, k, grade: "s1", light: { dx: -0.25, sx: 1.15, a: 0.9 }, bbox: { x: 9200, y: 8700, w: 2600, h: 1700 }, startDelay: 0.6,
        patches: [{ p: A.patches.poster, when: st => st.sh !== "sit" }], occ: [{ o: A.occ.occ_s1_cloud, base: 1e9 }],
        cam: (st, t) => ({ cx: clamp(st.hide ? 10900 : st.x + 200, 9900, 10700), cy: 9250, h: 2000 }), restart: true });
    }
    // S2 late morning, Cheonggyecheon: out of the cloud, up the path, sits to watch the stream
    {
      const k = 1.0, sc = new Script(), C = catTools(sc, k);
      // out of the swirl cloud at the lower left, up the path, sits on the open path short of the walker's shadow
      const P = [{ x: 23200, y: 10330 }, { x: 23450, y: 10170 }, { x: 23640, y: 10040 }];
      C.walk(P[0], P[1]); C.walk(P[1], P[2]);
      sitDown(sc, P[2], k);
      C.idle(P[2], 60, [[0, 1.6], [1, 1.8], [0, 0.8], [2, 1.4], [3, 1.2]]);
      catScene({ id: "s2", script: sc, k, grade: "s2", light: { dx: -0.5, dy: -0.1, sx: 1.35, a: 1.1, soft: 0.5 }, bbox: { x: 22800, y: 9300, w: 2300, h: 1500 }, startDelay: 0.3, hold: 7.5,
        occ: [{ o: A.occ.occ_s2_cloud, base: 1e9 }, { o: A.occ.occ_s2_rocks, base: 10440 }],
        cam: st => ({ cx: clamp(st.x + 150, 23450, 23850), cy: 9950, h: 2000 }) });
    }
    // S3 noon shower: sheltering under the kimbap stall awning next to the two kids sharing a hotteok
    {
      const k = 0.78, sc = new Script(), C = catTools(sc, k);
      // steps out from behind the two kids onto the tray stack and sits out the shower there
      const p0 = { x: 40235, y: 8893 }, p = { x: 40448, y: 8893 };
      sc.add(0.5, (u, st) => { st.x = p0.x; st.y = p0.y; st.sh = "walk"; st.f = 0; });
      C.walk(p0, p);
      sitDown(sc, p, k);
      C.idle(p, 120, [[1, 1.4], [0, 0.9], [2, 1.6], [0, 0.7], [1, 1.2], [3, 1.0]]);
      catScene({ id: "s3", script: sc, k, grade: "s3", light: { a: 0.55, sx: 1.1, soft: 0.1 }, bbox: { x: 40150, y: 8550, w: 700, h: 500 }, hold: 7, startDelay: 0.3,
        occ: [{ o: A.occ.occ_kids, base: 9090 }],
        cam: st => ({ cx: 40420, cy: 8950, h: 1700 }) });
    }
    // S4 afternoon by the Han: watches the kites, then trots off into the cloud
    {
      const k = 0.65, sc = new Script(), C = catTools(sc, k);
      // sits on the grass watching the kites, trots along the strip above the swirl and leaps down into it
      const pin = { x: 51540, y: 10560 }, p0 = { x: 51430, y: 10345 }, p1 = { x: 51640, y: 10372 }, p2 = { x: 51730, y: 10540 };
      sc.add(0.4, (u, st) => { st.x = pin.x; st.y = pin.y; st.sh = "step"; st.f = 3; st.flip = true; });
      C.hop(pin, p0, 0.6, 90, ["step"], true);          // up out of the swirl onto the grass
      C.land(p0, 0.16, true);
      C.stand(p0, 0.3, "step", 1);
      C.idle(p0, 3.4, [[1, 1.8], [0, 0.6], [3, 1.0]]);
      C.stand(p0, 0.4, "step", 1);
      C.walk(p0, p1);
      C.stand(p1, 0.3, "step", 2);
      C.hop(p1, p2, 0.6, 70);
      C.gone(0.5);
      catScene({ id: "s4", script: sc, k, grade: "s4", light: { dx: -0.4, sx: 1.3, a: 1.0, soft: 0.45 }, bbox: { x: 50600, y: 9700, w: 1900, h: 1000 }, startDelay: 0.3,
        occ: [{ o: A.occ.occ_s4_cloud, base: 1e9 }], cam: st => ({ cx: clamp((st.hide ? 51700 : st.x) + 100, 51450, 51800), cy: 10150, h: 1500 }), restart: true });
    }
    // S5 night: from behind the bin to the girl's open arms, then the painted hug returns
    {
      const k = 1.0, sc = new Script(), C = catTools(sc, k);
      // owner 12/09: she used to cross the bin's and the pole's foot lines while overlapping them, so she flipped from
      // behind to in front mid-body and seemed to walk through them. Now she stays behind both (feet above y 10305)
      // until she is clear of the pole and the bag (left edge about x 76809), and only then steps forward to the girl.
      const P = [{ x: 77140, y: 10290 }, { x: 76990, y: 10297 }, { x: 76735, y: 10301 }, { x: 76690, y: 10338 }];
      sc.add(0.8, (u, st) => { st.x = P[0].x; st.y = P[0].y; st.sh = "walk"; st.f = 0; st.flip = true; });
      C.walk(P[0], P[1], true); C.walk(P[1], P[2], true); C.walk(P[2], P[3], true);
      C.stand(P[3], 0.5, "step", 2, true);
      C.hop(P[3], { x: 76600, y: 10170 }, 0.42, 60, ["step"], true);
      sc.add(0.28, (u, st) => { st.x = 76590; st.y = 10165; st.sh = "step"; st.f = 3; st.flip = true; st.a = 1 - ease(u); st.hug = ease(clamp(u * 1.4, 0, 1)); });
      sc.add(30, (u, st) => { st.hide = true; st.hug = 1; });
      catScene({ id: "s5", script: sc, k, grade: "s5", light: { dx: 0.15, sx: 1.2, a: 1.1, soft: 0.3 }, bbox: { x: 76200, y: 9700, w: 1200, h: 800 }, arm: true,
        patches: [{ p: A.patches.girl, alpha: st => 1 - (st.hug || 0) }],
        occ: [{ o: A.occ.occ_bin, base: 10305 }, { o: A.occ.occ_pole, base: 10336 }],
        cam: st => ({ cx: clamp(st.hide ? 76650 : st.x - 120, 76650, 76950), cy: 10060, h: 1700 }), hold: 8.5 });
    }
  }

  // ---------- balloon: one balloon through the day ----------
  // The painting has the yellow balloon in the kids' hands at the bus stop, five more times in the sky through the day
  // and caught on the Namsan Tower antenna at sunset. Free exploration: let go at the bus stop it rises (sway, string
  // swing, a little shrink, no fade) and leaves through the painting's top edge; each later painted balloon is lifted out
  // and floats in place (bob, sway, a slow drift), the same balloon seen at a later hour. Balloon tour: one live balloon
  // flies waypoint to waypoint on a curving path and settles exactly onto each painted pose for a beat, ending on the
  // antenna. Only one balloon is ever on screen: painted ones near the flying one are hidden behind their patches.
  const balloon = { state: "idle", t: 0, off: 0 };
  const BAL_HEADS = { balloon: [13564, 8460, 245], bal_w1: [15163, 2460, 80], bal_w2: [21812, 1699, 193], bal_w3: [30984, 682, 231],
                      bal_w4: [44554, 2710, 91], bal_w5: [56050, 2826, 100], balloon_tower: [62038, 1320, 104] };
  function buildBalloon(A) {
    const S = A.balloon, E = A.balloonTower;
    const wp = ["balloon", "bal_w1", "bal_w2", "bal_w3", "bal_w4", "bal_w5", "balloon_tower"].map((n, i) => {
      const spr = n === "balloon" ? S : n === "balloon_tower" ? E : A.bal[n], [hx, hy, hw] = BAL_HEADS[n];
      const patch = n === "balloon" ? A.patches.bus : n === "balloon_tower" ? A.patches.tower : A.patches[n];
      return { n, i, spr, patch, head: { x: hx, y: hy }, hw, a: 1, box: { x: spr.x - 120, y: spr.y - 120, w: spr.w + 240, h: spr.h + 240 } };
    });
    const head0 = wp[0].head, head1 = wp[6].head, HOLD0 = 1.2, RISE = 7.5;
    Object.assign(balloon, { S, E, wp, head0, head1, HOLD0, RISE, DUR: RISE,
      bbox0: wp[0].box, bbox1: wp[6].box,
      riseBox: { x: head0.x - 500, y: -900, w: 1700, h: head0.y + 1300 },
      at(t) {           // free flight from the bus stop: rest, then up and out through the top edge
        if (t < HOLD0) return { p: head0, k: 1, rot: 0, a: 1, start: 1 };
        const e = t - HOLD0, u = clamp(e / RISE, 0, 1);
        const up = (head0.y + 700) * (0.35 * u * u + 0.65 * u * (0.6 + 0.4 * u));     // lifts off gently, then climbs
        const drift = 380 * (1 - Math.exp(-e / 3)) + Math.sin(e * 0.8) * 55;          // breeze dying away, slow weave
        const sway = (Math.sin(e * 1.7) * 0.08 + Math.sin(e * 0.63 + 1) * 0.05) * (0.4 + 0.6 * clamp(e / 1.5, 0, 1));
        return { p: { x: head0.x + drift, y: head0.y - up }, k: lerp(1, 0.72, ease(u)), rot: sway, a: 1, u };
      } });
  }
  // draw a balloon sprite with its head at p, scaled so the head is hw wide, rotated about the head (the string swings)
  function drawBal(w, p, hw, rot, a) {
    if (a <= 0.01) return;
    const S = w.spr, k = hw / w.hw, Ls = pick(S.lv, T.s * S.w * k / S.lv[0].img.width);
    ctx.save(); ctx.globalAlpha = a; ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy);
    ctx.translate(p.x, p.y); ctx.rotate(rot); ctx.scale(k, k);
    ctx.drawImage(Ls.img, S.x - w.head.x, S.y - w.head.y, S.w, S.h); ctx.restore();
  }
  // ---------- rider: pulls away from the kerb and stops a little further up the street ----------
  // A short eased ride along the road (no long straight slide, no fading out in the open). He stays at his new spot
  // until the street is off screen, then quietly resets.
  const rider = { state: "idle", t: 0, off: 0, LOOP: 1e9 };
  function riderAt(t) {
    const T0 = 1.2, D = 3.0, DX = 470, DY = -60;
    const u = clamp((t - T0) / D, 0, 1), e = u * u * (3 - 2 * u), de = 6 * u * (1 - u) / D;
    // a gentle bend: drifts up the street first, then straightens
    const bend = Math.sin(Math.PI * u) * -18;
    return { dx: DX * e, dy: DY * e + bend, a: 1, sp: DX * de, lean: -0.035 * Math.sin(Math.PI * u), moving: t >= T0 };
  }
  function drawRider(st, A) {
    const R = A.rider, L = pick(R.lv, T.s * R.w / R.lv[0].img.width);
    const bob = st.sp > 20 ? Math.sin(rider.t * 22) * 2 : 0;
    if (!skipOn("shadow")) shadow(36700 + st.dx, 10115 + st.dy, 470, 0.42, { sx: 1.15 });
    ctx.save(); ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy);
    const px = R.x + R.w * 0.55 + st.dx, py = R.y + R.h * 0.95 + st.dy;     // pivot on the wheels
    ctx.translate(px, py + bob); ctx.rotate(st.lean || 0);
    ctx.drawImage(L.img, R.x - px + st.dx, R.y - py + st.dy, R.w, R.h); ctx.restore();
  }


  // ---------- ambient: rain over the shower windows, steam over two stalls ----------
  const RAIN = { x0: 34200, x1: 43200, fade: 1800 };
  let rainLv = null, steamLv = null;
  const STEAM = [{ x: 35560, y: 8640, k: 0.55 }, { x: 35270, y: 8660, k: 0.45 }, { x: 39060, y: 8560, k: 0.4 }];
  function drawRain(t) {
    if (!rainLv) return;
    const vx0 = -T.ox / T.s, vx1 = (cv.width - T.ox) / T.s, vy0 = Math.max(0, -T.oy / T.s), vy1 = Math.min(10880, (cv.height - T.oy) / T.s);
    const x0 = Math.max(RAIN.x0, vx0), x1 = Math.min(RAIN.x1, vx1); if (x1 <= x0) return;
    ctx.save(); ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy);
    ctx.beginPath(); ctx.rect(x0, 0, x1 - x0, 10880); ctx.clip();          // never over the letterbox
    for (const [size, speed, alpha] of (T.css < 0.12 ? [[2300, 2600, 0.30]] : [[2300, 2600, 0.30], [1500, 1900, 0.20]])) {
      const L = pick(rainLv, T.s * size / 1024), sw = L.img.width;
      const offY = (t * speed) % size, offX = (-t * speed * 0.18) % size;
      const STEP = 600;          // columns, so the edges can fade
      for (let cx = Math.floor(x0 / STEP) * STEP; cx < x1; cx += STEP) {
        const dEdge = Math.min(cx - RAIN.x0, RAIN.x1 - (cx + STEP));
        const a = alpha * clamp(dEdge / RAIN.fade, 0, 1); if (a <= 0.01) continue;
        ctx.globalAlpha = a;
        for (let ty = Math.floor((vy0 - offY) / size) * size + offY; ty < vy1; ty += size) {
          // source x range within the tile for this column
          let tx = cx; while (tx < cx + STEP) {
            const local = ((tx - offX) % size + size) % size, run = Math.min(size - local, cx + STEP - tx);
            ctx.drawImage(L.img, local / size * sw, 0, run / size * sw, sw, tx, ty, run, size); tx += run;
          }
        }
      }
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }
  function drawSteam(t) {
    if (!steamLv) return;
    ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy);
    for (const [i, e] of STEAM.entries()) {
      if (!onScreen({ x: e.x - 400, y: e.y - 1200, w: 800, h: 1300 })) continue;
      for (let j = 0; j < 3; j++) {           // three puffs, staggered, each rises, drifts, swells and fades
        const u = ((t / 5.5 + j / 3 + i * 0.27) % 1);
        const w = 380 * e.k * (0.8 + u * 0.7), h = w * 1344 / 756;
        const L = pick(steamLv, T.s * w / 756);
        ctx.globalAlpha = 0.42 * Math.sin(Math.PI * u) * (1 - u * 0.4);
        ctx.drawImage(L.img, e.x - w / 2 + Math.sin(t * 0.7 + j) * 30 * e.k + u * 60 * e.k, e.y - h - u * 420 * e.k, w, h);
      }
    }
    ctx.globalAlpha = 1;
  }

  // ---------- night river: the patrol boat drifts forward, its wake trailing; lamp reflections shimmer ----------
  const boat = { state: "idle", t: 0, off: 0 };
  function drawBoat(dt, now) {
    const B = A.boat, P = A.patches.water, box = { x: B.x - 700, y: B.y - 300, w: B.w + 1400, h: B.h + 800 };
    const vis = onScreen(box), legible = T.css * B.h >= 40;
    if (boat.state === "idle" && vis && legible && !bodyIntro()) { boat.state = "play"; boat.t = 0; }
    if (boat.state === "play") boat.t += dt;
    if (!vis) { boat.off += dt; if (boat.off > 2) boat.state = "idle"; } else boat.off = 0;
    if (!vis) return;
    if (boat.state === "play") {
      const D = 26, u = clamp(boat.t / D, 0, 1), e = easeIO(u);
      const dx = -330 * e, dy = -18 * e + 3 * Math.sin(now * 1.3), rot = 0.012 * Math.sin(now * 0.9);
      if (!skipOn("patch")) drawStill(P);
      const L = pick(B.lv, T.s * B.w / B.lv[0].img.width), z = L.s;
      // the boat's own painted wake travels with it; the water it leaves behind is the clean patch
      ctx.save(); ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy);
      ctx.translate(B.x + B.w * 0.45 + dx, B.y + B.h * 0.8 + dy); ctx.rotate(rot);
      ctx.drawImage(L.img, 0, 0, B.w * z, B.h * z, -B.w * 0.45, -B.h * 0.8, B.w, B.h); ctx.restore();
    }
    // shimmer on the warm reflections only: strips sway a few px and breathe
    const S = A.shim; if (S && onScreen(S) && T.css >= 0.08 && !skipOn("shim")) {
      const L = pick(S.lv, T.s * S.w / S.lv[0].img.width), z = L.s, N = 24, hh = S.h / N;
      ctx.save(); ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy);
      for (let i = 0; i < N; i++) {
        ctx.globalAlpha = 0.28 + 0.22 * Math.sin(now * 2.7 + i * 1.9);
        ctx.drawImage(L.img, 0, i * hh * z, S.w * z, hh * z, S.x + 5 * Math.sin(now * 1.8 + i * 0.8), S.y + i * hh, S.w, hh);
      }
      ctx.restore();
    }
  }

  // ---------- secrets: ten small surprises that appear only when zoomed in close ----------
  // Revealed between 55% and 80% of 1:1 (CSS px per image px), so nothing shows at the default or story zoom. A secret
  // counts as found after about 1.5 s revealed and in view, or at once when tapped. Found ids live in localStorage.
  // ten secrets from Korean folk tales, in scroll order (dawn to night)
  const SEC = ["magpie", "sansin", "turtle", "dragon", "imugi", "robe", "dokk", "moon", "paw", "gumiho"];
  const SECF = { magpie: "sec_magpie", sansin: "sec_sansin", turtle: "sec_turtle", dragon: "sec_dragon", imugi: "sec_imugi", robe: "sec_robe",
                 dokk: "sec_dokk", moon: "sec_rabbit", paw: "sec_paw", gumiho: "sec_gumiho" };
  const HUNT_DEFAULT = true;                // release build flips this when all ten secrets pass; ?hunt=0 / ?hunt=1 override
  const HUNT = q.get("hunt") === "1" || (HUNT_DEFAULT && q.get("hunt") !== "0");      // feature flag: the hunt is off until every secret passes visual QA
  const parseLS = (k, d, ok) => { try { const v = JSON.parse(LS.get(k) || "null"); return v != null && ok(v) ? v : d; } catch (e) { return d; } };
  // stored progress is untrusted: corrupt values fall back, ids of retired secrets (otter, bolt, window, pass) are dropped
  const hunt = { found: new Set(parseLS("seoulSecrets", [], Array.isArray).filter(id => SEC.includes(id))), seen: {}, sv: {}, near: {}, pos: {}, cueShown: {}, onFound: null, warm: {}, lastShow: {} };
  // The hunt reveal band in CSS px per image px. Owner 12/09: half the zoom it took before (was 0.55..0.8), but never at
  // the whole-scroll view or a story's own framing: on a wide screen the story framings reach about 0.5, so there the
  // band starts just above the closest story framing for this window (the same fit the base viewer uses).
  const REVEAL = [0.275, 0.4];
  let revealKey = "";
  function revealBand() {
    const key = innerWidth + "x" + innerHeight + ":" + (window.devicePixelRatio || 1) + ":" + Object.keys(STORIES).length; if (key === revealKey) return REVEAL; revealKey = key;
    let top = 0;
    try {
      const bar = document.getElementById("bar"), cap = document.getElementById("cap");
      const capH = (cap && parseFloat(cap.style.getPropertyValue("--capH"))) || 100;
      const aw = innerWidth - 12, ah = Math.max(80, innerHeight - (bar ? bar.getBoundingClientRect().height : 34) - capH - 30);
      const f = Object.values(STORIES).filter(r => r.w).map(r => Math.max(r.w * 1.25 / aw, r.h * 1.25 / ah)).sort((p, q) => p - q);
      if (f.length) { const m = f[f.length >> 1]; top = Math.max(...Object.values(STORIES).filter(r => r.w).map(r => 1 / Math.max(r.w * 1.04 / aw, r.h * 1.04 / ah, Math.min(m * 1.15, Math.max(m * 0.87, Math.max(r.w * 1.25 / aw, r.h * 1.25 / ah)))))); }
    } catch (e) {}
    // owner 12/09: on phones a secret starts to show at 20% of full size and is clear at 30%
    const phone = innerWidth < 720;
    REVEAL[0] = Math.max(phone ? 0.2 : 0.275, top * 1.12);
    REVEAL[1] = phone && REVEAL[0] <= 0.2 ? 0.3 : REVEAL[0] * 1.45;
    // the viewer stops at 1 image px per device px (maxZoomPixelRatio 1), so on a 2x screen the deepest zoom is
    // 0.5 css px per image px: the band must end below that, or a secret never counts as found there (owner 12/09)
    const maxCss = 1 / Math.max(1, window.devicePixelRatio || 1);
    if (REVEAL[1] > maxCss * 0.9) { REVEAL[1] = maxCss * 0.9; REVEAL[0] = Math.min(REVEAL[0], REVEAL[1] / 1.35); }
    return REVEAL;
  }
  Alive.revealBand = () => revealBand().slice();
  const revealAt = () => { const R = revealBand(); return smooth(R[0], R[1], T.css); };
  function smooth(a, b, x) { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function cellDraw(S, i, x, y, w, h, a) {
    if (a <= 0.01) return;
    const L = pick(S.lv, T.s * S.w * S.frames / S.lv[0].img.width), z = L.s;
    ctx.globalAlpha = a; ctx.drawImage(L.img, i * S.cw * z, 0, S.cw * z, S.ch * z, x, y, w, h);
  }
  // crossfade through a frame sequence [[frame, seconds], ...] looping at time t
  function seqDraw(S, seq, t, a, x = S.x, y = S.y, fade = 0.25) {
    const tot = seq.reduce((s, q) => s + q[1], 0); let u = ((t % tot) + tot) % tot, i = 0;
    while (u > seq[i][1]) { u -= seq[i][1]; i++; }
    const [f, d] = seq[i], nx = seq[(i + 1) % seq.length], m = clamp((u - (d - fade)) / fade, 0, 1);
    if (f >= 0) cellDraw(S, f, x, y, S.w, S.h, a * (nx[0] === f ? 1 : 1 - m));
    if (nx[0] >= 0 && nx[0] !== f && m > 0) cellDraw(S, nx[0], x, y, S.w, S.h, a * m);
  }
  const reduced2 = () => reduced.matches;
  function secretBox(id, now) {
    const S = A.sec[SECF[id]];
    if (id === "dragon") return { x: S.x + S.w * 0.1, y: S.y + S.h * 0.15, w: S.w * 0.8, h: S.h * 0.85 + S.rise };
    if ((id === "robe" && S.path && !S.hang) || id === "imugi") {      // they travel: the box is the stretch of sky or river they cross
      const [x0, y0, x1, y1] = S.path; return { x: Math.min(x0, x1) - S.w / 2, y: Math.min(y0, y1) - S.h / 2, w: Math.abs(x1 - x0) + S.w, h: Math.abs(y1 - y0) + S.h }; }
    return { x: S.x, y: S.y, w: S.w, h: S.h };
  }
  function drawSecret(id, r, now) {   // returns whether the secret is showing now (some blink or come and go)
    const S = A.sec[SECF[id]]; let vis = true;
    const held = hunt.jf === id && now - hunt.jfT < 7;         // just found: it stays on show, no hiding phase
    ctx.save(); ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy);
    if (id === "moon") {                        // a pale lunar shadow pounding rice cakes, about one beat per 0.8 s
      if (S.blend === "normal") cellDraw(S, Math.floor(now / 0.45) % S.frames, S.x, S.y, S.w, S.h, r);   // repainted into the moon's own markings
      else { ctx.globalCompositeOperation = "multiply"; cellDraw(S, Math.floor(now / 0.2) % 4, S.x, S.y, S.w, S.h, 0.55 * r); }
    } else if (id === "sansin") {
      // mist gathers, the spirit and his tiger stand in it, the mist thins, then it closes over them again (12 s)
      const u = held ? 6 : now % 12, fig = smooth(1.5, 3.5, u) * (1 - smooth(9.5, 11.5, u)), mist = smooth(0, 2, u) * (1 - smooth(4, 6, u)) + smooth(8.5, 10.5, u) * (1 - smooth(10.5, 12, u));
      cellDraw(S, 0, S.x, S.y, S.w, S.h, r * fig);   // he stands on the wall path behind the parapet: no bob, so the cut stays on the stones
      cellDraw(S, 1, S.x + 30 * Math.sin(now * 0.3), S.y + 20, S.w, S.h, r * 0.42 * mist);
      vis = fig > 0.5;
    } else if (id === "dragon") {             // rises out of the rain over the tower and goes up into the dark cloud
      const C = A.sec.sec_cloud, D = 15, u = reduced2() ? 0.45 : held ? 0.45 : (now % D) / D;
      const e = easeIO(clamp(u / 0.75, 0, 1)), dy = S.rise * (1 - e), a = r * 0.55 * smooth(0, 0.08, u) * (1 - smooth(0.78, 0.9, u));
      vis = a > 0.35 * r && u < 0.7;
      if (a > 0.01) {
        const sway = reduced2() ? 0 : 0.03 * Math.sin(now * 0.7);
        ctx.save(); ctx.translate(S.x + S.w / 2, S.y + S.h + dy); ctx.rotate(sway); cellDraw(S, 0, -S.w / 2, -S.h, S.w, S.h, a); ctx.restore();
        // the painting's own cloud band laid back over it, only where the dragon is, so it disappears into the cloud
        ctx.save(); ctx.beginPath(); ctx.rect(S.x - 60, S.y - 60 + dy, S.w + 120, S.h + 120); ctx.clip(); cellDraw(C, 0, C.x, C.y, C.w, C.h, 1); ctx.restore();
      }
    } else if (id === "paw" && S.ground) {    // tracks in the ground, painted in: the paw steps out from cover now and then
      cellDraw(S, 0, S.x, S.y, S.w, S.h, r);
    } else if (id === "paw") {                // a floured tiger paw reaches in at the window, then pulls back
      const u = held ? 2 : now % 7; const a = r * smooth(0.8, 1.6, u) * (1 - smooth(4.4, 5.2, u)); vis = a > 0.5 * r;
      if (a > 0.01) cellDraw(S, 0, S.x, S.y + 6 * (1 - a / Math.max(r, 0.01)), S.w, S.h, a);
    } else if (id === "robe" && S.hang) {       // left on a branch by the stream; the sashes stir a little
      ctx.translate(S.x + S.w / 2, S.y); ctx.transform(1, 0, (reduced2() ? 0 : 0.015 * Math.sin(now * 1.1)), 1, 0, 0);
      cellDraw(S, 0, -S.w / 2, 0, S.w, S.h, r);
    } else if (id === "robe") {                 // drifts right to left through the clouds, fluttering
      // drifts slowly right to left over a short stretch, fading in and out of the cloud (14 s)
      const [x0, y0, x1, y1] = S.path, D = 14, u = (now % D) / D;
      const x = lerp(x0, x1, u) - S.w / 2, y = lerp(y0, y1, u) - S.h / 2 + 25 * Math.sin(now * 0.9);
      const a = r * 0.65 * smooth(0, 0.2, u) * (1 - smooth(0.8, 1, u)); vis = a > 0.3 * r;
      ctx.translate(x + S.w / 2, y + S.h / 2); ctx.transform(1, 0.04 * Math.sin(now * 1.7), 0.06 * Math.sin(now * 1.3), 1 + 0.06 * Math.sin(now * 2.3), 0, 0);
      cellDraw(S, 0, -S.w / 2, -S.h / 2, S.w, S.h, a);
    } else if (id === "turtle") {
      if (held) cellDraw(S, 2, S.x, S.y, S.w, S.h, r);
      else { seqDraw(S, [[0, 0.8], [1, 1.8], [2, 1.8], [3, 0.8], [-1, 1.6]], now, r, S.x, S.y, 0.2); vis = (now % 6.8) < 5.2; }
    } else if (id === "imugi") {                // glides under the surface, its body undulating, seen through the water
      const [x0, y0, x1, y1] = S.path, D = 12, u = (now % D) / D, x = lerp(x0, x1, u) - S.w / 2, y = lerp(y0, y1, u) - S.h / 2;
      const a = r * 0.86 * smooth(0, 0.2, u) * (1 - smooth(0.8, 1, u)), N = 160, sw = S.w / N; vis = a > 0.35 * r;
      // bend it slice by slice on a small canvas (source-over, so no seams), then lay it on the water once, softly
      const L = S.lv[0], z = L.s, oc = hunt.oc || (hunt.oc = document.createElement("canvas")), ox = oc.getContext("2d");
      oc.width = Math.ceil(S.w / 2); oc.height = Math.ceil(S.h / 2 + 24);
      for (let i = 0; i < N; i++) { const a0 = Math.round(i * sw / 2), a1 = Math.round((i + 1) * sw / 2);   // whole-pixel slices that abut: no double-blended seams (they read as hatching)
        ox.drawImage(L.img, i * sw * z, 0, sw * z, S.h * z, a0, 12 + 8 * Math.sin(now * 2.2 - i * 0.1375), a1 - a0, S.h / 2); }
      if (S.blend === "normal") { ctx.globalAlpha = a * (S.alpha || 0.7); ctx.filter = "blur(" + Math.min(0.6, 0.5 * T.s / dpr).toFixed(1) + "px)"; }   // a wash body in the water, not a dark overlay the ripples show through
      else { ctx.globalCompositeOperation = "multiply"; ctx.globalAlpha = a; ctx.filter = "blur(" + Math.max(0.4, 1.2 * T.s / dpr).toFixed(1) + "px)"; }
      ctx.drawImage(oc, x, y - 24, S.w, S.h + 48); ctx.filter = "none";
    } else if (id === "dokk") {                 // sitting on the empty stool; winks now and then
      cellDraw(S, 0, S.x, S.y, S.w, S.h, r);
      const u = now % 3.7; if (u > 3.3) cellDraw(S, 1, S.x, S.y, S.w, S.h, r * Math.min(1, (u - 3.3) / 0.06, (3.7 - u) / 0.06));
    } else if (id === "magpie") {
      if (S.frames > 1) seqDraw(S, [[0, 1.8], [1, 0.45], [3, 1.4], [2, 0.7], [0, 1.2], [2, 0.6]], now, r, S.x, S.y, 0.15);
      else cellDraw(S, 0, S.x, S.y, S.w, S.h, r);   // the repainted pair sits still on the ridge, painted in
    } else if (id === "gumiho") {             // the passenger with nine tails; now and then a sly look at you
      const u = now % 5; cellDraw(S, 0, S.x, S.y, S.w, S.h, r);
      const m = smooth(3.4, 3.7, u) * (1 - smooth(4.6, 4.9, u)); if (m > 0) cellDraw(S, 1, S.x, S.y, S.w, S.h, r * m);
    }
    ctx.restore(); return vis;
  }
  const SEC_POSE = { moon: 0.5, sansin: 6, dragon: 6.75, paw: 2.5, robe: 7, turtle: 3.1, imugi: 6, dokk: 3.5, magpie: 0.5, gumiho: 4.0 };   // reduced motion: the held moment each secret shows
  function drawSecrets(dt, now) {
    if (!A.sec || hunt.off) return;
    const key = T.ox.toFixed(0) + "," + T.oy.toFixed(0) + "," + T.s.toFixed(4);
    hunt.still = key === hunt.lastKey ? (hunt.still || 0) + dt : 0; hunt.lastKey = key;
    const r0 = Alive.tour || document.body.classList.contains("story") ? 0 : revealAt(), viewW = cv.width / T.s, viewH = cv.height / T.s;
    let warmAny = false;
    for (const id of SEC) {
      const b = secretBox(id, now), on = onScreen(b);
      if (!on) { hunt.seen[id] = 0; hunt.sv[id] = false; continue; }
      // found ones stay drawn at any zoom in free exploration (owner 12/09); hidden in the day and in a story (r0 gate)
      const got = hunt.found.has(id), gate = !!Alive.tour || document.body.classList.contains("story");
      if (got && !gate && T.css * Math.max(b.w, b.h) < 6) continue;          // too small to read: skip rather than a blob
      const r = gate ? 0 : got ? 1 : r0;
      const showing = r > 0.005 && drawSecret(id, r, reduced.matches ? SEC_POSE[id] : now);
      if (showing && r > 0.6) hunt.lastShow[id] = performance.now();
      if (showing) hunt.drawnNow.push(id);
      if (r > 0.005) hunt.drew = true;
      // in view: the box mostly inside the screen
      const x0 = Math.max(b.x, -T.ox / T.s), x1 = Math.min(b.x + b.w, -T.ox / T.s + viewW), y0 = Math.max(b.y, -T.oy / T.s), y1 = Math.min(b.y + b.h, -T.oy / T.s + viewH);
      const inView = Math.max(0, x1 - x0) / Math.min(b.w, viewW) > 0.6 && Math.max(0, y1 - y0) / Math.min(b.h, viewH) > 0.6;
      // found: revealed and in view for 1.5 s, and actually showing at some point in that time
      // owner 12/09: zooming only reveals; a tap collects. Shown clearly in view for 2 s without a tap: a "tap to find" cue
      if (!hunt.found.has(id) && r > 0.8 && inView && !Alive.tour) {
        hunt.seen[id] = (hunt.seen[id] || 0) + dt; if (showing) hunt.sv[id] = true;
        if (hunt.seen[id] >= 2 && hunt.sv[id] && hunt.tapCue) hunt.tapCue(id, ((b.x + b.w / 2) * T.s + T.ox) / dpr, ((b.y + b.h / 2) * T.s + T.oy) / dpr);
      } else { hunt.seen[id] = 0; hunt.sv[id] = false; }
      // near miss: over a secret, not zoomed in enough, the camera at rest: a faint glint once per session
      if (Alive.cue !== false && !reduced.matches && !hunt.found.has(id) && r < 0.05 && T.css > REVEAL[0] * 0.33 && inView && !hunt.cueShown[id] && hunt.still > 1.5) { hunt.cueShown[id] = now; }
      // near miss: three tiny brush flecks at the target's upper edge, a few CSS px each, at most 0.22 alpha,
      // within about 40 CSS px, over 1.2 s; drawn source-over in a muted paper gold (no glow, nothing additive)
      if (hunt.cueShown[id] && now - hunt.cueShown[id] < 1.2) {
        hunt.drew = true;
        const u = (now - hunt.cueShown[id]) / 1.2, px = 1 / T.css, ax = b.x + b.w * 0.5, ay = b.y + Math.min(b.h * 0.2, 20 * px);
        ctx.save(); ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy); ctx.strokeStyle = "#d9c08a"; ctx.lineCap = "round"; ctx.lineWidth = 1.8 * px;
        for (let k = 0; k < 3; k++) {
          const v = clamp((u - k * 0.18) / 0.5, 0, 1); if (v <= 0 || v >= 1) continue;
          const x = ax + [-14, 6, 16][k] * px, y = ay + [-6, -14, 2][k] * px, l = 3 * px * Math.sin(Math.PI * v);
          ctx.globalAlpha = 0.22 * Math.sin(Math.PI * v);
          ctx.beginPath(); ctx.moveTo(x - l, y + l * 0.3); ctx.quadraticCurveTo(x, y - l * 0.5, x + l, y + l * 0.1); ctx.stroke();
        }
        ctx.restore();
      }
      if (hunt.warm[id] && !hunt.found.has(id) && T.css > REVEAL[0] * 0.45) warmAny = true;
    }
    hunt.warmNow = warmAny;
    if (hunt.fx) drawFindFx(dt);
  }
  // The find: an ink ring blooms out from the secret with a few gold flecks drifting up and a warm pulse on it (1.1 s,
  // seal red and gold ink); reduced motion: a brief still highlight. Runs on its own dt clock; nothing is left after.
  function drawFindFx(dt) {
    const F = hunt.fx; F.t += dt;
    const D = reduced.matches ? 0.7 : 1.1;
    if (F.t >= D || Alive.tour || document.body.classList.contains("story")) { hunt.fx = null; return; }
    const b = F.b, cx = b.x + b.w / 2, cy = b.y + b.h / 2, px = 1 / T.css, R = Math.max(0.55 * Math.max(b.w, b.h), 34 * px), u = F.t / D;
    hunt.drew = true;
    ctx.save(); ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy); ctx.globalCompositeOperation = "source-over";
    if (reduced.matches) {
      ctx.globalAlpha = 0.5 * (1 - smooth(0.6, 1, u)); ctx.strokeStyle = "#c9a25a"; ctx.lineWidth = 2.5 * px;
      ctx.beginPath(); ctx.ellipse(cx, cy, R, R * 0.9, 0, 0, Math.PI * 2); ctx.stroke(); ctx.restore(); return;
    }
    // warm pulse on the secret
    const pu = Math.sin(Math.PI * clamp(u / 0.55, 0, 1));
    if (pu > 0.01) { const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R); g.addColorStop(0, "rgba(236,196,120,0.28)"); g.addColorStop(1, "rgba(236,196,120,0)");
      ctx.globalAlpha = pu; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.fill(); }
    // two brush rings, seal red then gold, blooming out and thinning
    for (const [d, col, w] of [[0, "#b8322a", 5], [0.18, "#c9a25a", 3.5]]) {
      const v = clamp((u - d) / 0.75, 0, 1); if (v <= 0 || v >= 1) continue;
      const e = 1 - Math.pow(1 - v, 3), rr = R * (0.55 + 0.9 * e);
      ctx.globalAlpha = 0.55 * (1 - v); ctx.strokeStyle = col; ctx.lineWidth = w * px * (1 - 0.6 * v); ctx.lineCap = "round";
      ctx.beginPath(); ctx.ellipse(cx, cy, rr, rr * 0.86, -0.2, 0.15 + d * 3, 0.15 + d * 3 + Math.PI * 1.85); ctx.stroke();
    }
    // gold flecks drifting up
    ctx.fillStyle = "#d4ad62";
    for (let k = 0; k < 7; k++) {
      const v = clamp((u - 0.05 * k) / 0.8, 0, 1); if (v <= 0 || v >= 1) continue;
      const a0 = k * 2.39996 + F.seed, x = cx + Math.cos(a0) * R * (0.4 + 0.5 * v), y = cy + Math.sin(a0) * R * 0.5 - v * 46 * px;
      ctx.globalAlpha = 0.75 * Math.sin(Math.PI * v); ctx.beginPath(); ctx.arc(x, y, (1.6 + (k % 3) * 0.6) * px, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  function foundSecret(id, b) {
    hunt.jf = id; hunt.jfT = performance.now() / 1000 + (Alive.ambientT || 0);
    hunt.found.add(id); LS.set("seoulSecrets", JSON.stringify([...hunt.found]));
    hunt.fx = { id, b: { x: b.x, y: b.y, w: b.w, h: b.h }, t: 0, seed: SEC.indexOf(id) * 0.7 };
    const sx = ((b.x + b.w / 2) * T.s + T.ox) / dpr, sy = ((b.y + b.h / 2) * T.s + T.oy) / dpr;
    hunt.tapCueHide && hunt.tapCueHide();
    hunt.onFound && hunt.onFound(id, sx, sy);
  }
  Alive.camFit = c => camFit(c); Alive.curCam = () => curCam();
  Alive.hunt = hunt; Alive.secretBox = id => secretBox(id, performance.now() / 1000); Alive.SEC = SEC;

  // ---------- frame loop ----------
  let A, last = 0, bodyIntro = () => document.body.classList.contains("intro");
  function catDrawable(s, st) {
    return st.hide ? null : st;
  }
  // One Cheese: only the scene that holds her (Alive.cheeseAt) may draw her. A scene takes her over only while the
  // scene that held her is off screen, so she never vanishes in view and is never in two places at once.
  const ownerShown = s => { const o = scenes.find(x => x.id === Alive.cheeseAt); return o && o !== s && onScreen(o.bbox); };
  function stepScene(s, dt, vis, near, legible) {
    if (s.state !== "idle" && Alive.cheeseAt !== s.id && !vis) { s.state = "idle"; s.t = 0; }
    if (s.state === "idle" && !Alive.tour && !ownerShown(s)) {
      if (s.arm && near && (!vis || T.css * 250 * s.k < 10)) { s.state = "armed"; Alive.cheeseAt = s.id; }
      else if (vis && legible && !s.arm && !bodyIntro()) { s.state = "wait"; s.t = 0; Alive.cheeseAt = s.id; }
    }
    if (s.state === "armed" && vis && legible && !bodyIntro()) { s.state = "play"; s.t = 0; }
    if (s.state === "armed" && !near) s.state = "idle";
    if (s.state === "wait") { s.t += dt; if (s.t >= (s.startDelay || 0)) { s.state = "play"; s.t = 0; } }
    else if (s.state === "play") { s.t += dt; if (s.t >= s.script.t) s.state = "done"; }
    if (!vis && !Alive.tour) { s.off += dt; if (s.off > 1.2 && s.state !== "armed" && s.state !== "idle") { s.state = "idle"; s.t = 0; } }
    else s.off = 0;
  }
  // test hook (Alive.idbuf): every Cheese and every live balloon draw is mirrored into its own buffer, so a test can
  // count actors in pixels rather than in state
  let IB = null, ACT = null;
  function idBufs() {
    if (!IB || IB.cat.canvas.width !== cv.width || IB.cat.canvas.height !== cv.height) {
      IB = {}; for (const k of ["cat", "balloon"]) { const c = document.createElement("canvas"); c.width = cv.width; c.height = cv.height; IB[k] = c.getContext("2d"); }
      Alive.idCanvases = { cat: IB.cat.canvas, balloon: IB.balloon.canvas };
    }
    for (const k in IB) { IB[k].setTransform(1, 0, 0, 1, 0, 0); IB[k].globalAlpha = 1; IB[k].clearRect(0, 0, cv.width, cv.height); }
    return IB;
  }
  function actorOf(im) {
    if (!ACT) {
      ACT = new Map(); const walk = (o, k, d) => { if (!o || d > 5) return; if (o instanceof HTMLImageElement || o instanceof HTMLCanvasElement || (window.ImageBitmap && o instanceof ImageBitmap)) { ACT.set(o, k); return; }
        if (typeof o === "object") for (const v of Object.values(o)) walk(v, k, d + 1); };
      walk(A.cat, "cat", 0); walk(A.sit, "cat", 0); walk(A.bal, "balloon", 0); walk(A.balloon, "balloon", 0); walk(A.balloonTower, "balloon", 0);
    }
    return ACT.get(im);
  }
  let forcedT = null, barHc = -1, barRO = null;
  function barH() {      // the timeline bar's height, read once and kept fresh by a ResizeObserver (not per frame)
    if (barHc >= 0) return barHc;
    const b = document.getElementById("bar"); barHc = b ? b.getBoundingClientRect().height : 0;
    if (b && !barRO && window.ResizeObserver) { barRO = new ResizeObserver(() => { barHc = -1; }); barRO.observe(b); }
    else if (!barRO) addEventListener("resize", () => { barHc = -1; }, { once: true });
    return barHc;
  }
  function draw(dt) {
    // clear every frame, unconditionally: a skipped clear leaves the last frame's pixels (trails, doubled actors, piled glow)
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    hunt.drawnNow = [];                                     // test hook: the secrets drawn this frame
    if (!Alive.on || !A || Alive.noDraw || document.body.classList.contains("story")) return;   // stories own the screen
    T = forcedT || viewXf(); Alive.lastT = T;
    const _di = ctx.drawImage;
    const noImg = (Alive.skip || "").includes("img");
    const ib = Alive.idbuf && idBufs();
    if (ib || noImg) ctx.drawImage = function (im) {      // test hooks only: the normal path draws straight
      if (ib) { const k = actorOf(im); if (k) { const c = ib[k]; c.setTransform(ctx.getTransform()); c.globalAlpha = ctx.globalAlpha; _di.apply(c, arguments); } }
      return noImg ? 0 : _di.apply(this, arguments);
    };
    // everything lives inside the painting: clip to its image bounds, so nothing floats over the margin or the page
    ctx.save(); ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy); ctx.beginPath(); ctx.rect(0, 0, 87048, 10880); ctx.clip();
    // free exploration: the painting stays exactly the tiles; only the hunt (its own feature) may draw
    try { if (Alive.tour || Alive.lifeTest) drawAll(reduced.matches ? 0 : dt); else drawSecrets(dt, performance.now() / 1000 * (Alive.manual ? 0 : 1) + (Alive.ambientT || 0)); } finally { ctx.restore(); if (ctx.drawImage !== _di) ctx.drawImage = _di; hunt.drew = false; }
  }
  const skipOn = k => (Alive.skip || "").includes(k);     // debug and measurement: leave layers out
  // reduced motion: a still framing per scene, at a moment Cheese is in view (s5 ends on the painted hug)
  function restT(s) {
    if (s.restT != null) return s.restT;
    const D = s.script.t; let best = D - 0.01;
    if (s.id !== "s5") for (let k = 0; k <= 60; k++) { const t = D * (0.35 + 0.4 * k / 60), st = s.script.at(t);
      if (!st.hide && st.a > 0.95 && st.sh && st.sh !== "sit") { best = t; break; } }
    return (s.restT = best);
  }
  function drawAll(dt) {
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "low";   // atlases are mip-mapped, bilinear is enough
    const fronts = [];
    const cheeseSeen = [];
    for (const s of scenes) {
      const vis = onScreen(s.bbox), near = onScreen(s.bbox, 1.0);
      const legible = T.css * 250 * s.k >= 34;
      if (s.walk && !s.forced) { if (s.state !== "idle") { s.state = "idle"; s.t = 0; } }      // walk-pasts live only in Cheese's day
      else if (!Alive.tour || !s.forced) stepScene(s, dt, vis, near, legible);
      else { s.t += dt; if (s.state === "play" && s.t >= s.script.t) s.state = "done"; }
      if (!vis) { s._box = false; s._drawn = false; continue; }
      const active = s.state === "play" || s.state === "done" || s.state === "armed";
      if (!active) { s._drawn = false; continue; }                     // at rest a scene is the painting itself
      const own = Alive.cheeseAt === s.id;
      const st = s.script.at(reduced.matches && Alive.tour ? restT(s) : s.state === "armed" ? 0 : s.t);
      s.last = st;
      for (const P of skipOn("patch") ? [] : s.patches || []) {
        const a = P.alpha ? P.alpha(st) : (P.when(st) ? 1 : 0);
        if (a > 0) drawStill(P.p, a);
      }
      s._drawn = own && !st.hide && st.a > 0.5;
      s._box = onScreen({ x: st.x - 200 * s.k, y: st.y - 300 * s.k, w: 400 * s.k, h: 300 * s.k });
      if (own && !st.hide) {
        if (st.a > 0.5 && st.sh !== "sit" && T.css * 250 * s.k >= 8 && onScreen({ x: st.x - 200 * s.k, y: st.y - 300 * s.k, w: 400 * s.k, h: 300 * s.k })) cheeseSeen.push(s.id);
        const sh = n => n === "sit" ? null : A.cat[n + ":" + s.grade] || A.cat[n + ":none"];
        if (st.sh !== "sit" && st.sh && !skipOn("shadow")) shadow(st.x, st.y, 115 * s.k, 0.2 * st.a, s.light);
        if (st.under) drawStill(A.sit, st.under.a);
        if (st.sh === "sit") drawStill(A.sit, st.a);
        else {
          const o = { a: st.a * (st.blend ? 1 - st.blend.a : 1), sx: st.sx, sy: st.sy, rot: st.rot, flip: st.flip };
          drawFrame(sh(st.sh), st.f, st.x, st.y, s.k, o);
          if (st.blend) drawFrame(sh(st.blend.sh), st.blend.f, st.x, st.y, s.k, { ...o, a: st.a * st.blend.a });
        }
        for (const O of skipOn("occ") ? [] : s.occ || []) if (st.y < O.base) drawStill(O.o);
      }
    }
    // the painted night cat counts while the girl's arms are not patched open
    const s5 = scenes.find(x => x.id === "s5");
    if (s5 && T.css * 250 >= 8 && onScreen({ x: 76450, y: 9950, w: 300, h: 300 })) {
      const hug = s5.state === "idle" ? 1 : (s5.script.at(s5.state === "armed" ? 0 : s5.t).hug || 0);
      if (hug > 0.5) cheeseSeen.push("painted-s5");
    }
    Alive.cheeseSeen = cheeseSeen;
    // appear / vanish log for the sweep (a cat that turns up or disappears in plain view without cover)
    for (const x of scenes) {
      const now = !!x._drawn && x._box !== false && onScreen(x.bbox), was = !!x._seen;
      if (now !== was && T.css * 250 * x.k >= 20 && x._box) {
        (Alive.events = Alive.events || []).push({ type: now ? "appear" : "vanish", id: x.id, state: x.state, t: +x.t.toFixed(2), tour: !!Alive.tour });
        if (Alive.events.length > 300) Alive.events.shift();
      }
      x._seen = now;
    }
    // rider
    {
      const R = A.rider, vis = onScreen({ x: R.x - 2800, y: R.y - 200, w: R.w + 5600, h: R.h + 400 });
      const legible = T.css * R.h >= 80;
      if (rider.state === "idle" && vis && legible && !bodyIntro() && !dayBefore("rider")) { rider.state = "play"; rider.t = 0; }
      if (rider.state === "play") rider.t += dt;
      if (!vis) { rider.off += dt; if (rider.off > 1.2) rider.state = "idle"; } else rider.off = 0;
      if (vis && rider.state === "play") {
        const st = riderAt(rider.t);
        if (st.moving) {
          if (!skipOn("patch")) drawStill(A.patches.rider);
          drawRider(st, A);
          if (!skipOn("occ") && onScreen(A.occ.occ_blue)) drawStill(A.occ.occ_blue);
        }
      }
    }
    // balloon
    {
      const b = balloon, v0 = onScreen(b.bbox0), vr = onScreen(b.riseBox), now = performance.now() / 1000;
      const legible = T.css * 250 >= 18, seen = [];
      {
        if (b.state === "idle" && v0 && legible && !bodyIntro() && !dayBefore("balloon")) { b.state = "fly"; b.t = 0; }
        if (b.state === "fly") { b.t += dt; if (b.t >= b.HOLD0 + b.RISE) b.state = "done"; }
        if (b.state === "done" && !vr) { b.off += dt; if (b.off > 1.5) { b.state = "idle"; b.off = 0; } } else b.off = 0;
      }
      let live = null;                      // the one moving balloon, if any: { p, hw, rot, w (sprite), w2, mix }
      if (b.state === "fly" && b.t >= b.HOLD0) { const st = b.at(b.t); live = { p: st.p, hw: b.wp[0].hw * st.k, rot: st.rot, w: b.wp[0] }; }
      for (const w of b.wp) {
        const vis = onScreen(w.box), big = T.css * w.hw >= 6;
        // hidden while the live balloon is on screen nearby, or during the tour (the live one stands in for it)
        let target = 1;
        if (w.i === 0) target = (b.state === "fly" && b.t >= b.HOLD0) || b.state === "done" ? 0 : 1;
        else if (live && onScreen({ x: live.p.x - 300, y: live.p.y - 300, w: 600, h: 900 })) target = 0;
        // the bus balloon hands over to the live one in the same pose, so it swaps at once: a cross-fade left a
        // see-through balloon behind the rising one (owner 12/09)
        if (w.i === 0) w.a = target;
        else { w.a += (target - w.a) * clamp(dt / 0.35, 0, 1); if (Math.abs(target - w.a) < 0.01) w.a = target; }
        if (!vis || !big) continue;
        const animate = w.i > 0 && !skipOn("patch") && !reduced.matches;           // the bus balloon rests in the kids' hands until let go
        if (w.a < 1 || animate) { if (!skipOn("patch")) drawStill(w.patch); }
        if (w.a > 0.01) {
          if (animate) {
            const ph = w.i * 1.7;
            if (w.i === 6) {                                    // caught on the antenna: sways about the knot
              const rot = 0.012 * Math.sin(now * 0.8) + 0.005 * Math.sin(now * 1.9 + 1), S = w.spr, Ls = pick(S.lv, T.s * S.w / S.lv[0].img.width);
              ctx.save(); ctx.globalAlpha = w.a; ctx.setTransform(T.s, 0, 0, T.s, T.ox, T.oy); ctx.translate(S.x + 1, S.y + 253); ctx.rotate(rot);
              ctx.drawImage(Ls.img, -1, -253, S.w, S.h); ctx.restore();
            } else {
              // bobs within its painted footprint (BAL_AMP 5 px in m4_assets.py, string tip included), so the tight
              // patch under it only ever shows a thin ring of matched sky
              const L = Math.max(1, w.spr.h), rot = Math.min(0.6 * 3 / L, 0.01) * Math.sin(now * 0.9 + ph);
              const p = { x: w.head.x + 2 * Math.sin(now / 3.2 + ph), y: w.head.y + 2.5 * Math.sin(now * 1.1 + ph) };
              drawBal(w, p, w.hw, rot, w.a);
            }
          } else if (w.a < 1) drawBal(w, w.head, w.hw, 0, w.a);
          // the one-balloon rule: the travelling balloon never shows next to the painted balloon it stands for
          // (the other painted balloons are the painting's own, floating where they were painted)
          if (w.a > 0.5 && live && (live.w === w || live.w2 === w)) seen.push(w.n);
        }
      }
      if (live) {
        if (live.w2 && live.mix > 0) { drawBal(live.w, live.p, live.hw, live.rot, 1 - live.mix); drawBal(live.w2, live.p, live.hw, live.rot, live.mix); }
        else drawBal(live.w, live.p, live.hw, live.rot, 1);
        if (onScreen({ x: live.p.x - 200, y: live.p.y - 200, w: 400, h: 600 })) seen.push("live");
        b.pos = live.p;
      }
      Alive.balloonSeen = seen;
    }
    const t = performance.now() / 1000 * (Alive.manual ? 0 : 1) + (Alive.ambientT || 0);
    if (A.boat && !reduced.matches) drawBoat(dt, t);
    if (!Alive.tour || Alive.tour.name === "x") drawSecrets(dt, t);     // Cheese's day: no hunt cues
    if (!(Alive.skip || "").includes("rain") && !reduced.matches) drawRain(t);
    if (!(Alive.skip || "").includes("steam") && !reduced.matches) drawSteam(t);
  }

  // ---------- tours ----------
  function camFit(c) {    // c: {cx, cy, h} in image px -> immediate viewport
    const ah = innerHeight;   // owner 12/09: frames use the full height, the painting runs under the bar
    const sc = Math.min(c.h, 10880 * 0.995) / ah, W = innerWidth * sc, H = innerHeight * sc;   // never wider than the full height
    c = { ...c, h: Math.min(c.h, 10880 * 0.995) };
    const cy = clamp(c.cy, c.h / 2, 10880 + c.h / 2 - H + (c.slack || 0));     // the view never shows past the painting's edges
    v.viewport.fitBounds(v.viewport.imageToViewportRectangle(c.cx - W / 2, cy - c.h / 2, W, H), true);
  }
  function curCam() {
    const b = v.viewport.viewportToImageRectangle(v.viewport.getBounds(true));
    const ah = innerHeight;
    return { cx: b.x + b.width / 2, cy: b.y + b.height * (ah / innerHeight) / 2, h: b.height * ah / innerHeight };
  }
  // one camera flight at a time, timed in seconds (not frames), and any camera input of the user's or a story stops it
  const flight = { raf: 0, timer: 0 };
  function cancelFlight() { cancelAnimationFrame(flight.raf); clearTimeout(flight.timer); flight.raf = flight.timer = 0; }
  function flyCamTo(c, D) {
    cancelFlight();
    if (reduced.matches) { camFit(c); return; }
    const from = curCam(), t0 = performance.now();
    const step = () => { if (Alive.tour || document.body.classList.contains("story")) { flight.raf = 0; return; }
      const u = clamp((performance.now() - t0) / 1000 / D, 0, 1), k = flyCam(from, c, u); if (c.slack) k.slack = c.slack * easeIO(u);   // a target past the bottom edge (a tale on a phone) is reached, not clamped
      camFit(k); flight.raf = u < 1 ? requestAnimationFrame(step) : 0; };
    flight.raf = requestAnimationFrame(step);
  }
  function flyCam(a, b, u) {    // centre eases, height dips out and back in so long hops read as travel
    const e = easeIO(u), d = Math.abs(b.cx - a.cx);
    const bump = Math.min(3.0, d / Math.max(a.h, b.h) * 0.3);
    return { cx: lerp(a.cx, b.cx, e), cy: lerp(a.cy, b.cy, e), h: Math.exp(lerp(Math.log(a.h), Math.log(b.h), e)) * (1 + bump * Math.sin(Math.PI * u)) };
  }
  // opts (share video): { legs: [...ids], hold: {id: seconds}, from: {id: start time}, fly: seconds }
  function catTour(o) {
    o = o || {};
    const ids = o.legs || ["s1", "s2", "s3", "s4", "s5"];
    const legs = ids.map(id => scenes.find(s => s.id === id)).filter(Boolean);
    return { name: "cat", legs, i: -1, phase: "fly", t: 0, from: curCam(), FLY: reduced.matches ? 0.001 : o.fly || 3.1, o,      // reduced motion: cut between still framings
      dur: s => (o.hold && o.hold[s.id]) || s.hold || s.script.t, t0: s => (o.from && o.from[s.id]) || 0 };
  }
  function resetScene(s, forced) { s.state = s.arm ? "armed" : "play"; s.t = 0; s.forced = forced; s.off = 0; }
  function stepTour(dt) {
    const R = Alive.tour; if (!R) return;
    R.t += dt;
    if (R.name === "day") { stepDay(R, dt); return; }
    if (R.name === "cat") {
      if (R.phase === "fly") {
        const next = R.legs[R.i + 1];
        if (R.armedLeg !== R.i + 1 && next.arm) { R.armedLeg = R.i + 1; next.state = "armed"; next.t = 0; next.forced = true; }
        const to = next.cam(next.script.at(R.t0(next)), 0);
        camFit(flyCam(R.from, to, clamp(R.t / R.FLY, 0, 1)));
        // hand Cheese to the next scene once the last one's cat is out of sight (or tiny), at the latest on arrival
        const prev = R.legs[R.i];
        if (R.i < 0 || !prev || !prev._box || T.css * 250 * prev.k < 8 || R.t >= R.FLY) Alive.cheeseAt = next.id;
        if (R.t >= R.FLY) { R.cam = to; R.i++; R.phase = "hold"; R.t = R.t0(next); resetScene(next, true); next.state = "play"; next.t = R.t0(next); }
      } else {
        const s = R.legs[R.i];
        const tgt = s.cam(s.last || s.script.at(s.t), s.t);
        R.cam = R.cam ? { cx: lerp(R.cam.cx, tgt.cx, 1 - Math.exp(-dt / 0.7)), cy: lerp(R.cam.cy, tgt.cy, 1 - Math.exp(-dt / 0.7)), h: tgt.h } : tgt;
        camFit(R.cam);
        if (R.t >= R.dur(s)) {
          if (R.i >= R.legs.length - 1) { endTour(false); return; }
          R.phase = "fly"; R.t = 0; R.from = curCam();
        }
      }
    }
  }
  let ui = null;
  function startTour(kind, opts) {
    if (!Alive.ready) { if (!Alive.failed) { Alive.pendingTour = [kind, opts]; Alive.panel && Alive.panel.hide && Alive.panel.hide(); ui && ui.waiting && ui.waiting(true); load(); } return; }
    if (!Alive.on) setOn(true);
    Alive.panel && Alive.panel.hide && Alive.panel.hide(false);      // any tour (a deep link, the menu) closes the start panel
    Alive.hideChip && document.getElementById("aliveChip")?.style.display !== "none" && Alive.hideChip();
    if (kind === "day") { startDay(opts && opts.k || 0); return; }
    if (kind !== "cat") return;      // the balloon tour is gone (owner); the Cheese tour stays
    Alive.tour = catTour(opts);
    for (const s of scenes) s.forced = false;
    ui && ui.tourChanged(kind);
  }
  function endTour(byUser) {
    if (!Alive.tour) return;
    const wasDay = Alive.tour.name === "day";
    Alive.tour = null; ui && ui.tourChanged(null);
    if (wasDay) { v.setMouseNavEnabled(true); cancelFlight(); }
    // back to the pristine painting: every actor resets, nothing lingers (the canvas clears on the next frame)
    for (const s of scenes) { s.forced = false; s.state = "idle"; s.t = 0; s.off = 0; }
    balloon.state = "idle"; balloon.t = 0; balloon.off = 0; if (balloon.wp) balloon.wp[0].a = 1; rider.state = "idle"; rider.t = 0; rider.off = 0; boat.state = "idle"; boat.t = 0; Alive.cheeseAt = null;
  }

  // ---------- 치즈의 하루: 12 steps, 5 chapters (Cheese's scenes) and 7 story stops; the only place life runs ----------
  // c: a chapter, her scene plays; s: a stop, the camera frames the story and she stays with the chapter before it
  // w: a stop with a walk-past (scene id, and the lane's foot so the framing keeps her in)
  const DAY = [["s1", "c"], ["balloon", "w", "w1", 10000], ["s2", "c"], ["heron", "s"], ["rider", "w", "w2", 10620], ["s3", "c"], ["chicken", "s"],
               ["s4", "c"], ["towerballoon", "s"], ["proposal", "s"], ["tteokbokki", "w", "w3", 10100], ["s5", "c"]];
  // retired 12/09 (owner): ["lastshift", "w", "w4", 10330] between tteokbokki and the reunion; the w4 walk-past stays defined, unused.
  // Its story opens as a plain story card (no day entry). Saved steps from the 13-step day are remapped once below.
  const DAY_OF_STORY = { lostcat: 0, hotteok: 5, catfound: DAY.length - 1 };
  try { if (localStorage.getItem("seoulDayV") !== "12") {          // the 13-step day had the store at 11 and the reunion at 12
    const k = +localStorage.getItem("seoulDayStep");
    if (localStorage.getItem("seoulDayStep") != null && k >= 11) localStorage.setItem("seoulDayStep", String(DAY.length - 1));
    localStorage.setItem("seoulDayV", "12"); } } catch (e) {}
  DAY.forEach(([id], k) => { if (DAY_OF_STORY[id] == null) DAY_OF_STORY[id] = k; });
  let STORIES = {};
  const dayScene = id => scenes.find(s => s.id === id);
  function dayChapter(k) { for (let j = k; j >= 0; j--) { const [id, kind, w] = DAY[j]; if (kind === "c") return dayScene(id); if (kind === "w") return dayScene(w); } return null; }
  function dayBox() {     // screen px: the bar and the card cover the foot of the screen
    const bar = barH();
    return { bar, card: Alive.dayCardH ? Alive.dayCardH() : 0 };
  }
  function withCard(c) {   // keep the framed subject above the card: shift the camera down by half the card
    const { bar, card } = dayBox(), sc = c.h / Math.max(1, innerHeight - bar);
    // looking past the painting's foot is only hidden where the card spans the screen (a phone); on a wide screen
    // the card is 580 px and the void would show beside it as a black band (owner 12/09), so stay inside there
    if (innerWidth < 720) return { ...c, cy: c.cy + card * sc / 2, slack: card * sc };
    // Wide screens: near the painting's foot the camera can't go low enough, and the subject would sit behind the card
    // (owner 12/10: Cheese hidden at "faster than the rain"). Then the card moves to the top for that step and the
    // subject is framed below it. Once moved it stays there until the step changes, so it never flips back and forth.
    const R = Alive.tour, h = Math.min(c.h, 10880 * 0.995), low = c.cy + card * sc / 2, max = 10880 - h / 2;
    const top = (R && R.cardTop) || (low - max) / sc > card * 0.3;
    if (R && top && !R.cardTop) { R.cardTop = true; ui && ui.dayCardTop && ui.dayCardTop(true); }
    return { ...c, cy: top ? c.cy - card * sc / 2 : low, slack: 0 };
  }
  function stopCam(id, foot) {
    let r = STORIES[id]; if (!r) return curCam();
    if (foot && foot + 60 > r.y + r.h) r = { ...r, h: foot + 60 - r.y };      // a walk-past lane below the story stays in frame
    const { bar, card } = dayBox(), ah = Math.max(120, innerHeight - bar - card);
    const sc = Math.max(r.w * 1.15 / innerWidth, r.h * 1.2 / ah);
    return withCard({ cx: r.x + r.w / 2, cy: r.y + r.h / 2, h: (innerHeight - bar) * sc });
  }
  // seconds each step stays before auto-advance moves on (chapters: the scene, then time to read)
  function dayHold(k) {
    const [id, kind] = DAY[k];
    if (kind === "s") return 6;                                          // owner 12/10: the day felt slow; a beat less everywhere
    if (kind === "w") return Math.max(6, dayScene(DAY[k][2]).hold);
    const s = dayScene(id); return (reduced.matches ? 0 : (s.hold || s.script.t)) + 3;
  }
  Alive.dayLength = () => DAY.reduce((a, _, k) => a + dayHold(k), 0) + DAY.length * 2.4;
  // One-shot actors (the bus-stop balloon lets go, the rider pulls away) belong to their own day step: entering that
  // step or any earlier one puts them back on their painted spot, so a replayed step always starts from the painting.
  // Steps after it leave them where they went (the balloon has flown). Free exploration never draws them (drawAll is
  // tour-only) and endTour resets them too.
  const dayIndex = id => DAY.findIndex(d => d[0] === id);
  function dayBefore(id) {      // true while the day hasn't reached this actor's step, or the camera is still flying in to it
    const R = Alive.tour, i = dayIndex(id); return !!(R && R.name === "day" && (R.k < i || (R.k === i && R.phase === "fly"))); }
  function resetOneShots(k) {
    if (k <= dayIndex("balloon")) { balloon.state = "idle"; balloon.t = 0; balloon.off = 0; if (balloon.wp) balloon.wp[0].a = 1; }
    if (k <= dayIndex("rider")) { rider.state = "idle"; rider.t = 0; rider.off = 0; }
  }
  function startDay(k) {
    if (Alive.tour && Alive.tour.name === "day") { goDay(k); return; }
    if (Alive.tour) endTour(false);
    Alive.tour = { name: "day", k: -1, phase: "fly", t: 0, from: curCam(), FLY: reduced.matches ? 0.001 : 2.4, auto: false };
    for (const s of scenes) { s.forced = true; s.state = "idle"; s.t = 0; }
    Alive.cheeseAt = null; cancelFlight(); v.setMouseNavEnabled(false);      // the camera belongs to the day; swipe and keys step it
    ui && ui.tourChanged("day");
    goDay(k);
  }
  function goDay(k) {
    const R = Alive.tour; if (!R || R.name !== "day") return;
    k = clamp(k, 0, DAY.length - 1);
    if (k === R.k) { if (k <= dayIndex("balloon") || k <= dayIndex("rider")) resetOneShots(k); ui && ui.dayChanged(R); return; }   // a jump to the step it is on replays it
    R.k = k; R.phase = "fly"; R.t = 0; R.from = curCam(); R.armed = false; R.cue = false;
    if (R.cardTop) { R.cardTop = false; ui && ui.dayCardTop && ui.dayCardTop(false); }      // each step decides afresh (withCard)
    const ch = dayChapter(k);
    resetOneShots(k);
    // only the chapter that holds her now and the one we go to keep their state; the rest rest as the painting
    for (const s of scenes) if (s !== ch && s.id !== Alive.cheeseAt) { s.state = "idle"; s.t = 0; }
    if (DAY[k][1] === "s" && ch && Alive.cheeseAt !== ch.id) { ch.state = "done"; ch.t = ch.script.t; }   // jumped in: her chapter is over
    if (DAY[k][1] === "w") { resetScene(ch, true); ch.state = "play"; ch.t = 0; }                       // she sets off as the camera does
    ui && ui.dayChanged(R);
  }
  function dayNext() { const R = Alive.tour; if (!R || R.name !== "day") return; if (R.k >= DAY.length - 1) endTour(true); else goDay(R.k + 1); }
  function dayAuto(on) {
    const R = Alive.tour; if (!R || R.name !== "day") return; R.auto = on == null ? !R.auto : on;
    // owner 12/10: play pressed after a step had played out waited its whole hold again (5 s and more). Now a step
    // that is over moves on after a short beat; one still playing keeps the time it has left.
    if (R.auto && R.phase === "hold" && R.cue) R.t = Math.max(R.t, dayHold(R.k) - 0.8);
    ui && ui.dayChanged(R);
  }
  function stepDay(R, dt) {
    const [id, kind, , foot] = DAY[R.k], ch = dayChapter(R.k);
    if (R.phase === "fly") {
      let to;
      if (kind === "w") {
        to = stopCam(id, foot);
        const prev = dayScene(Alive.cheeseAt);
        if (!prev || prev === ch || !prev._box || T.css * 250 * prev.k < 8) Alive.cheeseAt = ch.id;
      } else if (kind === "c") {
        if (!R.armed && ch.arm) { R.armed = true; ch.state = "armed"; ch.t = 0; }
        to = withCard(ch.cam(ch.script.at(0), 0));
        // hand Cheese over once the last holder's cat is out of sight (or tiny), at the latest on arrival
        const prev = dayScene(Alive.cheeseAt);
        if (!prev || prev === ch || !prev._box || T.css * 250 * prev.k < 8) Alive.cheeseAt = ch.id;
      } else to = stopCam(id);
      camFit(flyCam(R.from, to, clamp(R.t / R.FLY, 0, 1)));
      if (R.t >= R.FLY) {
        for (const s of scenes) if (s !== ch && s.state !== "idle") { s.state = "idle"; s.t = 0; }
        Alive.cheeseAt = ch ? ch.id : null;
        if (kind === "c") { resetScene(ch, true); ch.state = "play"; ch.t = 0; }
        R.cam = to; R.phase = "hold"; R.t = 0;
      }
      return;
    }
    if (kind === "c") {
      const tgt = withCard(ch.cam(ch.last || ch.script.at(ch.t), ch.t)), e = 1 - Math.exp(-dt / 0.7);
      R.cam = { cx: lerp(R.cam.cx, tgt.cx, e), cy: lerp(R.cam.cy, tgt.cy, e), h: tgt.h, slack: tgt.slack };
    } else R.cam = stopCam(id, foot);
    camFit(R.cam);
    const over = kind === "s" ? R.t > 4 : ch && (ch.state === "done" || (ch.last && (ch.last.hide || ch.last.sh === "idle" || ch.last.sh === "sit")) || R.t > dayHold(R.k) - 3);
    if (!!over !== !!R.cue) { R.cue = !!over; ui && ui.dayCue && ui.dayCue(R.cue && !R.auto && R.k < DAY.length - 1); }
    if (R.auto && R.t >= dayHold(R.k)) { if (R.k < DAY.length - 1) goDay(R.k + 1); else dayAuto(false); }
  }
  Alive.DAY = DAY; Alive.DAY_OF_STORY = DAY_OF_STORY; Alive.HUNT = HUNT;   // menu.js reads it
  Alive.goDay = goDay; Alive.dayNext = dayNext; Alive.dayAuto = dayAuto;
  Alive.dayFromStory = id => {      // the base viewer's story entries (button, dots, list, keys) open Cheese's day instead
    if (DAY_OF_STORY[id] == null) { if (Alive.tour && Alive.tour.name === "day") endTour(true); return false; }   // e.g. the retired store stop: a plain story card
    if (Alive.failed) return false;
    if (Alive.tour && Alive.tour.name === "day") goDay(DAY_OF_STORY[id]);      // already in the day (a dot tap): step there, no restart
    else startTour("day", { k: DAY_OF_STORY[id] });
    return true;
  };
  function setOn(on) {
    Alive.on = on; LS.set("seoulLife", on ? "1" : "0");
    if (!on) endTour(true);
    for (const s of scenes) { s.state = "idle"; s.t = 0; }
    balloon.state = "idle"; rider.state = "idle";
    ui && ui.lifeChanged(on);
  }

  // OSD's frame callback runs before ours, so the tiles on screen use the camera as it was at the start of this
  // frame: draw the overlay with that camera first, then move the camera; OSD and the overlay pick it up together.
  function tick(dt) {
    const t0 = performance.now();
    try { draw(dt); stepTour(dt); }
    catch (e) { console.error("alive", e); endTour(false); }
    if (window.__aliveMs) { window.__aliveMs.push(performance.now() - t0); if (window.__aliveMs.length > 4000) window.__aliveMs.shift(); }
  }
  window.__aliveStat = () => { const a = (window.__aliveMs || []).slice().sort((x, y) => x - y); if (!a.length) return null;
    const p = q => a[Math.min(a.length - 1, Math.floor(q * a.length))].toFixed(2); return { n: a.length, p50: p(.5), p95: p(.95), max: a[a.length - 1].toFixed(2) }; };
  let storyHeld = false;
  function frame(now) {
    requestAnimationFrame(frame);
    if (Alive.manual) return;
    const dt = last ? clamp((now - last) / 1000, 0, 0.1) : 0; last = now;
    if (document.hidden) return;
    if (document.body.classList.contains("story")) {      // stories own the screen: no actors, no cues, nothing advances
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); storyHeld = true;
      return;
    }
    storyHeld = false;
    if (!Alive.tour && !Alive.lifeTest && !Alive.idbuf && (!A || !A.sec || hunt.off)) {      // the pristine painting: nothing to draw
      if (!idleClear) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); idleClear = true; }
      return;
    }
    idleClear = false;
    tick(dt);
  }
  let idleClear = false;

  function resize() {
    dpr = Math.min(2, devicePixelRatio || 1);
    const w = v.canvas.clientWidth, h = v.canvas.clientHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    cv.style.width = w + "px"; cv.style.height = h + "px";
  }
  async function init(viewer) {
    v = viewer;
    cv = document.createElement("canvas"); cv.id = "alive"; cv.setAttribute("aria-hidden", "true");
    cv.style.cssText = "position:absolute;left:0;top:0;pointer-events:none;";
    v.canvas.appendChild(cv); ctx = cv.getContext("2d");
    resize(); addEventListener("resize", resize);      // at once: resizing in a later rAF blanked one frame after the draw
    hookInput();
    requestAnimationFrame(frame);
    Alive.inited = true;
    if (HUNT || q.get("preload") === "1" || q.get("scene") || q.get("tour")) load();
    // deep link: ?scene=1..5 starts Cheese's day at that chapter (motion runs only in the tour)
    const deep = () => {
      if (bodyIntro()) { setTimeout(deep, 200); return; }
      const sn = +q.get("scene"), tr = q.get("tour"), ids = ["s1", "s2", "s3", "s4", "s5"];
      if (sn >= 1 && sn <= 5) startTour("day", { k: DAY.findIndex(d => d[0] === ids[sn - 1]) });
      else if (tr === "cheese" || tr === "cat" || tr === "day") startTour("day", { k: 0 });
    };
    if (q.get("scene") || q.get("tour")) setTimeout(deep, 300);
  }
  // Cheese's day and the hunt load on first use, not during the intro: free exploration needs none of it
  let loading = null;
  function load() {
    return loading || (loading = (async () => {
      try { await loadAll(); }
      catch (e) {      // one missing file or key: no half-working tour; say so once, hide the way in, stop the pollers
        console.error("alive: assets failed to load, Cheese's day is unavailable", e); Alive.failed = true; Alive.pendingTour = null;
        ui && ui.waiting && ui.waiting(false);
        const b = document.getElementById("bFollowCat"); if (b) b.style.display = "none";
        document.getElementById("aliveChip")?.remove(); return;
      }
      Alive.ready = true; ui && ui.waiting && ui.waiting(false);
      if (Alive.pendingTour) { const [k, o] = Alive.pendingTour; Alive.pendingTour = null; startTour(k, o); }
    })());
  }
  Alive.load = load;
  async function loadAll() {
    const r = await fetch(BASE + "manifest.json", { cache: "no-cache" }); if (!r.ok) throw new Error("manifest " + r.status);
    MF = await r.json();   // its v busts the image caches
    const all = (o, f) => Promise.all(Object.keys(o).map(async k => [k, await f(k)])).then(Object.fromEntries);
    const NEED = { s1: ["walk", "step"], s2: ["walk", "idle"], s3: ["idle", "walk"], s4: ["idle", "step", "walk"], s5: ["walk", "step"], w1: ["walk", "idle"], w2: ["walk", "idle"], w3: ["walk", "idle"], w4: ["walk", "idle"] };
    const FILE = { walk: "cheese_walk", step: "cheese_step", idle: "cheese_idle" };
    // everything in parallel (it was 67 files one after another); the secrets only when the hunt is on
    const [occ, patches, sit, balloon, balloonTower, rider, poster, cats, bal, boat, sec, rl, sl] = await Promise.all([
      all(MF.occluders, k => still("occluders", k)), all(MF.patches, k => still("patches", k)),
      still("sprites", "cheese_sit"), still("sprites", "balloon"), still("sprites", "balloon_tower"), still("sprites", "rider"),
      sheet("cheese_step_poster"),
      Promise.all(Object.entries(NEED).flatMap(([g, list]) => list.map(async n => [n + ":" + g, await sheet(FILE[n], g)]))),
      all({ bal_w1: 1, bal_w2: 1, bal_w3: 1, bal_w4: 1, bal_w5: 1 }, n => still("sprites", n)),
      MF.sprites.boat ? Promise.all([still("sprites", "boat"), still("sprites", "shim")]) : null,
      HUNT && MF.secrets ? all(MF.secrets, async k => { const m = MF.secrets[k]; return m.src ? { ...m, cw: m.cell[0], ch: m.cell[1], lv: await mips(await img(m.src)) } : { ...m }; }) : null,
      img(MF.sprites.rain.src).then(mips), img(MF.sprites.steam.src).then(mips)]);
    A = { occ, patches, sit, balloon, balloonTower, bal, rider, cat: Object.fromEntries(cats) };
    A.cat["stepP:none"] = poster; for (const g of Object.keys(NEED)) A.cat["stepP:" + g] = poster;
    if (boat) { A.boat = boat[0]; A.shim = boat[1]; }
    if (sec) A.sec = sec;
    rainLv = rl; steamLv = sl;
    for (const k of Object.keys(cache)) if (!k.includes(":")) delete cache[k];      // the raw sheets: their baked copies are all that is drawn
    buildScenes(A); buildWalks(A); buildBalloon(A);
    try { for (const r of (await (await fetch("scroll.json")).json()).stories) STORIES[r.id] = r; } catch (e) { console.error("alive: scroll.json", e); }
  }
  function hookInput() {
    // while a story is open, keys and taps belong to it (Esc closes the story, not the tour); the tour resumes after
    const inStory = () => document.body.classList.contains("story");
    v.addHandler("canvas-press", () => { cancelFlight(); if (!inStory()) endTour(true); });
    for (const ev of ["canvas-scroll", "canvas-pinch", "canvas-drag"]) v.addHandler(ev, () => { cancelFlight(); if (!inStory()) endTour(true); });
    { const bar = document.getElementById("bar"); let down = null;
      bar?.addEventListener("pointerdown", e => { if (Alive.tour && Alive.tour.name === "day") down = [e.clientX, e.clientY]; else endTour(true); }, true);
      bar?.addEventListener("pointermove", e => { if (down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) { down = null; endTour(true); } }, true);
      addEventListener("pointerup", () => { down = null; }, true); addEventListener("pointercancel", () => { down = null; }, true); }
    document.getElementById("bHome")?.addEventListener("click", () => endTour(true), true);
    const isDay = () => Alive.tour && Alive.tour.name === "day";
    addEventListener("keydown", e => {
      if (!Alive.tour || inStory() || ["Shift", "Control", "Alt", "Meta"].includes(e.key) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isDay()) {
        if (document.getElementById("sheet")?.classList.contains("open") || e.target.closest?.("#sheet")) return;    // the menu keeps its keys
        const k = e.key, R = Alive.tour;
        if ((k === " " || k === "Enter") && e.target.closest?.("button")) return;      // a focused button clicks itself
        if (["ArrowRight", "PageDown", "]", "n", "N"].includes(k)) dayNext();
        else if (["ArrowLeft", "PageUp", "[", "p", "P"].includes(k)) goDay(R.k - 1);
        else if (k === " ") dayAuto();
        else if (k === "Escape") endTour(true);
        else if (!["ArrowUp", "ArrowDown", "+", "=", "-", "_"].includes(k)) return;      // f (full screen), Tab... pass through
        e.preventDefault(); e.stopImmediatePropagation(); return;
      }
      endTour(true); e.preventDefault(); e.stopImmediatePropagation();
    }, true);
    // swipe: with the camera locked, a quick horizontal drag on the painting turns the page
    let sw = null;
    v.canvas.addEventListener("pointerdown", e => { sw = isDay() && e.isPrimary ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
    v.canvas.addEventListener("pointerup", e => {
      if (!sw || !isDay()) return; const dx = e.clientX - sw.x, dy = e.clientY - sw.y, quick = performance.now() - sw.t < 900; sw = null;
      if (quick && Math.abs(dx) > 45 && Math.abs(dx) > 1.4 * Math.abs(dy)) goDay(Alive.tour.k + (dx < 0 ? 1 : -1));   // never swipes out of the day
    });
  }

  // ---------- public hooks (menu wiring, recorder) ----------
  Alive.setOn = setOn;
  Alive.startTour = startTour;
  Alive.endTour = endTour;
  Alive.step = dt => { Alive.ambientT = (Alive.ambientT || 0) + dt; tick(dt); };
  Alive.render = () => draw(0);
  // test: redraw the current state with the camera the last frame used (the tour moves the camera after drawing)
  Alive.renderSame = () => { forcedT = Alive.lastT || null; try { draw(0); } finally { forcedT = null; } };
  // An in-page yes/no (owner 12/10: the browser's confirm() left full screen and looked foreign). Resolves true or false;
  // Escape, the backdrop and Cancel say no; focus starts on Cancel, since the yes clears progress.
  Alive.ask = (q, okLabel, cancelLabel) => new Promise(done => {
    if (!document.getElementById("askCss")) { const st = document.createElement("style"); st.id = "askCss"; st.textContent = `
#ask{position:fixed;inset:0;z-index:40;display:grid;place-items:center;background:rgba(0,0,0,.45);padding:20px;opacity:0;transition:opacity .2s}
#ask.on{opacity:1} #ask .bx{width:min(360px,100%);background:rgb(24,21,18);color:#f6efe1;border-radius:14px;padding:20px 18px 14px;box-shadow:0 10px 36px rgba(0,0,0,.45);word-break:keep-all;overflow-wrap:anywhere}
html:lang(ja) #ask .bx,html:lang(zh-Hans) #ask .bx{word-break:normal;line-break:strict}
#ask p{margin:0 0 16px;font-size:15px;line-height:1.55} #ask .bt{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap}
#ask button{min-height:44px;padding:0 16px;border-radius:10px;border:1px solid rgba(246,239,225,.25);background:none;color:inherit;font:inherit;font-size:14px;cursor:pointer}
#ask button.ok{background:#b0302a;border-color:#b0302a;color:#fff6ea;font-weight:600}
#ask button:focus-visible{outline:2px solid #ffd54a;outline-offset:2px}
@media (hover:hover){#ask button:not(.ok):hover{background:rgba(255,255,255,.08)} #ask button.ok:hover{filter:brightness(1.08)}}
@media (prefers-reduced-motion: reduce){#ask{transition:none}}`; document.head.appendChild(st); }
    const back = document.activeElement, el = document.createElement("div"); el.id = "ask";
    el.setAttribute("role", "alertdialog"); el.setAttribute("aria-modal", "true");
    el.innerHTML = '<div class="bx"><p></p><div class="bt"><button type="button" class="no"></button><button type="button" class="ok"></button></div></div>';
    el.querySelector("p").textContent = q; el.querySelector(".no").textContent = cancelLabel || "Cancel"; el.querySelector(".ok").textContent = okLabel || "OK";
    el.setAttribute("aria-label", q);
    const end = yes => { removeEventListener("keydown", key, true); el.classList.remove("on"); setTimeout(() => el.remove(), 200);
      try { back && back.isConnected && back.focus({ preventScroll: true }); } catch (e) {} done(yes); };
    const key = e => { e.stopImmediatePropagation();          // the viewer's keys stay quiet while it is open
      if (e.key === "Escape") { e.preventDefault(); end(false); }
      else if (e.key === "Tab") { e.preventDefault(); const b = [...el.querySelectorAll("button")], i = b.indexOf(document.activeElement); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus(); } };
    el.addEventListener("click", e => { if (e.target === el) end(false); });
    el.querySelector(".no").onclick = () => end(false); el.querySelector(".ok").onclick = () => end(true);
    addEventListener("keydown", key, true); document.body.appendChild(el);
    requestAnimationFrame(() => el.classList.add("on")); el.querySelector(".no").focus({ preventScroll: true });
  });
  Alive.scenes = scenes; Alive.balloon = balloon; Alive.rider = rider; Alive.riderAt = t => riderAt(t); Alive.assets = () => A;
  Alive.tourLength = (kind, opts) => {
    const o = opts || {}, ids = o.legs || ["s1", "s2", "s3", "s4", "s5"];
    return ids.length * (o.fly || 2.6) + ids.map(id => { const s = scenes.find(x => x.id === id);
      return ((o.hold && o.hold[id]) || s.hold || s.script.t) - ((o.from && o.from[id]) || 0); }).reduce((a, b) => a + b, 0);
  };
  // the menu calls this once from index.html with its helpers
  window.SeoulAliveUI = H => {
    const pill = document.createElement("div"); pill.id = "alivePill";
    pill.style.cssText = "position:fixed;left:50%;bottom:calc(64px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:9;padding:8px 14px;border-radius:18px;background:rgba(20,18,16,.62);color:#f4eee2;font-size:13px;pointer-events:none;opacity:0;transition:opacity .4s";
    document.body.appendChild(pill);
    let pillT = 0;
    ui = {
      lifeChanged: on => H.$("bLife")?.classList.toggle("on", on),
      tourChanged: kind => {
        H.$("bFollowCat").classList.toggle("on", kind === "day" || kind === "cat");
        clearTimeout(pillT);
        day.show(kind === "day"); if (kind !== "day") day.cardTop(false);
        if (kind && kind !== "day") { pill.textContent = H.T().followStop || ""; pill.style.opacity = "1"; pillT = setTimeout(() => pill.style.opacity = "0", 3200); }
        else pill.style.opacity = "0";
      },
      dayChanged: R => day.render(R),
      dayCue: on => day.cue(on),
      dayCardTop: on => day.cardTop(on),
      waiting: on => {     // the first way into Cheese's day loads her (a second or two): say so, quietly
        clearTimeout(pillT);
        if (on) { pill.textContent = H.T().dayLoading || ""; pill.style.opacity = "1"; pillT = setTimeout(() => pill.style.opacity = "0", 15000); }
        else pill.style.opacity = "0";
      },
    };
    // ---------- 치즈의 하루 card: header n/13, exit, the step's title and text, previous / auto / next ----------
    const day = (() => {
      const st = document.createElement("style");
      st.textContent = `
#dayCard{position:fixed;left:var(--sl,0);right:var(--sr,0);bottom:calc(var(--bar,30px) + var(--sb,0px) + var(--kb,0px));z-index:8;display:none;flex-direction:column;padding:6px 12px 2px;background:rgb(24,21,18);color:#f6efe1}
#dayCard .hd{display:flex;align-items:center;justify-content:space-between;gap:8px;height:30px;font-size:12.5px}
#dayCard .hd .tt{opacity:.8;letter-spacing:.5px} #dayCard .hd .tt i{font-style:normal;font-variant-numeric:tabular-nums;color:var(--gold,#ffd54a);margin-left:6px}
#dayCard button{background:none;border:0;color:inherit;font:inherit;cursor:pointer;border-radius:8px}
#dayCard .x{height:36px;margin-right:-8px;padding:0 10px;font-size:12.5px;opacity:.85}
#dayCard .tx{font-size:14.5px;line-height:1.5;word-break:keep-all;overflow-wrap:anywhere;overflow-y:auto;overscroll-behavior:contain;transition:opacity .14s}
#dayCard .tx.swap{opacity:0}
html:lang(ja) #dayCard .tx,html:lang(zh-Hans) #dayCard .tx{word-break:normal;line-break:strict}
#dayCard .tx b{color:var(--gold,#ffd54a);font-weight:600;display:block;margin-bottom:1px}
#dayCard .nav{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;height:44px} #dayCard .nav .pv{justify-self:start} #dayCard .nav .nx{justify-self:end}
#dayCard .nav button{height:44px;padding:0 12px;font-size:13px;opacity:.9} #dayCard .nav button:disabled{opacity:.25;cursor:default}
#dayCard .nav .au{font-size:12.5px;opacity:.75}
#dayCard .nx.cue{color:var(--gold,#ffd54a);opacity:1;animation:dcue 1.8s ease-in-out infinite}
@keyframes dcue{0%,100%{box-shadow:0 0 0 0 rgba(255,213,74,0)}50%{box-shadow:0 0 0 3px rgba(255,213,74,.45)}}
@media (prefers-reduced-motion: reduce){#dayCard .nx.cue{animation:none;box-shadow:0 0 0 2px rgba(255,213,74,.5)}}
@media (hover:hover){#dayCard button:not(:disabled):hover{background:rgba(255,255,255,.12)}}
@media (min-width:720px){#dayCard{left:50%;right:auto;width:580px;transform:translateX(-50%);border-radius:12px 12px 0 0;padding:8px 16px 2px}}
@media (min-width:720px){#dayCard.top{top:calc(12px + var(--st,0px));bottom:auto;width:min(580px,calc(100vw - 270px));border-radius:12px;box-shadow:0 4px 18px rgba(0,0,0,.3)}}
@media (prefers-reduced-motion: reduce){#dayCard .tx{transition:none}}
body.day #sbtn,body.day #aliveChip,body.day #cap{opacity:0!important;pointer-events:none}`;
      document.head.appendChild(st);
      const el = document.createElement("div"); el.id = "dayCard"; el.setAttribute("role", "region");
      el.innerHTML = '<div class="hd"><span class="tt"><span class="nm"></span><i></i></span><button class="x" type="button"></button></div>' +
        '<div class="tx" aria-live="polite"><b></b><span></span></div>' +
        '<div class="nav"><button class="pv" type="button" title="←"></button><button class="au" type="button" title="Space"></button><button class="hu" type="button" hidden></button><button class="nx" type="button" title="→"></button></div>';
      document.body.appendChild(el);
      const $c = c => el.querySelector(c), tx = $c(".tx");
      for (const b of el.querySelectorAll("button")) b.addEventListener("pointerdown", e => { if (e.pointerType === "mouse") e.preventDefault(); });
      $c(".x").onclick = () => endTour(true);
      $c(".pv").onclick = () => Alive.tour && goDay(Alive.tour.k - 1);
      $c(".nx").onclick = () => dayNext();
      $c(".au").onclick = () => dayAuto();
      $c(".hu").onclick = () => { endTour(true); Alive.panel && Alive.panel.startHunt(); };
      let txH = 0, lastK = -1;
      const steps = () => H.T().day || [];
      // a hidden twin of the text box measures every step: the live one (an aria-live region) is never rewritten
      const probe = document.createElement("div"); probe.className = "tx"; probe.setAttribute("aria-hidden", "true"); probe.innerHTML = "<b></b><span></span>";
      probe.style.cssText = "position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;height:auto;overflow:visible"; el.appendChild(probe);
      function measure() {      // the text box is as tall as the longest step in this language: the card never jumps
        // the stylesheet hides the card, so an empty inline display still means hidden: test the computed value,
        // or the first measure runs on a display:none card, the twin reads 0 and the text box stays 0 px tall
        const was = el.style.display, off = getComputedStyle(el).display === "none";
        if (off) { el.style.visibility = "hidden"; el.style.display = "flex"; }
        probe.style.width = tx.clientWidth + "px"; let m = 0;
        for (const d of steps()) { probe.children[0].textContent = d.title; probe.children[1].textContent = d.text; m = Math.max(m, probe.scrollHeight); }
        txH = Math.min(m, Math.round(innerHeight * 0.3)); tx.style.height = txH ? txH + "px" : "";   // never pin a 0 px box
        if (off) { el.style.display = was; el.style.visibility = ""; }
      }
      document.fonts && document.fonts.ready.then(() => { if (el.style.display !== "none") measure(); });
      function render(R) {
        if (!R || R.name !== "day") return;
        const T = H.T(), d = steps()[R.k] || {}, n = DAY.length;
        $c(".nm").textContent = T.dayTitle || ""; $c(".hd i").textContent = (R.k + 1) + "/" + n;
        iconText($c(".x"), "x", T.dayExit || ""); $c(".x").setAttribute("aria-label", T.dayExit || "");
        iconText($c(".pv"), "prev", T.dayPrev || ""); $c(".pv").disabled = R.k <= 0;
        if (R.k >= n - 1) $c(".nx").textContent = T.dayExit || ""; else textIcon($c(".nx"), T.dayNext || "", "next");
        if (R.auto) iconText($c(".au"), "pause", T.dayPause || ""); else iconText($c(".au"), "play", T.dayAuto || ""); $c(".au").setAttribute("aria-pressed", R.auto ? "true" : "false");
        el.setAttribute("aria-label", T.dayTitle || "");
        const last = R.k >= n - 1, hu = $c(".hu"); hu.hidden = !(last && HUNT); hu.textContent = T.entryHunt || ""; $c(".au").hidden = last && HUNT;
        LS.set("seoulDayStep", String(R.k)); if (last) LS.set("seoulDayDone", "1");
        Alive.panel && Alive.panel.refresh();
        const put = () => { tx.children[0].textContent = d.title || ""; tx.children[1].textContent = d.text || ""; tx.scrollTop = 0; };
        if (lastK >= 0 && lastK !== R.k && !reduced.matches) { tx.classList.add("swap"); setTimeout(() => { put(); tx.classList.remove("swap"); }, 140); } else put();
        lastK = R.k;
      }
      let backTo = null; el.tabIndex = -1;
      function show(on) {
        const was = el.style.display === "flex";
        document.body.classList.toggle("day", on);
        if (on) { el.style.display = "flex"; measure(); lastK = -1;
          if (!was) { backTo = document.activeElement; try { el.focus({ preventScroll: true }); } catch (e) {} } }
        else { const had = el.contains(document.activeElement); el.style.display = "none"; lastK = -1;
          if (was && (had || document.activeElement === document.body)) refocus(backTo); backTo = null; }
      }
      let cardH = 0; if (window.ResizeObserver) new ResizeObserver(() => { cardH = el.getBoundingClientRect().height; }).observe(el);
      const cardTop = on => el.classList.toggle("top", !!on);
      Alive.dayCardH = () => el.style.display === "none" ? 0 : (cardH || (cardH = el.getBoundingClientRect().height));
      new MutationObserver(() => { const R = Alive.tour; if (R && R.name === "day") { measure(); lastK = -1; render(R); cue(R.cue && !R.auto && R.k < DAY.length - 1);
          document.fonts && document.fonts.ready.then(() => { if (Alive.tour === R) measure(); }); } })
        .observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
      addEventListener("resize", () => { if (el.style.display !== "none") measure(); });
      const cue = on => { const b = $c(".nx"), T = H.T(); b.classList.toggle("cue", !!on);
        if (Alive.tour && Alive.tour.k < DAY.length - 1) textIcon(b, on ? T.dayFollow || T.dayNext : T.dayNext || "", "next"); };
      return { show, render: R => { cue(false); render(R); }, cue, cardTop };
    })();
    // focus goes back where it was when a layer closes; failing that, to the menu button (never lost on body)
    function refocus(t) { const ok = t && t !== document.body && t.isConnected && t.offsetParent !== null; try { (ok ? t : document.getElementById("menu"))?.focus({ preventScroll: true }); } catch (e) {} }
    // #4: Space or Enter on a focused button in the card or the start panel clicks that button and nothing else
    // (the base viewer's keys would otherwise step a story: Space on Next jumped to 1/13, on "just look" it started the day)
    addEventListener("keydown", e => { if ((e.key === " " || e.key === "Enter") && e.target.closest?.("#dayCard button,#startPanel button,#startPanel a")) e.stopImmediatePropagation(); }, true);
    const go = kind => { H.closeSheet(); H.hideStory(); H.stopPlay(); H.stopFly(); if (kind === "cat") kind = "day";
      if (Alive.tour && Alive.tour.name === kind) endTour(true); else startTour(kind, { k: 0 }); };
    // the story button and the menu entry open Cheese's day at the dawn poster
    { const b = H.$("sbtn"); if (b) { const orig = b.onclick; b.onclick = e => { if (!Alive.failed) go("day"); else orig && orig.call(b, e); };   // no assets: the plain stories
        const lb = b.querySelector("[data-i18n]"); if (lb) lb.dataset.i18n = "dayTitle"; const nn = H.$("sbtnN"); if (nn) nn.textContent = DAY.length; }
      const f = H.$("bFollowCat"); if (f) f.dataset.i18n = "dayTitle";
      for (const e of document.querySelectorAll('[data-i18n="dayTitle"]')) e.textContent = H.T().dayTitle || e.textContent; }
    // one dismissible chip after the unroll: "Follow Cheese" with a play icon; gone for the session once used or dismissed
    const SS = { get: k => { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: k => { try { sessionStorage.setItem(k, "1"); } catch (e) {} } };
    const chip = document.createElement("div"); chip.id = "aliveChip";
    chip.style.cssText = "position:fixed;left:50%;bottom:calc(58px + env(safe-area-inset-bottom));transform:translateX(-50%) translateY(6px);z-index:7;display:none;align-items:center;gap:2px;border-radius:20px;background:rgba(24,20,17,.72);color:#f6efe1;font-size:14px;box-shadow:0 2px 10px rgba(0,0,0,.25);opacity:0;transition:opacity .5s,transform .5s;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)";
    const cb = document.createElement("button"), cx = document.createElement("button");
    const bs = "background:none;border:0;color:inherit;font:inherit;cursor:pointer;";
    cb.style.cssText = bs + "padding:9px 6px 9px 15px;"; cx.style.cssText = bs + "padding:9px 13px 9px 8px;opacity:.7;"; cx.innerHTML = SVG.x;
    chip.append(cb, cx); document.body.appendChild(chip);
    const label = () => { iconText(cb, "play", H.T().dayTitle || ""); cx.setAttribute("aria-label", H.T().close || "close"); };
    const hideChip = () => { SS.set("seoulAliveChip"); chip.style.opacity = "0"; setTimeout(() => chip.style.display = "none", 500); };
    const showChip = () => {
      if (SS.get("seoulAliveChip") || !Alive.on || q.get("chip") === "0") return;
      if (!Alive.ready) { if (!Alive.failed) setTimeout(showChip, 300); return; }
      label(); chip.style.display = "flex"; requestAnimationFrame(() => { chip.style.opacity = "1"; chip.style.transform = "translateX(-50%)"; });
    };
    cb.onclick = () => { hideChip(); go("cat"); };
    cx.onclick = hideChip;
    const afterIntro = () => {};      // the start panel (below) replaced the one-chip entry
    if (document.body.classList.contains("intro")) {
      const mo = new MutationObserver(() => { if (!document.body.classList.contains("intro")) { mo.disconnect(); afterIntro(); } });
      mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    } else afterIntro();
    new MutationObserver(() => { if (chip.style.display !== "none") label(); }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    Alive.hideChip = hideChip;

    // ---------- start panel (docs/entry_ux.md): first visit only; phone bottom sheet, desktop card; returning: chips ----------
    Alive.panel = (() => {
      const T = k => H.T()[k] || "";
      const st = document.createElement("style");
      st.textContent = `
#startPanel{position:fixed;z-index:9;display:none;color:#f6efe1;background:rgb(24,21,18);box-shadow:0 -4px 24px rgba(0,0,0,.3);word-break:keep-all;overflow-wrap:anywhere;opacity:0;transition:opacity .4s,transform .4s}
html:lang(ja) #startPanel,html:lang(zh-Hans) #startPanel{word-break:normal;line-break:strict}
#startPanel.on{opacity:1} #startPanel [hidden],#dayCard [hidden]{display:none!important}
#startPanel{left:var(--sl,0);right:var(--sr,0);bottom:calc(var(--bar,30px) + var(--sb,0px) + var(--kb,0px));border-radius:16px 16px 0 0;padding:16px 16px 10px;transform:translateY(12px)}
#startPanel.on{transform:none}
@media (min-width:720px){#startPanel{left:calc(16px + var(--sl,0px));right:auto;bottom:calc(var(--bar,30px) + var(--sb,0px) + 16px);width:400px;border-radius:14px;box-shadow:0 6px 28px rgba(0,0,0,.35)}}
#startPanel h2{margin:0 34px 4px 0;font-size:18px;letter-spacing:1px;font-weight:600}
#startPanel .in{margin:0 0 12px;font-size:13.5px;line-height:1.5;opacity:.82}
#startPanel .pills{display:flex;flex-wrap:wrap;gap:8px;margin:-4px 0 12px} #startPanel .pills:not(:has(button:not([hidden]))){display:none}
#startPanel .fs,#startPanel .snd{display:flex;align-items:center;gap:6px;margin:0;padding:7px 12px;border:1px solid rgba(255,236,200,.28);border-radius:999px;background:none;color:inherit;font:inherit;font-size:13px;cursor:pointer;opacity:.9}
#startPanel .fs::before{content:"";width:12px;height:12px;border:1.6px solid currentColor;border-radius:2px;flex:none}
#startPanel .snd svg{width:15px;height:15px;flex:none}
@media (hover:hover){#startPanel .fs:hover,#startPanel .snd:hover{opacity:1;background:rgba(255,255,255,.08)}}
#startPanel .x{position:absolute;top:4px;right:4px;width:44px;height:44px;border:0;background:none;color:inherit;font:inherit;font-size:15px;opacity:.75;cursor:pointer;border-radius:10px}
#startPanel .en{display:flex;gap:12px;align-items:center;width:100%;text-align:left;margin:0 0 8px;padding:11px 12px;border-radius:12px;border:1px solid rgba(255,236,200,.18);background:rgba(255,255,255,.06);color:inherit;font:inherit;cursor:pointer}
#startPanel .en b{display:block;font-size:15px;font-weight:600;color:var(--gold,#ffd54a)} #startPanel .en span{display:block;font-size:12.5px;line-height:1.45;opacity:.8;margin-top:2px}
#startPanel .en i{font-style:normal;font-variant-numeric:tabular-nums;font-size:12px;margin-left:6px;color:#f3d9c4}
#startPanel .en .how{opacity:.9;font-size:12.5px;color:#f3d9c4}
@media (min-width:720px){#startPanel h2{font-size:20px} #startPanel .in{font-size:14.5px} #startPanel .en b{font-size:16px} #startPanel .en span{font-size:13.5px}}
#startPanel .en svg{flex:none;width:34px;height:34px}
#startPanel .ds{display:block;margin:6px auto 0;padding:10px 14px;border:0;background:none;color:inherit;font:inherit;font-size:13px;opacity:.7;text-decoration:underline;text-underline-offset:3px;cursor:pointer;min-height:44px}
@media (hover:hover){#startPanel .en:hover{background:rgba(255,255,255,.11)} #startPanel .x:hover,#startPanel .ds:hover{opacity:1}}
body.panel #sbtn{opacity:0!important;pointer-events:none} @media (max-width:719px){body.panel #huntChip{opacity:0!important;pointer-events:none}}
#sbtnN{display:none!important}
#sheet #bFollowCat,#sheet h2[data-i18n="storiesHead"],#sheet #slist{display:none!important}
#pinchCoach{position:fixed;left:50%;top:40%;z-index:10;transform:translate(-50%,-50%);display:none;flex-direction:column;align-items:center;gap:10px;padding:16px 18px 14px;border-radius:16px;background:rgba(250,244,232,.94);color:#2b241c;box-shadow:0 6px 26px rgba(0,0,0,.3);pointer-events:none;font-family:inherit;font-size:14px;text-align:center;max-width:78vw}
#pinchCoach svg{width:96px;height:72px} #pinchCoach .f{animation:pc 1.6s ease-in-out infinite;transform-origin:48px 40px} #pinchCoach .f2{animation-name:pc2}
@keyframes pc{0%,15%{transform:translate(6px,6px)}60%,100%{transform:translate(-6px,-6px)}} @keyframes pc2{0%,15%{transform:translate(-6px,-6px)}60%,100%{transform:translate(6px,6px)}}
#huntTeach{position:fixed;left:50%;top:calc(14px + env(safe-area-inset-top));transform:translateX(-50%);z-index:10;padding:10px 16px;border-radius:14px;background:rgba(32,28,24,.86);color:#f6efe1;font-size:14px;line-height:1.45;max-width:min(88vw,460px);text-align:center;display:none;pointer-events:none}
@media (prefers-reduced-motion: reduce){#startPanel{transition:none;transform:none} #pinchCoach .f{animation:none}}`;
      document.head.appendChild(st);
      // ink-drawn icons: a brush paw for the walk, the red seal for the tales (the hunt's own mark)
      const PAW = '<svg viewBox="0 0 34 34" aria-hidden="true"><g fill="none" stroke="#f3d9c4" stroke-width="2.2" stroke-linecap="round"><path d="M10.5 22.5c0-4 3-7.2 6.5-7.2s6.5 3.2 6.5 7.2c0 3-2.6 4.3-6.5 4.3s-6.5-1.3-6.5-4.3z"/><ellipse cx="8" cy="13.5" rx="2.4" ry="3.2" transform="rotate(-18 8 13.5)"/><ellipse cx="13.4" cy="8.6" rx="2.4" ry="3.3" transform="rotate(-6 13.4 8.6)"/><ellipse cx="20.6" cy="8.6" rx="2.4" ry="3.3" transform="rotate(6 20.6 8.6)"/><ellipse cx="26" cy="13.5" rx="2.4" ry="3.2" transform="rotate(18 26 13.5)"/></g></svg>';
      const SEAL = '<svg viewBox="0 0 34 34" aria-hidden="true"><g transform="rotate(-5 17 17)"><rect x="5" y="5" width="24" height="24" rx="3" fill="#b0302a"/><rect x="8" y="8" width="18" height="18" rx="2" fill="none" stroke="#f3d9c4" stroke-width="1.6"/><text x="17" y="22" text-anchor="middle" font-size="13" font-weight="700" fill="#f3d9c4">설</text></g></svg>';
      const el = document.createElement("div"); el.id = "startPanel"; el.setAttribute("role", "region");
      el.innerHTML = '<button class="x" type="button">' + SVG.x + '</button><h2></h2><p class="in"></p><div class="pills"><button class="fs" type="button" hidden></button><button class="snd" type="button" hidden></button></div>' +
        '<button class="en day" type="button">' + PAW + '<div><b></b><span></span></div></button>' +
        '<button class="en hunt" type="button">' + SEAL + '<div><b></b><span class="sub"></span><span class="how"></span></div></button>' +
        '<button class="ds" type="button"></button>';
      document.body.appendChild(el);
      // owner 12/09: the first guide suggests full screen (where the browser has it; not on iPhone)
      { const fs = el.querySelector(".fs"), ok = !!document.fullscreenEnabled && !/iPhone|iPod/.test(navigator.userAgent);
        const upd = () => { fs.hidden = !ok || !!document.fullscreenElement; };
        fs.onclick = () => { document.documentElement.requestFullscreen().catch(() => {}); };
        document.addEventListener("fullscreenchange", upd); upd(); }
      // owner 12/10: and the music, on or off, like the full-screen row (alive/music.js; absent without Web Audio)
      { const sn = el.querySelector(".snd"), M = () => window.SeoulMusic;
        const ICON = { on: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10z" fill="currentColor"/><path d="M16 9a4 4 0 0 1 0 6"/></svg>',
                       off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 10v4h4l5 4V6L8 10z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>' };
        const upd = () => { if (!M()) { sn.hidden = true; return; } sn.hidden = false; const live = M().on;
          sn.innerHTML = (live ? ICON.on : ICON.off) + "<span></span>"; sn.lastChild.textContent = T(live ? "panelSoundOff" : "panelSoundOn"); sn.setAttribute("aria-pressed", live ? "true" : "false"); };
        sn.onclick = () => { if (M()) M().setOn(!M().on); upd(); };
        addEventListener("seoulsound", upd); el._sndUpd = upd; upd(); }
      const coach = document.createElement("div"); coach.id = "pinchCoach";
      coach.innerHTML = '<svg viewBox="0 0 96 72" aria-hidden="true"><g fill="none" stroke="#2b241c" stroke-width="2.4" stroke-linecap="round"><path d="M30 66c-6-8-8-16-4-22l10-4 4 8"/><path class="f" d="M36 40l-10-14"/><path class="f f2" d="M44 46l14 10"/><path d="M40 48c6 6 12 10 22 12"/></g><g class="f" fill="#2b241c"><circle cx="26" cy="26" r="3.2"/></g><g class="f f2" fill="#2b241c"><circle cx="58" cy="56" r="3.2"/></g></svg><div></div>';
      document.body.appendChild(coach);
      const teach = document.createElement("div"); teach.id = "huntTeach"; document.body.appendChild(teach);
      const $p = c => el.querySelector(c);
      const huntN = () => (hunt.found ? hunt.found.size : 0) + "/" + Alive.SEC.length;
      function label() {
        $p("h2").textContent = T("title"); $p(".in").textContent = T("panelIntro");
        $p(".day b").textContent = T("entryDay"); $p(".day span").textContent = T("entryDaySub");
        $p(".hunt b").innerHTML = ""; $p(".hunt b").append(T("entryHunt"), Object.assign(document.createElement("i"), { textContent: huntN() }));
        $p(".hunt .sub").textContent = T("entryHuntSub"); $p(".hunt .how").textContent = T("huntHow");
        $p(".ds").textContent = T("panelDismiss"); $p(".fs").textContent = T("panelFull"); el._sndUpd && el._sndUpd(); $p(".x").setAttribute("aria-label", T("close") || T("huntClose"));
        el.setAttribute("aria-label", T("title"));
        $p(".hunt").hidden = !HUNT; $p(".day").hidden = !!Alive.failed;
        // returning visitors: the story button is the tour chip (no duration or step count, owner)
        const k = +(LS.get("seoulDayStep") || -1), mid = k > 0 && k < DAY.length - 1 && LS.get("seoulDayDone") !== "1";
        const sl = H.$("sbtn")?.querySelector("[data-i18n]"); if (sl) { sl.dataset.i18n = mid ? "dayResume" : "entryDay"; sl.textContent = T(sl.dataset.i18n); }
        if (menuBtn) menuBtn.textContent = T("menuIntro"); if (resetBtn) resetBtn.textContent = T("resetProgress");
      }
      let open = false;
      let backTo = null;
      function show() {
        if (open) return; if (Alive.tour) endTour(true);     // never two cards: the intro panel replaces the day
        open = true; label(); el.style.display = "block"; document.body.classList.add("panel");
        backTo = document.activeElement;
        requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("on")));
      }
      function hide(seen = true) {
        if (!open) return; open = false; if (seen) LS.set("seoulPanelSeen", "1");
        if (el.contains(document.activeElement) || document.activeElement === document.body) refocus(Alive.tour ? null : backTo); backTo = null;
        el.classList.remove("on"); document.body.classList.remove("panel"); setTimeout(() => { if (!open) el.style.display = "none"; }, reduced.matches ? 0 : 400);
      }
      function resumeStep() { const k = +(LS.get("seoulDayStep") || 0); return LS.get("seoulDayDone") === "1" || !(k > 0 && k < DAY.length) ? 0 : k; }
      function startDayFromPanel() { hide(); H.closeSheet(); H.hideStory(); H.stopPlay(); H.stopFly(); startTour("day", { k: resumeStep() }); }
      function startHunt() {
        hide(); H.closeSheet();
        if (!HUNT) return;
        if (hunt.off) { hunt.off = false; LS.set("seoulHuntOff", "0"); }      // hidden: the entry turns the hunt back on (owner 12/09)
        Alive.huntUI && Alive.huntUI.refresh && Alive.huntUI.refresh();        // the chip comes back
        // owner 12/09: the hunt entry opens the album (it used to only close the panel, which read as doing nothing);
        // the first time, the one-time teach line follows when the album closes
        const book = document.getElementById("huntBook");
        if (Alive.huntUI && Alive.huntUI.open && book) {
          Alive.huntUI.open();
          if (LS.get("seoulHuntTaught") !== "1") { const mo = new MutationObserver(() => { if (!book.classList.contains("open")) { mo.disconnect(); teachHunt(); } });
            mo.observe(book, { attributes: true, attributeFilter: ["class"] }); }
          return;
        }
        teachHunt();
      }
      function teachHunt() {
        // the first time: one line that names the action; on touch screens a one-time pinch coach mark, gone on any touch
        if (LS.get("seoulHuntTaught") === "1") return; LS.set("seoulHuntTaught", "1");
        teach.textContent = T("huntTeach"); teach.style.display = "block"; clearTimeout(teach._t); teach._t = setTimeout(() => teach.style.display = "none", 4200);
        if (matchMedia("(pointer: coarse)").matches && LS.get("seoulPinchSeen") !== "1") {
          coach.lastChild.textContent = T("pinchCoach"); coach.style.display = "flex"; LS.set("seoulPinchSeen", "1");
          const gone = () => { coach.style.display = "none"; for (const e of ["pointerdown", "wheel", "keydown"]) removeEventListener(e, gone, true); };
          for (const e of ["pointerdown", "wheel", "keydown"]) addEventListener(e, gone, true);
          setTimeout(gone, 6000);
        }
      }
      $p(".x").onclick = () => hide(); $p(".ds").onclick = () => hide();
      $p(".day").onclick = startDayFromPanel; $p(".hunt").onclick = startHunt;
      // nonmodal: touching the painting closes it (and the touch still pans)
      const outside = e => open && !e.target.closest?.("#startPanel,#sheet");      // the menu button closes it too
      addEventListener("pointerdown", e => { if (outside(e)) hide(); }, true);
      addEventListener("wheel", e => { if (outside(e)) hide(); }, { capture: true, passive: true });
      addEventListener("keydown", e => { if (open && e.key === "Escape") { hide(); e.stopImmediatePropagation(); e.preventDefault(); } }, true);
      // the menu keeps the secondary items: reopen this panel, language, about, licence, reset progress
      let menuBtn = null, resetBtn = null;
      { const sheet = document.getElementById("sheet"), row = document.createElement("div"); row.className = "row";
        menuBtn = document.createElement("button"); menuBtn.className = "tog"; menuBtn.type = "button";
        resetBtn = document.createElement("button"); resetBtn.className = "tog"; resetBtn.type = "button";
        row.append(menuBtn, resetBtn);
        const about = sheet && sheet.querySelector('[data-i18n="about"]'); if (about) about.after(row); else sheet && sheet.appendChild(row);
        menuBtn.onclick = () => { H.closeSheet(); show(); };
        Alive.resetProgress = () => {
          for (const k of ["seoulDayStep", "seoulDayDone", "seoulSecrets", "seoulPanelSeen", "seoulPinchSeen", "seoulHuntIntro", "seoulHuntTaught"]) { try { localStorage.removeItem(k); } catch (e) {} }
          hunt.found && hunt.found.clear(); hunt.fx = null; label(); Alive.huntUI && Alive.huntUI.render && Alive.huntUI.render(); };
        resetBtn.onclick = async () => { if (!await Alive.ask(T(HUNT ? "resetConfirm" : "resetConfirmDay"), T("resetProgress"), T("cancel"))) return; Alive.resetProgress(); };
      }
      { const sh = document.getElementById("sheet"); if (sh) new MutationObserver(() => { if (sh.classList.contains("open")) hide(); }).observe(sh, { attributes: true, attributeFilter: ["class"] }); }
      const sb = H.$("sbtn"); if (sb) { const plain = sb.onclick; sb.onclick = e => { if (Alive.failed) return plain && plain.call(sb, e); startDayFromPanel(); }; }   // assets failed: the plain stories
      new MutationObserver(() => label()).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
      // shown on every visit after the intro ends (owner, 12/09), not over a deep link (?scene, ?tour) or a running tour;
      // ?panel=0 never shows it, ?panel=1 is kept for review links. seoulPanelSeen is still written, for the record only.
      let fired = false;
      const deep = () => !!(q.get("scene") || q.get("tour") || Alive.pendingTour);
      const first = () => { if (fired) return; fired = true;
        if (q.get("panel") !== "0" && !Alive.tour && !deep()) setTimeout(() => { if (!Alive.tour && !Alive.failed && !deep()) show(); }, 700); };
      const introOn = () => document.body.classList.contains("intro");
      if (introOn()) {
        const mo = new MutationObserver(() => { if (!introOn()) { mo.disconnect(); first(); } });
        mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
      } else setTimeout(() => { if (!introOn()) first(); else { const mo = new MutationObserver(() => { if (!introOn()) { mo.disconnect(); first(); } }); mo.observe(document.body, { attributes: true, attributeFilter: ["class"] }); } }, 300);   // the base intro may add its class a moment after us
      label();
      return { show, hide, startHunt, refresh: label, isOpen: () => open };
    })();
    // ---------- secrets hunt UI: chip with the count, a stamp where a secret is found, the album with hints ----------
    (() => {
      const T = k => H.T()[k] || "", N = Alive.SEC.length;
      const css = document.createElement("style");
      css.textContent = `
#huntChip{position:fixed;right:calc(10px + env(safe-area-inset-right));bottom:calc(var(--bar,44px) + env(safe-area-inset-bottom) + 8px);z-index:7;height:36px;padding:0 13px 0 9px;border-radius:18px;border:0;display:none;align-items:center;gap:7px;background:rgba(32,28,24,.78);color:#f6efe1;font:inherit;font-size:13.5px;cursor:pointer;-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);box-shadow:0 2px 10px rgba(0,0,0,.25);transition:opacity .5s,transform .25s}
#huntChip .seal{width:18px;height:18px;border-radius:3px;background:#b8322a;box-shadow:inset 0 0 0 2px #b8322a,inset 0 0 0 3.5px #f3d9c4;transform:rotate(-4deg)}
#huntChip .n{font-variant-numeric:tabular-nums;color:#ffd54a}
#tapCue{position:fixed;z-index:8;transform:translate(-50%,calc(-100% - 18px));padding:6px 12px;border-radius:999px;background:rgba(32,28,24,.88);color:#ffd54a;font-size:13.5px;font-weight:600;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .3s}
#tapCue::after{content:"";position:absolute;left:50%;top:100%;width:14px;height:14px;margin:6px 0 0 -7px;border-radius:50%;border:2px solid #ffd54a;animation:tapr 1.2s ease-out infinite}
#tapCue.on{opacity:1} @keyframes tapr{0%{transform:scale(.6);opacity:1}100%{transform:scale(1.8);opacity:0}}
@media (prefers-reduced-motion: reduce){#tapCue::after{animation:none}}
#huntChip.tick{transform:scale(1.12)} #huntChip.warm{box-shadow:0 0 0 2px rgba(255,213,74,.55),0 2px 14px rgba(255,200,80,.45)}
body.intro #huntChip{opacity:0;pointer-events:none}
/* owner 12/09: the count stays on screen; only on a phone, where the day and story cards span the width, it steps aside */
@media (max-width:719px){body.story #huntChip,body.touring #huntChip{opacity:0;pointer-events:none}}
body.panel #huntCard{display:none}
#huntToast{position:fixed;left:50%;top:calc(14px + env(safe-area-inset-top));transform:translate(-50%,-8px);z-index:8;max-width:min(88vw,460px);padding:10px 14px 10px 16px;border-radius:14px;background:rgba(32,28,24,.84);color:#f6efe1;font-size:14px;line-height:1.45;display:flex;gap:10px;align-items:center;opacity:0;transition:opacity .5s,transform .5s;pointer-events:auto}
#huntToast button{background:none;border:0;color:inherit;opacity:.7;font:inherit;cursor:pointer;padding:2px 4px}
.huntStamp{position:fixed;z-index:9;width:92px;height:92px;margin:-46px 0 0 -46px;border-radius:8px;background:#b0302a;color:#fbeedd;box-shadow:inset 0 0 0 4px #b0302a,inset 0 0 0 6px #f3d9c4,0 3px 14px rgba(0,0,0,.3);display:flex;align-items:center;justify-content:center;flex-direction:column;font-weight:700;pointer-events:none;animation:hs .55s cubic-bezier(.2,1.4,.4,1) forwards;transition:left .6s cubic-bezier(.5,0,.8,.4),top .6s cubic-bezier(.5,0,.8,.4),transform .6s,opacity .6s}
.huntStamp b{font-size:34px;line-height:1} .huntStamp i{font-style:normal;font-size:12px;margin-top:4px;white-space:nowrap}
.huntStamp.go{transform:scale(.22) rotate(-6deg)!important;opacity:.2}
@keyframes hs{0%{transform:scale(2.4) rotate(-16deg);opacity:0}60%{transform:scale(.94) rotate(-6deg);opacity:1}100%{transform:scale(1) rotate(-6deg);opacity:1}}
#huntChip.tick{transform:scale(1.18);box-shadow:0 0 0 3px rgba(176,48,42,.55),0 2px 14px rgba(0,0,0,.3)}
.huntBig{position:fixed;left:50%;top:42%;z-index:9;width:168px;height:168px;margin:-84px 0 0 -84px;border-radius:12px;background:#b0302a;color:#fbeedd;box-shadow:inset 0 0 0 6px #b0302a,inset 0 0 0 9px #f3d9c4,0 6px 30px rgba(0,0,0,.35);display:flex;flex-direction:column;align-items:center;justify-content:center;font-weight:700;pointer-events:none;animation:hs .7s cubic-bezier(.2,1.4,.4,1) forwards}
.huntBig b{font-size:46px} .huntBig i{font-style:normal;font-size:14px;margin-top:6px;text-align:center;padding:0 10px}
@media (prefers-reduced-motion: reduce){.huntStamp,.huntBig{animation:hsr .15s linear forwards;transition:opacity .15s}.huntStamp.go{transform:none!important;opacity:0}@keyframes hsr{0%{opacity:0}100%{opacity:1}}}
#huntCard{position:fixed;left:var(--sl,0);right:var(--sr,0);bottom:calc(var(--bar,44px) + var(--sb,0px) + var(--kb,0px));z-index:7;padding:9px 12px 11px;background:rgb(24,21,18);color:#f6efe1;display:none;transition:opacity .3s}
#huntCard .tx{padding-right:34px;font-size:14.5px;line-height:1.5;word-break:keep-all;overflow-wrap:anywhere}
html:lang(ja) #huntCard .tx,html:lang(zh-Hans) #huntCard .tx{word-break:normal;line-break:strict}
#huntCard b{color:var(--gold,#ffd54a);font-weight:600;display:flex;align-items:center;gap:7px;margin-bottom:2px}
#huntCard b:before{content:"";width:13px;height:13px;border-radius:2px;background:#b0302a;box-shadow:inset 0 0 0 1.5px #b0302a,inset 0 0 0 2.6px #f3d9c4;transform:rotate(-5deg);flex:none}
#huntCard .ln{margin-top:4px;font-size:13px;opacity:.75}
#huntCard .x{position:absolute;top:0;right:0;width:44px;height:44px;border:0;background:none;color:inherit;font:inherit;font-size:13px;opacity:.75;cursor:pointer}
@media (min-width:720px){#huntCard{left:50%;right:auto;width:560px;transform:translateX(-50%);border-radius:12px 12px 0 0}}
@media (prefers-reduced-motion: reduce){#huntCard{transition:none}}
body.story #huntCard,body.touring #huntCard,body.intro #huntCard{display:none!important}
body.huntcard #sbtn,body.huntcard #huntChip{opacity:0;pointer-events:none}
#huntBook .slot .ln{font-size:12px;color:#6b4f36}
#huntBook{position:fixed;inset:0;z-index:20;display:none;align-items:flex-end;justify-content:center;background:rgba(10,8,6,.45)}
#huntBook.open{display:flex}
#huntBook .pg{width:min(100%,900px);max-height:86vh;overflow:auto;border-radius:16px 16px 0 0;background:#f3e8d4 linear-gradient(#f6eddc,#efe1c8);color:#2b241c;padding:16px 16px calc(16px + env(safe-area-inset-bottom));box-shadow:0 -6px 30px rgba(0,0,0,.35);border-top:6px solid #6b4f36}
@media (min-width:720px){#huntBook{align-items:center}#huntBook .pg{border-radius:14px;border:6px solid #6b4f36;border-width:6px 0}}
#huntBook .pg{padding-top:0;padding-bottom:0}
#huntBook .hd{position:sticky;top:0;z-index:2;background:#f5ebd9;padding:14px 0 2px;margin:0 -2px}
#huntBook .row{position:sticky;bottom:0;background:#f1e4cd;padding:10px 0 calc(12px + env(safe-area-inset-bottom));z-index:2}
#huntBook{word-break:keep-all;overflow-wrap:anywhere} html[lang=ja] #huntBook,html[lang^=zh] #huntBook{word-break:normal;line-break:strict}
#huntBook h2{margin:0 0 2px;font-size:18px;display:flex;align-items:center;gap:8px} #huntBook h2 .n{color:#b8322a;font-variant-numeric:tabular-nums}
#huntBook .bar{height:6px;border-radius:3px;background:#dccbaa;margin:8px 0 12px;overflow:hidden} #huntBook .bar i{display:block;height:100%;background:#b8322a;transition:width .6s}
#huntBook .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:10px} @media (min-width:560px){#huntBook .grid{grid-template-columns:repeat(3,1fr)}} @media (min-width:900px){#huntBook .grid{grid-template-columns:repeat(4,1fr)}}
#huntBook .slot{border:1.5px dashed #b49b78;border-radius:10px;padding:8px;min-height:96px;display:flex;flex-direction:column;gap:5px;background:rgba(255,255,255,.25);font-size:12.5px;line-height:1.35;text-align:left;font-family:inherit;color:inherit}
#huntBook .slot.got{border-style:solid;border-color:#b8322a;background:rgba(255,250,240,.75);cursor:pointer}
#huntBook .slot .th{height:100px;flex:none;box-sizing:border-box;padding:8px;border-radius:7px;background:#e7d8bc;display:flex;align-items:center;justify-content:center;color:#a08868;font-size:30px;position:relative;overflow:hidden} @media (min-width:560px){#huntBook .slot .th{height:122px}}
#huntBook .slot.got .th{background:#efe2c9} #huntBook .slot canvas{display:block;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;border-radius:4px}
#huntBook .slot .mk{position:absolute;right:4px;top:4px;width:18px;height:18px;border-radius:3px;background:#b8322a;color:#fbe9d6;font-size:11px;line-height:18px;text-align:center;transform:rotate(-6deg)}
#huntBook .slot .nm{font-weight:700} #huntBook .slot .hn{color:#2b241c} #huntBook .slot .rg{color:#5a3d1e;border-left:2px solid #b8322a;padding-left:6px}
#huntBook .slot .hb{align-self:stretch;margin-top:auto;min-height:40px;border:1px solid #b49b78;border-radius:8px;background:rgba(255,255,255,.35);color:#5a3d1e;font:inherit;font-size:12.5px;padding:6px 8px;cursor:pointer}
#huntBook .row{display:flex;gap:8px;justify-content:space-between;align-items:center;margin-top:12px;flex-wrap:wrap}
#huntBook .row button{border:1px solid #6b4f36;background:none;border-radius:16px;padding:6px 12px;font:inherit;font-size:13px;color:#2b241c;cursor:pointer}
#huntBook .rs{text-align:center;margin-top:2px}
#huntBook .rs button{background:none;border:0;font:inherit;font-size:12px;color:#6b4f36;text-decoration:underline;text-underline-offset:3px;min-height:44px;padding:0 8px;opacity:.8;cursor:pointer}
#huntBook .row button.pri{background:#b8322a;border-color:#b8322a;color:#fbe9d6}
#huntBook .done{margin:4px 0 10px;padding:10px;border-radius:10px;background:rgba(184,50,42,.08);display:none;align-items:center;gap:10px} #huntBook.all .done{display:flex}`;
      document.head.appendChild(css);
      const chip = document.createElement("button"); chip.id = "huntChip"; chip.type = "button";
      chip.innerHTML = '<span class="seal"></span><span class="lb"></span><span class="n"></span>';
      document.body.appendChild(chip);
      const book = document.createElement("div"); book.id = "huntBook"; book.setAttribute("role", "dialog");
      book.innerHTML = '<div class="pg"><div class="hd"><h2><span style="width:20px;height:20px;border-radius:3px;background:#b8322a;box-shadow:inset 0 0 0 2px #b8322a,inset 0 0 0 3.5px #f3d9c4;transform:rotate(-4deg)"></span><span class="tt"></span><span class="n"></span></h2>'
        + '<div class="bar"><i></i></div></div><div class="done"><span style="font-size:26px;color:#b8322a;display:inline-flex">' + SVG.check + '</span><span class="dt"></span></div><div class="grid"></div>'
        + '<div class="row"><span><button class="replay pri"></button> <button class="card"></button></span><span><button class="off"></button> <button class="close"></button></span></div>'
        + '<div class="rs"><button class="restart" type="button"></button></div></div>';
      document.body.appendChild(book);
      const card = document.createElement("div"); card.id = "huntCard"; card.setAttribute("role", "dialog"); card.setAttribute("aria-live", "polite");
      card.innerHTML = '<div class="tx"><b></b><span class="st"></span><div class="ln"></div></div><button class="x" type="button">' + SVG.x + '</button>';
      document.body.appendChild(card);
      let cardId = null;
      // story cards and folklore cards never together. Only act when a card is open: hideCard touches body's class,
      // and an unconditional call here re-fired this observer forever (froze the page on entering story mode)
      new MutationObserver(() => { if (cardId && document.body.classList.contains("story")) hideCard(); }).observe(document.body, { attributes: true, attributeFilter: ["class"] });
      function showCard(id) {
        if (document.body.classList.contains("story")) return;
        cardId = id; card.querySelector("b").textContent = T(`sec_${id}_n`); card.querySelector(".st").textContent = T(`sec_${id}_t`);
        const ln = T(`sec_${id}_l`); card.querySelector(".ln").textContent = ln; card.querySelector(".ln").style.display = ln ? "" : "none";
        card.querySelector(".x").setAttribute("aria-label", T("huntClose")); card.style.display = "block"; document.body.classList.add("huntcard");
      }
      function hideCard() { card.style.display = "none"; cardId = null; if (document.body.classList.contains("huntcard")) document.body.classList.remove("huntcard"); }
      card.querySelector(".x").onclick = hideCard;
      addEventListener("keydown", e => { if (e.key === "Escape" && cardId && !book.classList.contains("open")) { hideCard(); e.stopImmediatePropagation(); } }, true);
      new MutationObserver(() => { if (cardId) showCard(cardId); }).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
      Alive.huntCard = { show: showCard, hide: hideCard };
      const hintT = parseLS("seoulSecretHints", {}, v => typeof v === "object" && !Array.isArray(v));   // id -> tier (2: region shown, 3: warmer on)
      const saveHints = () => LS.set("seoulSecretHints", JSON.stringify(hintT));
      hunt.warm = {}; for (const [k, v] of Object.entries(hintT)) if (v >= 3) hunt.warm[k] = true;
      hunt.off = !HUNT || LS.get("seoulHuntOff") === "1";
      const count = () => hunt.found.size;
      // owner 12/09: the fox's frame is a painted door and the tiger's carries ink smudges, so their sprite alpha made a
      // door-shaped or blotchy shadow; these hand-cut masks (frame 0 size) hold only the creature
      const SILM = {}; for (const k of ["gumiho", "paw"]) { const i = new Image(); i.src = BASE + "sil_" + k + ".webp"; SILM[k] = i; }
      function thumb(id, sil) {      // the found secret, drawn small from its own frames; sil: only its shape, for a locked slot
        const S = A && A.sec && A.sec[SECF[id]], c = document.createElement("canvas");
        if (!S) return c;
        if (!S.lv) {           // the blinking window: a small block of lit windows, one of them dark
          c.width = 64; c.height = 60; const x = c.getContext("2d"); x.fillStyle = "#39415a"; x.fillRect(8, 2, 48, 58);
          for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) { x.fillStyle = i === 1 && j === 2 ? "#1d2336" : "#f2c96a"; x.fillRect(13 + i * 14, 7 + j * 13, 10, 9); }
          if (sil) { x.globalCompositeOperation = "source-in"; x.fillStyle = "rgba(150,124,92,.55)"; x.fillRect(0, 0, c.width, c.height); }
          return c; }
        const im = S.lv[0].img, f = id === "moon" || id === "turtle" ? Math.min(2, S.frames - 1) : 0;
        // drawn at about 2x the box, shown whole (contain) by CSS
        const k = Math.min(1.5, 260 / S.cw, 220 / S.ch); c.width = Math.max(1, Math.round(S.cw * k)); c.height = Math.max(1, Math.round(S.ch * k));
        const x = c.getContext("2d", sil ? { willReadFrequently: true } : undefined); if (sil) { /* no backdrop: the shape comes from the sprite alpha */ } else if (id === "moon") { x.fillStyle = "#efe7c4"; x.beginPath(); x.arc(c.width / 2, c.height / 2, Math.min(c.width, c.height) / 2, 0, 7); x.fill(); x.globalCompositeOperation = "multiply"; }
        if (!sil && id === "imugi") { x.fillStyle = "#c9d6c8"; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = "multiply"; }
        if (!sil && id === "dragon") { x.fillStyle = "#b9bfc2"; x.fillRect(0, 0, c.width, c.height); }
        // the whole secret at its natural aspect (owner 12/09: no cropping); patches keep only a hair of their feathered edge off
        const sc = im.width / (S.cw * S.frames), ins = ["gumiho", "paw"].includes(id) ? 0.04 : 0.01;
        const mk = sil && SILM[id] && SILM[id].complete && SILM[id].naturalWidth ? SILM[id] : null;
        if (mk) {             // cropped to the creature, so it sits in the middle of the slot (owner 12/09)
          const q = Math.min(1.5 * S.cw / mk.naturalWidth, 260 / mk.naturalWidth, 220 / mk.naturalHeight, 1.5);
          c.width = Math.round(mk.naturalWidth * q); c.height = Math.round(mk.naturalHeight * q); x.drawImage(mk, 0, 0, c.width, c.height); }
        else x.drawImage(im, (f * S.cw + S.cw * ins) * sc, S.ch * ins * sc, S.cw * (1 - 2 * ins) * sc, S.ch * (1 - 2 * ins) * sc, 0, 0, c.width, c.height);
        if (sil) {             // a flat ink shadow: alpha cut at half, so faint washes (cloud, mist) drop out and the figure reads
          const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
          for (let i = 0; i < p.length; i += 4) { const on = p[i + 3] > 120; p[i] = 150; p[i + 1] = 124; p[i + 2] = 92; p[i + 3] = on ? 140 : 0; }
          x.putImageData(d, 0, 0); }
        return c;
      }
      function render() {
        chip.querySelector(".lb").textContent = T("huntChip"); chip.querySelector(".n").textContent = count() + "/" + N;
        chip.setAttribute("aria-label", T("huntTitle") + " " + count() + "/" + N);
        book.querySelector(".tt").textContent = T("huntTitle"); book.querySelector("h2 .n").textContent = count() + "/" + N;
        book.querySelector(".bar i").style.width = (100 * count() / N) + "%";
        book.classList.toggle("all", count() >= N); book.querySelector(".dt").textContent = T("huntDone");
        book.querySelector(".replay").textContent = T("huntTour"); book.querySelector(".card").textContent = T("huntCard");
        book.querySelector(".replay").style.display = book.querySelector(".card").style.display = count() >= N ? "" : "none";
        book.querySelector(".off").textContent = T(hunt.off ? "huntOn" : "huntOff"); book.querySelector(".off").setAttribute("aria-pressed", hunt.off ? "true" : "false");
        book.querySelector(".off").style.display = hunt.off ? "" : "none";   // owner 12/09: no "hide the hunt"; the button only brings a hidden hunt back
        book.querySelector(".close").textContent = T("huntClose");
        const rs = book.querySelector(".restart"); rs.textContent = T("huntRestart"); rs.parentElement.style.display = count() || Object.keys(hintT).length ? "" : "none";
        const g = book.querySelector(".grid"); g.innerHTML = "";
        for (const id of Alive.SEC) {
          const got = hunt.found.has(id), el = document.createElement(got ? "button" : "div"); el.className = "slot" + (got ? " got" : "");
          const th = document.createElement("div"); th.className = "th";
          if (got) { th.appendChild(thumb(id)); const m = document.createElement("span"); m.className = "mk"; m.innerHTML = SVG.check; th.appendChild(m); }
          else th.appendChild(thumb(id, true));      // every locked slot shows its secret's shadow (owner 12/09: no "?")
          el.appendChild(th);
          const add = (cl, tx) => { const d = document.createElement("div"); d.className = cl; d.textContent = tx; el.appendChild(d); };
          if (got) { add("nm", T(`sec_${id}_n`)); add("hn", T(`sec_${id}_t`)); if (T(`sec_${id}_l`)) add("ln", T(`sec_${id}_l`)); el.title = T("huntGo"); el.onclick = () => { close(); flyTo(id); }; }
          else {
            add("hn", T(`sec_${id}_h`));
            const tier = hintT[id] || 1;
            if (tier >= 2) add("rg", T(`sec_${id}_r`));
            if (tier >= 3) add("rg", T("huntWarm"));
            // owner 12/09: one button. It flies onto the tale and stops where it shimmers into view (reveal about 0.7):
            // past the tap threshold (0.6), short of the auto-find one (0.8), the same on every screen; one tap or a little
            // more zoom collects it
            if (tier >= 3) { const b = document.createElement("button"); b.className = "hb"; b.type = "button"; b.textContent = T("huntNear");
              b.onclick = () => { close(); Alive.revealBand && Alive.revealBand();
                let lo = REVEAL[0], hi = REVEAL[1]; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (smooth(REVEAL[0], REVEAL[1], m) < 0.7) lo = m; else hi = m; }
                const bx = Alive.secretBox(id), h = Math.min(10880, innerHeight / lo);
                flyCamTo({ cx: bx.x + bx.w / 2, cy: clamp(bx.y + bx.h / 2, h / 2, 10880 - h / 2), h }, 2.4); };
              el.appendChild(b); }
            if (tier < 3) { const b = document.createElement("button"); b.className = "hb"; b.type = "button"; b.textContent = T("huntHint");
              b.onclick = () => { hintT[id] = tier + 1; if (hintT[id] >= 3) hunt.warm[id] = true; saveHints(); render(); }; el.appendChild(b); }
          }
          g.appendChild(el);
        }
      }
      function open() { hideCard(); render(); book.classList.add("open"); book.querySelector(".pg").scrollTop = 0; book.querySelector(".close").focus({ preventScroll: true }); }
      function close() { book.classList.remove("open"); chip.focus({ preventScroll: true }); }
      function flyTo(id) {
        const b = Alive.secretBox(id), h = Math.max(b.h * 2.2, innerHeight / 0.95);
        // on a phone the tale card covers about the bottom third: the secret is centred in the part above it,
        // even when that means looking a little past the painting's bottom edge (the card hides that strip)
        const f = innerWidth < 720 ? 0.36 : 0;
        const c = { cx: b.x + b.w / 2, cy: clamp(b.y + b.h / 2 + h * f / 2, h / 2, 10880 - h / 2 + h * f), h, slack: f ? h : 0 };   // slack: camFit lets cy past the edge
        flyCamTo(c, 2.4);
      }
      book.addEventListener("click", e => { if (e.target === book) close(); });
      book.querySelector(".close").onclick = close;
      // owner 12/09: a toggle that shows its state (hide / show again); the menu row and the start panel also turn it back on
      book.querySelector(".off").onclick = () => { hunt.off = !hunt.off; LS.set("seoulHuntOff", hunt.off ? "1" : "0"); show(); Alive.panel && Alive.panel.refresh && Alive.panel.refresh(); window.SeoulMenu && window.SeoulMenu.render(); };
      // owner 12/09: start the hunt over: only the hunt's own progress (found, hints, the find effect); Cheese's Day is kept
      book.querySelector(".restart").onclick = async () => {
        if (!await Alive.ask(T("huntRestartQ"), T("huntRestart"), T("cancel"))) return;
        hunt.found.clear(); hunt.fx = null; hunt.warm = {}; hunt.warmNow = false; hunt.cueShown = {}; hunt.near = {}; hunt.seen = {}; hunt.sv = {}; hunt.drawnNow = [];
        for (const k of Object.keys(hintT)) delete hintT[k];
        try { localStorage.removeItem("seoulSecrets"); localStorage.removeItem("seoulSecretHints"); } catch (e) {}
        show(); Alive.panel && Alive.panel.refresh && Alive.panel.refresh(); window.SeoulMenu && window.SeoulMenu.render();
        book.querySelector(".close").focus({ preventScroll: true });
      };
      book.querySelector(".replay").onclick = () => { close(); replay(); };
      book.querySelector(".card").onclick = () => shareCard();
      addEventListener("keydown", e => { if (e.key === "Escape" && book.classList.contains("open")) { close(); e.stopImmediatePropagation(); } }, true);
      chip.onclick = () => { if (!HUNT) return; if (hunt.off) { hunt.off = false; LS.set("seoulHuntOff", "0"); } open(); };
      function show() {
        const vis = HUNT && Alive.on && Alive.ready && !hunt.off;
        chip.style.display = vis ? "flex" : "none"; render();
      }
      // the find: a red seal stamped where it was found, the counter ticks, a short buzz where phones allow it
      hunt.onFound = (id, x, y) => {
        const st = document.createElement("div"); st.className = "huntStamp";
        const sx = x + (x < innerWidth - 150 ? 95 : -95); st.style.left = clamp(sx, 50, innerWidth - 50) + "px"; st.style.top = clamp(y - 70, 70, innerHeight - 140) + "px";
        st.innerHTML = "<b>" + count() + "</b><i></i>"; st.querySelector("i").textContent = T("huntFound");
        document.body.appendChild(st);
        // after a beat the seal flies into the counter, which then ticks
        setTimeout(() => { const r = chip.getBoundingClientRect(); st.classList.add("go"); st.style.left = (r.left + 14) + "px"; st.style.top = (r.top + r.height / 2) + "px"; }, 1500);
        setTimeout(() => { st.remove(); render(); chip.classList.add("tick"); setTimeout(() => chip.classList.remove("tick"), 300); }, 2100);
        try { navigator.vibrate && navigator.vibrate(count() >= N ? [15, 80, 15, 80, 30] : 15); } catch (e) {}
        if (count() < N) setTimeout(() => { if (!Alive.tour && !document.body.classList.contains("story") && !book.classList.contains("open")) showCard(id); }, 1700);
        if (count() === Math.ceil(N / 2)) setTimeout(() => toast(T("huntHalf"), 4500), 2200);
        if (count() >= N) setTimeout(() => {      // the last one: a big seal in the middle, then the album
          const big = document.createElement("div"); big.className = "huntBig"; big.innerHTML = "<b>10/10</b><i></i>"; big.querySelector("i").textContent = T("huntDone");
          document.body.appendChild(big); setTimeout(() => { big.remove(); open(); }, 2600);
        }, 2200);
      };
      Alive.hunt.find = id => { const b = Alive.secretBox(id); foundSecret(id, b); };     // tests
      // tap on a revealed secret counts at once
      // one quiet line the first time, after the unroll; gone on the first zoom or after 8 s
      let toastEl = null;
      function toast(msg, ms) {
        if (toastEl) toastEl.remove();
        const t = toastEl = document.createElement("div"); t.id = "huntToast"; t.setAttribute("role", "status");
        const s = document.createElement("span"); s.textContent = msg; const x = document.createElement("button"); x.innerHTML = SVG.x; x.setAttribute("aria-label", T("huntClose"));
        t.append(s, x); document.body.appendChild(t); requestAnimationFrame(() => { t.style.opacity = "1"; t.style.transform = "translate(-50%,0)"; });
        const off = () => { t.style.opacity = "0"; setTimeout(() => t.remove(), 500); v && v.removeHandler("zoom", off); };
        x.onclick = off; setTimeout(off, ms); return off;
      }
      function onboard() {
        if (LS.get("seoulHuntIntro") || hunt.off || !Alive.on || q.get("chip") === "0" || Alive.panel) return;   // the start panel teaches the hunt now
        if (!v) { setTimeout(onboard, 1500); return; }
        if (document.body.classList.contains("intro") || document.body.classList.contains("story") || Alive.tour) { setTimeout(onboard, 1500); return; }
        LS.set("seoulHuntIntro", "1"); const off = toast(T("huntIntro"), 8000); v.addOnceHandler("zoom", off);
      }
      setTimeout(onboard, 6000);
      // completion: a fly-through of all ten, and a keepsake card drawn here (no locations on it)
      function replay() {
        let i = 0; const next = () => { if (i >= Alive.SEC.length || Alive.tour || document.body.classList.contains("story")) return; flyTo(Alive.SEC[i++]); flight.timer = setTimeout(next, 4200); }; next();
      }
      const STRIP = new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = "overview_strip.jpg"; });
      // owner 12/10: the card shows the painting itself and the ten tales found, not a color band and ten ticks
      async function shareCard() {
        const c = document.createElement("canvas"); c.width = 1200; c.height = 630; const x = c.getContext("2d");
        const strip = await STRIP;       // loaded ahead, so the share sheet still opens inside the tap (iOS needs that)
        const FONT = '"ScrollUI","NotoJPSub","NotoSCSub",system-ui,sans-serif';
        try { await Promise.all([document.fonts.load("700 44px ScrollUI", T("huntShare")), document.fonts.load("20px ScrollUI", "10 / 10")]); } catch (e) {}
        x.fillStyle = "#f3e8d4"; x.fillRect(0, 0, 1200, 630);
        x.fillStyle = "#2b241c"; x.font = "700 42px " + FONT; x.textAlign = "center"; x.textBaseline = "alphabetic"; x.fillText(T("huntShare"), 600, 74);
        if (strip) { const h = Math.round(1080 * strip.height / strip.width); x.drawImage(strip, 60, 100, 1080, h); x.strokeStyle = "#6b4f36"; x.lineWidth = 2; x.strokeRect(59, 99, 1082, h + 2); }
        Alive.SEC.forEach((id, k) => {           // two rows of five, each tale drawn whole in its cell with a red seal
          const cx = 60 + (k % 5) * 218, cy = 268 + Math.floor(k / 5) * 160, cw = 202, ch = 146, got = hunt.found.has(id);
          x.fillStyle = got ? "#efe2c9" : "#e7d8bc"; x.beginPath(); x.roundRect ? x.roundRect(cx, cy, cw, ch, 10) : x.rect(cx, cy, cw, ch); x.fill();
          const t = thumb(id, !got);
          if (t.width > 1) { const s = Math.min((cw - 20) / t.width, (ch - 20) / t.height, 2); const w = t.width * s, h = t.height * s; x.drawImage(t, cx + (cw - w) / 2, cy + (ch - h) / 2, w, h); }
          if (got) { x.save(); x.translate(cx + cw - 18, cy + 18); x.rotate(-0.1); x.fillStyle = "#b8322a"; x.fillRect(-13, -13, 26, 26);
            x.strokeStyle = "#fbe9d6"; x.lineWidth = 3.5; x.lineCap = x.lineJoin = "round"; x.beginPath(); x.moveTo(-6, 0); x.lineTo(-1.5, 5); x.lineTo(7, -5); x.stroke(); x.restore(); }
        });
        x.fillStyle = "#6b4f36"; x.font = "20px " + FONT; x.textAlign = "left"; x.fillText(count() + " / " + N, 60, 612);
        x.textAlign = "right"; x.fillText("bzantium.github.io/demos/seoul-nano-banana-3", 1140, 612);
        c.toBlob(async b => {
          const f = new File([b], "seoul-secrets.png", { type: "image/png" });
          try { if (navigator.canShare && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: T("huntShare") }); return; } } catch (e) {}
          const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "seoul-secrets.png"; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        });
      }
      // the counter glows when a hinted ("warmer") secret is close and zoomed in
      if (HUNT) setInterval(() => { chip.classList.toggle("warm", !!hunt.warmNow && !hunt.off); document.body.classList.toggle("touring", !!Alive.tour); }, 400);   // the hunt's own pollers run only with the hunt
      new MutationObserver(render).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
      const wasLife = ui.lifeChanged; ui.lifeChanged = on => { wasLife(on); show(); };
      const iv = HUNT && setInterval(() => { if (Alive.failed) clearInterval(iv); else if (Alive.ready && v) { clearInterval(iv); show(); hookTap(); } }, 300);
      function hookTap() {
      v.addHandler("canvas-click", e => {
        if (!e.quick || hunt.off || !Alive.on || Alive.tour || document.body.classList.contains("story")) return;
        const p = v.viewport.viewerElementToImageCoordinates(e.position), r = smooth(REVEAL[0], REVEAL[1], viewXf().css);
        if (r < 0.6) return;
        for (const id of Alive.SEC) { if (hunt.found.has(id)) continue; const b = Alive.secretBox(id);
          // only while it is actually showing (some secrets have hidden phases)
          const pad = Math.max(40, (innerWidth < 720 ? 32 : 18) / Math.max(1e-3, viewXf().css));     // a finger is wide: at least 32 css px around it on a phone
          if (p.x > b.x - pad && p.x < b.x + b.w + pad && p.y > b.y - pad && p.y < b.y + b.h + pad && performance.now() - (hunt.lastShow[id] || -1e9) < 400) { foundSecret(id, b); break; } }
      });
      }
      const cue = document.createElement("div"); cue.id = "tapCue"; cue.setAttribute("aria-hidden", "true"); document.body.appendChild(cue);
      hunt.tapCue = (id, x, y) => {
        if (LS.get("seoulTapTaught") === "1" || cue._id === id) return;
        cue._id = id; cue.textContent = T("huntTap"); cue.style.left = x + "px"; cue.style.top = y + "px"; cue.classList.add("on");
        clearTimeout(cue._t); cue._t = setTimeout(() => { cue.classList.remove("on"); }, 6000);
      };
      hunt.tapCueHide = () => { LS.set("seoulTapTaught", "1"); cue.classList.remove("on"); };
      Alive.huntUI = { open, close, render, flyTo, refresh: () => show() };
    })();
    if (H.$("bLife")) H.$("bLife").onclick = () => setOn(!Alive.on);
    H.$("bFollowCat").onclick = () => go("cat");
    setTimeout(() => ui.lifeChanged(Alive.on), 0);
  };
  const wait = () => window.__viewer ? init(window.__viewer) : setTimeout(wait, 30);
  wait();
})();
