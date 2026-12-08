# How the scroll and the life layer were checked

The scroll is 19 tall windows painted one after another and joined side by side, so it can fail in a few
ways: a visible seam where two windows meet, garbled lettering on the hundreds of painted signs, and broken
figures in the crowds. The life layer adds its own: a hole or a ghost where a figure was lifted out, and motion
that stutters. This page lists what was measured and what was checked by eye.

## Seams

**How the windows are made.** Each window is 1530x2720 at 2K (9:16) and overlaps its left neighbour by 406 px
(`scripts/geom.py`). Before a window is repainted, its left 300 px are copied from the finished neighbour and
marked black (keep) in the edit mask, so the model continues the picture from finished pixels
(`scripts/refine.py`). The stitch crossfades the two windows over x = 150..250 inside the overlap, where both
windows hold the same picture (`scripts/stitch.py`).

**What is measured** (`scripts/seam.py`, results per window in `data/seams.json`, for the 2K windows and the
8K upscales of the published build):

<!-- AUTO:seams -->
Computed by `scripts/seam_table.py` from `data/seams.json` (18 joins, the published build).

| metric | meaning | 2K (mean / max) | 8K (mean / max) |
|---|---|---|---|
| `keep_mad` | mean abs difference in the keep strip: did the edit leave the black area alone? (0-255 scale) | 2.04 / 5.98 | 6.39 / 9.27 |
| `overlap_mad` | mean abs difference over the whole overlap, before blending | 3.60 / 5.36 | 7.25 / 9.82 |
| `boundary_ratio` | column-to-column change at the mask boundary divided by the median of the 80 columns around it; 1.0 = no harsher than ordinary texture | 1.06 / 1.61 | 1.03 / 1.42 |
| `boundary_ratio_band_max`, `edge_ratio_band_max` | the same ratio in 170 px horizontal bands, at the mask boundary and at the end of the overlap | used as a pointer to the band to look at | |

Highest `boundary_ratio_band_max` at 2K: w07, 13.1.

Highest `boundary_ratio_band_max` at 8K: w07, 14.6.
<!-- /AUTO:seams -->

The full-height ratio can hide a local seam, so the per-band maximum is reported too. A band maximum is
only a pointer: a vertical building edge or a lamp post that happens to sit on the boundary scores high on
a clean seam. Every window's worst band was looked at in the 8K blend.

**What was found and fixed.**
- In four windows (w01, w02, w07, w08) the model left the area right of the keep strip almost unchanged,
  so a hard vertical cut survived at the end of the overlap (in w08 the rain stopped at a line).
  Fix: the base now crossfades the copied strip into the master crop over 300..406 (`scripts/refine.py`; w09-w18
  were painted with it, earlier windows before it was added), and the four windows were repainted with two-sided
  masks (both neighbours kept, `scripts/redo.py`). The first versions of those windows are not kept.
- The highest remaining band values (w07, the line under the table) are vertical building edges near the
  boundary, checked by eye.
  The worst band at 8K for w01, as cropped in the design review: no visible seam; the strong vertical line
  is a building edge that sits near the boundary.

  ![worst band, 8K](figures/seam_worst_band_8k_w01.jpg)

- A second check runs on the final 8K scroll. `scripts/scan_seams8k.py` scores every cut line in 64 px blocks
  for a split, where a figure or line steps sideways across the cut, and for a halo, a bright fringe around
  ink. `scripts/patch_borders.py` compares the step across each patch border and cut line with the steps
  near it. One walker in w05 was split at the cut. It and the worst cut blocks were repainted with 120 px of
  context, which brought the cut ratios down (`data/borders/before.json` to `data/borders/after.json`): w03 from
  2.86 to 1.09, w08 from 2.32 to 1.12, and w05 from 1.85 to 1.42. Narrow repaints over a cut line changed almost
  nothing. `data/borders/final.json` is the same scan on the published build, after the later sign and people
  passes; the remaining high cuts (w07, w15, w01, w09) were looked at in the 8K blend.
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
   (43 clusters), and each edit is logged in `data/signfix_log.jsonl`.
