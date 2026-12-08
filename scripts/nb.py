"""Nano Banana 3 client for the Gemini Interactions API, with a per-call log.

The key comes from the GEMINI_API_KEY environment variable. It is kept in memory and sent only in the
x-goog-api-key header, so it never reaches the log or git. Every call appends one row (tag, size, latency,
token usage, files written, error) to data/calls.jsonl, which is gitignored.
"""
import base64, fcntl, json, os, time, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CFG = json.loads((ROOT / "config.json").read_text())
LOG = ROOT / "data" / "calls.jsonl"
BASE = "https://generativelanguage.googleapis.com/v1beta"
MODEL = os.environ.get("SCROLL_MODEL") or CFG["image_model"]


def key():
    k = os.environ.get("GEMINI_API_KEY")
    if not k:
        raise SystemExit("set GEMINI_API_KEY (https://aistudio.google.com/apikey)")
    return k


def img_part(path, ref_type=None):
    p = Path(path)
    mt = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp"}[p.suffix[1:].lower()]
    d = {"type": "image", "data": base64.b64encode(p.read_bytes()).decode(), "mime_type": mt}
    if ref_type:
        d["annotations"] = [{"type": "image_metadata", "reference_type": ref_type}]
    return d


def call(tag, out, prompt=None, images=(), size="2K", ar=None, task=None, thinking=None,
         mime="image/png", model_id=None, timeout=420, retries=1, background=None):
    """One Interactions call. images: list of path or (path, reference_type). Writes out (.png) and a log row.
    Returns the row; row['files'] lists written images, row['error'] is set on failure."""
    m = model_id or MODEL
    content = ([{"type": "text", "text": prompt}] if prompt else []) + [
        img_part(*(i if isinstance(i, tuple) else (i,))) for i in images]
    body = {"model": m, "input": content if images else prompt, "response_modalities": ["image"]}
    rf = {"type": "image", "mime_type": mime, "image_size": size}
    if background:
        rf["background"] = background          # "transparent": native alpha (PNG/WebP)
    if ar and task != "upscale":
        rf["aspect_ratio"] = ar
    body["response_format"] = rf
    gc = {}
    if thinking:
        gc["thinking_level"] = thinking
    if task:
        gc["image_config"] = {"task": task}
    if gc:
        body["generation_config"] = gc
    req_log = {k: v for k, v in body.items() if k != "input"}
    req_log["prompt"] = prompt
    req_log["input_files"] = [os.path.relpath(str(i[0] if isinstance(i, tuple) else i), ROOT) for i in images]
    req_log["input_refs"] = [i[1] if isinstance(i, tuple) else None for i in images]
    headers = {"x-goog-api-key": key(), "Content-Type": "application/json"}
    for attempt in range(retries + 1):
        req = urllib.request.Request(f"{BASE}/interactions", data=json.dumps(body).encode(), method="POST", headers=headers)
        t0 = time.time(); err = None; resp = None
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                resp = json.loads(r.read())
        except urllib.error.HTTPError as e:
            err = f"HTTP {e.code}: {e.read().decode()[:800]}"
        except Exception as e:
            err = repr(e)[:400]
        lat = time.time() - t0
        files, texts = [], []
        if resp:
            i = 0
            for st in resp.get("steps", []):
                if st.get("type") != "model_output":
                    continue
                for c in st.get("content", []):
                    if c.get("type") == "image":
                        ext = {"image/png": "png", "image/jpeg": "jpg", "image/webp": "webp"}.get(c.get("mime_type"), "bin")
                        fp = Path(f"{out}{'' if i == 0 else '_' + str(i)}.{ext}")
                        fp.parent.mkdir(parents=True, exist_ok=True)
                        fp.write_bytes(base64.b64decode(c["data"])); files.append(str(fp)); i += 1
                    elif c.get("type") == "text":
                        texts.append(c.get("text", ""))
            if not files:
                err = err or f"no image; status={resp.get('status')}"
        u = (resp or {}).get("usage", {})
        resp = None  # free the large body early
        row = {"ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "tag": tag, "model": m, "size": size,
               "ar": ar, "task": task, "latency_s": round(lat, 1), "usage": u,
               "files": [os.path.relpath(f, ROOT) for f in files], "text": "\n".join(texts)[:800],
               "error": err, "attempt": attempt, "request": req_log}
        LOG.parent.mkdir(exist_ok=True)
        with open(LOG, "a") as f:
            fcntl.flock(f, fcntl.LOCK_EX)
            f.write(json.dumps(row) + "\n")
        print(f"[{m}] {tag} {size} {lat:.0f}s files={row['files']} err={err}", flush=True)
        if files or (err and err.startswith("HTTP 4") and "429" not in err[:9]):
            return row
        time.sleep(5)
    return row
