"""Pose question v2 and its comparison, shared by check_region.py and retry_people.py."""
PQ = ("Left: BEFORE, right: AFTER an edit of the same spot of a painting. Describe the person whose body is at the centre of each "
      "half, using these words only. people: how many people are drawn at that centre spot (a rider and passenger count as 2). role: one of "
      "vendor, shopper, walker, rider, passenger, child, worker, sitter, other. action: one of standing, walking, running, sitting, lying, "
      "riding, bending, carrying, other. facing: toward, away, side, unclear. clear: false if the figure is too blurred or fused to tell. "
      "Detail, sharpness, faces and small colour shifts do not matter. Reply JSON {\"before\": {\"people\": n, \"role\": \"..\", "
      "\"action\": \"..\", \"facing\": \"..\", \"clear\": true|false}, \"after\": {same keys}}.")
def pose_changed(r):                              # v2: compared in code; v1 asked "same person?" and flipped on any gain in detail
    b, a = r.get("before") or {}, r.get("after") or {}
    if not b or not a: return None
    why = [k for k in ("people", "role", "action") if b.get(k) != a.get(k)]
    if b.get("clear") and "unclear" not in (b.get("facing"), a.get("facing")) and {b.get("facing"), a.get("facing")} == {"toward", "away"}: why.append("facing")
    return why
