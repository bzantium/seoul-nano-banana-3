"""Point manifest secrets at round-6 variants for capture: secret_variant.py <tag> id=dir [id=dir ...]
dir holds sprite_f0.png [sprite_f1.png] [placement.json]; writes viewer/alive/sec_<id>_<tag>.webp (never overwrites)."""
import json, os, sys, cv2, numpy as np
MF = os.path.join(os.path.dirname(__file__), "..", "viewer/alive/manifest.json")
NAME = {"dokk": "sec_dokk", "robe": "sec_robe", "imugi": "sec_imugi", "sansin": "sec_sansin", "paw": "sec_paw", "dragon": "sec_dragon", "turtle": "sec_turtle"}
M = json.load(open(MF)); tag = sys.argv[1]
for a in sys.argv[2:]:
    id, d = a.split("="); k = NAME[id]
    if id == "turtle" and os.path.exists(os.path.join(d, "sprite_sheet.png")):   # 4-frame sheet
        sh = cv2.imread(os.path.join(d, "sprite_sheet.png"), cv2.IMREAD_UNCHANGED); fw = sh.shape[1] // 4
        fr = [sh[:, i * fw:(i + 1) * fw] for i in range(4)]
    else:
        fr = None
    fr = fr or [cv2.imread(os.path.join(d, f), cv2.IMREAD_UNCHANGED) for f in ("sprite_f0.png", "sprite_f1.png") if os.path.exists(os.path.join(d, f))]
    h, w = fr[0].shape[:2]; fr = [f if f.shape[:2] == (h, w) else cv2.resize(f, (w, h)) for f in fr]
    if id == "dokk" and len(fr) == 1: fr.append(fr[0])
    if id == "sansin" and len(fr) == 1: fr.append(np.zeros_like(fr[0]))
    out = f"viewer/alive/{k}_{tag}.webp"
    if not os.path.exists(out): cv2.imwrite(out, np.hstack(fr), [cv2.IMWRITE_WEBP_QUALITY, 95])
    s = M["secrets"][k]; s.update(src=os.path.basename(out), frames=len(fr), cell=[w, h], w=w, h=h)
    pj = os.path.join(d, "placement.json")
    if os.path.exists(pj):
        P = json.load(open(pj)); s.update(x=P["x"], y=P["y"])
    if id == "robe": s["hang"] = True
    if id == "paw": s["ground"] = True
    print(k, s["src"], s["cell"], s.get("x"), s.get("y"))
json.dump(M, open(MF, "w"), ensure_ascii=False, indent=1)
