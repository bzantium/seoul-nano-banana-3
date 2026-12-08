"""Vision checks with Gemini (generateContent): sign inventory and read-back.
gemini-3.1-flash-lite for the first pass, gemini-3.1-pro-preview for the strict tiled inventory and read-back.
Each call appends a row with kind 'vision' to data/calls.jsonl."""
import base64, io, json, sys, time, urllib.request, urllib.error
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
import nb
from PIL import Image
MODEL = "gemini-3.1-flash-lite"
PRO = "gemini-3.1-pro-preview"

def ask(img, prompt, tag, schema=None, model=None):
    model = model or MODEL
    buf = io.BytesIO(); img.convert("RGB").save(buf, "JPEG", quality=92)
    body = {"contents": [{"parts": [{"inline_data": {"mime_type": "image/jpeg", "data": base64.b64encode(buf.getvalue()).decode()}},
                                    {"text": prompt}]}],
            "generationConfig": {"responseMimeType": "application/json", "temperature": 0}}
    if schema: body["generationConfig"]["responseSchema"] = schema
    req = urllib.request.Request(f"{nb.BASE}/models/{model}:generateContent", data=json.dumps(body).encode(), method="POST",
                                 headers={"x-goog-api-key": nb.key(), "Content-Type": "application/json"})
    t0 = time.time(); err = None; out = None; u = {}
    for _ in range(3):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                resp = json.loads(r.read()); err = None; break
        except urllib.error.HTTPError as e:
            err = f"HTTP {e.code}: {e.read().decode()[:300]}"; resp = None; time.sleep(3)
        except (TimeoutError, urllib.error.URLError, ConnectionError) as e:
            err = f"net: {e!r}"; resp = None; time.sleep(3)
    if resp:
        u = resp.get("usageMetadata", {})
        try: out = json.loads(resp["candidates"][0]["content"]["parts"][0]["text"])
        except Exception as e: err = f"parse: {e!r}"
    row = {"ts": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "tag": tag, "model": model, "kind": "vision",
           "latency_s": round(time.time() - t0, 1), "usage": u, "error": err, "files": []}
    nb.LOG.parent.mkdir(exist_ok=True)
    with open(nb.LOG, "a") as f: f.write(json.dumps(row) + "\n")
    return out
SIGN_SCHEMA = {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
    "box_2d": {"type": "ARRAY", "items": {"type": "INTEGER"}}, "text": {"type": "STRING"},
    "shop_type": {"type": "STRING"}, "valid": {"type": "BOOLEAN"}}, "required": ["box_2d", "text", "valid"]}}
