"""Build every viewer asset for the life layer into viewer/alive/ and write viewer/alive/manifest.json.

patches   : clean background over a lifted actor (model clean layer, Poisson-blended inside the actor mask)
occluders : original painting pixels with a model layer's alpha, drawn over actors so they pass behind
sprites   : cut-outs and aligned sheet atlases (2x image scale unless noted)
All positions are 8K image coordinates of the stitched scroll."""
import json, sys
import cv2
import numpy as np
sys.path.insert(0, "scripts")
import patch as P
import sprites as S
import painted as PT

I, G, OUT = "out/m1/in/", "out/m1/gen/", "viewer/alive/"
CROPS = json.load(open(I + "crops.json")); CROPS["blue"] = [37150, 9300, 1536, 1536]
M = {"patches": {}, "occluders": {}, "sprites": {}, "atlases": {}}

def webp(path_png, img, q=92):
    out = path_png.replace(".png", ".webp")
    cv2.imwrite(out, img, [cv2.IMWRITE_WEBP_QUALITY, q])
    return out.split("/")[-1]

def patch(name, crop, clean, alpha, dilate=12, extra=None, poisson=True):
    x0, y0 = CROPS[crop][:2]
    tmp = f".cache/{name}_patch.png"
    met = P.build(I + crop + ".png", clean, alpha, tmp, dilate=dilate, extra=extra, poisson=poisson)
    img = cv2.imread(tmp, cv2.IMREAD_UNCHANGED)
    M["patches"][name] = {"src": webp(OUT + "patch_" + name + ".png", img, 95), "x": x0 + met["offset_in_crop"][0], "y": y0 + met["offset_in_crop"][1],
                          "w": img.shape[1], "h": img.shape[0], "ring_mad": round(met["ring_mad"], 2)}

def occluder(name, crop, layer, thr=10, grow=1):
    x0, y0, w, h = CROPS[crop]
    o = cv2.imread(I + crop + ".png")
    a = cv2.imread(layer, cv2.IMREAD_UNCHANGED)[..., 3]
    a = cv2.resize(a, (w, h), interpolation=cv2.INTER_AREA)
    # end the matte on the object's own ink line: erode 1 px, soften, and give edge pixels the colour from inside
    # the line, so the paper that sat around the object never shows as a light rim over an actor
    a = cv2.GaussianBlur(cv2.erode(a, np.ones((3, 3), np.uint8), iterations=2 if grow < 0 else 1), (0, 0), 0.8)
    a[a < thr] = 0
    o = PT.decontaminate(o, a, core_thr=200, erode=1)
    ys, xs = np.where(a > 0)
    bx0, by0, bx1, by1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    rgba = np.dstack([o, a])[by0:by1, bx0:bx1]
    M["occluders"][name] = {"src": webp(OUT + name + ".png", rgba, 95), "x": int(x0 + bx0), "y": int(y0 + by0), "w": int(bx1 - bx0), "h": int(by1 - by0)}

def cutout(name, src, crop, scale_to_image, thr=6):
    """Segmented cut-out with its exact image position. scale_to_image: image px per sprite px."""
    s = cv2.imread(src, cv2.IMREAD_UNCHANGED)
    s[s[..., 3] < thr] = 0
    ys, xs = np.where(s[..., 3] > 0)
    x0, y0, x1, y1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    cx, cy = CROPS[crop][:2]
    M["sprites"][name] = {"src": webp(OUT + name + ".png", s[y0:y1, x0:x1], 92), "x": round(cx + x0 * scale_to_image, 1),
                          "y": round(cy + y0 * scale_to_image, 1), "w": round((x1 - x0) * scale_to_image, 1), "h": round((y1 - y0) * scale_to_image, 1)}

def cutout_painting(name, crop_xywh, crop_png, seg, thr=6):
    """Cut-out made of the painting's own 8K pixels, with the segmentation's alpha brought to 8K scale (scale 1),
    so it has exactly the detail of what is around it."""
    x0, y0, w, h = crop_xywh
    o = cv2.imread(crop_png)
    a = cv2.resize(cv2.imread(seg, cv2.IMREAD_UNCHANGED)[..., 3], (w, h), interpolation=cv2.INTER_AREA)
    a = PT.soften(a, erode=1, sigma=0.8); a[a < thr] = 0
    o = PT.decontaminate(o, a, core_thr=200, erode=1)
    ys, xs = np.where(a > 0)
    bx0, by0, bx1, by1 = xs.min(), ys.min(), xs.max() + 1, ys.max() + 1
    rgba = np.dstack([o, a])[by0:by1, bx0:bx1]
    M["sprites"][name] = {"src": webp(OUT + name + ".png", rgba, 95), "x": int(x0 + bx0), "y": int(y0 + by0), "w": int(bx1 - bx0), "h": int(by1 - by0)}

