import sys; sys.path.insert(0, "scripts"); import nb
nb.call("This is a detail of a hand-painted ink-and-watercolor picture of a Seoul market street. Extract only the light-blue scooter together "
        "with its rider and the child standing beside it onto a transparent background. Keep exact brush lines and colours and keep EXACT original "
        "pixel coordinates and scale: do not re-center, enlarge, or crop. Do not include the road, the shadow or other people.",
        ["out/m1/in/blue.png"], out="out/m1/gen/blue_seg", tag="blue_seg", ar="1:1", background="transparent", beat="m2")
