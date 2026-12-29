#!/usr/bin/env python3
"""Verify the car sprites in public/sprites/cars/ (exits non-zero on any failed assertion).

Needs Pillow + numpy only. Checks per sprite:
  * source JPEG md5 + dimensions unchanged and matching cars_meta.json
  * PNG is 8-bit RGBA, 8 px fully transparent padding frame, exact expected canvas/content dims
  * content fits the 520x340 box, height exactly 340 px, aspect ratio preserved
  * non-empty foreground (opaque coverage thresholds), sane anti-aliased rim share
  * exactly one connected silhouette (no stray islands) at alpha >= 128 and at alpha > 0
  * no enclosed near-transparent holes left inside the car (pinholes were filled by prepare)
  * canonical facing-right check: each car's nose/front probe (recorded in the source photo) is
    opaque and lands in the right-hand part of the mirrored sprite; orientation is also checked
    visually in assets/cars/processed/preview/
  * wood-coloured rim guard: few boundary pixels look like bare table wood
Also checks that the preview sheets exist.
"""
import hashlib
import json
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image

HERE = Path(__file__).resolve().parent
CARS_DIR = HERE.parent
ROOT = CARS_DIR.parents[1]
OUT_DIR = ROOT / 'public' / 'sprites' / 'cars'
PREVIEW_DIR = HERE / 'preview'
META_PATH = HERE / 'cars_meta.json'

SRC_DIM = (4000, 3000)
EXPECTED_MD5 = {
    'mario': 'f701255a769334141b18610d282da7bd',
    'luigi': 'dc637f530199f6fe01f8c156175be78d',
    'peach': '54380a4e6a09cde78cf5e61d1ac6e7b9',
    'daisy': 'a8f27a6098744cee410430d15a00138e',
}
# Final canvas dims + content dims (content = canvas minus 2*8 px padding).
EXPECTED = {
    'mario': {'canvas': (429, 356), 'content': (413, 340)},
    'luigi': {'canvas': (439, 356), 'content': (423, 340)},
    'peach': {'canvas': (446, 356), 'content': (430, 340)},
    'daisy': {'canvas': (405, 356), 'content': (389, 340)},
}
ORDER = ['mario', 'luigi', 'peach', 'daisy']
PAD = 8
BOX = (520, 340)
MIN_CANVAS_OPAQUE = 0.38        # opaque (alpha>=128) share of whole canvas
MIN_CONTENT_OPAQUE = 0.42       # opaque share of the content bbox
MAX_WOOD_RING_FRAC = 0.08       # wood-coloured share of the outer silhouette ring

_failures = []
_checks = 0


def check(cond, msg):
    global _checks
    _checks += 1
    if not cond:
        _failures.append(msg)
        print(f'  FAIL: {msg}')
    return bool(cond)


def components(mask):
    """4-connected components of True. Returns (labels, [(size, label), ...])."""
    H, W = mask.shape
    lab = np.zeros((H, W), np.int32)
    fm = mask.ravel()
    fl = lab.ravel()
    out = []
    cur = 0
    for start in np.flatnonzero(fm):
        if fl[start]:
            continue
        cur += 1
        fl[start] = cur
        dq = deque([int(start)])
        size = 0
        while dq:
            i = dq.popleft()
            size += 1
            y, x = divmod(i, W)
            if y > 0 and fm[i - W] and not fl[i - W]:
                fl[i - W] = cur
                dq.append(i - W)
            if y + 1 < H and fm[i + W] and not fl[i + W]:
                fl[i + W] = cur
                dq.append(i + W)
            if x > 0 and fm[i - 1] and not fl[i - 1]:
                fl[i - 1] = cur
                dq.append(i - 1)
            if x + 1 < W and fm[i + 1] and not fl[i + 1]:
                fl[i + 1] = cur
                dq.append(i + 1)
        out.append((size, cur))
    return lab, out


