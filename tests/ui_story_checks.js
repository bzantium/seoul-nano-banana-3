const BASE = process.env.VIEWER_URL || 'http://localhost:8000/', ROOT = require('path').resolve(__dirname, '..');
const { launch, wait } = require('./rec');
(async () => { const b = await launch(); const pg = await b.newPage();
  pg.on('pageerror', e => console.log('ERR', e.message));
  for (const [w, h, mob] of [[1440, 900, false], [390, 844, true], [360, 740, true]]) {
    await pg.setViewport({ width: w, height: h, isMobile: mob, hasTouch: mob, deviceScaleFactor: mob ? 2 : 1 });
    await pg.goto(BASE + '?intro=0', { waitUntil: 'networkidle0' }); await wait(1000);
    for (const l of ['ko', 'en', 'ja', 'zh-Hans', 'es']) {
      await pg.evaluate(l => window.__lang(l), l); await wait(300);
      const hs = []; const nb = new Set(); let clipped = 0;
      for (let i = 0; i < 11; i++) { await pg.evaluate(i => window.__show(i), i); await wait(200);
        const r = await pg.evaluate(() => { const c = document.getElementById('cap').getBoundingClientRect(), n = document.getElementById('bNext').getBoundingClientRect(), tx = document.getElementById('capTx');
          return [Math.round(c.height), Math.round(c.width), Math.round(n.x) + ',' + Math.round(n.y), tx.scrollHeight > tx.clientHeight + 1]; });
        hs.push(r[0] + 'x' + r[1]); nb.add(r[2]); if (r[3]) clipped++; }
      console.log(w, l, 'capSizes', [...new Set(hs)].join(' '), 'nextBtnPos', [...nb].join(' '), 'overflowing', clipped);
    }
  }
  // keys on desktop
  await pg.setViewport({ width: 1440, height: 900 }); await pg.goto(BASE + '?intro=0&lang=ko', { waitUntil: 'networkidle0' }); await wait(800);
  const si = () => pg.evaluate(() => window.__si());
  const cx = () => pg.evaluate(() => Math.round(window.__viewer.viewport.getCenter().x * 1e4));
  let c0 = await cx(); await pg.keyboard.press('ArrowRight'); await wait(1200); console.log('no story: arrow pans', c0 !== await cx(), 'si', await si());
  await pg.keyboard.press('n'); await wait(1300); console.log('n -> si', await si());
  await pg.keyboard.press('ArrowRight'); await wait(1300); console.log('arrow in story -> si', await si());
  await pg.keyboard.press('ArrowLeft'); await pg.keyboard.press('ArrowLeft'); await wait(1300); console.log('2x left -> si (stop at 0)', await si());
  await pg.click('#bNext'); await wait(300); console.log('click next -> si', await si(), 'focus', await pg.evaluate(() => document.activeElement.id || document.activeElement.tagName));
  await pg.keyboard.press(' '); await wait(1300); console.log('space after click -> si', await si());
  await pg.click('#menu'); await wait(400); await pg.keyboard.press('ArrowRight'); await wait(400); console.log('sheet open + arrow -> si', await si());
  await pg.keyboard.press('Escape'); await wait(400); console.log('esc closes sheet, si', await si());
  await pg.keyboard.press('Escape'); await wait(400); console.log('esc leaves story, si', await si());
  c0 = await cx(); await pg.keyboard.press('ArrowRight'); await wait(1200); console.log('then arrow pans', c0 !== await cx());
  await pg.click('#sbtn'); await wait(1300); console.log('pill -> si', await si());
  for (let i = 0; i < 12; i++) { await pg.keyboard.press('ArrowRight'); await wait(150); } await wait(1300); console.log('spam right -> si', await si());
  await b.close(); })();
