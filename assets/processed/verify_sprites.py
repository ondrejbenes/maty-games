#!/usr/bin/env python3
"""Assert the exported sprites meet the spec and render visual-check sheets."""
from collections import deque
from hashlib import md5
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
PREVIEW = ROOT / 'assets' / 'processed' / 'preview'
HEIGHT, PAD = 768, 8

EXPECT = {
    # assets/mario.jpg = CYAN figure -> public/sprites/mario.png with unmirrored blocky M
    # (cutout mirrored horizontally so the canonical sprite faces RIGHT)
    'mario': {'file': 'public/sprites/mario.png', 'src': 'assets/mario.jpg', 'size': (460, 768),
              'md5': 'caa521b7f0730144157b9f4e9e4a88ff', 'letter_bbox': (199, 330, 287, 450),
              'grid': ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#', '#...#'], 'cell': 16},
    # assets/luigi.jpg = ORANGE figure; photographed blue power glove removed from the sprite
    # (game draws its own glove) -> public/sprites/luigi.png with blocky L
    'luigi': {'file': 'public/sprites/luigi.png', 'src': 'assets/luigi.jpg', 'size': (416, 768),
              'md5': '6be4021ddc14b8e4ba8988dbe11fc46c', 'letter_bbox': (203, 276, 291, 396),
              'grid': ['#....', '#....', '#....', '#....', '#....', '#....', '#####'], 'cell': 16},
}
PXL_MD5 = 'c9090af3f1e0bba766ec72e4480fac7f'
FILL, INK, HI = (255, 248, 225), (24, 20, 32), (255, 255, 255)


def component_count(mask):
    h, w = mask.shape
    seen = np.zeros((h, w), bool)
    n = 0
    for y0, x0 in zip(*np.where(mask)):
        if seen[y0, x0]:
            continue
        n += 1
        seen[y0, x0] = True
        dq = deque([(x0, y0)])
        while dq:
            x, y = dq.popleft()
            for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                if 0 <= nx < w and 0 <= ny < h and mask[ny, nx] and not seen[ny, nx]:
                    seen[ny, nx] = True
                    dq.append((nx, ny))
    return n


def verify(key):
    e = EXPECT[key]
    path = ROOT / e['file']
    im = Image.open(path)
    assert im.mode == 'RGBA', f'{key}: mode {im.mode}'
    w, h = im.size
    assert h == HEIGHT, f'{key}: height {h}'
    assert (w, h) == e['size'], f'{key}: size {(w, h)}, expected {e["size"]}'
    a = np.asarray(im)
    alpha = a[..., 3]
    # padding frame + corners fully transparent
    assert alpha[:PAD, :].max() == 0 and alpha[-PAD:, :].max() == 0
    assert alpha[:, :PAD].max() == 0 and alpha[:, -PAD:].max() == 0
    for cx, cy in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        assert alpha[cy, cx] == 0
    # non-empty alpha bbox, content touches padding edge on all four sides (trimmed + exact 752 content height)
    bbox = im.getchannel('A').getbbox()
    assert bbox == (PAD, PAD, w - PAD, h - PAD), f'{key}: alpha bbox {bbox}'
    assert bbox[2] - bbox[0] == w - 2 * PAD and bbox[3] - bbox[1] == h - 2 * PAD
    # single connected opaque figure, no stray islands
    ncomp = component_count(alpha > 128)
    assert ncomp == 1, f'{key}: {ncomp} opaque components'
    # transparent background area (transparent pixels incl. holes/open hand clips)
    transp = float((alpha == 0).mean())
    assert transp > 0.25, f'{key}: only {transp:.2%} transparent'
    rr, gg, bb = (a[..., c].astype(int) for c in range(3))
    yy, xx = np.mgrid[0:h, 0:w]
    if key == 'mario':
        # canonical sprite must face RIGHT: source cutout is mirrored, so the grey side face of
        # the head (low-chroma, forced foreground on the photo's viewer-right side) sits at
        # viewer-left in the output. Unmirrored it would be right of centre.
        chroma = np.maximum(np.maximum(rr, gg), bb) - np.minimum(np.minimum(rr, gg), bb)
        lum = (rr + gg + bb) / 3
        side = (alpha > 200) & (yy > 70) & (yy < 320) & (chroma < 28) & (lum > 90) & (lum < 190)
        sy, sx = np.where(side)
        assert len(sx) > 500, f'mario: side-face pixels {len(sx)}'
        cx = float(sx.mean())
        assert cx < w / 2 - 20, f'mario: not mirrored to face right (side-face cx={cx:.1f}, w/2={w / 2})'
        print(f'  mario orientation: grey side-face centroid x={cx:.1f} (left of {w / 2}, mirrored => faces right)')
    if key == 'luigi':
        # photographed blue power glove removed: outside the visor zone there must be no
        # blue/indigo/purple pixel (glove was blue, emblem cream, rim/wisps blue).
        visor = (xx >= 200) & (xx <= 390) & (yy <= 200)
        visor_blue = int((visor & (alpha >= 128) & (bb > rr + 30) & (gg > rr)).sum())
        assert visor_blue > 3000, f'luigi: visor blue pixels {visor_blue}'
        opaque8 = alpha >= 8
        blue_out = opaque8 & ~visor & (bb > rr + 12) & (bb > 60)
        indigo_out = opaque8 & ~visor & (bb > rr + 25) & (bb > gg + 10)
        assert int(blue_out.sum()) == 0, f'luigi: {int(blue_out.sum())} blue glove px outside visor'
        assert int(indigo_out.sum()) == 0, f'luigi: {int(indigo_out.sum())} indigo glove px outside visor'
        # old glove region (right of the torso/hip edge below the arm sleeve) fully transparent
        assert alpha[410:700, 382:].max() == 0, 'luigi: opaque pixels in old glove region'
        assert alpha[700:, 386:].max() == 0, 'luigi: opaque pixels in old glove region (feet rows)'
        print(f'  luigi glove removal: visor_blue={visor_blue}px, blue_outside=0, indigo_outside=0, '
              f'glove region x>=382 (y410-700) / x>=386 (y700+) alpha=0')
    # source untouched
    assert md5((ROOT / e['src']).read_bytes()).hexdigest() == e['md5'], f'{key}: source jpg changed'
    # letter: block grid present, cell centres carry fill colour for '#' and not for '.'
    x0, y0, x1, y1 = e['letter_bbox']
    cell, grid = e['cell'], e['grid']
    gx0, gy0 = (x0 + x1) // 2 - len(grid[0]) * cell // 2, (y0 + y1) // 2 - len(grid) * cell // 2
    for r, row in enumerate(grid):
        for c, ch in enumerate(row):
            px = a[gy0 + r * cell + cell // 2, gx0 + c * cell + cell // 2, :3]
            if ch == '#':
                assert tuple(px) == FILL, f'{key}: letter cell ({c},{r}) is {tuple(px)}, expected fill'
            else:
                assert tuple(px) != FILL, f'{key}: letter cell ({c},{r}) should be empty'
    # outline present around each block
    r, c = max((r, c) for r, row in enumerate(grid) for c, ch in enumerate(row) if ch == '#')
    edge_px = a[gy0 + r * cell + cell // 2, gx0 + (c + 1) * cell + 1, :3]
    assert tuple(edge_px) == INK, f'{key}: outline pixel {tuple(edge_px)}'
    cream, ink = int((a[..., :3] == FILL).all(2).sum()), int((a[..., :3] == INK).all(2).sum())
    assert cream > 1500 and ink > 1000
    semi = int(((alpha > 0) & (alpha < 255)).sum())
    opaque = int((alpha == 255).sum())
    print(f'PASS {e["file"]}: {w}x{h} {im.mode} | alpha bbox={bbox} | content={w - 2 * PAD}x{h - 2 * PAD} '
          f'| transparent={transp:.1%} | opaque={opaque} semi={semi} | components={ncomp} '
          f'| letter bbox={e["letter_bbox"]} cream={cream}px ink={ink}px')
    return im


def composite(im, bg):
    b = Image.new('RGBA', im.size, bg + (255,))
    b.alpha_composite(im)
    return b.convert('RGB')


def checker(size, c1=(190, 190, 190), c2=(150, 150, 150), s=24):
    w, h = size
    arr = np.zeros((h, w, 3), np.uint8)
    yy, xx = np.mgrid[0:h, 0:w]
    m = ((xx // s + yy // s) % 2) == 0
    arr[m] = c1
    arr[~m] = c2
    return Image.fromarray(arr, 'RGB')


def main():
    PREVIEW.mkdir(parents=True, exist_ok=True)
    ims = {k: verify(k) for k in EXPECT}
    pxl = ROOT / 'assets' / 'PXL_20261227_083152302.jpg'
    if pxl.exists():
        assert md5(pxl.read_bytes()).hexdigest() == PXL_MD5

    # Sheet 1: checkerboard 1:1, both sprites
    gap = 24
    W = sum(im.width for im in ims.values()) + gap * 3
    sheet = checker((W, HEIGHT + 2 * gap))
    x = gap
    for im in ims.values():
        sheet.paste(im, (x, gap), im)
        x += im.width + gap
    sheet.save(PREVIEW / 'verify_checker_768.png')

    # Sheet 1b: both final sprites over magenta (quick leftover-fringe check)
    sheet_m = Image.new('RGB', (W, HEIGHT + 2 * gap), (255, 0, 255))
    x = gap
    for im in ims.values():
        sheet_m.paste(im, (x, gap), im)
        x += im.width + gap
    sheet_m.save(PREVIEW / 'final_magenta_both.png')

    # Sheet 2: game-size readability on sky / grass / dark / white
    W2, row_h = 1240, 240
    rows = [((110, 180, 235), 'sky'), ((76, 145, 60), 'grass'), ((35, 38, 52), 'dark'), ((235, 235, 235), 'white')]
    sheet2 = Image.new('RGB', (W2, row_h * len(rows)))
    for i, (col, _) in enumerate(rows):
        tile = Image.new('RGB', (W2, row_h), col)
        x = 30
        for im in ims.values():
            big = im.resize((round(im.width * 190 / im.height), 190), Image.LANCZOS)
            tile.paste(big, (x, 25), big)
            x += 330
        for im in ims.values():
            mini = im.resize((round(im.width * 100 / im.height), 100), Image.LANCZOS)
            tile.paste(mini, (x, 35), mini)
            x += 230
        x = 720
        for im in ims.values():
            # 100px game-size sprite enlarged 2x nearest-neighbour to inspect legibility
            mini = im.resize((round(im.width * 100 / im.height), 100), Image.LANCZOS)
            zoom = mini.resize((mini.width * 2, mini.height * 2), Image.NEAREST)
            # crop zoom to top 200px (torso/head) and paste
            tile.paste(zoom.crop((0, 0, zoom.width, 200)), (x, 20), zoom.crop((0, 0, zoom.width, 200)))
            x += 230
        sheet2.paste(tile, (0, i * row_h))
    sheet2.save(PREVIEW / 'verify_game_sizes.png')
    print('sheets written: assets/processed/preview/verify_checker_768.png, '
          'final_magenta_both.png, verify_game_sizes.png')


if __name__ == '__main__':
    main()
