#!/usr/bin/env python3
"""Cut the four photographed toy cars out of their table photos -> game-ready RGBA sprites.

SOURCES (4000x3000 JPEG, light wood table, nose toward viewer-left/front):
  assets/cars/mario.jpg -> public/sprites/cars/mario.png  (blue/red open-wheel race car)
  assets/cars/luigi.jpg -> public/sprites/cars/luigi.png  (black sports car, yellow windows, big wing)
  assets/cars/peach.jpg -> public/sprites/cars/peach.png  (blue classic Beetle, wood side panels)
  assets/cars/daisy.jpg -> public/sprites/cars/daisy.png  (silver classic racer, checker roof, "106")

Pipeline per car (Pillow + numpy only, deterministic, no network):
  1. Resize photo to a 1600x1200 working canvas.
  2. Edge-connected flood fill of wood-like pixels from the image border (per-car predicate);
     only pixels connected to the border become background, so enclosed wood-coloured details
     (Peach's wood side panels, windows) stay foreground.
  3. Apply hand-traced polygons (defined in a 1000x750 reference frame, scaled x1.6):
     `remove` polygons cut table shadows left attached to the car; `protect` polygons restore
     car parts the colour predicate ate (chrome bumpers, splitter, front wheel, ...).
  4. Keep the largest connected component, fill enclosed pinholes, 3x3 close + open.
  5. Soft 1 px AA edge from an eroded core + Gaussian blur; edge colours are propagated from the
     core so no wood colour bleeds into the rim. Premultiplied LANCZOS resize.
  6. Mirror horizontally so every canonical sprite faces RIGHT (nose on viewer-right), trim to the
     alpha bbox, fit into the 520x340 content box (aspect preserved), add 8 px transparent padding.
  7. Save RGBA PNG, write previews (checker contact sheet, dark/light/grass/rock, in-game sizes,
     magenta QA) and assets/cars/processed/cars_meta.json consumed by verify_cars.py.

No drivers are drawn: the game overlays its own visible blocky drivers on the car sprites.
"""
import hashlib
import json
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
CARS_DIR = HERE.parent
ROOT = CARS_DIR.parents[1]
OUT_DIR = ROOT / 'public' / 'sprites' / 'cars'
PREVIEW_DIR = HERE / 'preview'
META_PATH = HERE / 'cars_meta.json'

SRC_DIM = (4000, 3000)
WORK_W, WORK_H = 1600, 1200
REF_W, REF_H = 1000, 750          # coordinate frame used for the hand-traced polygons below
SX, SY = WORK_W / REF_W, WORK_H / REF_H

PAD = 8
BOX_W, BOX_H = 520, 340           # content box (fit inside, aspect preserved)
ALPHA_CUT = 0.04                  # soft-alpha floor
HOLE_MAX = 8000                   # enclosed bg blobs smaller than this (work px) are filled

# Expected source md5s (verify_cars.py re-checks them against the files on disk).
EXPECTED_MD5 = {
    'mario': 'f701255a769334141b18610d282da7bd',
    'luigi': 'dc637f530199f6fe01f8c156175be78d',
    'peach': '54380a4e6a09cde78cf5e61d1ac6e7b9',
    'daisy': 'a8f27a6098744cee410430d15a00138e',
}

# Probe points (1000x750 reference frame, original un-flipped photo): must be opaque car pixels on
# the nose/front half. After processing + horizontal mirror they must land in the RIGHT part of
# the sprite, which is what verify_cars.py checks as the canonical facing-right test.
PROBES = {
    'mario': (270, 470),   # red nose
    'luigi': (360, 430),   # black hood
    'peach': (350, 400),   # blue hood
    'daisy': (370, 440),   # silver grille / bumper
}

