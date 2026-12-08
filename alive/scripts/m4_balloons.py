"""Painted balloons along the day (waypoints for the balloon): crop, segment (balloon + string) and a hard-mask edit
that removes it from the sky. Pre-launch model. usage: m4_balloons.py"""
import sys, json, cv2, numpy as np
sys.path.insert(0, "scripts"); import crop, nb
W = {"w1": (15164, 2453), "w2": (21812, 1683), "w3": (30985, 665), "w4": (44553, 2710), "w5": (56050, 2790)}   # head centres (8K)
S = 768
meta = {}
for k, (cx, cy) in W.items():
    x, y = cx - S // 2, cy - 220
    inp = f"out/m4/in/bal_{k}.png"; crop.crop(x, y, S, S, inp); meta[k] = [x, y, S, S]
    nb.call("This is a detail of a hand-painted ink-and-watercolor sky. Extract only the small yellow balloon together with its thin dark string, "
            "every pixel exactly as painted, same position and size. Everything else transparent.",
            [inp], out=f"out/m4/gen/bal_{k}_seg", tag=f"bal_{k}_seg", ar="1:1", background="transparent", beat="m4")
    s = cv2.imread(f"out/m4/gen/bal_{k}_seg.png", cv2.IMREAD_UNCHANGED); s = cv2.resize(s, (S, S), interpolation=cv2.INTER_AREA)
    m = cv2.dilate((s[..., 3] > 15).astype(np.uint8), np.ones((19, 19), np.uint8)) * 255
    cv2.imwrite(f"out/m4/in/bal_{k}_mask.png", m)
    nb.call("Remove the yellow balloon and its string inside the masked area and continue the painted sky there: the same colour gradient, "
            "the same soft watercolor wash and paper texture. Change nothing outside the mask.",
            [{"path": inp, "ref": "base_image"}, {"path": f"out/m4/in/bal_{k}_mask.png", "ref": "mask"}],
            out=f"out/m4/gen/bal_{k}_edit", tag=f"bal_{k}_edit", ar="1:1", beat="m4")
json.dump(meta, open("out/m4/in/balloons.json", "w"), indent=1)
