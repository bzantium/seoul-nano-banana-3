const BASE = process.env.VIEWER_URL || 'http://localhost:8000/', ROOT = require('path').resolve(__dirname, '..');
const { launch, wait } = require('./rec');
(async () => { const b = await launch(); const pg = await b.newPage(); pg.on('pageerror', e => console.log('ERR', e.message));
  await pg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const st = () => pg.evaluate(() => ({ canvas: !!document.getElementById('intro'), introClass: document.body.classList.contains('intro'), ss: sessionStorage.getItem('seoulIntro') }));
  await pg.goto(BASE + '?lang=ko', { waitUntil: 'domcontentloaded' }); await wait(1200);
  console.log('first visit at 1.2s', JSON.stringify(await st()));
  await pg.touchscreen.tap(200, 400); await wait(500); console.log('after tap', JSON.stringify(await st()));
  await pg.goto(BASE + '?lang=ko', { waitUntil: 'domcontentloaded' }); await wait(600); console.log('reload same session', JSON.stringify(await st()));
  await pg.goto(BASE + '?lang=ko&intro=1', { waitUntil: 'domcontentloaded' }); await wait(600); console.log('?intro=1', JSON.stringify(await st()));
  await pg.keyboard.press('Escape'); await wait(500); console.log('key skips', JSON.stringify(await st()));
  await pg.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await pg.goto(BASE + '?lang=ko&intro=1', { waitUntil: 'domcontentloaded' }); await wait(100);
  console.log('reduced @100ms', JSON.stringify(await pg.evaluate(() => ({ fade: !!document.getElementById('fadein'), canvas: !!document.getElementById('intro') }))));
  await wait(900); console.log('reduced @1s', JSON.stringify(await st()), await pg.evaluate(() => !!document.getElementById('fadein')));
  await pg.emulateMediaFeatures([]);
  // flight frame times while stepping stories on desktop
  await pg.setViewport({ width: 1440, height: 900 }); await pg.goto(BASE + '?intro=0&lang=ko', { waitUntil: 'networkidle0' }); await wait(1000);
  await pg.evaluate(() => { window.__ft2 = []; let l = 0; const f = t => { if (l) window.__ft2.push(t - l); l = t; requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await pg.evaluate(() => window.__show(0)); await wait(1400);
  for (let i = 0; i < 10; i++) { await pg.keyboard.press('ArrowRight'); await wait(1400); }
  const a = await pg.evaluate(() => window.__ft2); const s = [...a].sort((p, q) => p - q);
  console.log('story stepping frames', a.length, 'median', s[a.length >> 1].toFixed(1), 'p95', s[Math.floor(a.length * .95)].toFixed(1), 'max', s[a.length - 1].toFixed(1), '>33ms', a.filter(x => x > 33).length);
  await b.close(); })();
