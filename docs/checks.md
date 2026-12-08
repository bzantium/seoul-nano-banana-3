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

- A second check runs on the final 8K scroll. `scripts/scan_seams8k.py` scores every cut line in 64 px blocks
  for a split, where a figure or line steps sideways across the cut, and for a halo, a bright fringe around
  ink. `scripts/patch_borders.py` compares the step across each patch border and cut line with the steps
  near it. One walker in w05 was split at the cut. It and the worst cut blocks were repainted with 120 px of
  context, which brought the cut ratios down: w03 from 2.86 to 1.09, w08 from 2.32 to 1.12, and w05 from 1.85
  to 1.42. Narrow repaints over a cut line changed almost nothing.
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
   (42 clusters), and each edit is logged in `data/signfix_log.jsonl`.
4. **Second pass, in the painting.** The first boards looked pasted on: sharper and cleaner than the paint
   around them. `scripts/sign_metrics.py` measures each board against a ring around it: edge sharpness,
   high-frequency energy, grain and colour. Before the second pass the median board was 1.22x sharper than its
   ring, with 1.47x the high-frequency energy. `scripts/signfix2.py` repainted every cluster in the 2K windows
   with a context mask (the board plus a few pixels of its surroundings) and hand-brushed lettering. Then all
   19 windows were upscaled to 8K again, so the boards go through the same upscale as the paint around them.
5. **Strict read-back.** `scripts/readback8k.py` reads every board on the final 8K scroll with
   gemini-3.1-pro-preview (`scripts/strict_read.py`). The prompt asks for exactly the glyphs on the board,
   non-words included, with no autocorrect. Each board is read twice, on a 1:1 crop and on a 2x crop, and
   both reads must equal the intended name exactly after Unicode NFC and whitespace removal. Right to left
   is accepted for hanja gate boards. The first strict run passed 72 of 85 boards; an earlier, lenient
   prompt had read 만두게 as 만두가게.
   The whole-window upscale changes small Hangul that reads correctly at 2K (미용실 became 미웅실). These
   boards were fixed in one of two ways. `scripts/touchup8k.py` upscales a 1024 px crop again and pastes
   the board if it reads back. `scripts/fixboard8k.py` repaints the board at 8K scale and blurs it until its
   edge steepness matches the paint it replaces, within 15%. Where the old glyphs were still visible under
   the mask, it first paints the area plain. Final run: all 87 boards pass (`data/readback8k_strict.jsonl`).
6. **Boards outside the clusters.** `scripts/inventory8k.py` lists every lettered board on the 8K scroll,
   exactly as drawn. Any board that is not a cluster board and does not read as a real word is checked by
   eye, and fixed like the others. The full run found 168 distinct boards, 86 of them outside the clusters.
   Five were garbled at a readable size: four were repainted with new names (cluster 42), and one, on a taxi
   door, was painted plain. The rest read as real words, or they are the title, the seals, pictograms, or
   scribbles on distant buildings under about 20 px at 2K, which were left as they are.

![before and after: every board the strict read-back or the inventory caught, left before, right after](figures/signs_contact.jpg)

## The viewer

`tests/` holds the puppeteer checks used for the viewer: phone (360x740, 390x844) and desktop
(1440x900, 1920x1080) layouts, all five languages, an in-app browser size, frame times while panning,
the opening unroll (frame times and a pixel diff between the last animation frame and the first live frame),
and the story card (same size and button position for all 11 stories in every language).
Run them against a local server with `VIEWER_URL=http://localhost:8000/ node tests/<file>.js`.
