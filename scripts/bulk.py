"""Refine windows sequentially (each copies its left strip from the previous one) and upscale each
to 8K as soon as it is refined, at most 2 upscales at a time. Usage: bulk.py <first> <last>"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 3 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import json, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
PY = sys.executable
W = ROOT / "out/win"
MASTER = ROOT / "out/master/ink2_4K.png"

def run(args):
    print(">>", " ".join(map(str, args)), flush=True)
    return subprocess.run([PY, *map(str, args)], cwd=ROOT).returncode

def up(i):
    for _ in range(2):
        run([ROOT / "scripts/upscale.py", W / f"w{i:02d}.png", W / f"w{i:02d}_8k"])
        if (W / f"w{i:02d}_8k.png").exists():
            return True
    print(f"!! upscale failed w{i:02d}", flush=True); return False

def main(first, last):
    pool = ThreadPoolExecutor(2); futs = []
    for i in range(first, last + 1):
        out = W / f"w{i:02d}.png"
        for attempt in range(2):
            if out.exists(): break
            run([ROOT / "scripts/refine.py", MASTER, i, W, "--prev", W / f"w{i-1:02d}.png"])
        if not out.exists():
            print(f"!! refine failed w{i:02d}; stopping", flush=True); break
        r = run([ROOT / "scripts/seam.py", W / f"w{i-1:02d}.png", out])
        if not (W / f"w{i:02d}_8k.png").exists():
            futs.append(pool.submit(up, i))
    pool.shutdown(wait=True)
    print("DONE", flush=True)

if __name__ == "__main__":
    main(int(sys.argv[1]), int(sys.argv[2]))
