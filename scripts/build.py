"""Stitch all 8K windows, write a pyramidal JPEG tiff, the DZI tiles for the viewer, overview images,
seam metrics per window and viewer/scroll.json. Usage: build.py [--no-metrics]"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 1 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import json, subprocess, sys, time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import pyvips
import geom as G, stitch, seam, keep

ROOT = Path(__file__).resolve().parent.parent
W8 = ROOT / "out/win"; TIF = ROOT / ".cache/scroll8k.tif"; V = ROOT / "viewer"
(ROOT / ".cache").mkdir(exist_ok=True)

def main(metrics=True):
    keep.backup(TIF, "prebuild")                # the previous scroll stays, for before/after
    files = [W8 / f"w{i:02d}_8k.png" for i in range(G.N)]
    t = time.time()
    tmp = ROOT / ".cache/scroll8k_flat.tif"
    Wd, Hd = stitch.stitch(files, G.UP, str(tmp) + "[compression=jpeg,Q=92,tile,bigtiff]")
    im = pyvips.Image.new_from_file(str(tmp))
    im.tiffsave(str(TIF), compression="jpeg", Q=92, tile=True, pyramid=True, bigtiff=True, tile_width=512, tile_height=512)
    print("stitched", Wd, Hd, f"{time.time()-t:.0f}s", flush=True)
    t = time.time()
    (V / "tiles").mkdir(parents=True, exist_ok=True)
    im.dzsave(str(V / "tiles/scroll"), suffix=".jpg[Q=86]", tile_size=510, overlap=1, depth="onepixel")
    print("dzi", f"{time.time()-t:.0f}s", flush=True)
    im.thumbnail_image(2400).write_to_file(str(V / "overview_strip.jpg[Q=85]"))
    ov = im.thumbnail_image(12000); ov.write_to_file(str(ROOT / "out/overview_12000.jpg[Q=90]"))
    h = ov.width // 2  # two-row overview for chat
    two = ov.crop(0, 0, h, ov.height).join(ov.crop(h, 0, ov.width - h, ov.height), "vertical")
    two.thumbnail_image(3000).write_to_file(str(ROOT / "out/overview_2rows.jpg[Q=88]"))
    rows = []
    for i in range(G.N):
        r = {"i": i, "x0": G.x0(i) * G.UP, "ov": G.OV * G.UP}
        if metrics and i > 0:
            m2 = seam.metrics(W8 / f"w{i-1:02d}.png", W8 / f"w{i:02d}.png", 1)
            m8 = seam.metrics(files[i - 1], files[i], G.UP)
            r.update(seam=m2["boundary_ratio"], m2k={k: m2[k] for k in m2 if k not in ("left", "right")},
                     m8k={k: m8[k] for k in m8 if k not in ("left", "right")})
        rows.append(r)
    meta_p = V / "scroll.json"
    old = json.loads(meta_p.read_text()) if meta_p.exists() else {}
    # tiles_v: the viewer appends it to the tile URLs, so browsers fetch the new tiles after a repaint (owner 12/10:
    # the removed rooftop signs still showed from cache)
    meta = {"W": Wd, "H": Hd, "tiles_v": time.strftime("%Y%m%d%H%M%S"), "windows": rows, "stories": old.get("stories", [])}
    meta_p.write_text(json.dumps(meta, ensure_ascii=False, indent=1))
    (ROOT / "data/seams.json").write_text(json.dumps(rows, indent=1))
    print("done")

if __name__ == "__main__":
    main("--no-metrics" not in sys.argv)
