"""Zoom a crop of a source photo and overlay a labelled pixel-coordinate grid."""
import sys
from PIL import Image, ImageDraw
src, x0, y0, x1, y1, scale, out = sys.argv[1], *map(int, sys.argv[2:6]), float(sys.argv[6]), sys.argv[7]
step = int(sys.argv[8]) if len(sys.argv) > 8 else 50
im = Image.open(src).convert('RGB').crop((x0, y0, x1, y1))
im = im.resize((int(im.width*scale), int(im.height*scale)), Image.LANCZOS)
d = ImageDraw.Draw(im)
for x in range((x0//step+1)*step, x1, step):
    px = (x-x0)*scale
    d.line([(px, 0), (px, im.height)], fill=(255, 0, 255), width=1)
    d.text((px+2, 2), str(x), fill=(255, 0, 255))
for y in range((y0//step+1)*step, y1, step):
    py = (y-y0)*scale
    d.line([(0, py), (im.width, py)], fill=(0, 255, 0), width=1)
    d.text((2, py+2), str(y), fill=(0, 160, 0))
im.save(out)
