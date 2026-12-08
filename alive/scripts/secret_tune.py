"""Code-only fixes from the per-secret QA (out/secret_qa/qa_v1.json): soften, flatten, desaturate or tint the
sprites that read as pasted on. Writes new versioned atlases (<id>_t1.webp) and points the manifest at them;
the originals stay in place and in out/secret_qa/before/."""
import sys, json, cv2, numpy as np
sys.path.insert(0, "scripts"); import halo
V = "viewer/alive/"; MF = V + "manifest.json"; M = json.load(open(MF))

def load(id):
    return cv2.imread(V + M["secrets"][id]["src"].replace("_t1", ""), cv2.IMREAD_UNCHANGED)

def frames(im, n):
    w = im.shape[1] // n; return [im[:, i * w:(i + 1) * w].copy() for i in range(n)]

def blur_rgba(f, s):      # premultiplied blur, so no dark fringe
    a = f[..., 3:].astype(np.float32) / 255; c = f[..., :3].astype(np.float32) * a
    k = (0, 0); c = cv2.GaussianBlur(c, k, s); a2 = cv2.GaussianBlur(a, k, s).reshape(a.shape)
    a2 = np.where(a2 < 10 / 255, 0, a2)   # no faint haze left around the figure
    out = np.dstack([np.clip(c / np.maximum(a2, 1e-3), 0, 255), np.clip(a2 * 255, 0, 255)]); return out.astype(np.uint8)

def lab_adj(f, sat=1.0, dL=0, flat=0.0, tint=None, tint_k=0.0):
    a = f[..., 3] > 8; lab = cv2.cvtColor(f[..., :3], cv2.COLOR_BGR2LAB).astype(np.float32)
    if a.any():
        if flat:   # pull the shading toward its mean: fewer tones, less modelled
            m = lab[..., 0][a].mean(); lab[..., 0] = lab[..., 0] + (m - lab[..., 0]) * flat
        lab[..., 1:] = 128 + (lab[..., 1:] - 128) * sat
        if tint is not None: lab[..., 1:] = lab[..., 1:] * (1 - tint_k) + np.array(tint[1:], np.float32) * tint_k
        lab[..., 0] = np.clip(lab[..., 0] + dL * 2.55, 0, 255)
    out = f.copy(); out[..., :3] = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR); return out

def ring_lab(id):
    s = M["secrets"][id]; x, y, w, h = int(s["x"]), int(s["y"]), s["cell"][0], s["cell"][1]
    p = halo.painting(x - 80, y - 80, w + 160, h + 160); return cv2.cvtColor(p, cv2.COLOR_BGR2LAB).reshape(-1, 3).mean(0)

FIX = {
    "sec_rabbit": lambda f: blur_rgba(lab_adj(f, sat=0.7, flat=0.55), 1.5),
    "sec_dragon": lambda f: blur_rgba(lab_adj(f, sat=0.8, flat=0.25), 1.2),
    "sec_turtle": lambda f: blur_rgba(lab_adj(f, sat=0.55, dL=10), 0.8),
    "sec_robe": None,   # tinted toward the sky around it, below
}
for id, fn in FIX.items():
    s = M["secrets"][id]; im = load(id); fr = frames(im, s["frames"])
    if id == "sec_robe":
        sky = ring_lab(id); fn = lambda f: blur_rgba(lab_adj(f, sat=1.0, tint=sky, tint_k=0.55, flat=0.3), 1.0)
    out = np.hstack([fn(f) for f in fr]); dst = s["src"].replace(".webp", "").replace("_t1", "") + "_t1.webp"
    cv2.imwrite(V + dst, out, [cv2.IMWRITE_WEBP_QUALITY, 95]); s["src"] = dst; print(id, "->", dst)
json.dump(M, open(MF, "w"), ensure_ascii=False, indent=1)
