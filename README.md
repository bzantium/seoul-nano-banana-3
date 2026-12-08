# A Day in Seoul: an 8:1 handscroll painted with Gemini Nano Banana 3, and the life inside it

One day in Seoul, from pre-dawn to deep night, painted as a single 87,048 x 10,880 px handscroll by Gemini Nano
Banana 3 (`gemini-nano-banana-3`) and shown in a deep-zoom viewer you can open on a phone. On top of it runs a
living layer. Pick Cheese's day on the start panel and the cat steps out of a lost-cat poster at dawn and walks
through the day until a girl finds her at night, past a balloon slipping away over the palace and a delivery rider
pulling out before the rain. Ten Korean folk tales (a dokkaebi, a gumiho, the moon rabbit and more) hide in the
painting for you to find. Everything that moves was lifted out of the painting or painted in its style by the same
model. This repo holds the pipeline, the life layer, the checks behind both and the viewer. The story is in [the
blog post](https://bzantium.github.io/posts/seoul-handscroll-nano-banana-3/). It is a demo and an artwork, not a
library.

**Open the scroll: https://bzantium.github.io/seoul-nano-banana-3/**

![The whole scroll, left to right: misty dawn over a hanok village, the palace, a rainy market, the river at noon, sunset and a neon night](docs/figures/overview.jpg)

## At a glance

| | |
|---|---|
| Size | 87,048 x 10,880 px (947 megapixels), 19 windows painted side by side |
| Viewer | 5,075 Deep Zoom tiles, 11 hidden stories, 5 languages (ko, en, ja, zh-Hans, es) |
| Life layer | Cheese's day as a guided walk, a balloon, a rider, rain and steam, 10 hidden folk-tale secrets |
| Models | `gemini-nano-banana-3` paints; `gemini-3.1-flash-lite` and `gemini-3.1-pro-preview` read the signs back |

![The opening: the painted scroll unrolls over the live viewer](docs/figures/unroll.jpg)

## How it was made

Five Nano Banana 3 features do the work, all through the Interactions API:

| feature | used for |
|---|---|
| Hard-mask editing | every window is repainted with the overlap kept black in the mask, so it continues its neighbour; boards, people and seams are repainted inside a mask; the girl's open arms in the night scene |
| 2K to 8K upscale | each 2K window becomes a 6120 x 10880 px window with the upscale task |
| Segmentation | Cheese, the rider and the balloon are cut out of the painting onto alpha with their brush edges |
| Layer decomposition | the clean painting behind a lifted figure, so nothing is left behind where it stood |
| Transparent background | Cheese's walk and idle sheets, the folk-tale figures, the rain, and the rolled scroll in the opening |

## Reproduce

Python 3.10+ and a Gemini API key (`pyvips[binary]` brings libvips; ffmpeg only for the tour video). A run calls the
image model about 40 times (one master, 19 repaints, 19 upscales) and paints a new scroll each time.

```bash
git clone https://github.com/bzantium/seoul-nano-banana-3 && cd seoul-nano-banana-3
python -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
export GEMINI_API_KEY=...                            # https://aistudio.google.com/apikey

python scripts/master.py ink2 4K                     # the whole day at 8:1 -> out/master/ink2_4K.png
python scripts/refine.py out/master/ink2_4K.png 0 out/win
python scripts/upscale.py out/win/w00.png out/win/w00_8k
python scripts/bulk.py 1 18                          # w01..w18, each continued from its left neighbour, then 8K
python scripts/build.py                              # stitch, viewer/tiles/, viewer/scroll.json
cd viewer && python -m http.server 8000              # http://localhost:8000/
```

The life layer (`viewer/alive/`) is cut from the published painting at fixed 8K coordinates: its patches, occluders
and paths fit that scroll only. A fresh run paints a different scroll, so the life layer will not line up with it;
turn it off from the menu, or serve the committed viewer with the published tiles (below) to see it.
`scripts/build.py` also overwrites the tracked `viewer/scroll.json`, `viewer/overview_strip.jpg` and `data/seams.json`.

`main` has no tiles. To look at the published scroll locally without a key, serve the built site:
`git worktree add ../site gh-pages && cd ../site && python -m http.server 8000`.

The model id is `image_model` in `config.json` (or set `SCROLL_MODEL`). Every image call appends a row to
`data/calls.jsonl`: tag, size, latency, token usage, files written and any error, never the key.

## Pipeline

1. **Master.** `scripts/master.py <style> [size]` paints the whole day as one 8:1 image from a layout prompt
   (districts left to right, time of day, one river tying them together) plus a style. Four styles were
   tried; `ink2`, ink and light colour on aged silk, is the one used.
2. **Windows.** `scripts/refine.py <master> <i> out/win [--prev left.png]` cuts window *i* (9:16, 1530x2720,
   `scripts/geom.py`) from the master and repaints it at 2K as a masked edit. The left 300 px of the overlap
   are copied from the finished neighbour and kept black in the mask. The per-window prompts and story
   placement are in `plan.json`. `scripts/bulk.py <first> <last>` runs the windows in order.
3. **8K.** `scripts/upscale.py <in.png> <out_prefix>` upscales a window to 6120x10880 with the upscale task.
4. **Seam fixes.** `python scripts/seam.py out/win/w07.png out/win/w08.png` measures one seam.
   `scripts/redo.py <i> ...` repaints failed windows with both neighbours kept.
5. **Targeted fixes.** `scripts/patch.py <tag> <x> <y> <w> <h> <prompt file>` repaints one region as a 1K
   masked edit and pastes it into every window that covers it. The three fixes used are in `prompts/`
   (a story poster, a realistic phone number, a story detail).
6. **Signs.** `scripts/inventory_pro.py <tag> <x0> <x1> <y0> <y1>` lists garbled boards in a region of the 2K
   scroll. `scripts/signfix.py <cluster ids>` repaints the boards in `data/sign_clusters.json` and pastes them
   into the 8K windows; `scripts/fix8k.py <cluster id>` repaints at 8K where the upscale changed a character;
   `scripts/contact2.py` makes before/after sheets. The clusters in `data/sign_clusters.json` were chosen by hand
   for this scroll from the inventory, so a rerun needs its own file in the same format
   ([known issues](docs/known_issues.md)).
   Second pass: `scripts/signfix2.py <cluster>[:<board>,...] ... | all` repaints the clusters in the 2K windows
   with context masks and hand-brushed lettering, before the windows are upscaled again.
   `scripts/readback8k.py <window> ...` is the strict read-back on the 8K scroll.
   `scripts/touchup8k.py <window> ...` re-upscales and pastes the boards that fail it, and
   `scripts/fixboard8k.py <cluster>:<board> ...` repaints a board at 8K scale.
   `scripts/inventory8k.py <x0> <x1> <y0> <y1> <out.json>` lists every board's lettering as drawn.
   `scripts/sign_metrics.py <out.tsv>` measures boards against their surroundings, and
   `scripts/sign_sheet.py <before.tif> <after.tif> <out.jpg>` makes a before/after sheet.
   8K detail fixes: `scripts/fix_region8k.py <tag> <x> <y> <w> <h> <prompt file>` repaints a region at 8K scale,
   and `scripts/region_to2k.py <tag> <crop x> <crop y>` carries the fix into the 2K window.
   Checks: `scripts/scan_seams8k.py` and `scripts/patch_borders.py` (seams and patch borders), and
   `scripts/anatomy_sweep.py` (figures).
7. **People.** `scripts/people_pilot.py <x0> <y0> <w> <h> <out dir>` finds every figure in a region of the 8K
   scroll (gemini-3.1-pro-preview on 2048 px tiles) and repaints the figures inside their own masks.
   `scripts/check_region.py <dir>` checks the result, `scripts/retry_people.py <dir>` repaints the figures that fail
   from their original pixels (two tries), `scripts/restore_people.py` puts any that still fail back as they were,
   and `scripts/apply_region.py <dir>` blends the region into the 8K windows inside the figure masks only, with
   every sign board left pixel for pixel as it was. `scripts/people_table.py` and `scripts/people_sheets.py` write the
   checks table and per-window before/after sheets.
8. **Build.** `scripts/build.py` stitches the windows (`scripts/stitch.py`, pyvips, streaming), writes the
   pyramidal TIFF, the Deep Zoom tiles, the overview and `viewer/scroll.json`, and the seam metrics in
   `data/seams.json`.
9. **Opening.** `scripts/sprites.py closed:1 open:1 tie:1` paints the rolled scroll, the paper-backed roll and
   the tie with transparent backgrounds (`response_format.background: "transparent"`).
   `scripts/sprite_assets.py <closed.png> <open.png> <tie.png>` crops them to WebP in `viewer/intro/`, and
   `scripts/sprite_sheet.py <out.jpg> <png> ...` shows them on dark and light grounds. `viewer/intro.js`
   animates them.

   ![The generated sprites on dark and light backgrounds](docs/figures/unroll_sprites.jpg)
10. **Extras.** `scripts/tour.py out/video/tour.mp4` renders a fly-through from the TIFF without a browser.
   `scripts/font_subset.py <pretendard woff2 dir> <noto dir>` rebuilds the viewer's subset fonts after a text change.

## The life layer

`viewer/alive/` is the life layer: `alive.js` draws on one canvas over the deep-zoom viewer, synced per frame, and
`manifest.json` places every sprite, patch and occluder on the scroll in 8K pixels. `index.html` loads it with one
script tag and adds its menu entries; its strings are in `viewer/alive/i18n.json` (five languages). URL switches:
`?hunt=0` hides the folk-tale hunt, `?intro=0` skips the opening, `?lang=en` picks a language.

`alive/scripts/` holds the scripts that made its assets. Run them from `alive/` (`cd alive && python scripts/...`;
`alive/viewer` links to `../viewer`) after `scripts/build.py` has written `.cache/scroll8k.tif`: `crop.py` cuts
crops of the stitched scroll, `cp1_gen.py` and `m1_gen*.py` call the model (segmentation, layer decomposition, mask
edits, sprite sheets on a transparent background), `patch.py`, `sprites.py` and `assets.py` turn the outputs into
patches, occluders and atlases plus `manifest.json`, the `m4_*` and `secret_*` scripts make the balloon and the ten
folk-tale secrets, and `cheese_day_text.py`, `hunt_stories.py` and `hunt_i18n.py` write the strings. `ship.py`
stamps the files for cache busting, and `record.mjs` records the viewer frame by frame in one headless Chrome
(`node scripts/record.mjs regress out/rec`, with `ALIVE_URL` set to a served viewer; `regress` replays known
regressions: corrupt saved progress, a missing asset at start, reduced motion, keys during the tour). The model id
is `image_model` in `alive/config.json` (or `ALIVE_MODEL`).

## How it was checked

Seams: every window pair is measured for changes in the kept strip, the difference across the overlap and
how sharp the step is at the mask boundary, per 170 px band, and the worst band of each window was looked at
in the 8K blend. Signs: a strict tiled inventory with gemini-3.1-pro-preview, context-fitting names, repaints,
and a read-back by the model plus a look at 100%. People: every figure was found region by region, repainted
inside its own mask and checked for sharpness, anatomy, pose and role, seams, stories and untouched boards; a
figure that still failed kept its original pixels. The life layer: each patch is measured against the painting
around it, and the viewer was recorded frame by frame on phone and desktop sizes. The viewer was tested with
puppeteer on phone and desktop sizes in all five languages. Numbers, figures and the data files:
[docs/checks.md](docs/checks.md) ([seams](docs/checks.md#seams), [signs](docs/checks.md#signs),
[people](docs/checks.md#people), [the life layer](docs/checks.md#the-life-layer), [viewer](docs/checks.md#the-viewer)).

## Layout

```
scripts/   the pipeline (above); nb.py is the image client, vision.py the sign reader
plan.json  per-window prompts and story placement
prompts/   prompts for the targeted fixes
data/      seam metrics, sign inventories, sign clusters and the sign-fix log (docs/checks.md)
viewer/    the static viewer: index.html, intro.js and intro/, i18n/, vendor/, and alive/ (the life layer)
alive/     the life layer's asset scripts (alive/scripts/) and its config
docs/      checks.md, known_issues.md, design.md, i18n.md, ux_research.md, figures/
tests/     test_pipeline.py (CPU, no API) and the viewer checks (puppeteer)
```

The Deep Zoom tiles are not on `main`: `scripts/build.py` writes them, and the `gh-pages` branch holds the
built site.

## Known issues

Each run paints a different scroll, and the sign fixes were chosen by eye. More in
[docs/known_issues.md](docs/known_issues.md).

## Development

```bash
pip install pytest && python -m pytest -q tests     # seam metrics, stitch and the image client, on CPU
npm i puppeteer-core                                 # viewer checks, against a served viewer with tiles (gh-pages or a build)
VIEWER_URL=http://localhost:8000/ CHROME_PATH=/path/to/chrome node tests/ui_mobile.js
bash scripts/check_secrets.sh                        # before publishing
```

`tests/ui_*.js` cover the phone and desktop layouts, the five languages, an in-app browser size, frame times
while panning, the story card and keys, and the opening (frame times and a pixel diff of the hand-off).
`tests/intro_clip.js` exports the opening as a 1080p clip.

## Acknowledgments

Built with Gemini Nano Banana 3. The composition follows the
panoramic city scrolls of East Asia, such as 「청명상하도」 (Along the River During the Qingming Festival).
The shop names, people and stories are fictional; the landmarks (Bukhansan, Gyeongbokgung, Namsan Tower,
Cheonggyecheon) are drawn as they are.

## References

- [The blog post](https://bzantium.github.io/posts/seoul-handscroll-nano-banana-3/)
- [Gemini API](https://ai.google.dev/gemini-api/docs) (Interactions API for images, generateContent for the sign reader)
- [libvips / pyvips](https://www.libvips.org/) for the stitch and the Deep Zoom tiles
- Vendored in `viewer/vendor/`, under their own licences: [OpenSeadragon](https://openseadragon.github.io/) 5.0.1 (BSD-3-Clause),
  subsets of [Pretendard](https://github.com/orioncactus/pretendard) (renamed ScrollUI, as the OFL requires for a modified font) and [Noto Sans JP/SC](https://github.com/notofonts/noto-cjk) (SIL OFL 1.1)

## License

The code is MIT ([LICENSE](LICENSE)). The painting, the tiles and the images are
[CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/) ([LICENSE-ART](LICENSE-ART)): share and
adapt them for non-commercial use, crediting "A Day in Seoul" by bzantium.
