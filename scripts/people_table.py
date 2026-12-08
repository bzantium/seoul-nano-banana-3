"""Checks table for the people refine: one row per region the driver handled (latest check of each), written to a new
out/pilot/checks_table_vN.tsv and printed. Usage: people_table.py <region dir name> [...]"""
import sys
if __name__ == "__main__" and (len(sys.argv) < 2 or sys.argv[1:2] in (["-h"], ["--help"])): sys.exit(__doc__)
import sys, json
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent; P = ROOT / "out/pilot"
rows = [["region", "people", "edge ratio before>after", "anatomy highs before>after", "new highs", "pose flagged", "restored",
         "signs max diff", "read-back", "seam increase", "stories", "verdict", "applied", "retried ok", "kept original"]]
runs = [json.loads(l) for l in open(ROOT / "data/people_runs.jsonl")] if (ROOT / "data/people_runs.jsonl").exists() else []
for name in sys.argv[1:]:
    d = P / name; cs = sorted(d.glob("checks_v*/checks.json"), key=lambda q: q.stat().st_mtime)
    if not cs: rows.append([name, "", "", "", "", "", "", "", "", "", "", "no check", "", "", ""]); continue
    c = json.load(open(cs[-1])); sh, an, sg, se = c["sharpness"], c["anatomy"], c["signs"], c["seams"]
    rp = P / (name + "_r") / "restored.json"; rest = len(json.load(open(rp))["restored"]) if rp.exists() else 0
    al = [json.loads(l) for l in open(ROOT / "data/apply_region_log.jsonl") if l.strip()] if (ROOT / "data/apply_region_log.jsonl").exists() else []
    done = [a.get("region") for a in al if a.get("region") in (name, name + "_r", name + "_t")]
    applied = bool(done) or any(r.get("event") == "applied" and r.get("name") in (name, name + "_r") for r in runs)
    rt = P / (name + "_t") / "verdict_after_retry.json"; rv = json.load(open(rt)) if rt.exists() else {}
    rr = P / (name + "_r") / "restored.json"; kept = [x["i"] for x in json.load(open(rr))["restored"]] if rr.exists() else []
    kept = sorted(set(kept) | set(rv.get("restored", [])))
    rows.append([name, str(c["people"]), f"{sh['ratio_before']}>{sh['ratio_after']}", f"{an['high_before']}>{an['high_after']}",
                 str(len(an["new_high"])), str(len(c["pose"]["changed"])), str(rest), str(sg["max_abs"]),
                 f"{sg['readback_ok']}/{sg['readback_n']}", str(se["max_increase"]),
                 ",".join(f"{s['id']}:{'ok' if s['ok'] else 'NO'}" for s in c["stories"]) or "-",
                 "pass" if c["verdict"]["pass"] else ("pass after retry" if rv.get("pass") else ("pass after restore" if rest else "FAIL")),
                 ("yes: " + ",".join(done)) if done else ("yes" if applied else "no"), str(len(rv.get("retried", []))), str(len(kept))])
n = 1
while (P / f"checks_table_v{n}.tsv").exists(): n += 1
(P / f"checks_table_v{n}.tsv").write_text("\n".join("\t".join(r) for r in rows) + "\n")
for r in rows: print(" | ".join(r))
print(P / f"checks_table_v{n}.tsv")
