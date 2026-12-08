"""Write the seam table in docs/checks.md from data/seams.json (2K windows and their 8K upscales), between the
<!-- AUTO:seams --> and <!-- /AUTO:seams --> markers. Usage: seam_table.py [checks.md]   (default docs/checks.md)"""
import sys
if __name__ == "__main__" and sys.argv[1:2] in (["-h"], ["--help"]): sys.exit(__doc__)
import json, re, statistics
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
DOC = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "docs/checks.md"
rows = [w for w in json.load(open(ROOT / "data/seams.json")) if "m2k" in w and "m8k" in w]
MEANING = {
    "keep_mad": "mean abs difference in the keep strip: did the edit leave the black area alone? (0-255 scale)",
    "overlap_mad": "mean abs difference over the whole overlap, before blending",
    "boundary_ratio": "column-to-column change at the mask boundary divided by the median of the 80 columns around it; "
                      "1.0 = no harsher than ordinary texture",
}
def mm(k, s):
    v = [w[s][k] for w in rows]
    return f"{statistics.mean(v):.2f} / {max(v):.2f}"
out = [f"Computed by `scripts/seam_table.py` from `data/seams.json` ({len(rows)} joins, the published build).", "",
       "| metric | meaning | 2K (mean / max) | 8K (mean / max) |", "|---|---|---|---|"]
for k, m in MEANING.items():
    out.append(f"| `{k}` | {m} | {mm(k, 'm2k')} | {mm(k, 'm8k')} |")
out.append("| `boundary_ratio_band_max`, `edge_ratio_band_max` | the same ratio in 170 px horizontal bands, at the mask "
           "boundary and at the end of the overlap | used as a pointer to the band to look at | |")
for s, name in (("m2k", "2K"), ("m8k", "8K")):
    w = max(rows, key=lambda r: r[s]["boundary_ratio_band_max"])
    out.append(f"\nHighest `boundary_ratio_band_max` at {name}: w{w['i']:02d}, {w[s]['boundary_ratio_band_max']:.1f}.")
block = "<!-- AUTO:seams -->\n" + "\n".join(out) + "\n<!-- /AUTO:seams -->"
s = DOC.read_text()
s2 = re.sub(r"<!-- AUTO:seams -->.*?<!-- /AUTO:seams -->", lambda _: block, s, flags=re.S)
if s2 == s and block not in s: sys.exit("no AUTO:seams markers in " + str(DOC))
DOC.write_text(s2); print(block)