CARS = {
    'mario': {
        'desc': 'Blue/red Hot Wheels-style open-wheel race car, yellow windshield, red accents, '
                'black/red wheels, "HOT" side decals, rear wing.',
        # Wood + table shadow: warm mid/bright tones, plus bright neutral highlights.
        'bg': lambda R, G, B, L, sat, warm: (
            ((L > 90) & (sat < 48) & (warm > 6) & (R >= G - 6))
            | ((L > 175) & (sat < 28) & (warm > -8))
            | ((L > 120) & (sat < 30) & (warm > 0) & (R >= G - 2))
        ),
        'remove': [[
            # lower silhouette: red nose -> blue front fender tip -> front wheel -> side skirt ->
            # rear wheel/fender -> rear bumper tip (cuts the table shadow carried by the flood fill)
            (160, 435), (186, 446), (196, 460), (202, 470), (204, 478), (205, 485), (210, 495),
            (215, 501), (222, 510), (228, 516), (236, 525), (243, 533), (252, 541), (260, 548),
            (268, 555), (278, 562), (288, 569), (297, 573), (304, 575), (307, 584), (312, 592),
            (318, 599), (326, 604), (336, 606), (346, 604), (354, 600), (361, 593), (366, 585),
            (371, 577), (375, 574), (380, 582), (388, 584), (398, 582), (408, 579), (416, 573),
            (424, 566), (432, 559), (440, 551), (447, 542), (453, 532), (457, 521), (460, 511),
            (465, 512), (470, 512), (478, 505), (490, 494), (500, 480), (515, 473), (530, 459),
            (545, 447), (560, 435), (575, 420), (590, 409), (605, 398), (620, 386), (635, 374),
            (650, 366), (665, 354), (680, 347), (695, 338), (710, 320), (718, 304), (724, 290),
            (731, 280), (737, 272), (739, 255), (740, 232), (742, 224), (750, 216), (757, 210),
            (763, 202), (766, 190), (770, 182), (800, 182), (800, 660), (160, 660),
        ]],
        'protect': [],
    },
    'luigi': {
        'desc': 'Black sports car, yellow windows, big black rear wing/spoiler, grey splitter and '
                'front chin bumper, side livery.',
        # Wood is warm (R-B > ~4). Grey bumper parts are neutral/cool, so the warm test rescues them.
        'bg': lambda R, G, B, L, sat, warm: (
            ((L > 100) & (sat < 62) & (warm > 5))
            | ((L > 150) & (sat < 50))
            | ((L > 95) & (sat < 62) & (warm > 2) & (L < 130))
        ),
        'remove': [[
            # front wing -> splitter blade -> chin bumper -> front wheel -> sill edge -> rear fender
            (205, 425), (245, 438), (247, 441), (238, 445), (230, 450), (224, 458), (221, 466),
            (223, 474), (229, 480), (238, 484), (248, 484), (254, 481), (258, 477), (262, 472),
            (265, 476), (272, 483), (281, 490), (291, 497), (302, 503), (313, 508), (322, 513),
            (326, 518), (327, 524), (326, 530), (329, 541), (336, 551), (348, 559), (363, 566),
            (380, 572), (397, 576), (410, 575), (422, 569), (432, 558), (438, 546), (442, 536),
            (446, 530), (452, 538), (462, 543), (474, 545), (487, 541), (499, 533), (510, 520),
            (517, 503), (521, 486), (524, 478), (530, 488), (545, 478), (560, 466), (572, 452),
            (580, 443), (585, 432), (590, 424), (596, 420), (610, 407), (640, 390), (670, 371),
            (700, 358), (730, 352), (840, 330), (840, 720), (205, 720),
        ]],
        'protect': [
            # grey front splitter blade
            [(250, 448), (262, 441), (280, 452), (305, 470), (330, 492), (332, 500), (326, 512),
             (320, 513), (305, 506), (288, 497), (272, 485), (260, 473), (253, 460)],
            # grey chin bumper
            [(322, 522), (336, 520), (360, 528), (390, 536), (420, 542), (438, 540), (444, 536),
             (442, 546), (434, 558), (424, 568), (410, 575), (396, 575), (380, 572), (363, 566),
             (348, 559), (336, 551), (329, 541), (325, 530)],
            # grey bumper end plate (far left wing)
            [(244, 442), (253, 446), (257, 460), (255, 474), (250, 482), (240, 484), (230, 481),
             (223, 474), (221, 466), (224, 458), (230, 450), (238, 445)],
        ],
    },
    'peach': {
        'desc': 'Blue classic VW Beetle with wood side panels, chrome bumpers, white-wall-ish steel '
                'wheels, patina/scratches.',
        'bg': lambda R, G, B, L, sat, warm: (
            ((L > 105) & (sat < 42) & (warm > -18) & (R >= G - 8))
            | ((L > 170) & (sat < 32) & (warm > -20))
        ),
        'remove': [[
            # front chrome bumper outer edge -> clamp end -> shadow under front -> front wheel bottom
            # -> rocker bottom edge -> rear wheel bottom -> shadow right of rear wheel
            (240, 380), (256, 388), (257, 398), (260, 408), (263, 418), (266, 428), (270, 438),
            (275, 448), (281, 458), (287, 468), (294, 478), (302, 487), (310, 494), (317, 498),
            (318, 500), (320, 504), (326, 511), (336, 517), (346, 523), (357, 528), (369, 532),
            (381, 536), (392, 539), (399, 537), (403, 532), (404, 524), (405, 518), (411, 514),
            (416, 520), (423, 532), (433, 543), (444, 550), (456, 553), (468, 551), (480, 545),
            (492, 537), (502, 528), (512, 518), (519, 505), (524, 490), (527, 474), (528, 458),
            (540, 450), (560, 439), (580, 429), (600, 418), (620, 407), (640, 395), (660, 382),
            (680, 369), (694, 358), (700, 350), (706, 356), (718, 372), (733, 381), (750, 381),
            (766, 368), (778, 353), (786, 337), (790, 321), (790, 304), (786, 292), (781, 285),
            (800, 278), (840, 278), (840, 660), (240, 660),
        ]],
        'protect': [
            # chrome front bumper blade + clamp (the flood fill treats its pale grey as table)
            [(256, 388), (258, 396), (260, 406), (262, 416), (265, 426), (269, 436), (274, 446),
             (280, 457), (286, 467), (293, 477), (301, 486), (309, 493), (316, 498), (319, 503),
             (324, 509), (332, 515), (341, 521), (351, 526), (362, 531), (374, 535), (385, 538),
             (394, 539), (400, 536), (404, 531), (405, 524), (404, 516), (396, 509), (380, 499),
             (360, 484), (330, 468), (300, 452), (280, 428), (266, 398), (262, 386)],
        ],
    },
    'daisy': {
        'desc': 'Silver/grey classic racer, checker roof + red stripes, red interior, "106" race '
                'number, silver rear wing, chrome bumpers.',
        'bg': lambda R, G, B, L, sat, warm: (
            ((L > 150) & (sat < 50) & ((B - R) < 16))
            | ((L > 120) & (sat < 30) & (R >= G) & (warm > 5))
        ),
        'remove': [[
            # headlight surround -> chrome bumper outer edge -> front fender bottom -> front wheel
            # tyre -> sill bottom -> rear fender/wheel bottom -> rear wheel right
            (280, 335), (300, 328), (297, 342), (296, 352), (299, 360), (302, 368), (304, 374),
            (309, 382), (314, 388), (317, 392), (318, 399), (320, 408), (323, 418), (328, 427),
            (335, 436), (344, 445), (355, 454), (368, 462), (382, 469), (397, 475), (411, 481),
            (424, 486), (435, 491), (441, 493), (450, 496), (462, 499), (474, 500), (486, 497),
            (494, 493), (488, 500), (484, 508), (486, 516), (493, 521), (503, 525), (516, 527),
            (530, 525), (542, 520), (552, 511), (559, 499), (562, 486), (561, 472), (557, 459),
            (560, 447), (570, 438), (580, 425), (590, 416), (600, 407), (610, 399), (620, 391),
            (630, 385), (640, 379), (648, 378), (658, 379), (668, 380), (678, 378), (686, 377),
            (694, 378), (702, 377), (710, 373), (716, 365), (720, 355), (721, 345), (730, 352),
            (770, 352), (770, 620), (280, 620),
        ]],
        'protect': [
            # chrome grille/bumper panel (flood fill eats its neutral silver)
            [(350, 372), (338, 372), (318, 373), (312, 375), (313, 384), (315, 392), (318, 399),
             (320, 408), (323, 418), (328, 427), (335, 436), (344, 445), (355, 454), (368, 462),
             (382, 469), (397, 475), (411, 481), (424, 486), (435, 491), (441, 490), (443, 478),
             (438, 440), (400, 400)],
            # front fender bottom + front wheel/tyre
            [(436, 486), (450, 490), (470, 492), (486, 490), (496, 484), (500, 470), (512, 452),
             (540, 448), (552, 460), (556, 478), (552, 500), (540, 514), (520, 520), (500, 518),
             (486, 510), (482, 498), (470, 494), (450, 491)],
        ],
    },
}


