"""Upscale a refined 2K window to 8K. Usage: upscale.py <in.png> <out_prefix> [size]"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 3 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import nb

if __name__ == "__main__":
    src, out = sys.argv[1], sys.argv[2]; size = sys.argv[3] if len(sys.argv) > 3 else "8K"
    nb.call(f"upscale_{Path(src).stem}_{size}", out, None, images=[src], size=size, task="upscale", timeout=600)
