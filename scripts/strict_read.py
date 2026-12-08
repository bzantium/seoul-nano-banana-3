"""Strict board read-back with the pro model: exact glyphs on a 1:1 and a 2x crop, NFC, no whitespace; right to left accepted for hanja."""
import unicodedata
from PIL import Image
import vision

STRICT = ("Transcribe the lettering on this board character by character. Write exactly the glyphs you see, even if they form a "
          "non-word or a misspelling; do not autocorrect, do not complete missing characters, use ? for unreadable glyphs. Reply as JSON {\"text\": \"...\"}.")
def read(img, t, accept=()):
    """strict: exact match on a 1:1 and a 2x crop (NFC, no whitespace); right to left accepted for hanja"""
    norm = lambda s: unicodedata.normalize("NFC", "".join((s or "").split())); acc = {norm(t)} | {norm(a) for a in accept}
    hanja = any("\u4e00" <= ch <= "\u9fff" for ch in t); gots = []
    for sc in (1, 2):
        im = img if sc == 1 else img.resize((img.width * 2, img.height * 2), Image.LANCZOS)
        r = vision.ask(im, STRICT, f"tu8k_{t}_{sc}x", model=vision.PRO) or {}; gots.append(norm(r.get("text")))
    return "/".join(gots), all(g in acc or (hanja and g[::-1] in acc) for g in gots)

