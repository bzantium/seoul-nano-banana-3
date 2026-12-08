"""M1-M2 generation batch (all on the pre-launch id before 16:00 UTC)."""
import sys, json
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, "scripts"); import nb

I = "out/m1/in/"; O = "out/m1/gen/"
NIGHT = "out/cp1/catfound_8k.png"; ID = "out/cp1/cheese_ref.png"; STREET = I + "street.png"
STYLE = ("Image 1 is the style reference: a real cat painted in this hand-painted ink-and-colour picture of Seoul, with its loose dark ink "
         "contour, muted watercolour fill and soft paper texture. Image 2 is a street detail from the same painting, for palette and line weight. "
         "Image 3 is only an identity reference for Cheese (치즈): an orange-and-white tabby with a white chest, muzzle and paws; do not copy its "
         "cleaner poster-drawing style. Draw Cheese exactly in the style of Image 1: same line weight, same muted orange and cream tones, "
         "same soft painted shading, no clean cartoon outline, no digital gradients, no drop shadow. ")
J = {
 "walk": (STYLE + "Draw a sprite sheet of Cheese walking: 8 frames of one seamless walk cycle in a 4 by 2 grid, read left to right then top to "
          "bottom. Exact side view, facing and walking to the right, relaxed natural cat gait (diagonal legs move together), tail raised in a soft "
          "curve. In every frame the cat has the identical size and body length, paws on the same horizontal line at the same height in each cell, "
          "centered in its cell with a clear margin. Nothing else: no grid lines, no ground, no numbers, no text. Transparent background.",
          [NIGHT, STREET, ID], "16:9", "transparent"),
 "step": (STYLE + "Image 4 shows four poses. Redraw the same four poses, one row, left to right, in the painted style: frame 1 sitting facing the "
          "viewer; frame 2 standing on all four paws turning toward the right; frame 3 side view facing right, crouched low ready to hop; frame 4 "
          "side view hopping to the right with front paws reaching forward and down. Identical cat size in all frames, each centered in its quarter. "
          "Nothing else: no ground, no numbers, no text. Transparent background.",
          [NIGHT, STREET, ID, "out/cp1/gen/step.png"], "4:1", "transparent"),
 "idle": (STYLE + "Draw 4 frames in one row, left to right, of Cheese sitting in exact side view facing right, a calm idle loop: frame 1 sitting "
          "upright, tail curled around the front paws; frame 2 same, head tilted up looking at the sky; frame 3 same, licking one raised front paw; "
          "frame 4 same as frame 1 with the tail tip lifted. The body, size and paw position stay identical in all frames, only the head, paw and "
          "tail tip move. Each centered in its quarter. Nothing else: no ground, no numbers, no text. Transparent background.",
          [NIGHT, STREET, ID], "4:1", "transparent"),
 "bus_seg": ("This is a detail of a hand-painted ink-and-watercolor picture of Seoul. Extract only the yellow balloon together with its thin string "
             "onto a transparent background. Keep its exact brush lines and colours and keep EXACT original pixel coordinates and scale: do not "
             "re-center, enlarge, or crop. Do not include the wall, the people or anything else.", [I + "bus.png"], "1:1", "transparent"),
 "bus_dec": ("Decompose this painting detail into 4 full-canvas PNG layers, output as 4 separate images in this order. Layer 0: the background only, "
             "in which the yellow balloon and its string are gone and the stone wall continues where they were; the people stay exactly as they are. "
             "Layer 1: the yellow balloon with its string, on a transparent background. Layer 2: the bus shelter, on a transparent background. "
             "Layer 3: the tiled roof on top of the wall, on a transparent background. Keep EXACT original pixel coordinates and scale, do not "
             "re-center, enlarge, or crop.", [I + "bus.png"], "1:1", None),
 "tower_seg": ("This is a detail of a hand-painted picture of a sunset sky with N Seoul Tower. Extract only the small yellow balloon and its thin "
               "string onto a transparent background. Keep EXACT original pixel coordinates and scale: do not re-center, enlarge, or crop. Do not "
               "include the tower or the sky.", [I + "tower.png"], "1:1", "transparent"),
 "tower_edit": ("Remove the small yellow balloon and its string inside the masked area and continue the soft painted sunset sky there, with the "
                "same paper texture and colour. Change nothing else.", [{"path": I + "tower.png", "ref": "base_image"},
                {"path": I + "tower_mask.png", "ref": "mask"}], "1:1", None),
 "rider_seg": ("This is a detail of a hand-painted ink-and-watercolor picture of a Seoul market street. Extract only the delivery rider on the red "
               "scooter, together with the stacked boxes and the front basket, onto a transparent background. Keep exact brush lines and colours "
               "and keep EXACT original pixel coordinates and scale: do not re-center, enlarge, or crop. Do not include the road, the shadow, the "
               "rain streaks or other people.", [I + "rider.png"], "1:1", "transparent"),
 "rider_dec": ("Decompose this painting detail into 4 full-canvas PNG layers, output as 4 separate images in this order. Layer 0: the background "
               "only, the wet market street in which the delivery rider on the red scooter is gone and the road surface continues where it was. "
               "Layer 1: the delivery rider on the red scooter with its boxes, on a transparent background. Layer 2: the light-blue scooter with "
               "its rider and the child, at the lower right, on a transparent background. Layer 3: the steamed-bun stall and its vendor at the "
               "left, on a transparent background. Keep EXACT original pixel coordinates and scale, do not re-center, enlarge, or crop.",
               [I + "rider.png"], "1:1", None),
 "s1_dec": ("Decompose this painting detail into 4 full-canvas PNG layers, output as 4 separate images in this order. Layer 0: the background. "
            "Layer 1: the large decorative swirl cloud along the bottom, on a transparent background. Layer 2: the wooden crates, on a transparent "
            "background. Layer 3: the tree, on a transparent background. Keep EXACT original pixel coordinates and scale, do not re-center, "
            "enlarge, or crop.", [I + "s1.png"], "16:9", None),
 "s2_dec": ("Decompose this painting detail into 4 full-canvas PNG layers, output as 4 separate images in this order. Layer 0: the background. "
            "Layer 1: the large decorative swirl cloud at the bottom left, on a transparent background. Layer 2: the rocks and the grass clumps by the "
            "stream at the bottom right, on a transparent background. Layer 3: the man with the backpack on the path, on a transparent background. "
            "Keep EXACT original pixel coordinates and scale, do not re-center, enlarge, or crop.", [I + "s2.png"], "16:9", None),
 "s4_dec": ("Decompose this painting detail into 4 full-canvas PNG layers, output as 4 separate images in this order. Layer 0: the background. "
            "Layer 1: the large grey-blue tent, on a transparent background. Layer 2: the small orange tent, on a transparent background. Layer 3: "
            "the large decorative swirl cloud at the right, on a transparent background. Keep EXACT original pixel coordinates and scale, do not "
            "re-center, enlarge, or crop.", [I + "s4.png"], "16:9", None),
 "s5_dec": ("Decompose this painting detail into 4 full-canvas PNG layers, output as 4 separate images in this order. Layer 0: the background. "
            "Layer 1: the girl crouching and hugging the orange cat, on a transparent background. Layer 2: the red trash bin by the pole, on a "
            "transparent background. Layer 3: the street pole with the paper sign, on a transparent background. Keep EXACT original pixel "
            "coordinates and scale, do not re-center, enlarge, or crop.", [I + "s5.png"], "16:9", None),
 "girl_edit": ("Inside the masked area, the girl is still crouching in the same place, but there is no cat: her arms reach forward, open and empty, "
               "hands held out low as if gently calling a cat to come to her. Same hand-painted ink-and-colour style, same night lighting, same "
               "clothes and colours. Change nothing outside the mask.", [{"path": I + "girl.png", "ref": "base_image"},
               {"path": I + "girl_mask.png", "ref": "mask"}], "1:1", None),
 "rain": ("A tileable overlay of a light summer shower for a hand-painted ink-and-watercolor picture: thin, slightly slanted rain streaks falling "
          "from upper right to lower left, drawn as fine pale grey-white brush strokes of varied length, sparse and evenly spread, with no clouds, no "
          "ground and no splashes. The streaks are semi-transparent in the alpha channel; everything between them is fully transparent. The pattern "
          "wraps seamlessly at all four edges.", [], "1:1", "transparent"),
 "steam": ("A single soft wisp of white steam rising from a food stall, painted in loose watercolor to match a hand-painted picture of Seoul: a "
           "narrow column that curls gently as it rises and fades out toward the top. The steam is semi-transparent in the alpha channel, densest at "
           "the bottom; the rest is fully transparent. Nothing else in the image.", [], "9:16", "transparent"),
}
def run(k):
    p, inp, ar, bg = J[k]
    size = "1K" if k in ("rain", "steam") else "2K"
    return nb.call(p, inp, out=O + k, tag=k, ar=ar, background=bg, size=size, beat="m1")
if __name__ == "__main__":
    ks = sys.argv[1:] or list(J)
    with ThreadPoolExecutor(6) as ex:
        list(ex.map(run, ks))
