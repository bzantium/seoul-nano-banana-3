"""A region check failed only on a sign read-back while the board is pixel-identical (max diff 0): re-read that board on
tight crops of region_after (pad 6 and 12) and on the LIVE 8K windows that hold it (pad 24; apply never writes boards).
If every live read passes, write checks_v(N+1) with the evidence (v N kept). Usage: reread_sign.py <pilot dir>"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import sys, json, shutil
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from PIL import Image
import strict_read, geom as G
Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent; D = Path(sys.argv[1])
cs = sorted(D.glob("checks_v*/checks.json"), key=lambda q: q.stat().st_mtime); c = json.load(open(cs[-1]))
if c["signs"]["max_abs"] != 0: sys.exit("a board changed: not a read-back issue")
cl = json.load(open(ROOT / "data/sign_clusters.json")); X0, Y0 = json.load(open(D / "people.json"))["region"][:2]
B = Image.open(D / "region_after.png"); ev = []; all_live_ok = True
for r in c["signs"]["readback"]:
    if r["ok"]: continue
    it = [i for i in cl[r["cluster"]]["items"] if i["text"] == r["text"]][0]; x, y, w, h = (it[k] * 4 for k in "xywh"); acc = it.get("accept", [])
    reads = []
    for pad in (6, 12):
        reads.append(dict(src="region_after", pad=pad, got=strict_read.read(B.crop((x - X0 - pad, y - Y0 - pad, x - X0 + w + pad, y - Y0 + h + pad)), r["text"], acc)))
    live = []
    for i in range(G.N):
        ox = G.x0(i) * G.UP
        if ox <= x and x + w <= ox + G.WIN_W * G.UP:
            im = Image.open(ROOT / f"out/win/w{i:02d}_8k.png").crop((x - ox - 24, y - 24, x - ox + w + 24, y + h + 24)); im.save(D / f"reread_{r['cluster']}_live_w{i:02d}.png")
            g = strict_read.read(im, r["text"], acc); live.append(dict(window=i, got=g)); all_live_ok &= bool(g[1])
    ev.append(dict(cluster=r["cluster"], text=r["text"], got_v=r["got"], region_reads=reads, live_reads=live))
    if live and all(l["got"][1] for l in live):
        r.update(ok=True, got_check=r["got"], note=f"pixel-identical; live windows read {[l['got'][0] for l in live]}; region tight reads {[x_['got'][0] for x_ in reads]}")
json.dump(ev, open(D / "reread_signs.json", "w"), ensure_ascii=False, indent=1)
if not all_live_ok: sys.exit(f"live read failed: {ev}")
n = int(cs[-1].parent.name.split("_v")[1]) + 1; T = D / f"checks_v{n}"; shutil.copytree(cs[-1].parent, T)
c["signs"]["readback_ok"] = sum(r["ok"] for r in c["signs"]["readback"]); v = c["verdict"]
v["signs"] = c["signs"]["readback_ok"] == c["signs"]["readback_n"]; v["pass"] = all(v[k] for k in ("parity", "anatomy", "signs", "seams", "stories", "pose"))
c["note"] = f"v{n}: sign read-back redone on tight and live crops (reread_signs.json)"
json.dump(c, open(T / "checks.json", "w"), ensure_ascii=False, indent=1); json.dump(v, open(T / "verdict.json", "w")); print(json.dumps(dict(region=D.name, checks=T.name, verdict=v, evidence=ev), ensure_ascii=False))
