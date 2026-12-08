const BASE = process.env.VIEWER_URL || 'http://localhost:8000/', ROOT = require('path').resolve(__dirname, '..');
const { launch, startRec, wait } = require('./rec');
const fs = require('fs'); const { execFileSync } = require('child_process');
const OUT = ROOT + '/out/checks/intro';
(async () => { fs.mkdirSync(OUT, { recursive: true }); const b = await launch(); const pg = await b.newPage(); pg.on('pageerror', e => console.log('ERR', e.message));
  const res = {};
  for (const [w, h, mob, tag] of [[390, 844, true, 'phone_390x844'], [1440, 900, false, 'desk_1440x900']]) {
    await pg.setViewport({ width: w, height: h, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1 });
    await pg.goto('data:text/html,<body style="margin:0;background:%231c1a17"></body>');
    const stop = await startRec(pg, require("path").join(require("os").tmpdir(), `rec_${tag}`), { maxWidth: mob ? 780 : 1440, maxHeight: mob ? 1688 : 900 });
    await pg.goto(BASE + '?intro=1&lang=ko', { waitUntil: 'domcontentloaded' });
    await pg.waitForFunction(() => !document.getElementById('intro') && !document.body.classList.contains('intro'), { timeout: 15000 });
    await wait(1200);
    const ft = await pg.evaluate(() => ({ ft: window.__introFT, hold: window.__introHold }));
    const n = await stop(`${OUT}/intro_${tag}.mp4`);
    const a = ft.ft.slice(1), s = [...a].sort((p, q) => p - q), q = f => +s[Math.floor(f * (s.length - 1))].toFixed(1);
    res[tag] = { frames: a.length, hold_ms: ft.hold, median: q(.5), p95: q(.95), max: q(1), over20ms: a.filter(x => x > 20).length, over33ms: a.filter(x => x > 33).length, screencastFrames: n };
    fs.writeFileSync(`${OUT}/frametimes_${tag}.json`, JSON.stringify({ summary: res[tag], ft_ms: a.map(x => +x.toFixed(2)) }));
    // hand-off diff: the last animation frame (roll past the right edge) vs the live viewer with the intro removed
    await pg.goto(BASE + '?intro=pause&lang=ko', { waitUntil: 'networkidle0' }); await pg.waitForFunction(() => window.__introReady); await wait(800);
    await pg.evaluate(() => window.__introSeek(window.__introEnd)); await wait(150);
    await pg.screenshot({ path: `${OUT}/handoff_${tag}_last_anim.png` });
    await pg.evaluate(() => document.getElementById('intro').remove()); await wait(150);
    await pg.screenshot({ path: `${OUT}/handoff_${tag}_first_live.png` });
  }
  fs.writeFileSync(`${OUT}/frametimes_summary.json`, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res, null, 1));
  await b.close(); })();
