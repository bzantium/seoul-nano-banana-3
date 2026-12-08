// shared helpers: launch, screencast recording to frames + ffmpeg mp4, story geometry probe
const p = require('puppeteer-core');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const wait = ms => new Promise(r => setTimeout(r, ms));
async function launch() {
  return p.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--disable-gpu'] });
}
async function startRec(pg, dir, opts = {}) {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const cdp = await pg.target().createCDPSession(); const frames = [];
  cdp.on('Page.screencastFrame', async f => {
    const n = frames.length; const file = path.join(dir, `f${String(n).padStart(5, '0')}.jpg`);
    fs.writeFileSync(file, Buffer.from(f.data, 'base64')); frames.push([file, f.metadata.timestamp]);
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: opts.maxWidth || 1920, maxHeight: opts.maxHeight || 1920, everyNthFrame: 1 });
  return async function stop(mp4) {
    await cdp.send('Page.stopScreencast'); await wait(200);
    if (!frames.length) return 0;
    const lst = frames.map((f, i) => `file '${f[0]}'\nduration ${Math.max(0.001, ((frames[i + 1] || [0, f[1] + 0.5])[1] - f[1])).toFixed(4)}`).join('\n') + `\nfile '${frames[frames.length - 1][0]}'\n`;
    fs.writeFileSync(path.join(dir, 'list.txt'), lst);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(dir, 'list.txt'), '-vf', 'fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p',
      '-c:v', 'libx264', '-preset', 'faster', '-crf', '22', '-threads', '4', mp4]);
    return frames.length;
  };
}
// on-screen geometry of the active story vs caption card
async function probe(pg, idx) {
  return pg.evaluate((idx) => {
    const v = window.__viewer, S = window.__S; const cap = document.getElementById('cap').getBoundingClientRect();
    const i = idx;
    const out = { cap: [cap.x, cap.y, cap.width, cap.height].map(Math.round) };
    if (i >= 0) {
      const s = S[i]; const a = v.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(s.x, s.y));
      const b = v.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(s.x + s.w, s.y + s.h));
      out.story = [a.x, a.y, b.x - a.x, b.y - a.y].map(Math.round);
      const ov = Math.max(0, Math.min(b.x, cap.right) - Math.max(a.x, cap.left)) * Math.max(0, Math.min(b.y, cap.bottom) - Math.max(a.y, cap.top));
      out.overlapPct = Math.round(100 * ov / ((b.x - a.x) * (b.y - a.y)));
      out.scale = +(v.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(1000, 0)).x - v.viewport.imageToViewerElementCoordinates(new OpenSeadragon.Point(0, 0)).x).toFixed(1);
    }
    return out;
  }, idx);
}
module.exports = { launch, startRec, probe, wait };
