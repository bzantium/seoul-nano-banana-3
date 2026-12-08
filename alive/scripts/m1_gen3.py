import sys; sys.path.insert(0, "scripts"); import nb
nb.call("Remove the yellow balloon and its string inside the masked area and continue the painted stone wall there, with the same bricks, "
        "mortar lines, colours and paper texture. Change nothing else.",
        [{"path": "out/m1/in/bus.png", "ref": "base_image"}, {"path": "out/m1/in/bus_mask.png", "ref": "mask"}],
        out="out/m1/gen/bus_edit", tag="bus_edit", ar="1:1", beat="m2")