4. **Second pass, in the painting.** The first boards looked pasted on: sharper and cleaner than the paint
   around them. `scripts/sign_metrics.py` measures each board against a ring around it: edge sharpness,
   high-frequency energy, grain and colour. Before the second pass the median board was 1.22x sharper than its
   ring, with 1.47x the high-frequency energy (117 boards, `data/sign_metrics_before.tsv`; the same measure on the
   published boards is in `data/sign_metrics_after.tsv`). `scripts/signfix2.py` repainted every cluster in the 2K windows
   with a context mask (the board plus a few pixels of its surroundings) and hand-brushed lettering. Then all
   19 windows were upscaled to 8K again, so the boards go through the same upscale as the paint around them.
5. **Strict read-back.** `scripts/readback8k.py` reads every board on the final 8K scroll with
   gemini-3.1-pro-preview (`scripts/strict_read.py`). The prompt asks for exactly the glyphs on the board,
   non-words included, with no autocorrect. Each board is read twice, on a 1:1 crop and on a 2x crop, and
   both reads must equal the intended name exactly after Unicode NFC and whitespace removal. Right to left
   is accepted for hanja gate boards. The first strict run passed 74 of 87 boards, and two more failures were
   found by eye and added as rows (`data/readback8k_strict_runs/pass1.jsonl`); an earlier, lenient prompt had
   read 만두게 as 만두가게. The second run passed 83 of 87 (`pass2.jsonl`), the third 86 of 87 (`pass3.jsonl`).
   The whole-window upscale changes small Hangul that reads correctly at 2K (미용실 became 미웅실). These
   boards were fixed in one of two ways. `scripts/touchup8k.py` upscales a 1024 px crop again and pastes
   the board if it reads back. `scripts/fixboard8k.py` repaints the board at 8K scale and blurs it until its
   edge steepness matches the paint it replaces, within 15%. Where the old glyphs were still visible under
   the mask, it first paints the area plain. Final run: all 91 boards pass, the 87 plus the four of cluster 42 below (`data/readback8k_strict.jsonl`).
6. **Boards outside the clusters.** `scripts/inventory8k.py` lists every lettered board on the 8K scroll,
   exactly as drawn. Any board that is not a cluster board and does not read as a real word is checked by
   eye, and fixed like the others. The full run made 270 detections with 167 distinct texts (`data/inventory8k/{a,b,c,d,night}.json`, 8K boxes),
   and 86 detections outside the clusters (`data/inventory8k/uncovered.json`). Five were garbled at a readable size: four were repainted with new names (cluster 42), and one, on a taxi
   door, was painted plain. The rest read as real words, or they are the title, the seals, pictograms, or
   scribbles on distant buildings under about 20 px at 2K, which were left as they are.

![before and after: every board the strict read-back or the inventory caught, left before, right after](figures/signs_contact.jpg)

## People

The windows were painted at 2K and upscaled, so small figures came out soft or broken (merged limbs, faces
that melt into the crowd). Every figure on the 8K scroll was found and repainted, region by region.

1. **Find.** `scripts/people_pilot.py` lists every person in a region with gemini-3.1-pro-preview on 2048 px tiles,
   with a box, a role (vendor, child, rider and so on) and what they are doing.
2. **Repaint.** Each tile is a hard-mask edit: only the figure boxes are open in the mask, and the prompt asks
   for the same people in the same poses, painted at the scroll's brush scale.
3. **Check** (`scripts/check_region.py`, one `checks.json` per region): sharpness parity with the paint around
   (contrast-normalised edge steepness), anatomy of every figure read before and after, a structured pose read
   (count, role, action, facing) compared in code, seams on every tile edge, the stories in the region, and every
   sign board pixel-identical plus the strict read-back. A failed model call counts as a fail.
