const BASE = process.env.VIEWER_URL || 'http://localhost:8000/', ROOT = require('path').resolve(__dirname, '..');
const { launch, wait } = require('./rec');
const fs = require('fs'); const { execFileSync } = require('child_process');
const D = require('path').join(require('os').tmpdir(), 'unroll_clip'); const OUT = ROOT + '/out/video';
(async () => { fs.rmSync(D, { recursive: true, force: true }); fs.mkdirSync(D, { recursive: true });
  const b = await launch(); const pg = await b.newPage(); await pg.setViewport({ width: 1920, height: 1080 });
  await pg.goto(BASE + '?intro=pause&lang=ko', { waitUntil: 'networkidle0' }); await pg.waitForFunction(() => window.__introReady); await wait(1500);
  const end = await pg.evaluate(() => window.__introEnd), fps = 60, N = Math.round((end + 0.4) * fps);
  // hide the (empty) time bar strip under the painting for a clean clip: it is not shown during the intro anyway
  for (let i = 0; i < N; i++) { await pg.evaluate(t => window.__introSeek(t), Math.min(end, i / fps));
    await pg.screenshot({ path: `${D}/f${String(i).padStart(4, '0')}.png` }); }
  await b.close();
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${D}/f%04d.png`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-threads', '4', '-movflags', '+faststart', `${OUT}/unroll_1080p.mp4`]);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(fps), '-i', `${D}/f%04d.png`, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', '-row-mt', '1', '-threads', '4', `${OUT}/unroll_1080p.webm`]);
  console.log('frames', N);
})();
