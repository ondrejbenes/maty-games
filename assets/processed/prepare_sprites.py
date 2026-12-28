#!/usr/bin/env python3
"""Prepare transparent, game-ready sprites from the photographed LEGO figures.

SOURCE MAPPING (source filenames are the character identity):
  assets/mario.jpg -> CYAN hat/torso + purple overalls figure           -> public/sprites/mario.png ("M")
  assets/luigi.jpg -> ORANGE figure with blue visor + blue power glove  -> public/sprites/luigi.png ("L")

Pipeline per sprite:
  1. Edge-connected flood fill of wall-like pixels (low chroma, not too dark) from the image
     border, so enclosed light details (eyes, torso prints) are never touched.
  2. Optional protect polygons (forced foreground), extra seed points (enclosed wall holes)
     and remove polygons (forced background; Luigi: photographed glove + tinted torso edge).
  3. Keep the main connected component only -> drops wall noise (nail, dust).
  4. Trim, scale (premultiplied LANCZOS) so total PNG height = 768 px with PAD px transparent
     padding on every side.
  5. Optional horizontal mirror of the cutout (Mario) so canonical sprites face RIGHT.
  6. Draw the blocky pixel letter unmirrored with dark outline on the upper chest.
  7. Save RGBA PNG + self-checks + debug previews.
"""
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
PREVIEW = ROOT / 'assets' / 'processed' / 'preview'
OUT_DIR = ROOT / 'public' / 'sprites'

HEIGHT = 768
PAD = 8

SPRITES = {
    'mario': {
        'src': 'assets/mario.jpg',           # CYAN figure (cyan hat/torso, purple overalls)
        'out': 'public/sprites/mario.png',
        'letter': 'M',
        'bg_chroma': 48, 'bg_lum': 70,       # wall + shadow predicate
        # grey side face of the cyan minifig head is low-chroma like the wall -> force foreground
        'protect': [[(755, 598), (790, 596), (836, 655), (836, 672), (838, 775), (755, 775)]],
        # purple overalls lose saturation on lit side faces -> never treat bluish-purple as wall
        'purple_rule': (18, -2, 150),
        # dark wall shadow under the hat's right brim corner is fg-coloured (dark) -> force background
        'force_bg': [[(838, 661), (856, 663), (856, 694), (842, 722), (834, 722), (834, 663)]],
        'seeds': [],                         # extra background seeds (source px)
        'remove': [],                        # forced-background polygons (source px)
        # canonical sprite faces RIGHT: mirror the cutout before drawing the unmirrored M
        'mirror': True,
        'min_comp': 5000,
        'letter_grid': ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#', '#...#'],
        'letter_cell': 16, 'letter_outline': 4,
        'letter_xy': (243, 390),             # letter centre in final 768-tall sprite px (mirrored chest)
    },
    'luigi': {
        'src': 'assets/luigi.jpg',           # ORANGE figure (blue visor, photographed blue glove)
        'out': 'public/sprites/luigi.png',
        'letter': 'L',
        'bg_chroma': 48, 'bg_lum': 70,
        'protect': [],                       # forced-foreground polygons (source px)
        'force_bg': [],                      # forced-background polygons (source px)
        # remove the photographed blue power glove (right of the body). Left edge sits a few px
        # inside the glove's translucent purple bleed on the torso/hip; arm ends flat at y=924
        # (sleeve cut) and body edge follows the torso/hip so no rim/emblem/wisps remain.
        'remove': [[
            (1196, 900), (1450, 900), (1450, 1600), (1200, 1600),
            (1175, 1535), (1150, 1490), (1132, 1478), (1120, 1460),
            (1120, 1345), (1106, 1340), (1106, 1290), (1112, 1275),
            (1116, 1100), (1126, 1082), (1133, 1070), (1139, 1058),
            (1139, 990), (1137, 985), (1137, 924), (1196, 924),
        ]],
        'seeds': [],
        'mirror': False,
        'min_comp': 5000,
        'letter_grid': ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
        'letter_cell': 16, 'letter_outline': 4,
        'letter_xy': (247, 336),             # letter centre in final 768-tall sprite px
    },
}


def flood_from(mask, seeds):
    """4-connected flood fill inside boolean `mask` starting from list of (x, y) seeds."""
    h, w = mask.shape
    seen = np.zeros((h, w), bool)
    flat_mask = mask.ravel()
    flat_seen = seen.ravel()
    dq = deque()
    for x, y in seeds:
        if 0 <= x < w and 0 <= y < h and flat_mask[y * w + x] and not flat_seen[y * w + x]:
            flat_seen[y * w + x] = True
            dq.append(y * w + x)
    while dq:
        i = dq.popleft()
        x = i % w
        for j in (i - w, i + w, i - 1 if x > 0 else -1, i + 1 if x < w - 1 else -1):
            if 0 <= j < h * w and flat_mask[j] and not flat_seen[j]:
                flat_seen[j] = True
                dq.append(j)
    return seen


