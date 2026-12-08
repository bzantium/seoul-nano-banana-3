"""Painted sprites for the opening unroll, generated with native alpha (response_format.background = transparent).
Usage: sprites.py <name>:<attempt> ...   names: closed, open, tie (e.g. closed:1 open:1 tie:1)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import nb

COMMON = ("Isolated single object on a fully transparent background: no backdrop, no floor, no cast shadow, no text, no border. "
          "Straight-on front orthographic view, the object perfectly vertical and centred, filling the full height of the frame "
          "with a small margin. Soft natural museum light from the upper left, gentle cylindrical shading, crisp clean edges. "
          "Realistic, finely detailed, like a museum catalogue photograph, matching a Joseon-era ink-and-colour painting on silk.")
P = {
 "closed": ("A closed, rolled-up East Asian handscroll (Korean 두루마리, Chinese 手卷) standing upright: a long slender cylinder whose height is "
            "about twelve times its diameter. Its outer wrapper (포수) is muted indigo silk brocade with a subtle woven pattern of small "
            "clouds and cranes, slightly worn. At the top and bottom ends a short dark rosewood roller knob (축머리) protrudes, turned "
            "and polished, a little narrower than the roll. No cord, no tie, no label. " + COMMON, "9:16"),
 "open":   ("The rolled part of an East Asian handscroll seen while it is being unrolled, standing upright: a long slender cylinder whose "
            "height is about twelve times its diameter. The outer surface is the back of the painting: plain warm ivory mulberry-paper "
            "backing with faint fibres and gentle age toning, and along the height a few very thin darker lines where the layers of the "
            "roll overlap. At the top and bottom ends a short dark rosewood roller knob (축머리) protrudes, turned and polished, a little "
            "narrower than the roll, same as on a closed scroll. " + COMMON, "9:16"),
 "tie":    ("Only the tie of a rolled East Asian handscroll, as if wrapped around an invisible vertical cylinder about 120 pixels wide: "
            "a flat braided silk cord in muted crimson, wound twice around in a horizontal band, with the free end hanging down about "
            "three times the band width and finished with a small carved white jade toggle (별자) tucked under the band. Nothing else: "
            "no scroll, no hands. " + COMMON.replace("filling the full height of the frame with a small margin", "small in the centre of the frame"), "1:1"),
}

def one(name, k):
    prompt, ar = P[name]
    return nb.call(f"sprite_{name}_{k}", nb.ROOT / f"out/sprites/{name}_{k}", prompt, size="1K", ar=ar,
                   background="transparent")

if __name__ == "__main__":
    jobs = [(a.split(":")[0], int(a.split(":")[1])) for a in sys.argv[1:]]
    with ThreadPoolExecutor(3) as ex:
        for r in ex.map(lambda j: one(*j), jobs): print(r["tag"], r["files"], r["error"])
