"""Stream-stitch windows with pyvips: feathered alpha ramps inside each overlap, composited 'over'.
Usage: stitch.py <out.v|.tif> <scale 1|4> <w00.png> <w01.png> ...  (windows in order, starting at index --first)"""
import argparse, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import pyvips
import geom as G

def ramp(w, h, a, b):
    """alpha: 0 for x<a, linear to 255 at x>=b."""
    x = pyvips.Image.xyz(w, 1)[0]
    r = ((x - a) * (255.0 / (b - a))).cast("float")
    r = (r < 0).ifthenelse(0, r); r = (r > 255).ifthenelse(255, r)
    return r.cast("uchar").embed(0, 0, w, h, extend="copy")

def stitch(files, scale, out, first=0):
    imgs, xs = [], []
    for k, f in enumerate(files):
        im = pyvips.Image.new_from_file(str(f), access="sequential")
        if im.bands == 4: im = im[:3]
        if k > 0:
            im = im.bandjoin(ramp(im.width, im.height, G.FEATHER[0] * scale, G.FEATHER[1] * scale))
        else:
            im = im.bandjoin(255)
        imgs.append(im); xs.append(G.x0(first + k) * scale - G.x0(first) * scale)
    W = xs[-1] + imgs[-1].width; H = imgs[0].height
    canvas = pyvips.Image.black(W, H, bands=3).bandjoin(255).copy(interpretation="srgb")
    res = canvas.composite(imgs, ["over"] * len(imgs), x=xs, y=[0] * len(imgs))
    res = res[:3].cast("uchar")
    res.write_to_file(str(out))
    return W, H

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("out"); ap.add_argument("scale", type=int)
    ap.add_argument("files", nargs="+"); ap.add_argument("--first", type=int, default=0)
    a = ap.parse_args()
    print(stitch(a.files, a.scale, a.out, a.first))
