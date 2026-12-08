"""Never overwrite intermediate outputs: new names for reruns, and a copy of every window before it is changed."""
import shutil, time
from pathlib import Path

def fresh_tag(folder, tag, probe="_base.png"):
    """tag, or tag_v2, tag_v3 ... if outputs for it already exist in folder"""
    folder = Path(folder); t, n = tag, 1
    while any(folder.glob(f"{t}{probe}")) or any(folder.glob(f"{t}_*")):
        n += 1; t = f"{tag}_v{n}"
    return t

def backup(path, why):
    """copy path to <its folder>/history/<stem>__<UTC time>__<why><suffix> before it is changed"""
    path = Path(path)
    if not path.exists(): return None
    h = path.parent / "history"; h.mkdir(exist_ok=True)
    dst = h / f"{path.stem}__{time.strftime('%Y%m%dT%H%M%SZ', time.gmtime())}__{why}{path.suffix}"
    shutil.copy2(path, dst); return dst

import contextlib, fcntl
ROOT = Path(__file__).resolve().parent.parent

@contextlib.contextmanager
def window_lock():
    """one writer of the 8K windows at a time (people apply, region fixes)"""
    with open(ROOT / ".cache/windows.lock", "w") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        yield

import os, threading
_held = threading.local()
def lock_acquire():
    """window lock for scripts that read-modify-write one window at a time (pair with save_window + lock_release)"""
    f = open(ROOT / ".cache/windows.lock", "w"); fcntl.flock(f, fcntl.LOCK_EX); _held.f = f
def lock_release():
    f = getattr(_held, "f", None)
    if f: fcntl.flock(f, fcntl.LOCK_UN); f.close(); _held.f = None
def save_window(img, p8):
    """atomic window write (code review #3): tmp file, full decode check, os.replace"""
    p8 = Path(p8); tmp = p8.with_suffix(".tmp.png"); img.save(tmp, compress_level=1)
    from PIL import Image as _I; _I.open(tmp).load(); os.replace(tmp, p8)
