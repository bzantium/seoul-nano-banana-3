# How the seams and signs were checked

The scroll is 19 tall windows painted one after another and joined side by side, so there are two ways
it can fail: a visible seam where two windows meet, and garbled lettering on the hundreds of painted signs.
This page lists what was measured and what was checked by eye.

## Seams

**How the windows are made.** Each window is 1530x2720 at 2K (9:16) and overlaps its left neighbour by 406 px
(`scripts/geom.py`). Before a window is repainted, its left 300 px are copied from the finished neighbour and
marked black (keep) in the edit mask, so the model continues the picture from finished pixels
(`scripts/refine.py`). The stitch crossfades the two windows over x = 150..250 inside the overlap, where both
windows hold the same picture (`scripts/stitch.py`).

**What is measured** (`scripts/seam.py`, results per window in `data/seams.json`, for the 2K windows and the
8K upscales):

| metric | meaning | 2K (mean / max) | 8K (mean / max) |
|---|---|---|---|
| `keep_mad` | mean abs difference in the keep strip: did the edit leave the black area alone? (0-255 scale) | 2.06 / 5.98 | 7.10 / 10.0 |
| `overlap_mad` | mean abs difference over the whole overlap, before blending | 3.71 / 5.36 | 8.16 / 10.46 |
| `boundary_ratio` | column-to-column change at the mask boundary divided by the median of the 80 columns around it; 1.0 = no harsher than ordinary texture | 1.06 / 1.61 | 1.03 / 1.50 |
| `boundary_ratio_band_max`, `edge_ratio_band_max` | the same ratio in 170 px horizontal bands, at the mask boundary and at the end of the overlap | used as a pointer to the band to look at | |

The full-height ratio can hide a local seam, so the per-band maximum is reported too. A band maximum is
only a pointer: a vertical building edge or a lamp post that happens to sit on the boundary scores high on
a clean seam. Every window's worst band was looked at in the 8K blend.

**What was found and fixed.**
- In four windows (w01, w02, w07, w08) the model left the area right of the keep strip almost unchanged,
  so a hard vertical cut survived at the end of the overlap (in w08 the rain stopped at a line).
  Fix: the base now crossfades the copied strip into the master crop over 300..406 (`scripts/refine.py`; w09-w18
  were painted with it, earlier windows before it was added), and the four windows were repainted with two-sided
  masks (both neighbours kept, `scripts/redo.py`). The first versions of those windows are not kept.
- The highest remaining band values (w07: 13.0 at 2K and 16.0 at 8K for `boundary_ratio_band_max`) are vertical
  building edges near the boundary, checked by eye.
  The worst band at 8K for w01, as cropped in the design review: no visible seam; the strong vertical line
  is a building edge that sits near the boundary.

  ![worst band, 8K](figures/seam_worst_band_8k_w01.jpg)

- In the viewer, menu, then "seams" overlays every window boundary on the painting, so anyone can look for themselves.

## Signs

The model paints Hangul well at large sizes but scribbles small boards. Every readable board was found,
named by its context, repainted and read back.

1. **Inventory.** A first pass with gemini-3.1-flash-lite over whole windows turned out to "read" scribbles
   as plausible words and to miss boards under about 40 px, so it was replaced. `scripts/inventory_pro.py`
   (gemini-3.1-pro-preview) runs on 512 px tiles of the 2K scroll, overlapping by 128 px and enlarged 2x,
   with a strict rule: valid only if every character is clear and the word is real. Results:
   `data/inv_pro_*.json`. The script also writes an annotated overview per region (`out/fix/inv/`, not in the repo),
   which was checked by eye against the tiles.
2. **Naming by context.** Each bad board got a fictional name that fits where it is: trades in the market,
   hanja boards (光化門, 興禮門, 勤政殿) on the palace gate, road paint (버스정류장, 버스전용, 천천히) on the road,
   a pictogram on the bus-stop panel. Boards under about 20 px became plain boards or pictograms instead
   of fake text. No real shop names or brand marks.
3. **Repaint.** `scripts/signfix.py` repaints a cluster of boards as a 1K masked edit and pastes it into
   every 8K window that covers it, with a feathered mask. `scripts/fix8k.py` repaints directly at 8K where the
   upscale changed a character (勤 became 勳 in one 4K pass). The clusters are in `data/sign_clusters.json`
   (41 clusters, 117 boards), and each edit is logged in `data/signfix_log.jsonl`.
4. **Read-back.** Each repainted board was read back by gemini-3.1-pro-preview and checked by eye at 100%
   in the served tiles. 19 of the 117 read-backs in `data/signfix_log.jsonl` disagree with the intended name. Four are
   two stacked boards read as one box. The other 15 were checked by eye on the final 8K tiles: the board reads as
   intended and the reader misread it (광화문 read as 장화문, for example), or the board was later replaced by a plain
   board or a pictogram (the two road signs of cluster 38 now carry arrows).
   `scripts/contact2.py` makes before/after sheets like the one below.

![before and after, a few market boards](figures/signs_contact.jpg)

## The viewer

`tests/` holds the puppeteer checks used for the viewer: phone (360x740, 390x844) and desktop
(1440x900, 1920x1080) layouts, all five languages, an in-app browser size, frame times while panning,
the opening unroll (frame times and a pixel diff between the last animation frame and the first live frame),
and the story card (same size and button position for all 11 stories in every language).
Run them against a local server with `VIEWER_URL=http://localhost:8000/ node tests/<file>.js`.
