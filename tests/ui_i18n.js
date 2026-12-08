// needs puppeteer-core (npm i puppeteer-core) and the viewer served at $VIEWER_URL (default http://localhost:8000/)
const BASE = process.env.VIEWER_URL || 'http://localhost:8000/', ROOT = require('path').resolve(__dirname, '..');
const p = require('puppeteer-core');
const OUT = ROOT + '/out/checks/i18n/';
require('fs').mkdirSync(OUT, {recursive: true});
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await p.launch({executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu']});
  const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e)));
  await pg.evaluateOnNewDocument(() => localStorage.setItem('seoulScrollHint', '1'));
  const log = [];
  for (const [w, h] of [[360, 740], [390, 844]]) {
    await pg.setViewport({width: w, height: h, isMobile: true, hasTouch: true, deviceScaleFactor: 2});
    for (const lang of ['ko', 'en', 'ja', 'zh-Hans', 'es']) {
      await pg.goto(`${BASE}?lang=${lang}`, {waitUntil: 'networkidle0'}); await wait(1200);
      const k = await pg.evaluate(async () => { const T = await (await fetch(`i18n/${document.documentElement.lang}.json`)).json();
        let best = 0, bl = 0; window.__S.forEach((s, i) => { const L = T.stories[s.id].text.length + T.stories[s.id].title.length; if (L > bl) { bl = L; best = i; } }); return best; });
      for (const [tag, idx] of [['longest', k], ['lostcat', 0]]) {
        if (tag === 'lostcat' && w !== 390) continue;
        await pg.evaluate(i => window.__show(i), idx); await wait(2400); await pg.evaluate(() => document.fonts.ready);
        const r = await pg.evaluate(i => { const v = window.__viewer, s = window.__S[i], cap = document.getElementById('cap'), tx = document.getElementById('capTx');
          const a = v.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(s.x, s.y)), c = v.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(s.x + s.w, s.y + s.h));
          const cr = cap.getBoundingClientRect(), t1 = document.getElementById('cK');
          return {lang: document.documentElement.lang, title: document.title, story: s.id, capH: Math.round(cr.height), capTop: Math.round(cr.top),
                  lines: Math.round(t1.getBoundingClientRect().height / parseFloat(getComputedStyle(t1).lineHeight)),
                  clipped: tx.scrollHeight > tx.clientHeight + 1, ellipsis: getComputedStyle(t1).textOverflow,
                  subjectAbove: c.y <= cr.top + 1, fontsJP: document.fonts.check('14px NotoJPSub', 'の'), };
        }, idx);
        log.push(`${w}x${h} ${tag} ${JSON.stringify(r)}`);
        await pg.screenshot({path: `${OUT}${w}x${h}_${lang}_${tag}.png`});
      }
    }
  }
  // language picked from navigator.languages without ?lang
  const pg2 = await b.newPage(); await pg2.evaluateOnNewDocument(() => { Object.defineProperty(navigator, 'languages', {get: () => ['ja-JP', 'en']}); });
  await pg2.goto(BASE, {waitUntil: 'networkidle0'}); await wait(800);
  log.push('navigator ja-JP -> ' + await pg2.evaluate(() => document.documentElement.lang + ' / ' + document.title));
  console.log(log.join('\n')); console.log('errors', JSON.stringify(errs)); await b.close();
})();