# ----------------------------------------------------------------------------- image helpers

def features(rgb):
    a = rgb.astype(np.int32)
    R, G, B = a[..., 0], a[..., 1], a[..., 2]
    L = (299 * R + 587 * G + 114 * B) // 1000
    mx = a.max(2)
    mn = a.min(2)
    return R, G, B, L, mx - mn, R - B


def border_seeds(mask, step=3):
    H, W = mask.shape
    pts = []
    for x in range(0, W, step):
        pts.append((0, x))
        pts.append((H - 1, x))
    for y in range(0, H, step):
        pts.append((y, 0))
        pts.append((y, W - 1))
    return pts


def flood(mask, seeds):
    """4-connected flood fill over True pixels of `mask` starting from `seeds` [(y, x), ...]."""
    H, W = mask.shape
    seen = np.zeros((H, W), bool)
    flat_m = mask.ravel()
    flat_s = seen.ravel()
    dq = deque()
    for y, x in seeds:
        i = y * W + x
        if flat_m[i] and not flat_s[i]:
            flat_s[i] = True
            dq.append(i)
    while dq:
        i = dq.popleft()
        y, x = divmod(i, W)
        if y > 0:
            j = i - W
            if flat_m[j] and not flat_s[j]:
                flat_s[j] = True
                dq.append(j)
        if y + 1 < H:
            j = i + W
            if flat_m[j] and not flat_s[j]:
                flat_s[j] = True
                dq.append(j)
        if x > 0:
            j = i - 1
            if flat_m[j] and not flat_s[j]:
                flat_s[j] = True
                dq.append(j)
        if x + 1 < W:
            j = i + 1
            if flat_m[j] and not flat_s[j]:
                flat_s[j] = True
                dq.append(j)
    return seen


