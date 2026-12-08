"""Subset the UI fonts (all SIL OFL 1.1) to the characters the viewer actually shows.
Pretendard (renamed ScrollUI in the subset, as OFL requires for a Reserved Font Name): index.html + ko/en/es strings + ASCII. Noto Sans JP / SC (variable, wght 400-600): ja / zh-Hans strings,
plus the language names that appear in every language's menu.
Usage: font_subset.py <pretendard woff2 dir> <dir with NotoSansJP.ttf, NotoSansSC.ttf>"""
import sys, shutil
if __name__ == "__main__" and (len(sys.argv) < 3 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)  # usage, before any work
import subprocess, sys
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
ROOT = Path(__file__).resolve().parent.parent
PRE, NOTO = Path(sys.argv[1]), Path(sys.argv[2])
V = ROOT / "viewer"; OUT = V / "vendor/fonts"; SUB = shutil.which("pyftsubset") or "pyftsubset"
txt = lambda *fs: set("".join((V / f).read_text() for f in fs))
ascii_ = set(chr(c) for c in range(32, 127)) | set("①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮▸◀▶✕☀☾→«»¡¿“”‘’…")
(ROOT / ".cache").mkdir(exist_ok=True)
def run(src, chars, out):
    t = ROOT / ".cache/font_chars.txt"; t.write_text("".join(sorted(c for c in chars if ord(c) >= 32)))
    subprocess.run([SUB, str(src), f"--text-file={t}", "--flavor=woff2", f"--output-file={out}", "--layout-features=*"], check=True)
pre = txt("index.html", "scroll.json", "i18n/ko.json", "i18n/en.json", "i18n/es.json") | ascii_ | set("한국어EnglishEspañol")
def rename(path, old, new):   # OFL 1.1: a modified (subset) font must not keep the Reserved Font Name
    f = TTFont(path)
    for r in f["name"].names:
        s = r.toUnicode()
        if old in s: r.string = s.replace(old, new)
    f.save(path)
for wt in ["Regular", "SemiBold"]:
    out = OUT / f"ScrollUI-{wt}.woff2"
    run(PRE / f"Pretendard-{wt}.woff2", pre, out); rename(out, "Pretendard", "ScrollUI")
    (OUT / f"PretendardSub-{wt}.woff2").unlink(missing_ok=True)
for name, f in [("JP", "i18n/ja.json"), ("SC", "i18n/zh-Hans.json")]:
    tmp = ROOT / f".cache/NotoSans{name}_400_600.ttf"
    instancer.instantiateVariableFont(TTFont(NOTO / f"NotoSans{name}.ttf"), {"wght": (400, 600)}).save(tmp)
    run(tmp, txt(f) | ascii_, OUT / f"NotoSans{name}Sub.woff2")
    if name == "SC":   # the menu shows 日本語 / 简体中文 in every language: a tiny face so ko/en/es never pull the big CJK files
        run(tmp, set("日本語简体中文"), OUT / "NotoLangNames.woff2")
for f in sorted(OUT.glob("*.woff2")): print(f.name, f.stat().st_size // 1024, "KB")