def dilate(m, r=1):
    """Square dilation/erosion helpers using shifted OR/AND (no scipy)."""
    out = m.copy()
    for _ in range(r):
        p = np.pad(out, 1, constant_values=False)
        out = p[1:-1, 1:-1] | p[:-2, 1:-1] | p[2:, 1:-1] | p[1:-1, :-2] | p[1:-1, 2:]
    return out


def erode(m, r=1):
    return ~dilate(~m, r)


def majority(m, passes=2, radius=1):
    """Square-window majority filter: smooths ragged mask edges without eroding corners."""
    k = 2 * radius + 1
    need = (k * k) // 2 + 1
    for _ in range(passes):
        p = np.pad(m.astype(np.int32), radius, constant_values=0)
        s = sum(p[radius + dy:radius + dy + m.shape[0], radius + dx:radius + dx + m.shape[1]]
                for dy in range(-radius, radius + 1) for dx in range(-radius, radius + 1))
        m = s >= need
    return m


def components(mask):
    """Label 4-connected components; returns (labels, sizes dict)."""
    h, w = mask.shape
    labels = np.zeros((h, w), np.int32)
    sizes = {}
    cur = 0
    ys, xs = np.where(mask)
    flat_mask = mask.ravel()
    flat_labels = labels.ravel()
    for y0, x0 in zip(ys, xs):
        if flat_labels[y0 * w + x0]:
            continue
        cur += 1
        flat_labels[y0 * w + x0] = cur
        dq = deque([y0 * w + x0])
        n = 0
        while dq:
            i = dq.popleft()
            n += 1
            x = i % w
            for j in (i - w, i + w, i - 1 if x > 0 else -1, i + 1 if x < w - 1 else -1):
                if 0 <= j < h * w and flat_mask[j] and not flat_labels[j]:
                    flat_labels[j] = cur
                    dq.append(j)
        sizes[cur] = n
    return labels, sizes


def poly_mask(shape, polys):
    im = Image.new('L', (shape[1], shape[0]), 0)
    d = ImageDraw.Draw(im)
    for pts in polys:
        d.polygon(pts, fill=255)
    return np.asarray(im) > 0


def build_foreground(a, cfg):
    """a: HxWx3 uint8 source. Returns boolean foreground mask at source resolution."""
    f = a.astype(np.float32)
    lum = f.mean(2)
    chroma = f.max(2) - f.min(2)
    candidate = (chroma <= cfg['bg_chroma']) & (lum >= cfg['bg_lum'])
    if cfg.get('purple_rule'):
        bg_g, rg_min, lum_max = cfg['purple_rule']
        r, g, b = f[..., 0], f[..., 1], f[..., 2]
        purple = (b - g >= bg_g) & (r - g >= rg_min) & (lum < lum_max)
        candidate &= ~purple
    if cfg['protect']:
        candidate &= ~poly_mask(candidate.shape, cfg['protect'])
    h, w = candidate.shape
    border = [(x, 0) for x in range(w)] + [(x, h - 1) for x in range(w)] + \
             [(0, y) for y in range(h)] + [(w - 1, y) for y in range(h)]
    bg = flood_from(candidate, border + cfg['seeds'])
    fg = ~bg
    if cfg['force_bg']:
        fg &= ~poly_mask(fg.shape, cfg['force_bg'])
    if cfg.get('remove'):
        fg &= ~poly_mask(fg.shape, cfg['remove'])
    # keep only sizeable components (main figure; drops nail/dust specks on wall)
    labels, sizes = components(fg)
    keep = [lab for lab, n in sizes.items() if n >= cfg['min_comp']]
    keep.sort(key=lambda lab: -sizes[lab])
    fg_clean = np.isin(labels, keep)
    return fg_clean, sizes, labels, keep


def premultiplied_resize(rgb, alpha, size):
    """Resize RGB (uint8 HxWx3) + alpha (float 0..1 HxW) with LANCZOS, premultiplied."""
    pm = (rgb.astype(np.float32) * alpha[..., None]).clip(0, 255).astype(np.uint8)
    pm_i = Image.fromarray(pm, 'RGB').resize(size, Image.LANCZOS)
    a_i = Image.fromarray((alpha * 255).round().astype(np.uint8), 'L').resize(size, Image.LANCZOS)
    pm2 = np.asarray(pm_i).astype(np.float32)
    a2 = np.asarray(a_i).astype(np.float32) / 255.0
    rgb2 = np.where(a2[..., None] > 1e-4, pm2 / np.maximum(a2[..., None], 1e-4), 0).clip(0, 255)
    return rgb2.round().astype(np.uint8), a2