def label_components(mask):
    """Label 4-connected components of True. Returns (labels, [(size, label), ...])."""
    H, W = mask.shape
    lab = np.zeros((H, W), np.int32)
    flat_m = mask.ravel()
    flat_l = lab.ravel()
    sizes = []
    cur = 0
    for start in np.flatnonzero(flat_m):
        if flat_l[start]:
            continue
        cur += 1
        flat_l[start] = cur
        dq = deque([int(start)])
        size = 0
        while dq:
            i = dq.popleft()
            size += 1
            y, x = divmod(i, W)
            if y > 0:
                j = i - W
                if flat_m[j] and not flat_l[j]:
                    flat_l[j] = cur
                    dq.append(j)
            if y + 1 < H:
                j = i + W
                if flat_m[j] and not flat_l[j]:
                    flat_l[j] = cur
                    dq.append(j)
            if x > 0:
                j = i - 1
                if flat_m[j] and not flat_l[j]:
                    flat_l[j] = cur
                    dq.append(j)
            if x + 1 < W:
                j = i + 1
                if flat_m[j] and not flat_l[j]:
                    flat_l[j] = cur
                    dq.append(j)
        sizes.append((size, cur))
    return lab, sizes


def poly_mask(shape, polys):
    """Rasterize polygons given in 1000x750 reference coordinates onto the working canvas."""
    H, W = shape
    im = Image.new('L', (W, H), 0)
    d = ImageDraw.Draw(im)
    for p in polys:
        d.polygon([(round(x * SX), round(y * SY)) for x, y in p], fill=255)
    return np.asarray(im) > 127


def shift(m, dy, dx, fill=False):
    out = np.full_like(m, fill)
    H, W = m.shape[:2]
    ys0, ys1 = max(0, -dy), min(H, H - dy)
    xs0, xs1 = max(0, -dx), min(W, W - dx)
    out[ys0 + dy:ys1 + dy, xs0 + dx:xs1 + dx] = m[ys0:ys1, xs0:xs1]
    return out


