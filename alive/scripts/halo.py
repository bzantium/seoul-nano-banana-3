"""Halo and fringe check for every patch, occluder, cut-out and atlas in viewer/alive/manifest.json.
For each layer: luminance of its outer edge band (alpha > 0, within 3 px of the matte's outside) minus the
luminance of the band just inside it (3..6 px in). A light fringe (background pulled into the matte, a
premultiplied edge, a drawn white outline) shows as a positive spike. For patches the edge is also compared with
the painting underneath (they must agree where the patch fades out). Flags spikes over FLAG L* units.
usage: halo.py [manifest]   -> prints a table, writes out/harmony/halo.json"""
import sys, json
import cv2
import numpy as np
sys.path.insert(0, "scripts")
FLAG = 6.0

def L(bgr): return cv2.cvtColor(bgr, cv2.COLOR_BGR2LAB)[..., 0].astype(np.float32) * 100 / 255

def bands(a):
    k = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
    m = (a > 12).astype(np.uint8)
    e3, e6 = cv2.erode(m, k(3)), cv2.erode(m, k(6))
    return (m > 0) & (e3 == 0), (e3 > 0) & (e6 == 0)

def check(rgba):
    a = rgba[..., 3]; outer, inner = bands(a)
    if outer.sum() < 20 or inner.sum() < 20: return None
    l = L(rgba[..., :3])
    return float(l[outer].mean() - l[inner].mean())

def painting(x, y, w, h):
    import pyvips
    cfg = json.load(open("config.json"))
    im = pyvips.Image.new_from_file(cfg["scroll_tif"]).crop(int(x), int(y), int(w), int(h))
    arr = np.ndarray(buffer=im.write_to_memory(), dtype=np.uint8, shape=[im.height, im.width, im.bands])
    return cv2.cvtColor(arr[..., :3], cv2.COLOR_RGB2BGR)

if __name__ == "__main__":
    mf = sys.argv[1] if len(sys.argv) > 1 else "viewer/alive/manifest.json"
    M = json.load(open(mf)); base = mf.rsplit("/", 1)[0] + "/"
    res = {}
    for sec in ("patches", "occluders", "sprites", "atlases"):
        for name, v in M[sec].items():
            if name in ("rain", "steam"): continue
            im = cv2.imread(base + v["src"], cv2.IMREAD_UNCHANGED)
            if im is None or im.shape[2] < 4: continue
            r = {"edge_minus_inner_L": check(im)}
            if sec == "patches":
                p = painting(v["x"], v["y"], im.shape[1], im.shape[0])
                a = im[..., 3:].astype(np.float32) / 255
                comp = (im[..., :3] * a + p * (1 - a)).astype(np.uint8)
                soft = (im[..., 3] > 10) & (im[..., 3] < 245)
                r["fade_vs_painting_L"] = float(np.abs(L(comp) - L(p))[soft].mean()) if soft.any() else 0.0
            vals = [x for x in r.values() if x is not None]
            r["flag"] = bool(vals and (r["edge_minus_inner_L"] or 0) > FLAG)
            res[f"{sec}/{name}"] = r
    for name, v in M.get("secrets", {}).items():   # hunt secrets: every frame of the strip
        if "src" not in v: continue
        im = cv2.imread(base + v["src"], cv2.IMREAD_UNCHANGED); w = v["cell"][0]
        vals = [check(im[:, i * w:(i + 1) * w]) for i in range(v["frames"])]; vals = [x for x in vals if x is not None]
        r = {"edge_minus_inner_L": max(vals) if vals else None}
        if name in ("sec_dokk", "sec_paw", "sec_gumiho"):   # in-place edits: their fade must agree with the painting
            f0 = im[:, :w]; p = painting(v["x"], v["y"], w, f0.shape[0]); a = f0[..., 3:].astype(np.float32) / 255
            ring = (f0[..., 3] > 10) & (f0[..., 3] < 120)
            r["fade_vs_painting_L"] = float(np.abs(L((f0[..., :3] * a + p * (1 - a)).astype(np.uint8)) - L(p))[ring].mean())
        r["flag"] = bool(r["edge_minus_inner_L"] is not None and r["edge_minus_inner_L"] > FLAG)
        res[f"secrets/{name}"] = r
    json.dump(res, open(sys.argv[2] if len(sys.argv) > 2 else "out/harmony/halo.json", "w"), indent=1)
    for k, r in res.items():
        print(f"{k:32s} edge-inner L {r['edge_minus_inner_L'] if r['edge_minus_inner_L'] is None else round(r['edge_minus_inner_L'],1)!s:>6s}"
              + (f"  fade|dL| {r['fade_vs_painting_L']:.1f}" if "fade_vs_painting_L" in r else "") + ("  FLAG" if r["flag"] else ""))
