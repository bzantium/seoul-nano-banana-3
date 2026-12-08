"""Refine one window of the master with a hard mask. Usage: refine.py <master.png> <i> <outdir> [--prev left.png] [--next right.png]"""
import argparse, json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import numpy as np
from PIL import Image
import nb, geom as G

Image.MAX_IMAGE_PIXELS = None

PROMPT = """Image 1 is one tall vertical section (section {n} of {N}, counted from the left) cut from a long horizontal hand-scroll painting "서울의 하루" (A Day in Seoul), seen from an elevated oblique bird's-eye view. Image 2 is the edit mask: repaint only the white area; the black strip(s) at the edge are already finished and must stay exactly as it is.
Repaint the white area as a far more detailed version of the same picture: keep the exact composition, horizon line, landmarks, buildings, roads, river course, colours, time-of-day light and painting style of Image 1, but resolve every blurry patch into crisp, finely drawn detail, as in 「청명상하도」. Continue every line, road, roof, river bank and figure seamlessly across the boundary with the black strip so no seam is visible.
Fill the scene with many tiny people, each doing one specific thing (walking, carrying, chatting, cycling, cooking, waiting), small vehicles, trees, laundry, potted plants, and shop signboards in clear, correctly spelled Hangul with fictional shop names (no real brands, no logos). No real identifiable people. No frame, no borders, no captions.
Time of day in this section: {time}.
Things that happen in this section: {scenes}"""

def build(master, i, outdir, prev=None, nxt=None):
    outdir = Path(outdir); outdir.mkdir(parents=True, exist_ok=True)
    m = Image.open(master).convert("RGB")
    s = G.WIN_H / m.height
    left = G.x0(i) / s; right = (G.x0(i) + G.WIN_W) / s
    base = m.resize((G.WIN_W, G.WIN_H), Image.LANCZOS, box=(left, 0, min(right, m.width), m.height))
    mask = np.full((G.WIN_H, G.WIN_W), 255, np.uint8)
    if prev is not None:
        p = Image.open(prev).convert("RGB")
        assert p.size == (G.WIN_W, G.WIN_H), p.size
        strip = p.crop((G.STEP, 0, G.WIN_W, G.WIN_H))
        # crossfade copied strip into the master crop over KEEP..OV so the base itself has no hard cut
        a = np.ones((G.WIN_H, G.OV), np.float32)
        a[:, G.KEEP:] = np.linspace(1, 0, G.OV - G.KEEP)[None, :]
        cur = np.asarray(base.crop((0, 0, G.OV, G.WIN_H)), np.float32)
        mix = np.asarray(strip, np.float32) * a[..., None] + cur * (1 - a[..., None])
        base.paste(Image.fromarray(mix.round().astype(np.uint8)), (0, 0))
        mask[:, :G.KEEP] = 0
    if nxt is not None:  # redo mode: also keep the right overlap from the existing right neighbour
        q = Image.open(nxt).convert("RGB")
        assert q.size == (G.WIN_W, G.WIN_H), q.size
        a = np.ones((G.WIN_H, G.OV), np.float32)
        a[:, :G.OV - G.KEEP] = np.linspace(0, 1, G.OV - G.KEEP)[None, :]
        cur = np.asarray(base.crop((G.STEP, 0, G.WIN_W, G.WIN_H)), np.float32)
        mix = np.asarray(q.crop((0, 0, G.OV, G.WIN_H)), np.float32) * a[..., None] + cur * (1 - a[..., None])
        base.paste(Image.fromarray(mix.round().astype(np.uint8)), (G.STEP, 0))
        mask[:, G.WIN_W - G.KEEP:] = 0
    bp, mp = outdir / f"w{i:02d}_base.png", outdir / f"w{i:02d}_mask.png"
    base.save(bp); Image.fromarray(mask, "L").save(mp)
    return bp, mp

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("master"); ap.add_argument("i", type=int); ap.add_argument("outdir")
    ap.add_argument("--prev"); ap.add_argument("--next", dest="nxt"); ap.add_argument("--plan", default=str(nb.ROOT / "plan.json"))
    ap.add_argument("--thinking", default=None); ap.add_argument("--suffix", default="")
    a = ap.parse_args()
    plan = json.loads(Path(a.plan).read_text())["windows"][a.i]
    bp, mp = build(a.master, a.i, a.outdir, a.prev, a.nxt)
    prompt = PROMPT.format(n=a.i + 1, N=G.N, time=plan["time"], scenes=plan["scenes"])
    nb.call(f"refine_w{a.i:02d}{a.suffix}", Path(a.outdir) / f"w{a.i:02d}{a.suffix}", prompt,
            images=[(bp, "base_image"), (mp, "mask")], size="2K", ar="9:16", thinking=a.thinking)
