"""CP1 generation: Cheese at the bakery poster. Stage 'a': segment + clean background (two ways).
Stage 'b': walk-cycle sheet and step-out sheet, with the segmented cat as reference."""
import sys
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, "scripts"); import nb

POSTER = "out/cp1/poster_8k.png"
NIGHT = "out/cp1/catfound_8k.png"

SEG = ("This is a detail of a hand-painted ink-and-watercolor picture of a Seoul street. On the paper sign leaning on the crate "
       "there is a small drawing of a sitting orange-and-white tabby cat. Extract only that cat drawing (its body, head, ears, "
       "whiskers and curled tail) onto a transparent background. Keep its exact brush lines and colours, and keep EXACT original "
       "pixel coordinates and scale: do not re-center, enlarge, or crop. Do not include the paper, the Korean lettering or anything else.")

DEC = ("Decompose this painting detail into 4 full-canvas PNG layers, output as 4 separate images in this order. "
       "Layer 0: the background only, in which the sitting orange tabby cat drawing on the paper sign is gone and the blank "
       "cream paper of the sign continues where the cat was, with the sign's Korean lettering and phone number kept exactly as they are. "
       "Layer 1: the sitting orange tabby cat drawing from the sign, on a transparent background. "
       "Layer 2: the stack of cloth sacks on the right crate, on a transparent background. "
       "Layer 3: the bread loaves on the shelves of the shop window at the left, on a transparent background. "
       "Keep EXACT original pixel coordinates and scale, do not re-center, enlarge, or crop.")

WALK = ("Image 1 shows Cheese (치즈), an orange-and-white tabby cat, cut out from a hand-painted ink-and-watercolor picture of Seoul. "
        "Image 2 is another part of the same painting, for its drawing style. Draw a sprite sheet of Cheese walking: 8 frames of one "
        "seamless walk cycle in a 4 by 2 grid, read left to right then top to bottom. The cat is seen exactly from the side, facing and "
        "walking to the right, with a natural relaxed cat gait (diagonal legs move together) and the tail raised in a soft curve. "
        "Same cat as Image 1: orange tabby stripes, white chest, muzzle and paws, same friendly face. Same style as the painting: "
        "even dark ink outline, soft watercolor fill, no digital gradients, no drop shadow. In every frame the cat has the identical "
        "size and body length, its paws rest on the same horizontal line at the same height in each cell, and it is centered in its "
        "cell with a clear margin. Nothing else: no grid lines, no ground, no numbers, no text. Transparent background.")

STEP = ("Image 1 shows Cheese (치즈), an orange-and-white tabby cat, cut out from a hand-painted ink-and-watercolor picture of Seoul. "
        "Draw 4 frames in one row, left to right, of the same cat coming to life and stepping out to the right: "
        "frame 1, sitting and facing the viewer exactly as in Image 1; frame 2, standing up on all four paws and turning its body "
        "toward the right; frame 3, side view facing right, crouched low and ready to hop down; frame 4, side view, hopping down "
        "to the right with the front paws reaching forward and down. Identical cat size in all frames, same style as Image 1: "
        "even dark ink outline, soft watercolor fill, no drop shadow. Each frame centered in its quarter with a clear margin. "
        "Nothing else: no ground, no numbers, no text. Transparent background.")

def a():
    jobs = [
        lambda: nb.call(SEG, [POSTER], out="out/cp1/gen/seg", tag="seg", ar="1:1", background="transparent", beat="cp1"),
        lambda: nb.call(DEC, [POSTER], out="out/cp1/gen/dec", tag="dec", ar="1:1", beat="cp1"),
    ]
    with ThreadPoolExecutor(4) as ex:
        for f in [ex.submit(j) for j in jobs]: f.result()

def b(ref):
    jobs = [
        lambda: nb.call(WALK, [ref, NIGHT], out="out/cp1/gen/walk", tag="walk", ar="16:9", background="transparent", beat="cp1"),
        lambda: nb.call(STEP, [ref], out="out/cp1/gen/step", tag="step", ar="4:1", background="transparent", beat="cp1"),
    ]
    with ThreadPoolExecutor(4) as ex:
        for f in [ex.submit(j) for j in jobs]: f.result()

if __name__ == "__main__":
    {"a": a, "b": lambda: b(sys.argv[2])}[sys.argv[1]]()
