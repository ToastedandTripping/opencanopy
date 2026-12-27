#!/usr/bin/env python3
"""
Copy the story's cutblock year frames without the undated blocks.

build-year-overlays.py paints blocks with no date (and anything before 1950) into
every frame in one colour that no dated block uses. This makes that exact colour
transparent and writes the frames to a new versioned folder, leaving the source
folder as it was. forest-base.png is not copied; it stays where it is.

Usage: python3 scripts/strip-undated-frames.py
"""

from pathlib import Path

import numpy as np
from PIL import Image

RASTER = Path(__file__).resolve().parent.parent / "public" / "raster"
SOURCE = RASTER / "cutblocks-by-year"
TARGET = RASTER / "cutblocks-by-year-v2"
YEARS = range(1950, 2026)

# Must equal "undated_color" in build-year-overlays.py.
UNDATED = (127, 29, 29, 120)


def main() -> None:
    TARGET.mkdir(exist_ok=True)
    for year in YEARS:
        frame = np.array(Image.open(SOURCE / f"{year}.png").convert("RGBA"))
        frame[(frame == UNDATED).all(axis=-1)] = (0, 0, 0, 0)
        Image.fromarray(frame).save(TARGET / f"{year}.png", optimize=True)
    print(f"wrote {len(YEARS)} frames to {TARGET}")


if __name__ == "__main__":
    main()
