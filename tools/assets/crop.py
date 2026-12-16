"""Crop a concept image to its figure (non-white bounding box) on a white canvas.
usage: python tools/assets/crop.py <in.png> <out.png> [--pad 0.06] [--aspect 0.75]
Prints the figure bbox height in px. Used before Hunyuan so the figure fills the frame."""
import sys
from PIL import Image, ImageChops
a = sys.argv[1:]
src, dst = a[0], a[1]
pad = float(a[a.index('--pad') + 1]) if '--pad' in a else 0.06
aspect = float(a[a.index('--aspect') + 1]) if '--aspect' in a else 0.0
im = Image.open(src).convert('RGB')
diff = ImageChops.difference(im, Image.new('RGB', im.size, (255, 255, 255))).convert('L').point(lambda v: 255 if v > 24 else 0)
bb = diff.getbbox()
x0, y0, x1, y1 = bb
w, h = x1 - x0, y1 - y0
p = int(max(w, h) * pad)
x0, y0, x1, y1 = x0 - p, y0 - p, x1 + p, y1 + p
if aspect:
    cw, ch = x1 - x0, y1 - y0
    if cw / ch < aspect:
        nw = int(ch * aspect); x0 -= (nw - cw) // 2; x1 = x0 + nw
    else:
        nh = int(cw / aspect); y0 -= (nh - ch) // 2; y1 = y0 + nh
canvas = Image.new('RGB', (x1 - x0, y1 - y0), (255, 255, 255))
canvas.paste(im.crop((max(0, x0), max(0, y0), min(im.width, x1), min(im.height, y1))), (max(0, -x0), max(0, -y0)))
canvas.save(dst)
print(h)
