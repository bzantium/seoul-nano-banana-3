// needs puppeteer-core (npm i puppeteer-core) and the viewer served at $VIEWER_URL (default http://localhost:8000/)
const BASE = process.env.VIEWER_URL || 'http://localhost:8000/', ROOT = require('path').resolve(__dirname, '..');
const p = require('puppeteer-core');
const OUT = ROOT + '/out/checks/desktop/';
require('fs').mkdirSync(OUT, {recursive: true});
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await p.launch({executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu']});
  const pg = await b.newPage();
  const errs = []; pg.on('pageerror', e => errs.push(String(e)));
  const startFT = () => pg.evaluate(() => { window.__ft = []; let last = performance.now(); const f = t => { window.__ft.push(t - last); last = t; if (window.__ftOn) requestAnimationFrame(f); }; window.__ftOn = true; requestAnimationFrame(f); });
  const stopFT = async () => pg.evaluate(() => { window.__ftOn = false; const a = window.__ft.slice(1).sort((x, y) => x - y); const n = a.length;
    return {frames: n, median: +a[Math.floor(n / 2)].toFixed(1), p95: +a[Math.floor(n * .95)].toFixed(1), max: +a[n - 1].toFixed(1), over33: a.filter(x => x > 33).length}; });
  const st = () => pg.evaluate(() => { const v = window.__viewer, r = v.viewport.viewportToImageRectangle(v.viewport.getBounds());
    return {z: +v.viewport.getZoom().toFixed(4), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), scrollY: window.scrollY}; });
  const log = [];
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    const n = `${w}x${h}`;
    await pg.setViewport({width: w, height: h, deviceScaleFactor: 1});
    await pg.evaluateOnNewDocument(() => localStorage.clear());
    await pg.goto(BASE, {waitUntil: 'networkidle0'}); await wait(1500);
    await pg.screenshot({path: `${OUT}${n}_1_opening.png`});
    log.push(n + ' opening ' + JSON.stringify(await st()));
    // mouse wheel zoom at the cursor (notches of 100)
    await pg.mouse.move(w * 0.4, h * 0.45);
    await startFT(); for (let k = 0; k < 6; k++) { await pg.mouse.wheel({deltaY: -100}); await wait(60); } await wait(1200);
    log.push(n + ' wheel zoom-in ' + JSON.stringify(await stopFT()) + ' ' + JSON.stringify(await st()));
    await pg.screenshot({path: `${OUT}${n}_2_wheelzoom.png`});
    // drag with the mouse
    await startFT(); await pg.mouse.move(w * 0.7, h * 0.5); await pg.mouse.down();
    for (let k = 1; k <= 30; k++) { await pg.mouse.move(w * (0.7 - 0.5 * k / 30), h * 0.5); await wait(16); } await pg.mouse.up(); await wait(1200);
    log.push(n + ' drag ' + JSON.stringify(await stopFT()) + ' ' + JSON.stringify(await st()));
    // trackpad-style two-finger scroll (small fractional deltas): should pan, not zoom
    const before = await st();
    await startFT(); for (let k = 0; k < 30; k++) { await pg.mouse.wheel({deltaX: 12.5, deltaY: 0.5}); await wait(16); } await wait(500);
    log.push(n + ' trackpad pan ' + JSON.stringify(await stopFT()) + ' before ' + JSON.stringify(before) + ' after ' + JSON.stringify(await st()));
    // zoom back out as far as allowed: must stop at full height (no ribbon)
    for (let k = 0; k < 15; k++) { await pg.mouse.wheel({deltaY: 100}); await wait(40); } await wait(1300);
    log.push(n + ' max zoom-out ' + JSON.stringify(await st()));
    // hover tooltip on a dot
    const dot = await pg.$$eval('.dot', ds => { const r = ds[4].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    await pg.mouse.move(dot[0], dot[1]); await wait(300);
    log.push(n + ' tooltip ' + await pg.$eval('#tip', t => getComputedStyle(t).display + ' ' + t.textContent));
    await pg.screenshot({path: `${OUT}${n}_3_tooltip.png`});
    await pg.mouse.click(dot[0], dot[1]); await wait(2600);
    await pg.screenshot({path: `${OUT}${n}_4_caption.png`});
    log.push(n + ' story5 framing ' + JSON.stringify(await pg.evaluate(() => { const v = window.__viewer, s = window.__S[4];
      const a = v.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(s.x, s.y)), c = v.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(s.x + s.w, s.y + s.h));
      const cap = document.getElementById('cap').getBoundingClientRect();
      return {box: [a.x, a.y, c.x, c.y].map(Math.round), cap: [cap.left, cap.top, cap.right, cap.bottom].map(Math.round), coversSubject: !(c.y <= cap.top || a.x >= cap.right)}; })));
    // keyboard: next story, then F
    await pg.keyboard.press('PageDown'); await wait(2600);
    log.push(n + ' PageDown -> ' + await pg.$eval('#cK b', e => e.textContent));
    await pg.keyboard.press('f'); await wait(400);
    log.push(n + ' F fullscreen ' + await pg.evaluate(() => !!document.fullscreenElement));
    await pg.keyboard.press('f'); await wait(400);
    await pg.click('#menu'); await wait(500); await pg.screenshot({path: `${OUT}${n}_5_sheet.png`});
    log.push(n + ' cursor ' + await pg.$eval('.openseadragon-canvas', e => getComputedStyle(e).cursor));
  }
  console.log(log.join('\n')); console.log('errors', JSON.stringify(errs));
  await b.close();
})();
