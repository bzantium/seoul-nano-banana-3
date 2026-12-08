# Design

## Components
| component | job |
|---|---|
| scripts/nb.py | Interactions API client for the image model (`config.json`), one log row per call in `data/calls.jsonl` |
| scripts/master.py | paint the whole scroll once at 8:1 (style candidates; `ink2` is the one used) |
| scripts/refine.py | cut the master into overlapping 9:16 windows and repaint each with a hard mask (the left overlap is black, copied from the finished neighbour) |
| scripts/upscale.py | 2K window (1530x2720) to 8K (6120x10880) |
| scripts/stitch.py | pyvips streaming stitch with feathered overlaps |
| scripts/seam.py | seam metrics per window pair (docs/checks.md) |
| scripts/build.py | stitch, pyramidal TIFF, DZI tiles via dzsave, overviews, seam metrics, viewer/scroll.json |
| scripts/bulk.py, redo.py, patch.py | sequential refine and upscale queue; two-sided redo; targeted 1K mask fixes pasted into every covering window |
| scripts/inventory_pro.py, signfix.py, fix8k.py, contact2.py, vision.py | sign inventory, repaint, read-back and before/after sheets (docs/checks.md) |
| scripts/sprites.py, sprite_assets.py, sprite_sheet.py | the opening's painted sprites (transparent background), cropped to WebP for viewer/intro/, and their contact sheet |
| scripts/tour.py | MP4 tour rendered from the pyramidal TIFF with pyvips and ffmpeg (no browser) |
| scripts/font_subset.py | subset Pretendard and Noto Sans JP/SC to the viewer's strings |
| scripts/check_secrets.sh | secret scan of history and working tree before publishing |
| viewer/ | static viewer: vendored OpenSeadragon (BSD), opening unroll, time-of-day bar, 11 stories, 5 languages |

## Secrets and data flow
`GEMINI_API_KEY` comes from the environment and is sent only in the `x-goog-api-key` header to
generativelanguage.googleapis.com. It is never written to the call log, the outputs, the viewer or git.

## Failure modes
| failure | what you see | handling |
|---|---|---|
| mask edit changes black pixels | seam | measure the difference in the black region (`keep_mad`); the stitch takes the neighbour's pixels there |
| the model leaves the white area near the strip unchanged | hard vertical cut at the end of the overlap | crossfade the copied strip into the master crop in the base; redo with two-sided masks |
| upscale invents different detail in overlaps | ghosting in the blend | narrow feather, overlap difference per seam, redo the worst seams |
| content refusal or no image | missing window | nb.py retries once; then rephrase by hand; the log row keeps the error |
| memory when stitching | out of memory | pyvips streaming; the full scroll is never loaded in Pillow (peak about 1.9 GB) |
