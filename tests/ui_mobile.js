// needs puppeteer-core (npm i puppeteer-core) and the viewer served at $VIEWER_URL (default http://localhost:8000/)
const BASE = process.env.VIEWER_URL || 'http://localhost:8000/', ROOT = require('path').resolve(__dirname, '..');
const p = require('puppeteer-core');
const OUT = ROOT + '/out/checks/mobile/';
require('fs').mkdirSync(OUT, {recursive: true});
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await p.launch({executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu']});
  const pg = await b.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(String(e)));
  const cdp = await pg.target().createCDPSession();
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: pts.map((q, i) => ({x: q[0], y: q[1], id: i}))});
  async function drag(x0, y0, x1, y1, ms) { const n = Math.max(2, Math.round(ms / 16)); await touch('touchStart', [[x0, y0]]);
    for (let k = 1; k <= n; k++) { await touch('touchMove', [[x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n]]); await wait(16); } await touch('touchEnd', []); }
  async function pinch(cx, cy, d0, d1, ms) { const n = Math.round(ms / 16); await touch('touchStart', [[cx - d0, cy], [cx + d0, cy]]);
    for (let k = 1; k <= n; k++) { const d = d0 + (d1 - d0) * k / n; await touch('touchMove', [[cx - d, cy], [cx + d, cy]]); await wait(16); } await touch('touchEnd', []); }
  async function tap(x, y) { await touch('touchStart', [[x, y]]); await wait(40); await touch('touchEnd', []); }
  const startFT = () => pg.evaluate(() => { window.__ft = []; let last = performance.now(); const f = t => { window.__ft.push(t - last); last = t; if (window.__ftOn) requestAnimationFrame(f); }; window.__ftOn = true; requestAnimationFrame(f); });
  const stopFT = async () => pg.evaluate(() => { window.__ftOn = false; const a = window.__ft.slice(1).sort((x, y) => x - y); const n = a.length;
    return {frames: n, median: +a[Math.floor(n / 2)].toFixed(1), p95: +a[Math.floor(n * .95)].toFixed(1), max: +a[n - 1].toFixed(1), over33: a.filter(x => x > 33).length}; });
  const log = [];
  for (const [name, w, h] of [['portrait', 390, 844], ['landscape', 844, 390]]) {
    await pg.setViewport({width: w, height: h, isMobile: true, hasTouch: true, deviceScaleFactor: 2});
    await pg.evaluateOnNewDocument(() => localStorage.clear());
    await pg.goto(BASE, {waitUntil: 'networkidle0'}); await wait(1200);
    await pg.screenshot({path: `${OUT}${name}_1_opening.png`});
    const z0 = await pg.evaluate(() => window.__viewer.viewport.getZoom());
    await startFT(); await drag(w * 0.8, h * 0.45, w * 0.15, h * 0.45, 300); await wait(150);
    await pg.screenshot({path: `${OUT}${name}_2_midpan.png`}); await wait(1200); log.push(name + ' pan+flick ' + JSON.stringify(await stopFT()));
    const xAfter = await pg.evaluate(() => window.__viewer.viewport.viewportToImageRectangle(window.__viewer.viewport.getBounds()).x);
    await startFT(); await pinch(w / 2, h * 0.45, 40, 140, 500); await wait(1200); log.push(name + ' pinch ' + JSON.stringify(await stopFT()));
    const z1 = await pg.evaluate(() => window.__viewer.viewport.getZoom());
    await startFT(); await tap(w * 0.3, h * 0.4); await wait(120); await tap(w * 0.3, h * 0.4); await wait(1300); log.push(name + ' double-tap ' + JSON.stringify(await stopFT()));
    const z2 = await pg.evaluate(() => window.__viewer.viewport.getZoom());
    log.push(`${name} zoom open ${z0.toFixed(4)} after pinch ${z1.toFixed(4)} after double-tap ${z2.toFixed(4)}; pan moved to x=${Math.round(xAfter)}`);
    // scrubber: drag along the bar
    const bar = await pg.$eval('#track', el => { const r = el.getBoundingClientRect(); return [r.left, r.top + r.height / 2, r.width]; });
    await pg.evaluate(() => window.__home(true)); await wait(400);
    await touch('touchStart', [[bar[0] + bar[2] * 0.1, bar[1]]]);
    for (let k = 1; k <= 20; k++) { await touch('touchMove', [[bar[0] + bar[2] * (0.1 + 0.5 * k / 20), bar[1]]]); await wait(16); }
    await pg.screenshot({path: `${OUT}${name}_3_scrubber.png`}); await touch('touchEnd', []);
    // story via dot tap -> caption
    const dot = await pg.$$eval('.dot', ds => { const r = ds[9].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await tap(dot[0], dot[1]); await wait(2600);
    await pg.screenshot({path: `${OUT}${name}_4_caption.png`});
    const fit = await pg.evaluate(() => { const v = window.__viewer, s = window.__S[9];
      const a = v.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(s.x, s.y)), c = v.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(s.x + s.w, s.y + s.h));
      const cap = document.getElementById('cap').getBoundingClientRect(); return {box: [a.x, a.y, c.x, c.y].map(Math.round), capTop: Math.round(cap.top), ok: a.y >= 0 && c.y <= cap.top && a.x >= 0 && c.x <= innerWidth}; });
    log.push(name + ' story10 framing ' + JSON.stringify(fit));
    await drag(w * 0.8, h * 0.4, w * 0.1, h * 0.4, 250); await wait(1500); await drag(w * 0.8, h * 0.4, w * 0.1, h * 0.4, 250); await wait(1500);
    log.push(name + ' caption after 2 pans ' + JSON.stringify(await pg.evaluate(() => { const c = document.getElementById('cap'); return {shown: getComputedStyle(c).display, far: c.classList.contains('far'), opacity: getComputedStyle(c).opacity}; })));
    await pg.screenshot({path: `${OUT}${name}_4b_caption_far.png`});
    await tap(w - 30, 30); await wait(500); await pg.screenshot({path: `${OUT}${name}_5_sheet.png`});
    const fonts = await pg.evaluate(() => document.fonts.check('14px ScrollUI', '서울의 하루'));
    log.push(name + ' korean font loaded ' + fonts);
  }
  console.log(log.join('\n')); console.log('errors', JSON.stringify(errs));
  await b.close();
})();
