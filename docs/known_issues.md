# Known issues and limitations

- **Every run paints a different scroll.** The model is not deterministic, so a rerun gives a new painting,
  not this one. The prompts (`scripts/master.py`, `plan.json`, `prompts/`) are the ones used for this scroll.
- **Sign fixes are hand-picked.** The inventory finds garbled boards, but choosing the cluster boxes in
  `data/sign_clusters.json` and the names that fit each place was done by eye. A rerun needs the same pass.
- **The upscale can change characters.** Upscaling a repainted board to 4K once turned 勤 into 勳 on a hanja board.
  `scripts/fix8k.py` repaints such boards directly at 8K.
- **The seam metric flags vertical edges.** A building edge or lamp post on the mask boundary gives a high
  per-band ratio on a clean seam. Treat the band maximum as a pointer and look at the band (docs/checks.md).
- **Some repaints ignore the white mask area.** Near the copied strip the model sometimes leaves the base
  almost unchanged, which leaves a hard cut at the end of the overlap. `scripts/redo.py` repaints with
  both neighbours kept.
- **Building the tiles needs memory.** `scripts/build.py` streams with pyvips; the original build peaked at about
  1.9 GB of memory. The tiles are 175 MB in 5,075 files.
- **Viewer tests need a browser.** `tests/*.js` drive Chrome with puppeteer-core against a local server.
