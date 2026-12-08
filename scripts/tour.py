"""Render a zoom-tour MP4 straight from the pyramidal stitched tiff (no browser).
Keyframes: whole scroll -> dawn -> stories in order (each a dive) -> pull out. Usage: tour.py <out.mp4> [fps] [seconds]"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import json, math, subprocess, sys
from pathlib import Path
import pyvips
pyvips.cache_set_max_mem(48 * 1024 * 1024); pyvips.cache_set_max(20)

ROOT = Path(__file__).resolve().parent.parent
TIF = str(ROOT / ".cache/scroll8k.tif")
OW, OH = 1920, 1080
BG = [28, 26, 23]

def levels():
    out = []; k = 0
    while True:
        try:
            im = pyvips.Image.new_from_file(TIF, page=k)
        except pyvips.Error:
            break
        out.append(im); k += 1
        if im.width < 4000: break
    return out

LV = None

def frame(cx, cy, vw):
    """View of width vw (image px, full res) centred at cx,cy, rendered OWxOH."""
    vh = vw * OH / OW
    s = vw / OW  # image px per output px
    k = max(0, min(len(LV) - 1, int(math.floor(math.log2(max(s, 1))))))
    im = LV[k]; f = 2 ** k
    x0, y0 = (cx - vw / 2) / f, (cy - vh / 2) / f; w, h = vw / f, vh / f
    # clip to image, letterbox the rest
    ix0, iy0 = max(0, x0), max(0, y0); ix1, iy1 = min(im.width, x0 + w), min(im.height, y0 + h)
    sc = OW / w
    tile = im.crop(int(ix0), int(iy0), max(1, int(ix1 - ix0)), max(1, int(iy1 - iy0)))
    tile = tile.resize(sc, kernel="lanczos3") if sc < 1 else tile.resize(sc, kernel="cubic")
    ox, oy = int(round((ix0 - x0) * sc)), int(round((iy0 - y0) * sc))
    bg = pyvips.Image.black(OW, OH, bands=3) + BG
    out = bg.insert(tile, ox, oy).crop(0, 0, OW, OH).cast("uchar")
    return out.write_to_memory()

def ease(t):
    return t * t * (3 - 2 * t)

def interp(a, b, t):
    """Zoom in log space; path pans while zoomed out (van Wijk-lite: go through a wider view when far)."""
    t = ease(t)
    (ax, ay, aw), (bx, by, bw) = a, b
    d = math.hypot(bx - ax, by - ay)
    peak = max(aw, bw, d * 1.2)
    lw = (1 - t) * math.log(aw) + t * math.log(bw)
    bump = math.sin(math.pi * t) * max(0.0, math.log(peak) - max(math.log(aw), math.log(bw)))
    return ax + (bx - ax) * t, ay + (by - ay) * t, math.exp(lw + bump)

def main(out, fps=30, total=50):
    global LV
    LV = levels()
    meta = json.loads((ROOT / "viewer/scroll.json").read_text())
    W, H = meta["W"], meta["H"]
    whole = (W / 2, H / 2, W * 1.02)
    keys = [(whole, 3.0)]
    keys.append(((H * 0.9, H / 2, H * 1.8), 2.0))           # dawn, full height
    for s in sorted(meta["stories"], key=lambda s: s["id"] == "catfound"):  # end on the reunion
        if not s.get("tour", True): continue
        keys.append(((s["x"] + s["w"] / 2, s["y"] + s["h"] / 2, max(s["w"], s["h"] * OW / OH) * 1.5), 1.6))
    keys.append((whole, 2.5))
    n_moves = len(keys) - 1
    hold_total = sum(h for _, h in keys)
    move_t = max(1.5, (total - hold_total) / n_moves)
    ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{OW}x{OH}",
                           "-r", str(fps), "-i", "-", "-c:v", "libx264", "-preset", "faster", "-crf", "20", "-threads", "4", "-x264-params", "rc-lookahead=10",
                           "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
    nf = 0
    for k, (v, hold) in enumerate(keys):
        for _ in range(int(hold * fps)):
            ff.stdin.write(frame(*v)); nf += 1
        if k < n_moves:
            m = int(move_t * fps)
            for j in range(1, m + 1):
                ff.stdin.write(frame(*interp(v, keys[k + 1][0], j / m))); nf += 1
    ff.stdin.close(); ff.wait()
    print(out, nf, "frames", f"{nf / fps:.1f}s")

if __name__ == "__main__":
    main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 30, float(sys.argv[3]) if len(sys.argv) > 3 else 50)
