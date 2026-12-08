// needs puppeteer-core (npm i puppeteer-core) and the viewer served at $VIEWER_URL (default http://localhost:8000/)
const BASE = process.env.VIEWER_URL || 'http://localhost:8000/', ROOT = require('path').resolve(__dirname, '..');
const p = require('puppeteer-core');
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await p.launch({executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu']});
  const pg = await b.newPage();
  const cdp = await pg.target().createCDPSession();
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: pts.map((q, i) => ({x: q[0], y: q[1], id: i}))});
  async function drag(x0, x1, y, ms) { const n = Math.round(ms / 16); await touch('touchStart', [[x0, y]]);
    for (let k = 1; k <= n; k++) { await touch('touchMove', [[x0 + (x1 - x0) * k / n, y]]); await wait(16); } await touch('touchEnd', []); }
  await pg.setViewport({width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2});
  for (const hint of [true, false]) {
    await pg.evaluateOnNewDocument((h) => { if (h) localStorage.clear(); else localStorage.setItem('seoulScrollHint', '1'); }, hint);
    await pg.goto(BASE, {waitUntil: 'networkidle0'}); await wait(5000);
    await pg.evaluate(() => { window.__lt = []; new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({type: 'longtask'});
      window.__ft = []; let last = performance.now(); const f = t => { if (t - last > 40) window.__ft.push([Math.round(last), Math.round(t - last)]); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f); window.__t0 = performance.now(); });
    for (let i = 0; i < 3; i++) { await drag(310, 60, 380, 300); await wait(1200); }
    console.log('hint', hint, JSON.stringify(await pg.evaluate(() => ({t0: Math.round(window.__t0), slowFrames: window.__ft, longtasks: window.__lt}))));
  }
  await b.close();
})();
