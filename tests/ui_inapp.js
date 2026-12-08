// needs puppeteer-core (npm i puppeteer-core) and the viewer served at $VIEWER_URL (default http://localhost:8000/)
const BASE = process.env.VIEWER_URL || 'http://localhost:8000/', ROOT = require('path').resolve(__dirname, '..');
const p = require('puppeteer-core'); const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await p.launch({executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu']});
  const pg = await b.newPage(); const errs = []; pg.on('pageerror', e => errs.push(String(e)));
  await pg.setUserAgent('Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 KAKAOTALK 10.8.0');
  // in-app browser: top bar + bottom toolbar leave about 360x640 of a 360x780 screen
  await pg.setViewport({width: 360, height: 640, isMobile: true, hasTouch: true, deviceScaleFactor: 3});
  await pg.goto(BASE + '?lang=ko', {waitUntil: 'networkidle0'}); await wait(1500);
  await pg.evaluate(() => window.__show(0)); await wait(2600);
  const r = await pg.evaluate(() => { const c = document.getElementById('cap').getBoundingClientRect(), bar = document.getElementById('bar').getBoundingClientRect();
    return {capTop: Math.round(c.top), capBottom: Math.round(c.bottom), barBottom: Math.round(bar.bottom), innerH: innerHeight, text: document.getElementById('cK').textContent}; });
  await pg.screenshot({path: ROOT + '/out/checks/i18n/kakao_360x640_ko_lostcat.png'});
  await pg.evaluate(() => document.getElementById('menu').click()); await wait(500);
  await pg.screenshot({path: ROOT + '/out/checks/i18n/kakao_360x640_menu.png'});
  console.log(JSON.stringify(r), 'errors', JSON.stringify(errs)); await b.close();
})();