def dilate4(m):
    return m | shift(m, 1, 0) | shift(m, -1, 0) | shift(m, 0, 1) | shift(m, 0, -1)


def erode4(m):
    return m & shift(m, 1, 0) & shift(m, -1, 0) & shift(m, 0, 1) & shift(m, 0, -1)


def gaussian_blur(a, sigma):
    """Separable Gaussian blur of a 2D float array (edge-replicated)."""
    rad = max(1, int(np.ceil(sigma * 3)))
    x = np.arange(-rad, rad + 1, dtype=np.float32)
    k = np.exp(-(x * x) / (2 * sigma * sigma))
    k /= k.sum()
    out = a.astype(np.float32)
    for axis in (0, 1):
        pad = [(0, 0), (0, 0)]
        pad[axis] = (rad, rad)
        p = np.pad(out, pad, mode='edge')
        acc = np.zeros_like(out)
        for i, w in enumerate(k):
            if axis == 0:
                acc += w * p[i:i + out.shape[0], :]
            else:
                acc += w * p[:, i:i + out.shape[1]]
        out = acc
    return out


def segment(name, spec, rgb):
    """Return the cleaned working-resolution foreground mask for one car."""
    R, G, B, L, sat, warm = features(rgb)
    allowed = spec['bg'](R, G, B, L, sat, warm)
    seeds = border_seeds(allowed)
    bg = flood(allowed, seeds)
    fg = ~bg
    if spec['remove']:
        fg &= ~poly_mask(fg.shape, spec['remove'])
    if spec['protect']:
        fg |= poly_mask(fg.shape, spec['protect'])
    # keep only the largest connected foreground component (drops table clutter/islands)
    lab, sizes = label_components(fg)
    sizes.sort(reverse=True)
    fg = lab == sizes[0][1]
    # fill enclosed pinholes
    bg_lab, bg_sizes = label_components(~fg)
    H, W = fg.shape
    border_labels = set(np.unique(np.concatenate([bg_lab[0], bg_lab[-1], bg_lab[:, 0], bg_lab[:, -1]])).tolist())
    for size, cid in bg_sizes:
        if cid not in border_labels and size <= HOLE_MAX:
            fg |= bg_lab == cid
    # remove any tiny islands created by hole filling (cannot happen: holes are enclosed -> attached)
    # smooth the binary outline: 1px close then 1px open
    fg = erode4(dilate4(fg))
    fg = dilate4(erode4(fg))
    # keep largest component once more (cheap safety after morphology)
    lab, sizes = label_components(fg)
    sizes.sort(reverse=True)
    fg = lab == sizes[0][1]
    return fg


def build_rgba(rgb, fg):
    """Soft anti-aliased RGBA at working resolution with decontaminated edge colours."""
    core = erode4(fg)                      # 1 px inside the binary mask
    blur = gaussian_blur(core.astype(np.float32), 1.25)
    alpha = np.clip((blur - 0.22) / 0.56, 0.0, 1.0)
    alpha[alpha < ALPHA_CUT] = 0.0
    alpha[core] = 1.0
    # propagate core colours outward (up to 4 rings) so the AA rim carries car colour, not wood
    col = rgb.astype(np.float32)
    counts = np.where(core, 1.0, 0.0).astype(np.float32)
    mean = np.where(core[..., None], col, 0.0)
    for _ in range(4):
        for dy, dx in ((0, 1), (1, 0), (1, 1), (1, -1)):
            m = shift(counts > 0, dy, dx)
            need = (alpha > 0) & (counts == 0) & m
            if need.any():
                csum = shift(mean, dy, dx)
                nsum = shift(counts, dy, dx)
                mean[need] = csum[need] / nsum[need][:, None]
                counts[need] = 1.0
    rgb_out = np.where(core[..., None], col, mean)
    return np.clip(rgb_out, 0, 255), alpha


