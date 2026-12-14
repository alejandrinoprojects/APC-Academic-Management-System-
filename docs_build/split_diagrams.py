"""
Splits multi-lane DFD diagrams in docs_build/diagrams/ into individual
one-graph-per-image PNGs under docs_build/diagrams_split/, and copies
single-graph diagrams (architecture, context, erd) into the same folder.
"""

import os
import shutil
from PIL import Image

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SRC_DIR = os.path.join(BASE_DIR, "diagrams")
OUT_DIR = os.path.join(BASE_DIR, "diagrams_split")


def find_lane_bounds(im: Image.Image) -> list[tuple[int, int]]:
    """Detect top and bottom y-coordinates of each swim-lane rounded rectangle."""
    w, h = im.size
    px = im.load()
    ys = []
    for y in range(h):
        matches = sum(
            1
            for x in range(100, 500, 10)
            if abs(px[x, y][0] - 215) <= 3
            and abs(px[x, y][1] - 222) <= 3
            and abs(px[x, y][2] - 235) <= 3
        )
        if matches >= 30:
            if not ys or y - ys[-1] > 10:
                ys.append(y)
    assert len(ys) % 2 == 0 and len(ys) > 0, f"Unexpected lane bounds: {ys}"
    return [(ys[i], ys[i + 1]) for i in range(0, len(ys), 2)]


def main():
    if os.path.exists(OUT_DIR):
        shutil.rmtree(OUT_DIR)
    os.makedirs(OUT_DIR, exist_ok=True)

    count = 0

    # 1. Copy single-graph diagrams into their category subfolders
    for sub in ("architecture", "context", "erd"):
        sub_dir = os.path.join(SRC_DIR, sub)
        if not os.path.isdir(sub_dir):
            continue
        out_sub = os.path.join(OUT_DIR, sub)
        os.makedirs(out_sub, exist_ok=True)
        for fn in sorted(os.listdir(sub_dir)):
            if not fn.endswith(".png"):
                continue
            count += 1
            shutil.copy2(os.path.join(sub_dir, fn), os.path.join(out_sub, fn))

    # 2. Crop each swim-lane from DFD diagrams into its category subfolder
    for sub in ("dfd_ams", "dfd_cms", "dfd_combined"):
        sub_dir = os.path.join(SRC_DIR, sub)
        if not os.path.isdir(sub_dir):
            continue
        out_sub = os.path.join(OUT_DIR, sub)
        os.makedirs(out_sub, exist_ok=True)
        for fn in sorted(os.listdir(sub_dir)):
            if not fn.endswith(".png"):
                continue
            im = Image.open(os.path.join(sub_dir, fn)).convert("RGB")
            w, h = im.size
            lanes = find_lane_bounds(im)
            stem = os.path.splitext(fn)[0]
            for idx, (y0, y1) in enumerate(lanes, start=1):
                top = max(0, y0 - 16)
                bottom = min(h, y1 + 18)
                left = 14
                right = w - 14
                crop = im.crop((left, top, right, bottom))
                count += 1
                out_name = f"{stem}_part{idx}.png"
                crop.save(os.path.join(out_sub, out_name))

    print(f"Created {count} individual diagram images in {OUT_DIR}")


if __name__ == "__main__":
    main()