def draw_letter(img, grid, cell, center, outline=3):
    """Draw block letter onto RGBA PIL image. Returns bbox of drawn overlay."""
    d = ImageDraw.Draw(img)
    rows, cols = len(grid), len(grid[0])
    gw, gh = cols * cell, rows * cell
    x0 = int(round(center[0] - gw / 2))
    y0 = int(round(center[1] - gh / 2))
    fill = (255, 248, 225, 255)
    ink = (24, 20, 32, 255)
    # union of cells dilated by `outline` = outline, then fill cells on top
    def cells_bbox(x, y):
        return (x0 + x * cell, y0 + y * cell, x0 + (x + 1) * cell - 1, y0 + (y + 1) * cell - 1)
    blocks = [(c, r) for r, row in enumerate(grid) for c, ch in enumerate(row) if ch == '#']
    for c, r in blocks:
        bx0, by0, bx1, by1 = cells_bbox(c, r)
        d.rectangle((bx0 - outline, by0 - outline, bx1 + outline, by1 + outline), fill=ink)
    for c, r in blocks:
        d.rectangle(cells_bbox(c, r), fill=fill)
    # small inner bevel highlight on top/left of each block for a chunky toy-brick feel
    hi = (255, 255, 255, 255)
    for c, r in blocks:
        bx0, by0, bx1, by1 = cells_bbox(c, r)
        d.line((bx0 + 1, by0 + 1, bx1 - 1, by0 + 1), fill=hi, width=2)
        d.line((bx0 + 1, by0 + 1, bx0 + 1, by1 - 1), fill=hi, width=2)
    return (x0 - outline, y0 - outline, x0 + gw + outline, y0 + gh + outline)


def process(key, debug=True):
    cfg = SPRITES[key]
    src = Image.open(ROOT / cfg['src']).convert('RGB')
    a = np.asarray(src)
    fg, sizes, labels, keep = build_foreground(a, cfg)
    print(f'[{key}] source {cfg["src"]} {src.size}; components kept: '
          f'{[(lab, sizes[lab]) for lab in keep[:5]]}; dropped: {len(sizes) - len(keep)} small comps '
          f'(max dropped {max([n for l, n in sizes.items() if l not in keep], default=0)} px)')
    dropped = sorted(((n, lab) for lab, n in sizes.items() if lab not in keep), reverse=True)[:5]
    for n, lab in dropped:
        yy, xx = np.where(labels == lab)
        print(f'   dropped comp {lab}: {n}px bbox=({xx.min()},{yy.min()})-({xx.max()},{yy.max()})')

    # smooth ragged shadow fringe (opening) then 1px erosion to drop wall-coloured edge pixels
    op = cfg.get('open', 2)
    m = dilate(erode(fg, op), op) if op else fg
    m = majority(m, cfg.get('smooth', 2), 1)
    m = majority(m, 1, 2)
    m = erode(m, cfg.get('erode', 1))

    if debug:
        PREVIEW.mkdir(parents=True, exist_ok=True)
        rgb = a.copy()
        rgb[~fg] = (255, 0, 255)
        Image.fromarray(rgb).save(PREVIEW / f'{key}_mask_magenta.png')
        cut = a.copy()
        cut[~fg] = 0
        Image.fromarray(cut).save(PREVIEW / f'{key}_cut_black.png')

    ys, xs = np.where(m)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    rgb_c = a[y0:y1, x0:x1]
    alpha_c = m[y0:y1, x0:x1].astype(np.float32)

    pad = PAD
    content_h = HEIGHT - 2 * pad
    scale = content_h / alpha_c.shape[0]
    content_w = int(round(alpha_c.shape[1] * scale))
    W, H = content_w + 2 * pad, HEIGHT
    rgb_r, a_r = premultiplied_resize(rgb_c, alpha_c, (content_w, content_h))

    canvas = np.zeros((H, W, 4), np.uint8)
    canvas[pad:pad + content_h, pad:pad + content_w, :3] = rgb_r
    canvas[pad:pad + content_h, pad:pad + content_w, 3] = (a_r * 255).round().astype(np.uint8)
    if cfg.get('mirror'):
        canvas = canvas[:, ::-1].copy()
    img = Image.fromarray(canvas, 'RGBA')

    # letter on upper chest
    lbox = draw_letter(img, cfg['letter_grid'], cfg['letter_cell'], cfg['letter_xy'],
                       outline=cfg.get('letter_outline', 4))
    print(f'[{key}] content bbox src=({x0},{y0})-({x1},{y1}) scale={scale:.4f} out={W}x{H} '
          f'letter_cell={cfg["letter_cell"]} letter_bbox={lbox}')

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    img.save(ROOT / cfg['out'], optimize=True)
    if debug:
        img.save(PREVIEW / f'{key}_final_preview.png')
    return img


if __name__ == '__main__':
    keys = sys.argv[1:] or list(SPRITES)
    for k in keys:
        process(k)
