"""Window geometry shared by refine, upscale and stitch."""
WIN_W, WIN_H = 1530, 2720          # 2K 9:16 output size (measured)
N = 19
STEP = 1124                        # 2K-level step between window left edges
OV = WIN_W - STEP                  # 406 px overlap at 2K
KEEP = 300                         # left strip kept black (untouched) in the mask, inside the overlap
FEATHER = (150, 250)               # stitch crossfade band inside the overlap (where both windows agree)
TOTAL_W = WIN_W + (N - 1) * STEP   # 21762 at 2K level
UP = 4                             # 2K -> 8K linear factor

def x0(i):
    return i * STEP
