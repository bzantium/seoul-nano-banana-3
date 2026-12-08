// Opening: a closed handscroll unties, moves to the left edge and unrolls left to right over the live viewer.
// The roll, wrapper and tie are painted sprites (Nano Banana 3, native alpha; viewer/intro/*.webp, made by
// scripts/sprites.py + scripts/sprite_assets.py). The painting revealed behind the roll IS the OpenSeadragon canvas at
// the opening view (tiles pre-warmed while the roll waits), so the hand-off needs no texture swap.
// SeoulIntro.run({ paintH, isReady, paused, onDone }); window.__introSeek(t) renders time t (tests, clip export).
(function () {
  const BG = "#1c1a17", SRC = (document.currentScript && document.currentScript.src) || location.href;
  // sprite geometry from scripts/sprite_assets.py (px in the WebP files)
  const G = {"closed": {"w": 113, "h": 1235, "body": 110, "bx": 2, "capT": 70, "capB": 70},
             "open": {"w": 124, "h": 1232, "body": 120, "bx": 2, "capT": 66, "capB": 69},
             "tie": {"w": 311, "h": 468, "bandW": 310, "bandX": 1, "bandTop": 4, "bandBot": 99}};
  const ease = t => 1 - Math.pow(1 - t, 3);                 // ease-out cubic
  const inOut = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  // timeline (s): tie slips off 0..0.7, roll slides to the left edge 0.7..1.15 (wrapper opens), unroll 1.15..3.35
  const T_TIE = 0.7, T_SLIDE = 0.45, T_UNROLL = 2.2, T_END = T_TIE + T_SLIDE + T_UNROLL;
  const load = src => new Promise(res => { const i = new Image(); i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => res(i)); i.onerror = () => res(null); i.src = src; });

  function run(o) {
    const cv = document.createElement("canvas"); cv.id = "intro";
    cv.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100%;z-index:20;touch-action:none;cursor:pointer;background:" + BG;
    document.body.appendChild(cv);
    const g = cv.getContext("2d");
    let W = 0, H = 0, dpr = 1, lastT = 0, img = null;
    function size() { dpr = Math.min(devicePixelRatio || 1, 2.5); W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; }
    size(); addEventListener("resize", () => { size(); if (!done && img) draw(lastT); });   // resizing clears the canvas

    // a roll sprite: caps keep their shape (height from the starting diameter), the body stretches to the paper height,
    // and the diameter scales on the horizontal axis only
    function sprite(im, m, x, d, capS, top, bot, alpha) {
      if (alpha <= 0) return;
      const sx = d / m.body, w = m.w * sx, x0 = x - (m.bx + m.body / 2) * sx, bh = m.h - m.capT - m.capB;
      g.globalAlpha = alpha;
      g.drawImage(im, 0, 0, m.w, m.capT, x0, top - m.capT * capS, w, m.capT * capS);
      g.drawImage(im, 0, m.capT, m.w, bh, x0, top, w, bot - top);
      g.drawImage(im, 0, m.h - m.capB, m.w, m.capB, x0, bot, w, m.capB * capS);
      g.globalAlpha = 1;
    }
    // rotation hint: faint layer lines on the roll's face that travel across it as it rolls (front surface moves right)
    function spin(x, d, top, bot, phase) {
      const r = d / 2;
      for (let k = 0; k < 5; k++) {
        const a = ((phase + k * 1.2566) % 6.2832) - 3.1416;      // angle from the front, -pi..pi
        if (Math.abs(a) > 1.45) continue;
        const lx = x + r * Math.sin(a), op = .16 * Math.cos(a);
        g.fillStyle = `rgba(70,50,30,${op})`; g.fillRect(lx - .6, top + 2, 1.2, bot - top - 4);
        g.fillStyle = `rgba(255,250,235,${op * .8})`; g.fillRect(lx + .8, top + 2, 1, bot - top - 4);
      }
    }
    // on the painting, left of the roll: the paper lifting into the roll (curl shading) ending in a soft contact shadow
    function curl(x, d, top, bot) {
      const r = d / 2, L = x - r, cw = Math.max(12, d * .55);
      const cg = g.createLinearGradient(L - cw, 0, L, 0);
      cg.addColorStop(0, "rgba(0,0,0,0)"); cg.addColorStop(.5, "rgba(255,248,230,.12)"); cg.addColorStop(.82, "rgba(30,20,10,.28)"); cg.addColorStop(1, "rgba(15,10,5,.6)");
      g.fillStyle = cg; g.fillRect(L - cw, top, cw + 1, bot - top);
    }

    function draw(t) {                        // t in seconds since the start
      lastT = t; g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const ph = o.paintH(), d0 = Math.max(46, Math.min(104, W * .15)), d1 = d0 * .62, capS = d0 / G.open.body;
      // the closed roll sits a little smaller in the middle; it grows to the painting's full height as it moves to the left edge
      const k = t < T_TIE ? .8 : t < T_TIE + T_SLIDE ? .8 + .2 * inOut((t - T_TIE) / T_SLIDE) : 1;
      const top = ph / 2 * (1 - k), bot = ph / 2 * (1 + k);
      let x, d = d0, reveal = 0, wrap = 1, p = 0;
      if (t < T_TIE) x = W / 2;
      else if (t < T_TIE + T_SLIDE) { const q = (t - T_TIE) / T_SLIDE; x = W / 2 + (d0 / 2 - W / 2) * inOut(q); wrap = 1 - Math.max(0, Math.min(1, (q - .35) / .55)); }
      else {
        p = ease(Math.min(1, (t - T_TIE - T_SLIDE) / T_UNROLL)); wrap = 0;
        d = d0 + (d1 - d0) * p; x = d0 / 2 + (W + d0 * 1.6 + 30) * p; reveal = x;
      }
      g.clearRect(0, 0, W, H);
      g.fillStyle = BG; g.fillRect(Math.max(0, reveal), 0, W, H);       // right of the roll's axis stays covered
      if (reveal > 0) { g.clearRect(0, 0, reveal, H); curl(x, d, top, bot); }
      // under the closed roll: a soft shadow so it rests on the ground
      if (wrap > 0) { g.fillStyle = `rgba(0,0,0,${.35 * wrap})`; g.beginPath(); g.ellipse(x + d * .18, bot + d * .25, d * .9, d * .18, 0, 0, 7); g.fill(); }
      sprite(img.open, G.open, x, d, capS, top, bot, 1);
      if (wrap > 0) sprite(img.closed, G.closed, x, d, capS, top, bot, wrap);
      if (reveal > 0) spin(x, d, top, bot, (x - d0 / 2) / (d / 2));
      if (t < T_TIE + .05) {                  // the tie slips down along the roll and fades
        const q = Math.min(1, t / T_TIE), m = G.tie, s = d * 1.1 / m.bandW;
        const ty = (top + bot) / 2 - (m.bandTop + m.bandBot) / 2 * s + ease(q) * (bot - top) * .22;
        g.save(); g.globalAlpha = 1 - ease(Math.max(0, (q - .25) / .75));
        g.translate(x, ty); g.rotate(.12 * ease(q));
        g.drawImage(img.tie, -(m.bandX + m.bandW / 2) * s, 0, m.w * s, m.h * s); g.restore();
      }
    }

    let t0 = 0, raf = 0, done = false, started = false, ft = [], last = 0;
    window.__introFT = ft;
    function finish(fast) {
      if (done) return; done = true; cancelAnimationFrame(raf);
      cv.style.transition = `opacity ${fast ? .25 : .35}s`; cv.style.opacity = "0";
      setTimeout(() => cv.remove(), 400); o.onDone();
    }
    function frame(now) {
      if (last) ft.push(now - last); last = now;
      const t = (now - t0) / 1000;
      // hold the tied roll until the opening tiles are in (at most 1.8 s), then run the timeline
      if (!started && t >= T_TIE && !o.isReady()) { if (t < 1.8) { draw(T_TIE - 1e-3); raf = requestAnimationFrame(frame); return; } }
      if (!started && t >= T_TIE) { started = true; window.__introHold = Math.round((t - T_TIE) * 1000); t0 = now - T_TIE * 1000; }
      const tt = (now - t0) / 1000;
      if (tt >= T_END) { cv.style.background = "none"; draw(T_END); finish(false); return; }
      draw(tt); raf = requestAnimationFrame(frame);
    }
    cv.addEventListener("pointerdown", () => finish(true));
    addEventListener("keydown", function k(e) { if (!done) e.stopImmediatePropagation(); finish(true); removeEventListener("keydown", k); });   // the skip key does nothing else
    window.__introEnd = T_END;
    Promise.all(["closed", "open", "tie"].map(n => load(new URL(`intro/${n}.webp`, SRC).href))).then(([closed, open, tie]) => {
      if (!closed || !open || !tie) { finish(true); return; }          // assets missing: skip the intro, never block the viewer
      img = { closed, open, tie }; cv.style.background = "none";
      window.__introSeek = t => { cancelAnimationFrame(raf); draw(t); };   // deterministic frames for recording
      window.__introReady = true;
      draw(0);
      if (o.paused || done) return;
      t0 = performance.now(); raf = requestAnimationFrame(frame);
    });
  }
  window.SeoulIntro = { run };
})();
