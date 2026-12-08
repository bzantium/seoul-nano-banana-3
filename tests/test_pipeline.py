"""The CPU parts of the pipeline on synthetic windows, with no API calls:
windows cut from one picture -> seam metrics -> stitch, and the image client against a fake API response."""
import base64, io, json, sys
from pathlib import Path

import numpy as np
import pytest
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import geom as G  # noqa: E402


def panorama(n):
    """A smooth picture with texture, as wide as n windows at 2K."""
    w = G.WIN_W + (n - 1) * G.STEP
    rng = np.random.default_rng(0)
    x = np.linspace(0, 6 * np.pi, w)[None, :, None]
    y = np.linspace(0, 2 * np.pi, G.WIN_H)[:, None, None]
    base = 128 + 60 * np.sin(x + y + np.array([0, 2, 4]))
    return np.clip(base + rng.normal(0, 8, (G.WIN_H, w, 3)), 0, 255).astype(np.uint8)


@pytest.fixture(scope="module")
def windows(tmp_path_factory):
    d = tmp_path_factory.mktemp("win"); pano = panorama(3); files = []
    for i in range(3):
        f = d / f"w{i:02d}.png"; Image.fromarray(pano[:, G.x0(i):G.x0(i) + G.WIN_W]).save(f); files.append(f)
    return pano, files


def test_seam_metrics_on_a_perfect_seam(windows):
    import seam
    _, files = windows
    m = seam.metrics(files[0], files[1])
    assert m["keep_mad"] == 0 and m["overlap_mad"] == 0          # the overlap is the same picture
    assert 0.7 < m["boundary_ratio"] < 1.4                         # no harsher than the texture around it


def test_seam_metrics_see_a_cut(windows, tmp_path):
    import seam
    _, files = windows
    a = np.array(Image.open(files[1])).astype(np.int16)
    a[:, G.KEEP:] = np.clip(a[:, G.KEEP:] + 70, 0, 255)           # a repaint that jumps in brightness at the mask edge
    f = tmp_path / "cut.png"; Image.fromarray(a.astype(np.uint8)).save(f)
    assert seam.metrics(files[0], f)["boundary_ratio"] > 3


def test_stitch_rebuilds_the_picture(windows, tmp_path):
    import stitch
    pano, files = windows
    out = tmp_path / "scroll.png"
    w, h = stitch.stitch(files, 1, out)
    assert (w, h) == (pano.shape[1], pano.shape[0])
    got = np.array(Image.open(out).convert("RGB")).astype(np.int16)
    assert np.abs(got - pano).mean() < 1.0                        # feathering identical overlaps changes nothing


def test_image_client_writes_png_and_log_without_the_key(monkeypatch, tmp_path):
    import nb
    png = io.BytesIO(); Image.new("RGBA", (8, 8), (255, 0, 0, 0)).save(png, "PNG")
    resp = {"status": "completed", "usage": {"total_input_tokens": 10},
            "steps": [{"type": "model_output", "content": [{"type": "image", "mime_type": "image/png",
                                                            "data": base64.b64encode(png.getvalue()).decode()}]}]}
    sent = {}

    class R(io.BytesIO):
        def __enter__(self): return self
        def __exit__(self, *a): pass

    def fake(req, timeout=None):
        sent["body"] = json.loads(req.data); sent["key"] = req.headers.get("X-goog-api-key"); return R(json.dumps(resp).encode())

    monkeypatch.setenv("GEMINI_API_KEY", "test-key-not-real")
    monkeypatch.setattr(nb.urllib.request, "urlopen", fake)
    monkeypatch.setattr(nb, "LOG", tmp_path / "calls.jsonl")
    row = nb.call("t", tmp_path / "out", "a red square", size="1K", ar="1:1", background="transparent")
    assert row["error"] is None and len(row["files"]) == 1
    assert (tmp_path / "out.png").exists() and Image.open(tmp_path / "out.png").mode == "RGBA"
    assert sent["key"] == "test-key-not-real" and sent["body"]["model"] == "gemini-nano-banana-3"
    assert sent["body"]["response_format"] == {"type": "image", "mime_type": "image/png", "image_size": "1K",
                                               "aspect_ratio": "1:1", "background": "transparent"}
    log = (tmp_path / "calls.jsonl").read_text()
    assert "test-key-not-real" not in log and json.loads(log)["tag"] == "t"
