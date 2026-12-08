"""Redo windows with a two-sided mask (left strip from the left neighbour, right strip from the right one),
keeping the old version as wNN_v1.png, then upscale. Usage: redo.py <i> [<i> ...] (processed in order)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import shutil, subprocess, sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
PY = sys.executable; W = ROOT / "out/win"; M = ROOT / "out/master/ink2_4K.png"
for a in sys.argv[1:]:
    i = int(a); n = f"w{i:02d}"
    v = 1
    while (W / f"{n}_v{v}.png").exists(): v += 1
    shutil.move(W / f"{n}.png", W / f"{n}_v{v}.png")
    if (W / f"{n}_8k.png").exists(): shutil.move(W / f"{n}_8k.png", W / f"{n}_8k_v{v}.png")
    args = [PY, ROOT / "scripts/refine.py", M, i, W, "--prev", W / f"w{i-1:02d}.png"]
    if (W / f"w{i+1:02d}.png").exists(): args += ["--next", W / f"w{i+1:02d}.png"]
    for _ in range(2):
        subprocess.run(list(map(str, args)), cwd=ROOT)
        if (W / f"{n}.png").exists(): break
    if not (W / f"{n}.png").exists():
        shutil.copy(W / f"{n}_v{v}.png", W / f"{n}.png"); print("!! redo failed, restored", n); continue
    subprocess.run([PY, str(ROOT / "scripts/seam.py"), str(W / f"w{i-1:02d}.png"), str(W / f"{n}.png")], cwd=ROOT)
    if (W / f"w{i+1:02d}.png").exists():
        subprocess.run([PY, str(ROOT / "scripts/seam.py"), str(W / f"{n}.png"), str(W / f"w{i+1:02d}.png")], cwd=ROOT)
print("REFINES DONE")
