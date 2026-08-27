#!/usr/bin/env python3
"""Measure a backdrop painting, and convert it for shipping.

    python3 tools/measure-scene.py design/cover_image7.png 7

Prints the two numbers that go into `lib/scenes.ts` / `lib/services/scenes.dart`
and writes `public/cover_imageN.webp`. Those tables DERIVE opacity and fade
depth from these measurements, so a new room needs no tuning by eye — which is
the point, because eyes disagree and the paintings differ by more than they look
(the first six span 2.7x in mean luminance and 24x at the edges).

Needs Pillow: `python3 -m pip install pillow`. Deliberately not a project
dependency — it runs once per image, never at build or run time.
"""
import os
import sys

from PIL import Image

LUMA = (0.2126, 0.7152, 0.0722)


def luminance(px):
    return LUMA[0] * px[0] + LUMA[1] * px[1] + LUMA[2] * px[2]


def measure(path):
    im = Image.open(path).convert("RGB")
    w, h = im.size

    # Edge ring: what the page's own near-black has to meet. p90, not the max —
    # one blown-out candle wick should not decide the whole fade.
    ring = []
    for x in range(0, w, max(1, w // 60)):
        ring += [im.getpixel((x, 2)), im.getpixel((x, h - 3))]
    for y in range(0, h, max(1, h // 40)):
        ring += [im.getpixel((2, y)), im.getpixel((w - 3, y))]
    edges = sorted(luminance(p) for p in ring)

    small = im.resize((200, max(1, int(200 * h / w))))
    lums = [luminance(p) for p in small.getdata()]

    return {
        "size": (w, h),
        "mean": sum(lums) / len(lums),
        "edge": edges[int(len(edges) * 0.9)],
    }


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    src, n = sys.argv[1], sys.argv[2]
    m = measure(src)
    out = f"public/cover_image{n}.webp"
    Image.open(src).convert("RGB").save(out, "WEBP", quality=82, method=6)
    w, h = m["size"]
    print(
        f"{os.path.basename(src)}  {w}x{h}  aspect {w / h:.3f}\n"
        f"  mean: {m['mean']:.1f}\n"
        f"  edge: {m['edge']:.1f}\n"
        f"  -> {out}  {os.path.getsize(out) // 1024}KB"
    )


if __name__ == "__main__":
    main()
