"""Nano Banana 3 client for the life layer (Interactions API): one call, images written next to `out`, one log row.

The key is read from GEMINI_API_KEY into this process and sent only in the x-goog-api-key header. Every call appends
a row to data/calls.jsonl (tag, model, size, latency, token usage, files, error; the request with images redacted).
"""
import base64, json, os, time, urllib.error, urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CFG = json.loads((ROOT / "config.json").read_text())
LOG = ROOT / "data" / "calls.jsonl"
URL = "https://generativelanguage.googleapis.com/v1beta/interactions"


def key():
    k = os.environ.get("GEMINI_API_KEY")
    if not k:
        raise SystemExit("set GEMINI_API_KEY")
    return k


def model():
    return os.environ.get("ALIVE_MODEL") or CFG["image_model"]


def img_part(p):
    """A path, or {"path": ..., "ref": "base_image" | "mask"} for hard-mask edits."""
    ref = None
    if isinstance(p, dict):
        ref = p.get("ref"); p = p["path"]
    p = Path(p)
    if not p.is_absolute():
        p = ROOT / p
    mt = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg", "webp": "image/webp"}[p.suffix[1:].lower()]
    d = {"type": "image", "data": base64.b64encode(p.read_bytes()).decode(), "mime_type": mt}
    if ref:
        d["annotations"] = [{"type": "image_metadata", "reference_type": ref}]
    return d


def _redact(o):
    if isinstance(o, dict):
        return {k: ("<base64>" if k == "data" else _redact(v)) for k, v in o.items()}
    if isinstance(o, list):
        return [_redact(x) for x in o]
    return o


def call(prompt, inputs=(), out="out/x", tag="", size="2K", ar="1:1", background=None, task=None,
         thinking=None, timeout=420, beat=""):
    """One interaction. Images are written to <out>.png, <out>_1.png, ... Returns the log row."""
    m = model()
    content = ([{"type": "text", "text": prompt}] if prompt else []) + [img_part(i) for i in inputs]
    body = {"model": m, "input": content if inputs else prompt, "response_modalities": ["image"]}
    rf = {"type": "image", "mime_type": "image/png", "image_size": size}
    if ar:
        rf["aspect_ratio"] = ar
    if background:
        rf["background"] = background
    body["response_format"] = rf
    gc = {}
    if task:
        gc["image_config"] = {"task": task}
    if thinking:
        gc["thinking_level"] = thinking
    if gc:
        body["generation_config"] = gc
    req_log = _redact(body); req_log["input_files"] = [str(i) for i in inputs]
    req = urllib.request.Request(URL, data=json.dumps(body).encode(), method="POST",
                                 headers={"x-goog-api-key": key(), "Content-Type": "application/json"})
    t0 = time.time(); err = None; resp = None
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            resp = json.loads(r.read())
    except urllib.error.HTTPError as e:
        err = f"HTTP {e.code}: {e.read().decode()[:800]}"
    except Exception as e:
        err = repr(e)[:400]
    lat = time.time() - t0; files, texts = [], []
    if resp:
        i = 0
        for st in resp.get("steps", []):
            if st.get("type") != "model_output":
                continue
            for c in st.get("content", []):
                if c.get("type") == "image":
                    ext = {"image/png": "png", "image/jpeg": "jpg"}.get(c.get("mime_type"), "bin")
                    fp = ROOT / f"{out}{'' if i == 0 else '_' + str(i)}.{ext}"
                    fp.parent.mkdir(parents=True, exist_ok=True); fp.write_bytes(base64.b64decode(c["data"]))
                    files.append(str(fp.relative_to(ROOT))); i += 1
                elif c.get("type") == "text":
                    texts.append(c.get("text", ""))
        if not files:
            err = err or f"no image; status={resp.get('status')}"
    row = {"ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "model": m, "beat": beat, "tag": tag, "size": size,
           "ar": ar, "latency_s": round(lat, 1), "usage": (resp or {}).get("usage", {}), "files": files,
           "text": "\n".join(texts)[:1500], "error": err, "request": req_log}
    LOG.parent.mkdir(parents=True, exist_ok=True)
    with open(LOG, "a") as f:
        f.write(json.dumps(row) + "\n")
    print(f"[{m}] {tag} {size} {lat:.0f}s files={files} err={err}", flush=True)
    return row