def atlas(name, sheet, n, mode, target_h=None, ref_frame=None, ref_h=None, grade=True):
    # first pass at scale 1 to measure, then scale so the reference frame (or median) hits the target height (2x image px)
    s = cv2.imread(sheet, cv2.IMREAD_UNCHANGED)
    hs = [b[3] for b in S.blobs(s, n)]
    base = hs[ref_frame] if ref_frame is not None else float(np.median(hs))
    sc = (ref_h if ref_h else target_h) / base
    meta = S.pack(sheet, n, sc, mode, ".cache/" + name + ".png", do_grade=grade)
    img = cv2.imread(".cache/" + name + ".png", cv2.IMREAD_UNCHANGED)
    meta["src"] = webp(OUT + name + ".png", img, 90)
    M["atlases"][name] = meta

if __name__ == "__main__":
    # --- Cheese ---
    # restyled sheets (out/m3/gen), packed by painted.py pack, degraded and relit per scene here
    PT.pack()
    M["atlases"].update(PT.bake(out_dir=OUT))
    import crop as CR
    CR.crop(9018, 8568, 1024, 1024, ".cache/poster_8k.png")
    cutout_painting("cheese_sit", (9018, 8568, 1024, 1024), ".cache/poster_8k.png", "out/cp1/gen/seg.png")
    pm = json.load(open("out/cp1/poster_patch.json"))
    img = cv2.imread("out/cp1/poster_patch.png", cv2.IMREAD_UNCHANGED)
    M["patches"]["poster"] = {"src": webp(OUT + "patch_poster.png", img, 95), "x": pm["image_xy_8k"][0], "y": pm["image_xy_8k"][1],
                              "w": img.shape[1], "h": img.shape[0], "ring_mad": round(pm["ring_mad"], 2)}
    # --- balloon ---
    cutout_painting("balloon", CROPS["bus"], I + "bus.png", G + "bus_seg.png")
    cutout_painting("balloon_tower", CROPS["tower"], I + "tower.png", G + "tower_seg.png")
    patch("bus", "bus", G + "bus_edit.png", G + "bus_seg.png", dilate=8, poisson=False)
    patch("tower", "tower", G + "tower_edit.png", G + "tower_seg.png", dilate=8, poisson=False)
    # --- rider ---
    cutout_painting("rider", CROPS["rider"], I + "rider.png", G + "rider_seg.png")
    a = cv2.resize(cv2.imread(G + "rider_seg.png", cv2.IMREAD_UNCHANGED)[..., 3], (1536, 1536), interpolation=cv2.INTER_AREA)
    ys, xs = np.where(a > 128)
    sh = np.zeros((1536, 1536), np.uint8)   # cast shadow under the wheels
    cv2.ellipse(sh, (int((xs.min() + xs.max()) / 2), int(ys.max())), (int((xs.max() - xs.min()) * 0.66), 120), 0, 0, 360, 255, -1)
    patch("rider", "rider", G + "rider_dec.png", G + "rider_seg.png", dilate=14, extra=sh)
    try:
        occluder("occ_blue", "blue", G + "blue_seg.png")
    except Exception as e:
        print("blue occluder skipped:", e)
    # --- reunion ---
    patch("girl", "girl", G + "girl_edit.png", I + "girl_mask.png", dilate=2, poisson=False)
    occluder("occ_bin", "s5", G + "s5_dec_2.png"); occluder("occ_pole", "s5", G + "s5_dec_3.png")
    # --- scene occluders ---
    occluder("occ_s1_cloud", "s1", G + "s1_dec_1.png")
    occluder("occ_s2_cloud", "s2", G + "s2_dec_1.png"); occluder("occ_s2_rocks", "s2", G + "s2_dec_2.png")
    occluder("occ_s4_cloud", "s4low", G + "s4low_seg.png")   # whole swirl band (the s4 crop cut it at y 10452)
    occluder("occ_kids", "s3", G + "kids_seg.png")
    # --- ambient ---
    for n in ("rain", "steam"):
        im = cv2.imread(G + n + ".png", cv2.IMREAD_UNCHANGED)
        M["sprites"][n] = {"src": webp(OUT + n + ".png", im, 90), "w": im.shape[1], "h": im.shape[0]}
    import m4_assets; m4_assets.build(M); I = "out/m1/in/"     # round 4: balloons along the day, night boat, secrets
    srcs = [v["src"] for sec in ("patches", "occluders", "sprites", "atlases") for v in M[sec].values()]
    assert len(srcs) == len(set(srcs)), "two assets share a file name"
    json.dump(M, open(OUT + "manifest.json", "w"), indent=1)
    import subprocess; subprocess.run([sys.executable, "scripts/fix_poster_patch.py"], check=True)   # clean the poster smudge
    for k, v in M["patches"].items(): print("patch", k, v["x"], v["y"], v["w"], v["h"], "ring_mad", v["ring_mad"])
    for k, v in M["occluders"].items(): print("occ", k, v["x"], v["y"], v["w"], v["h"])
    for k, v in M["sprites"].items(): print("sprite", k, v)
    for k, v in M["atlases"].items(): print("atlas", k, v["cell"], v["anchor"], v["heights"])