def resize_premult(rgb_f, alpha, tw, th):
    """Premultiplied LANCZOS resize of float RGB + alpha."""
    prem = rgb_f * alpha[..., None]
    chans = []
    for c in range(3):
        im = Image.fromarray(prem[..., c].astype(np.float32), mode='F').resize((tw, th), Image.LANCZOS)
        chans.append(np.asarray(im, dtype=np.float32))
    a_im = Image.fromarray(alpha.astype(np.float32), mode='F').resize((tw, th), Image.LANCZOS)
    a_out = np.clip(np.asarray(a_im, dtype=np.float32), 0.0, 1.0)
    rgb = np.stack(chans, axis=-1)
    rgb = np.where(a_out[..., None] > 1e-4, rgb / np.maximum(a_out[..., None], 1e-4), 0.0)
    return np.clip(rgb, 0, 255), a_out


def finalize(name, spec, rgb, fg):
    """Mirror, trim, fit to the content box, pad, and return (rgba_uint8, meta)."""
    fg_f = fg[:, ::-1].copy()
    rgb_f = rgb[:, ::-1].astype(np.float32).copy()
    col, alpha = build_rgba(rgb_f, fg_f)
    ys, xs = np.nonzero(alpha > 0)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    col = col[y0:y1, x0:x1]
    alpha = alpha[y0:y1, x0:x1]
    ch, cw = alpha.shape
    scale = min(BOX_W / cw, BOX_H / ch)
    tw, th = int(round(cw * scale)), int(round(ch * scale))
    rgb_s, a_s = resize_premult(col, alpha, tw, th)
    # clean any sub-threshold resampling dust on the outer border
    a_s[a_s < 0.02] = 0.0
    W, H = tw + 2 * PAD, th + 2 * PAD
    rgba = np.zeros((H, W, 4), np.uint8)
    rgba[PAD:PAD + th, PAD:PAD + tw, :3] = np.round(rgb_s).astype(np.uint8)
    rgba[PAD:PAD + th, PAD:PAD + tw, 3] = np.round(a_s * 255).astype(np.uint8)
    # zero RGB where fully transparent for a tidy PNG
    rgba[rgba[..., 3] == 0, :3] = 0
    # fill tiny enclosed pinholes (AA/closing leftovers such as a 1 px sliver seam) from neighbours
    solid = rgba[..., 3] >= 128
    bg_lab, bg_sizes = label_components(~solid)
    border = set(np.unique(np.concatenate([bg_lab[0], bg_lab[-1], bg_lab[:, 0], bg_lab[:, -1]])).tolist())
    rgb_work = rgba[..., :3].astype(np.float32)
    known = solid.copy()
    for size, cid in bg_sizes:
        if cid in border or size > 400:
            continue
        comp = bg_lab == cid
        rgba[comp, 3] = 255
        for _ in range(6):
            need = comp & ~known
            if not need.any():
                break
            wsum = np.zeros(comp.shape, np.float32)
            csum = np.zeros(rgb_work.shape, np.float32)
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                h = shift(known, dy, dx)
                csum += shift(rgb_work, dy, dx) * h[..., None]
                wsum += h
            ok = need & (wsum > 0)
            rgb_work[ok] = csum[ok] / wsum[ok][:, None]
            known |= ok
    rgba[..., :3] = np.round(rgb_work).astype(np.uint8)
    # drop detached resampling dust (1 px LANCZOS ringing specks outside the silhouette)
    lab3, sizes3 = label_components(rgba[..., 3] > 0)
    sizes3.sort(reverse=True)
    stray = lab3 != sizes3[0][1]
    rgba[stray, 3] = 0
    rgba[..., :3][rgba[..., 3] == 0] = 0
    meta = {
        'desc': spec['desc'],
        'src': f'assets/cars/{name}.jpg',
        'out': f'public/sprites/cars/{name}.png',
        'src_md5': EXPECTED_MD5[name],
        'src_dim': list(SRC_DIM),
        'work_dim': [WORK_W, WORK_H],
        'mirrored': True,
        # bbox of the cutout in the mirrored working canvas (before crop/scale)
        'work_bbox_mirrored': [int(x0), int(y0), int(x1), int(y1)],
        'content_dim': [tw, th],
        'canvas_dim': [W, H],
        'scale': scale,
        'probe_ref': list(PROBES[name]),
    }
    return rgba, meta