def main():
    print('== car sprites verification ==')
    meta = json.loads(META_PATH.read_text()) if META_PATH.exists() else {}
    check(bool(meta), f'missing/empty {META_PATH.relative_to(ROOT)}')
    check(meta.get('work_dim') == [1600, 1200], f"meta work_dim {meta.get('work_dim')} != [1600, 1200]")
    check(meta.get('pad') == PAD and meta.get('box') == list(BOX), 'meta pad/box mismatch')
    cars_meta = meta.get('cars', {})

    # 1) source photos untouched
    print('-- sources')
    for name in ORDER:
        src = CARS_DIR / f'{name}.jpg'
        ok = src.exists()
        check(ok, f'{name}: source {src} missing')
        if not ok:
            continue
        md5 = hashlib.md5(src.read_bytes()).hexdigest()
        with Image.open(src) as im:
            dim = im.size
        check(md5 == EXPECTED_MD5[name], f'{name}: source md5 changed ({md5})')
        check(dim == SRC_DIM, f'{name}: source dims {dim} != {SRC_DIM}')
        cm = cars_meta.get(name, {})
        check(cm.get('src_md5') == EXPECTED_MD5[name] and cm.get('src_dim') == list(SRC_DIM),
              f'{name}: meta source record mismatch')
        print(f'  {name}.jpg  {dim[0]}x{dim[1]}  md5 {md5}  unchanged')

    # 2) output sprites
    print('-- sprites')
    for name in ORDER:
        p = OUT_DIR / f'{name}.png'
        ok = p.exists()
        check(ok, f'{name}: output {p} missing')
        if not ok:
            continue
        exp = EXPECTED[name]
        cm = cars_meta.get(name, {})
        fsize = p.stat().st_size
        check(30_000 <= fsize <= 600_000, f'{name}: file size {fsize} out of range')
        with Image.open(p) as im:
            check(im.mode == 'RGBA', f'{name}: mode {im.mode} != RGBA')
            check(im.size == exp['canvas'], f'{name}: canvas {im.size} != {exp["canvas"]}')
            arr = np.asarray(im)
        check(arr.dtype == np.uint8 and arr.ndim == 3 and arr.shape[2] == 4, f'{name}: not 8-bit RGBA data')
        H, W = arr.shape[:2]
        a = arr[..., 3]
        rgb = arr[..., :3].astype(np.int32)

        # padding frame + corners fully transparent
        frame = np.ones((H, W), bool)
        frame[PAD:H - PAD, PAD:W - PAD] = False
        check(int(a[frame].max()) == 0, f'{name}: non-zero alpha in {PAD}px padding frame')
        corners = [a[0, 0], a[0, W - 1], a[H - 1, 0], a[H - 1, W - 1]]
        check(all(int(v) == 0 for v in corners), f'{name}: corner alpha {corners} not all 0')

        # content bbox is exactly the padded box (trimmed on every side)
        ys, xs = np.nonzero(a > 0)
        check(len(ys) > 0, f'{name}: empty alpha channel')
        bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
        check(bbox == (PAD, PAD, W - PAD, H - PAD), f'{name}: content bbox {bbox} != padded box')
        cw, ch = exp['content']
        check(W - 2 * PAD == cw and H - 2 * PAD == ch, f'{name}: content size {(W - 16, H - 16)} != {exp["content"]}')
        check(ch == BOX[1], f'{name}: content height {ch} != {BOX[1]}')
        check(cw <= BOX[0] and W <= BOX[0] + 2 * PAD and H <= BOX[1] + 2 * PAD, f'{name}: exceeds 520x340 box')
        check(cm.get('canvas_dim') == [W, H] and cm.get('content_dim') == [cw, ch], f'{name}: meta dims mismatch')

        # aspect ratio preserved vs the cutout in the working canvas
        wb = cm.get('work_bbox_mirrored', [0, 0, 1, 1])
        src_aspect = (wb[2] - wb[0]) / (wb[3] - wb[1])
        out_aspect = cw / ch
        check(abs(out_aspect - src_aspect) < 0.012, f'{name}: aspect {out_aspect:.4f} vs source {src_aspect:.4f}')
        scale = min(BOX[0] / (wb[2] - wb[0]), BOX[1] / (wb[3] - wb[1]))
        check(abs(cm.get('scale', 0) - scale) < 1e-6, f'{name}: meta scale {cm.get("scale")} != {scale:.6f}')

        # alpha statistics
        solid = a >= 128
        canvas_op = float(solid.mean())
        content_op = float(solid[PAD:H - PAD, PAD:W - PAD].mean())
        aa_frac = float(((a > 0) & (a < 255)).mean())
        check(canvas_op >= MIN_CANVAS_OPAQUE, f'{name}: opaque canvas share {canvas_op:.3f} < {MIN_CANVAS_OPAQUE}')
        check(content_op >= MIN_CONTENT_OPAQUE, f'{name}: opaque content share {content_op:.3f} < {MIN_CONTENT_OPAQUE}')
        check(0.004 <= aa_frac <= 0.04, f'{name}: anti-aliased share {aa_frac:.4f} out of [0.004, 0.04]')

        # single connected silhouette, no stray islands (solid or semi-transparent)
        lab, comps = components(solid)
        comps.sort(reverse=True)
        check(len(comps) == 1, f'{name}: {len(comps)} solid components (sizes {[s for s, _ in comps[:5]]}), expected 1')
        check(comps and comps[0][0] >= 50_000, f'{name}: main component too small {comps[:1]}')
        lab2, comps2 = components(a > 0)
        stray = [s for s, _ in comps2 if s < 50]
        check(len(comps2) == 1 and not stray, f'{name}: stray alpha>0 islands {stray[:5]} (n={len(comps2)})')

        # no enclosed near-transparent holes left inside the car
        bg_lab, bg_sizes = components(~solid)
        border = set(np.unique(np.concatenate([bg_lab[0], bg_lab[-1], bg_lab[:, 0], bg_lab[:, -1]])).tolist())
        holes = sorted([s for s, c in bg_sizes if c not in border], reverse=True)
        check(not holes or holes[0] <= 400, f'{name}: enclosed near-transparent holes {holes[:5]}')

        # facing-right probe: nose/front point from the source photo lands opaque on the right side
        check(cm.get('mirrored') is True, f'{name}: meta mirrored flag not True')
        pr = cm.get('probe_ref')
        check(isinstance(pr, list) and len(pr) == 2, f'{name}: bad probe_ref {pr}')
        if isinstance(pr, list) and len(pr) == 2:
            px, py = pr
            xm = 1600 - 1 - px * (1600 / 1000)
            yw = py * (1200 / 750)
            fx = PAD + (xm - wb[0]) * cw / (wb[2] - wb[0])
            fy = PAD + (yw - wb[1]) * ch / (wb[3] - wb[1])
            ix, iy = int(round(fx)), int(round(fy))
            inside = PAD + 2 <= ix < W - PAD - 2 and PAD + 2 <= iy < H - PAD - 2
            probe_alpha = int(a[iy - 1:iy + 2, ix - 1:ix + 2].max()) if inside else 0
            xfrac = (fx - PAD) / cw
            check(inside and probe_alpha >= 250, f'{name}: facing probe at ({ix},{iy}) not opaque ({probe_alpha})')
            check(xfrac >= 0.60, f'{name}: facing probe x-fraction {xfrac:.2f} < 0.60 (nose not on right)')

        # wood-coloured table rim guard on the outer silhouette ring
        ring = np.zeros((H, W), bool)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ring |= solid & ~np.roll(np.roll(solid, dy, 0), dx, 1)
        L = (299 * rgb[..., 0] + 587 * rgb[..., 1] + 114 * rgb[..., 2]) // 1000
        sat = rgb.max(2) - rgb.min(2)
        warm = rgb[..., 0] - rgb[..., 2]
        wood_like = ring & (L > 135) & (sat < 50) & (warm > 6) & (warm < 45) & (rgb[..., 0] >= rgb[..., 1] - 6)
        ring_n, wood_n = int(ring.sum()), int(wood_like.sum())
        check(wood_n / max(1, ring_n) <= MAX_WOOD_RING_FRAC,
              f'{name}: wood-like rim pixels {wood_n}/{ring_n} exceed {MAX_WOOD_RING_FRAC:.0%}')
        check(int(a[0:2].max()) == 0 and int(a[-2:].max()) == 0, f'{name}: outer 2px border not clear')

        print(f'  {name}.png  {W}x{H}  content {cw}x{ch}  {fsize / 1024:.0f} KB  '
              f'opaque {canvas_op * 100:.1f}% (content {content_op * 100:.1f}%)  AA {aa_frac * 100:.1f}%  '
              f'comps 1  holes 0  wood-rim {wood_n}/{ring_n} ({wood_n / max(1, ring_n) * 100:.2f}%)  '
              f'probe xfrac {(fx - PAD) / cw:.2f}')

    # 3) preview sheets exist
    print('-- previews')
    for fn in ('contact_checker.png', 'contact_dark.png', 'contact_light.png', 'contact_grass.png',
               'contact_rock.png', 'contact_magenta.png', 'fringe_check_magenta.png', 'ingame_sizes.png'):
        pp = PREVIEW_DIR / fn
        ok = pp.exists() and pp.stat().st_size > 20_000
        check(ok, f'preview {fn} missing or too small')
        if ok:
            with Image.open(pp) as im:
                print(f'  {fn}  {im.size[0]}x{im.size[1]}  {pp.stat().st_size / 1024:.0f} KB')

    print(f'-- {_checks} checks, {len(_failures)} failed')
    if _failures:
        print('CAR SPRITE VERIFICATION FAILED')
        sys.exit(1)
    print('ALL CAR SPRITE CHECKS PASSED')


if __name__ == '__main__':
    main()
