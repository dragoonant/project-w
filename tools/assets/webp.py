"""Crop (cover), resize and save an image as webp; optional seamless tiling.
usage: python tools/assets/webp.py <in> <out.webp> --size 512x683 [--q 82] [--seamless] [--focus 0.5,0.5] [--inset 0.04]
Crop keeps the target aspect around --focus (fractions of width,height; default centre)."""
import sys
from PIL import Image
a = sys.argv[1:]
src, dst = a[0], a[1]
opt = lambda k, d=None: a[a.index('--' + k) + 1] if '--' + k in a else d
W, H = [int(v) for v in opt('size').split('x')]
q = int(opt('q', 82))
fx, fy = [float(v) for v in opt('focus', '0.5,0.5').split(',')]
im = Image.open(src).convert('RGB')
ins = float(opt('inset', 0))
if ins:
    dx, dy = int(im.width * ins), int(im.height * ins); im = im.crop((dx, dy, im.width - dx, im.height - dy))
r = W / H
if im.width / im.height > r:
    nw = int(im.height * r); x0 = int(min(max(fx * im.width - nw / 2, 0), im.width - nw)); im = im.crop((x0, 0, x0 + nw, im.height))
else:
    nh = int(im.width / r); y0 = int(min(max(fy * im.height - nh / 2, 0), im.height - nh)); im = im.crop((0, y0, im.width, y0 + nh))
im = im.resize((W, H), Image.LANCZOS)
if '--seamless' in a:
    import numpy as np
    arr = np.asarray(im).astype('float32')
    sh = np.roll(arr, (H // 2, W // 2), axis=(0, 1))
    wx = 1 - np.abs(np.linspace(-1, 1, W)); wy = 1 - np.abs(np.linspace(-1, 1, H))
    m = np.sqrt(np.outer(wy, wx))[..., None]          # 1 in the middle of the original, 0 at its edges
    im = Image.fromarray((arr * m + sh * (1 - m)).clip(0, 255).astype('uint8'))
im.save(dst, 'WEBP', quality=q, method=6)
print(dst, im.size)