4. **Retry, or keep the original.** A figure that fails is repainted again from its original pixels with its own
   role and pose in the prompt, at most twice. A figure that still fails keeps its original pixels.
5. **Apply.** `scripts/apply_region.py` blends a region into the 8K windows inside the figure masks only, with the
   sign boxes cut out of the masks, and refuses to write if any board would change.

Over 18 regions and 650 figures, figures read with a serious anatomy problem went from 289 to 47, and 72
figures kept their original pixels: the sums of the `people`, `anatomy highs before>after` and `kept original`
columns in `data/people_regions.tsv`, one row per region (the latest check of each). `scripts/audit_windows.py` replays every apply from the window history and
counts the pixels changed outside the figure boxes; the only ones are the feathered edges of the masks.
Boards that the two overlapping windows held in different versions were made the same
(`scripts/copy_board.py`), so the stitch shows one board.

## The life layer

1. **No hole where a figure was.** A lifted figure leaves the clean painting from layer decomposition (or a
   hard-mask edit on plain backgrounds), blended into the painting. Each patch is measured in a 4 px ring
   just outside its mask, as the mean absolute difference from the painting (0 to 255, `ring_mad` per patch in
   `viewer/alive/manifest.json`): from 0.47 for the poster to 6.01 for the rider, whose patch sits on a busy street; each was also looked at at 100%.
2. **Sprites in the painting's style.** Walk and idle frames come from single sheets on a transparent background,
   aligned per frame (paw baseline and body centroid), and checked for halos on dark and light ground. The eight
   walk frames hold their size: in every committed walk sheet the tallest frame is at most 3.1% taller than the
   shortest, 2.9% in the main sheet (`scripts/walk_heights.py`, alpha box per frame).
3. **Figures in front stay in front.** Occluders are painting pixels cut with a model matte, drawn over a moving
   figure only when its feet are above the occluder's base line.
4. **Same ground.** The patches and occluders were cut against one build of the scroll. After the people repaint,
   the painting under each of them was put back to those pixels and compared again inside each asset's
   alpha: a mean difference under 0.1 (0 to 255), the rounding of the JPEG tiles.
5. **Motion.** `alive/scripts/record.mjs` records the viewer frame by frame on a fake page clock, so every frame
   is complete; the stills of every scene and the full walk on phone and desktop sizes were looked at frame by
   frame. A real-time run with the CPU throttled 4x stands in for a mid-range phone. With reduced motion set,
   the life layer stays off until it is turned on from the menu.

6. **One engine on the page.** A bug in the page once loaded the animation script eight times (eight engines and
   eight canvases), which showed two cats on the dawn crate and piled the soft matte edges into a light rim. The
   page now loads it once, and an assert checks that it is loaded exactly once.
7. **Hidden creatures.** Each was shown with the others in blind rounds, three reviewers per round, who were
   asked whether it was painted in or pasted on; the ones that read as pasted on were repainted or softened
   (`alive/scripts/secret_tune.py`, `secret_soften.py`) and shown again. Not every creature passed in the end:
   the dokkaebi did not pass its last two rounds and was kept in its first approved version by choice.
8. **Painting straight at 8K.** One probe redrew one window (w03) at 8K instead of upscaling it. It sat at the
   same offset and about the same sharpness, but a board character drifted (禮 became 政 on 興禮門), so the scroll
   kept the upscale. The probe was not applied.

## The viewer

`tests/` holds the puppeteer checks used for the viewer: phone (360x740, 390x844) and desktop
(1440x900, 1920x1080) layouts, all five languages, an in-app browser size, frame times while panning,
the opening unroll (frame times and a pixel diff between the last animation frame and the first live frame),
and the story card (same size and button position for all 11 stories in every language).
Run them against a local server with `VIEWER_URL=http://localhost:8000/ node tests/<file>.js`.
