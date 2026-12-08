"""Secret assets (hunt), pre-launch model. Crops of the 8K painting as references or base images; outputs in out/m4/gen/.
usage: m4_secrets.py [names...]"""
import sys, json, cv2, numpy as np
sys.path.insert(0, "scripts"); import crop, nb
I, G = "out/m4/in/", "out/m4/gen/"
C = json.load(open(I + "crops.json"))
def cr(name, x, y, s):
    crop.crop(x, y, s, s, I + name + ".png"); C[name] = [x, y, s, s]; json.dump(C, open(I + "crops.json", "w"), indent=1); return I + name + ".png"
def mask(name, s, boxes):
    m = np.zeros((s, s), np.uint8)
    for (x, y, w, h) in boxes: cv2.ellipse(m, (x + w // 2, y + h // 2), (w // 2, h // 2), 0, 0, 360, 255, -1)
    cv2.imwrite(I + name + "_mask.png", m); return I + name + "_mask.png"
STYLE = "in exactly this painting's style (ink outline of varying weight like the surrounding figures, flat muted watercolor washes, paper grain)"
want = set(sys.argv[1:])
def go(n): return not want or n in want

if go("sansin"):
    ref = cr("sansin_ref", 6230, 1720, 768)       # wall walkway spot at about (6615, 2105) in the painting
    nb.call("Reference: the misty granite peak of Bukhansan with its fortress wall and pines at dawn, from a hand-painted ink-and-watercolor scroll of Seoul. "
            f"Paint, {STYLE}, a 2 x 2 grid of four animation frames of the Korean mountain spirit (산신령: an old man with a long white beard, white hair in a topknot, a pale grey-blue robe, a gnarled wooden staff) "
            "standing with a small seated tiger beside him (orange with dark stripes, calm, like a folk minhwa tiger). Cool dawn light, muted colours like the reference. "
            "Frame 1 (top left): only a drift of pale mist. Frame 2 (top right): the spirit and the tiger half-hidden in the mist, faint. "
            "Frame 3 (bottom left): both clearly visible, the spirit stroking his beard. Frame 4 (bottom right): the same, the spirit's hand lower on the beard, the tiger's head turned up toward him. "
            "Same size and position in every cell, small figures centred with generous margin, the spirit about twice the tiger's height. Transparent background.",
            [ref], out=G + "sansin_sheet", tag="sansin_sheet", ar="1:1", background="transparent", beat="m4")
if go("dokkaebi"):
    b = cr("dokk", 68076, 9364, 1024)            # empty red stool at (68430, 9730, 290, 340) in the painting
    m = mask("dokk", 1024, [(330, 230, 340, 420)])
    nb.call(f"Inside the masked area only, paint a small Korean folk dokkaebi (도깨비: a stocky goblin with two small horns, wild dark hair, a big grin, a striped tiger-skin cloth, holding a small club) "
            f"sitting on the red plastic stool at the street-food tent, {STYLE}, its size like a child sitting on the stool, lit by the same warm tent light as the other people. "
            "Folk-tale goblin only, not any film or drama character. Keep the stool visible under it. Change nothing outside the mask.",
            [{"path": b, "ref": "base_image"}, {"path": m, "ref": "mask"}], out=G + "dokk_edit", tag="dokk_edit", ar="1:1", beat="m4")
if go("passenger"):
    b = cr("pass", 83686, 7240, 512)              # lit train window with two seated passengers (83838, 7403, 190, 187)
    m = mask("pass", 512, [(150, 150, 200, 200)])
    nb.call(f"Inside the masked area only: the lit subway window with two seated passengers. Make the left passenger raise one hand and wave toward the viewer, palm open, "
            f"{STYLE}, same soft silhouette treatment, same warm window light. Keep the window frame and the other passenger exactly as they are. Change nothing outside the mask.",
            [{"path": b, "ref": "base_image"}, {"path": m, "ref": "mask"}], out=G + "pass_edit", tag="pass_edit", ar="1:1", beat="m4")
if go("robe"):
    ref = cr("robe_ref", 63000, 1300, 1024)
    nb.call("Reference: pink-orange sunset clouds from a hand-painted ink-and-watercolor scroll of Seoul. "
            f"Paint, {STYLE}, the long trailing heavenly robe of a Korean folk fairy (선녀의 날개옷): one long flowing silk sash and a sleeve fluttering in the wind, "
            "pale white and soft rose with faint blue, translucent watercolor, a few fine ink lines on the folds, no person, no face, no hands. "
            "It streams horizontally from right to left across the image like a ribbon in the wind, long and narrow. Transparent background.",
            [ref], out=G + "robe", tag="robe", ar="16:9", background="transparent", beat="m4")

# ---- folklore round ----
if go("dragon"):
    ref = cr("dragon_ref", 40700, 700, 1536)       # dark rain clouds over the office tower (rod tip at 41489, 2441)
    nb.call("Reference: dark grey rain clouds and slanting rain over a city, from a hand-painted ink-and-watercolor scroll of Seoul. "
            f"Paint, {STYLE}, a Korean dragon (용) ascending to the sky: a long serpentine East Asian dragon body coiling upward in one S-curve, "
            "head at the top looking up, small antlers, long whiskers, four small clawed legs, a spiny ridge along the back, scales suggested with a few ink strokes, "
            "muted blue-grey and slate green wash with a hint of pale gold on the belly, misty and soft like ink painting (수묵화), the upper body thinning into wisps as if entering cloud. "
            "Vertical composition, the whole dragon inside the frame with margin, no clouds, no rain, no background. Transparent background.",
            [ref], out=G + "dragon", tag="dragon", ar="9:16", background="transparent", beat="m4")
if go("turtle"):
    ref = I + "otter_ref.png" if False else cr("turtle_ref", 26500, 9050, 768)
    nb.call("Reference: the clear stream of Cheonggyecheon by day, pale green water with white ripples, from a hand-painted ink-and-watercolor scroll. "
            f"Paint, {STYLE}, a 2 x 2 grid of four animation frames of the turtle from the Korean folk tale 별주부전 (a soft-shelled sea turtle, olive green with a kind, curious face): "
            "frame 1 (top left): only small ripples on the water; frame 2 (top right): the turtle's head and the front of its shell pop up out of the water with ripples; "
            "frame 3 (bottom left): the same, head turned to the left as if looking around for someone; frame 4 (bottom right): head turned to the right. "
            "Same size and position in every cell, the turtle small and centred with generous margin, only the head and top of the shell above water. Transparent background.",
            [ref], out=G + "turtle_sheet", tag="turtle_sheet", ar="1:1", background="transparent", beat="m4")
if go("paw"):
    b = cr("paw", 83002, 3065, 512)                # lit apartment window (83202, 3265, 113, 133)
    m = mask("paw", 512, [(190, 190, 135, 155)])
    nb.call(f"Inside the masked area only: the lit apartment window at night. A tiger's paw reaches in over the window sill from outside, orange with dark stripes, "
            f"its fur dusted white with flour as in the Korean folk tale 해님달님 (the tiger pretending to be the mother), playful and cute, not scary, {STYLE}, "
            "small, matching the size of the window. Keep the window frame and the warm window light. Change nothing outside the mask.",
            [{"path": b, "ref": "base_image"}, {"path": m, "ref": "mask"}], out=G + "paw_edit", tag="paw_edit", ar="1:1", beat="m4")
if go("gumiho"):
    b = I + "pass.png"; m = I + "pass_mask.png"
    nb.call(f"Inside the masked area only: the lit subway window with seated passengers drawn as soft silhouettes. Make the left passenger an elegant young woman "
            f"in a simple hanbok-inspired coat, hair in a low knot, and behind her seat nine soft white fox tails peek out and fan up, {STYLE}, "
            "same soft silhouette treatment and warm window light as the other passenger, folk-tale fox spirit (구미호), not any drama character. "
            "Keep the window frame and the other passenger as they are. Change nothing outside the mask.",
            [{"path": b, "ref": "base_image"}, {"path": m, "ref": "mask"}], out=G + "gumiho_edit", tag="gumiho_edit", ar="1:1", beat="m4")
