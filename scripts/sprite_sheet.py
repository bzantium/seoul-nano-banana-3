"""Contact sheet of sprites on dark and light backgrounds. Usage: sprite_sheet.py <out.jpg> <png> ..."""
import sys
if __name__ == "__main__" and (len(sys.argv) < 3 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import sys
from PIL import Image, ImageDraw
H = 520
out, files = sys.argv[1], sys.argv[2:]
tiles = []
for f in files:
    im = Image.open(f).convert("RGBA"); im = im.resize((round(im.width * H / im.height), H), Image.LANCZOS)
    t = Image.new("RGB", (im.width * 2 + 12, H + 26), (128, 128, 128))
    for k, bg in enumerate([(28, 26, 23), (238, 232, 218)]):
        b = Image.new("RGBA", im.size, bg + (255,)); b.alpha_composite(im); t.paste(b.convert("RGB"), (k * (im.width + 12), 26))
    ImageDraw.Draw(t).text((4, 6), f.split("/")[-1], fill=(255, 255, 255)); tiles.append(t)
W = sum(t.width for t in tiles) + 10 * len(tiles)
sheet = Image.new("RGB", (W, H + 26), (90, 90, 90)); x = 0
for t in tiles: sheet.paste(t, (x, 0)); x += t.width + 10
sheet.save(out, quality=88)