# ----------------------------------------------------------------------------- previews

def font(size=14):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
              '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'):
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def checker(w, h, cell=16, a=(205, 205, 205), b=(245, 245, 245)):
    yy, xx = np.mgrid[0:h, 0:w]
    c = (((xx // cell) + (yy // cell)) % 2).astype(bool)
    arr = np.where(c[..., None], np.array(a, np.uint8), np.array(b, np.uint8))
    return arr


def bg_texture(kind, w, h):
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    if kind == 'checker':
        return checker(w, h)
    if kind == 'dark':
        return np.broadcast_to(np.array([24, 28, 38], np.uint8), (h, w, 3)).copy()
    if kind == 'light':
        return np.broadcast_to(np.array([244, 241, 232], np.uint8), (h, w, 3)).copy()
    if kind == 'grass':
        # grass-like stripes with subtle noise
        rng = np.random.default_rng(7)
        base = np.zeros((h, w, 3), np.float32)
        stripe = ((yy.astype(int) // 22) % 2).astype(np.float32)
        base[..., 0] = 58 + 14 * stripe
        base[..., 1] = 132 + 20 * stripe
        base[..., 2] = 48 + 10 * stripe
        base += rng.normal(0, 6, (h, w, 1))
        return np.clip(base, 0, 255).astype(np.uint8)
    if kind == 'rock':
        # rocky grey-brown strata
        rng = np.random.default_rng(11)
        base = np.zeros((h, w, 3), np.float32)
        wave = np.sin(yy / 9.0 + np.sin(xx / 37.0) * 1.7) * 0.5 + 0.5
        base[..., 0] = 108 + 26 * wave
        base[..., 1] = 94 + 22 * wave
        base[..., 2] = 78 + 18 * wave
        base += rng.normal(0, 7, (h, w, 1))
        return np.clip(base, 0, 255).astype(np.uint8)
    if kind == 'magenta':
        return np.broadcast_to(np.array([255, 0, 255], np.uint8), (h, w, 3)).copy()
    raise ValueError(kind)


def paste_rgba(dst, sprite, x, y, width=None):
    im = Image.fromarray(sprite, 'RGBA')
    if width is not None and width != im.width:
        hgt = max(1, round(im.height * width / im.width))
        im = im.resize((width, hgt), Image.LANCZOS)
    arr = np.asarray(im, dtype=np.float32)
    a = arr[..., 3:4] / 255.0
    h, w = arr.shape[:2]
    roi = dst[y:y + h, x:x + w].astype(np.float32)
    dst[y:y + h, x:x + w] = np.clip(np.round(roi * (1 - a) + arr[..., :3] * a), 0, 255).astype(np.uint8)
    return im.width, im.height


def make_previews(sprites, order):
    f = font(15)
    f_small = font(12)
    # 1) 2x2 contact sheet per background at final sprite size
    cell_w = 480
    cell_h = 400
    for kind in ('checker', 'dark', 'light', 'grass', 'rock', 'magenta'):
        sheet = bg_texture(kind, cell_w * 2, cell_h * 2)
        for i, name in enumerate(order):
            cx = (i % 2) * cell_w
            cy = (i // 2) * cell_h
            sp = sprites[name]
            x = cx + (cell_w - sp.shape[1]) // 2
            y = cy + (cell_h - sp.shape[0]) // 2 + 8
            paste_rgba(sheet, sp, x, y)
            im = Image.fromarray(sheet)
            d = ImageDraw.Draw(im)
            label = f'{name}  {sp.shape[1]}x{sp.shape[0]} px  (drivers added in-game)'
            for txt, pos in ((label, (cx + 12, cy + 10)),):
                col = (20, 20, 20) if kind in ('checker', 'light', 'grass') else (240, 240, 240)
                d.text(pos, txt, fill=col, font=f)
        Image.fromarray(sheet).save(PREVIEW_DIR / f'contact_{kind}.png')
    # 2) in-game display sizes (~140-190 px wide) over grass / sky / road strips
    widths = [190, 160, 140, 140]
    row_h = 190
    W = 940
    H = row_h * 4
    sheet = np.zeros((H, W, 3), np.float32)
    # four horizontal bands: sky blue, grass green, road grey, night dark
    bands = [(126, 192, 238), (86, 160, 68), (98, 96, 92), (28, 32, 44)]
    for bi, c in enumerate(bands):
        sheet[bi * row_h:(bi + 1) * row_h] = c
    sheet = sheet.astype(np.uint8)
    for bi in range(4):
        for i, name in enumerate(order):
            sp = sprites[name]
            wdisp = widths[bi]
            x = 10 + i * 235
            yb = (bi + 1) * row_h - 14
            im = Image.fromarray(sp, 'RGBA')
            hdisp = max(1, round(im.height * wdisp / im.width))
            paste_rgba(sheet, sp, x, yb - hdisp, width=wdisp)
    im_sheet = Image.fromarray(sheet)
    d = ImageDraw.Draw(im_sheet)
    for bi, label in enumerate(['190 px wide', '160 px wide', '140 px wide', '140 px wide (night)']):
        d.text((12, bi * row_h + 6), label, fill=(255, 255, 255), font=f)
        d.text((12, bi * row_h + 24), 'sky / grass / road / night bands', fill=(255, 255, 255), font=f_small)
    im_sheet.save(PREVIEW_DIR / 'ingame_sizes.png')
    # 3) per-car magenta fringe check at final size (2x nearest zoom of the alpha edge)
    tiles = []
    for name in order:
        sp = sprites[name]
        bg = bg_texture('magenta', sp.shape[1], sp.shape[0])
        paste_rgba(bg, sp, 0, 0)
        tiles.append(bg)
    wsum = sum(t.shape[1] for t in tiles) + 12 * (len(tiles) + 1)
    hmax = max(t.shape[0] for t in tiles) + 24
    out = np.full((hmax, wsum, 3), 255, np.uint8)
    x = 12
    for name, t in zip(order, tiles):
        out[12:12 + t.shape[0], x:x + t.shape[1]] = t
        x += t.shape[1] + 12
    Image.fromarray(out).save(PREVIEW_DIR / 'fringe_check_magenta.png')


# ----------------------------------------------------------------------------- main

def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    PREVIEW_DIR.mkdir(parents=True, exist_ok=True)
    order = ['mario', 'luigi', 'peach', 'daisy']
    meta_all = {
        'generator': 'assets/cars/processed/prepare_cars.py',
        'work_dim': [WORK_W, WORK_H],
        'ref_dim': [REF_W, REF_H],
        'pad': PAD,
        'box': [BOX_W, BOX_H],
        'cars': {},
    }
    sprites = {}
    for name in order:
        src_path = CARS_DIR / f'{name}.jpg'
        md5 = hashlib.md5(src_path.read_bytes()).hexdigest()
        if md5 != EXPECTED_MD5[name]:
            raise SystemExit(f'{name}.jpg md5 mismatch: {md5} != {EXPECTED_MD5[name]}')
        with Image.open(src_path) as im:
            if im.size != SRC_DIM:
                raise SystemExit(f'{name}.jpg unexpected size {im.size}')
            work = np.asarray(im.convert('RGB').resize((WORK_W, WORK_H), Image.LANCZOS))
        spec = CARS[name]
        fg = segment(name, spec, work)
        rgba, meta = finalize(name, spec, work, fg)
        Image.fromarray(rgba, 'RGBA').save(OUT_DIR / f'{name}.png', optimize=True)
        meta_all['cars'][name] = meta
        sprites[name] = rgba
        a = rgba[..., 3]
        print(f"{name:5s}: canvas {rgba.shape[1]}x{rgba.shape[0]}  content {meta['content_dim'][0]}x{meta['content_dim'][1]}  "
              f"scale {meta['scale']:.4f}  opaque {(a >= 128).mean() * 100:.1f}%  md5 {hashlib.md5((OUT_DIR / f'{name}.png').read_bytes()).hexdigest()}")
    META_PATH.write_text(json.dumps(meta_all, indent=2) + '\n')
    make_previews(sprites, order)
    print('meta:', META_PATH.relative_to(ROOT))
    print('previews:', PREVIEW_DIR.relative_to(ROOT))


if __name__ == '__main__':
    main()
