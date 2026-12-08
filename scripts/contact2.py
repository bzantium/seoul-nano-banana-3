"""Before/after sheet from two full scrolls: the saved 2K scroll before a pass and the final 8K pyramid.
The before image is a copy of .cache/scroll2k.png saved before the fix pass (signfix.py and patch.py rebuild it).
Usage: contact2.py <before 2K png> <out jpg> <font[,fallback font]> <label:x,y,w,h> ...   (2K scroll coordinates)"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 4 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import sys
import pyvips
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from geom import UP
from fontTools.ttLib import TTFont
Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parent.parent
before = Image.open(sys.argv[1]); big = pyvips.Image.new_from_file(str(ROOT / ".cache/scroll8k.tif"))   # the 8K pyramid from build.py
fonts = [(ImageFont.truetype(f, 20), set(TTFont(f, fontNumber=0).getBestCmap())) for f in sys.argv[3].split(",")]   # comma list, first font with the glyph wins
font = fonts[0][0]
def label(d, xy, t, fill):
    x, y = xy
    for ch in t:
        fnt = next((f for f, cm in fonts if ord(ch) in cm), font); d.text((x, y), ch, fill=fill, font=fnt); x += d.textlength(ch, font=fnt)
CELL = 280; rows = []
for a in sys.argv[4:]:
    lab, xywh = a.split(":"); x, y, w, h = map(int, xywh.split(",")); m = max(14, max(w, h) // 3)
    x, y = max(0, x - m), max(0, y - m); w, h = min(w + 2 * m, before.width - x), min(h + 2 * m, before.height - y); s = CELL / max(w, h)
    b = before.crop((x, y, x + w, y + h)).convert("RGB").resize((round(w * s), round(h * s)), Image.LANCZOS)
    f = Image.fromarray(big.crop(x * UP, y * UP, w * UP, h * UP).numpy()).resize((round(w * s), round(h * s)), Image.LANCZOS)
    rows.append((b, f, lab))
im = Image.new("RGB", (2 * CELL + 48, len(rows) * (CELL + 40) + 44), "#1c1a17"); d = ImageDraw.Draw(im)
d.text((16, 12), "before", fill="#efe6d2", font=font); d.text((CELL + 32, 12), "after (final 8K)", fill="#efe6d2", font=font)
yy = 44
for b, f, lab in rows:
    im.paste(b, (16 + (CELL - b.width) // 2, yy + (CELL - b.height) // 2)); im.paste(f, (CELL + 32 + (CELL - f.width) // 2, yy + (CELL - f.height) // 2))
    label(d, (16, yy + CELL + 6), lab, "#ffd54a"); yy += CELL + 40
im.save(sys.argv[2], quality=88); print(sys.argv[2])
