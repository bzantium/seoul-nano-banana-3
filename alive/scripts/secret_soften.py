"""Round-3 code fix for sprites that read as crisper than the painting (blind review v2): match the local
softness and paper grain, and add a faint contact shadow where feet meet a surface. Writes *_s1.webp."""
import sys, json, cv2, numpy as np
sys.path.insert(0, "scripts"); import halo
V = "viewer/alive/"; MF = V + "manifest.json"; M = json.load(open(MF))

def blur_rgba(f, s):
    a = f[..., 3:].astype(np.float32) / 255; c = f[..., :3].astype(np.float32) * a
    c = cv2.GaussianBlur(c, (0, 0), s); a2 = cv2.GaussianBlur(a, (0, 0), s).reshape(a.shape); a2 = np.where(a2 < 10 / 255, 0, a2)
    return np.dstack([np.clip(c / np.maximum(a2, 1e-3), 0, 255), np.clip(a2 * 255, 0, 255)]).astype(np.uint8)

def soften(id, src, blur, grain, contrast, shadow=None, tag="s2"):
    s = M["secrets"][id]; im = cv2.imread(V + src, cv2.IMREAD_UNCHANGED); n = s["frames"]; w, h = s["cell"]
    bg = halo.painting(int(s["x"]), int(s["y"]), w, h).astype(np.float32)
    g = np.clip(bg - cv2.GaussianBlur(bg, (0, 0), 3), -5, 5)   # the paper's own fine grain only: clipped, so the
    # painting's edges under the sprite (the stool behind the dokkaebi's legs) never ghost through it
    out = []
    for i in range(n):
        f = im[:, i * w:(i + 1) * w].copy()
        lab = cv2.cvtColor(f[..., :3], cv2.COLOR_BGR2LAB).astype(np.float32)
        m = f[..., 3] > 20
        if m.any(): mu = lab[..., 0][m].mean(); lab[..., 0] = mu + (lab[..., 0] - mu) * contrast   # fewer hard darks and bright whites
        f[..., :3] = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
        f[..., :3] = np.clip(f[..., :3].astype(np.float32) + g * grain, 0, 255).astype(np.uint8)
        f = blur_rgba(f, blur)
        if shadow:   # a soft dark smudge just under the feet, drawn under the sprite
            yy, x0, x1 = shadow; sh = np.zeros((h, w), np.float32)
            cv2.ellipse(sh, ((x0 + x1) // 2, yy), ((x1 - x0) // 2, 4), 0, 0, 360, 1.0, -1); sh = cv2.GaussianBlur(sh, (0, 0), 3) * 0.35
            a = f[..., 3:].astype(np.float32) / 255; c = f[..., :3].astype(np.float32)
            dark = bg * 0.55; ao = a[..., 0] + sh * (1 - a[..., 0])
            c = (c * a + dark * (sh * (1 - a[..., 0]))[..., None]) / np.maximum(ao, 1e-3)[..., None]
            f = np.dstack([np.clip(c, 0, 255), np.clip(ao * 255, 0, 255)]).astype(np.uint8)
        for sl in (slice(0, 2), slice(-2, None)): f[sl, :, 3] = 0; f[:, sl, 3] = 0
        out.append(f)
    dst = src.split("_r")[0] + "_" + tag + ".webp"; cv2.imwrite(V + dst, np.hstack(out), [cv2.IMWRITE_WEBP_QUALITY, 95]); s["src"] = dst; print(id, "->", dst)

if __name__ == "__main__" and "--s1" in sys.argv:
    soften("sec_turtle", "sec_turtle_r1.webp", blur=1.3, grain=0.9, contrast=0.75)
    a = cv2.imread(V + "sec_magpie_r1.webp", cv2.IMREAD_UNCHANGED)[..., 3]; ys, xs = np.where(a > 128)
    feet = [(ys[xs // 156 == k].max(), xs[xs // 156 == k].min(), xs[xs // 156 == k].max()) for k in (0, 1)]
    print("magpie feet", feet)
    soften("sec_magpie", "sec_magpie_r1.webp", blur=0.9, grain=0.9, contrast=0.82)
    json.dump(M, open(MF, "w"), ensure_ascii=False, indent=1)

if __name__ == "__main__" and "--s1" not in sys.argv:      # s2: clipped grain
    soften("sec_turtle", "sec_turtle_r1.webp", blur=1.3, grain=0.9, contrast=0.75)
    soften("sec_dokk", "sec_dokk_r1.webp", blur=1.1, grain=0.9, contrast=0.85)
    # s3: no grain for the dokkaebi at all, the stool's strokes under him are too strong to borrow from
    soften("sec_dokk", "sec_dokk_r1.webp", blur=1.1, grain=0.0, contrast=0.85, tag="s3")
    json.dump(M, open(MF, "w"), ensure_ascii=False, indent=1)
