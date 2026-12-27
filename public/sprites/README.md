# Player sprites

Game-ready transparent sprites cut out of the two supplied photographs of the LEGO-style figures.

| Sprite | Size | Source photo | Figure | Letter |
|---|---|---|---|---|
| `public/sprites/mario.png` | 460 x 768 px, RGBA | `assets/mario.jpg` (1332 x 2004) | cyan hat + cyan torso, purple overalls (Mario) | blocky cream **M** with dark outline on upper chest |
| `public/sprites/luigi.png` | 518 x 768 px, RGBA | `assets/luigi.jpg` (1632 x 1768) | orange figure, blue visor, holding the translucent blue power glove (kept in full, as photographed) (Luigi) | blocky cream **L** with dark outline on upper chest |

Source filenames match the character identity: `assets/mario.jpg` -> `mario.png` (cyan figure, letter **M**),
`assets/luigi.jpg` -> `luigi.png` (orange figure with the blue power glove, letter **L**).
Source files were not modified.

## Specs

- Format: 8-bit RGBA PNG, transparent background.
- Normalised height: **768 px** each, aspect ratio preserved (no stretching).
- Padding: 8 px fully transparent on all four sides; content bbox is 444 x 752 px (mario) and 502 x 752 px (luigi); content is trimmed (touches the padding edge on every side).
- Both sprites share the same 768 px canvas height, so scaling them to the same in-game height keeps them proportional.
- Letters: 5 x 7 block grid, 16 px cells, 4 px dark outline, cream fill `#FFF8E1` / ink `#141420`, placed on the upper chest (not touching the face).
  - `mario.png` letter bbox: (172, 330) - (260, 450)
  - `luigi.png` letter bbox: (203, 276) - (291, 396)

## How they were produced

Script: `assets/processed/prepare_sprites.py` (Pillow + numpy only, deterministic, no network).

1. **Background removal**: edge-connected flood fill from the image border over "wall-like" pixels (low chroma, not too dark). Because the fill only enters pixels connected to the border, enclosed light details (eye whites, face prints, torso details, the power-glove emblem) are preserved. The predicate is tuned per photo to include the wall cast shadows.
2. **Protection fixes**:
   - cyan figure (Mario): the grey side face of the head is low-chroma like the wall, so it is forced foreground via a polygon; bluish-purple overall pixels are excluded from the background predicate so the lit side of the right leg survives; a small dark wall-shadow sliver under the right hat brim is forced to background.
   - orange figure (Luigi): the black C-shaped hand, visor, stripe and translucent blue power glove all stay foreground; wall noise (nail, dust) is dropped with the connected-component filter.
3. **Mask cleanup**: keep the single main connected component, morphological opening (2 px), 3x3 + 5x5 majority smoothing, 1 px erosion to remove wall-coloured edge pixels.
4. **Export**: crop to alpha bbox, premultiplied LANCZOS resize to 752 px content height, 8 px transparent padding, 768 px total height, RGBA PNG.
5. **Letters**: drawn after scaling, directly on the final pixel grid as crisp block rectangles (no anti-aliasing), with a thick dark outline and subtle top/left highlight.

The figures themselves are not redrawn, recoloured or generated: every opaque pixel comes from the source photograph (plus the letter overlay).

## Verification

Script: `assets/processed/verify_sprites.py` (exits non-zero on any failed assertion):

- RGBA mode, exact height 768 px, expected widths (mario 460 px, luigi 518 px).
- All four corners and the whole 8 px padding frame have alpha 0.
- Non-empty alpha bbox exactly `(8, 8, W-8, 760)`; content height exactly 752 px.
- Exactly 1 connected opaque component (no stray specks/islands).
- Letter grid verified cell by cell (fill pixels at all `#` cell centres, empty at all `.` centres) plus outline pixel and fill/ink pixel counts; M asserted on mario, L asserted on luigi.
- Source JPEGs verified untouched by md5.
- Alpha stats: mario 33.6% fully transparent / 2.4% anti-aliased edge pixels / 64.0% opaque; luigi 34.0% / 2.3% / 63.7%.

Visual check sheets (rendered by the verify script, inspected manually):

- `assets/processed/preview/verify_checker_768.png` - both sprites 1:1 over a checkerboard (mario left, luigi right).
- `assets/processed/preview/verify_game_sizes.png` - both sprites at 190 px, 100 px, and 100 px enlarged 2x nearest-neighbour (top portion), over sky blue, grass green, dark and white backgrounds; both letters read clearly at 100 px and below.
- `assets/processed/preview/final_magenta_both.png` - both final sprites over magenta.
- `assets/processed/preview/mario_mask_magenta.png`, `luigi_mask_magenta.png` - source-resolution cutouts over magenta used to spot leftover wall/shadow.

Regenerate everything with:

```sh
python3 assets/processed/prepare_sprites.py
python3 assets/processed/verify_sprites.py
```

## Known minor imperfections

- Edges are cut from a phone photo, so the silhouette is slightly soft at 1:1 on the 768 px sprite (invisible at 90-110 px game size).
- Luigi (orange figure): hip edge directly below the black hand is slightly ragged for a few pixels (shadow gradient over muted orange). The bottom edge of its feet retains a faint 1 px contact-shadow tint.
- Mario (cyan figure): left hand clip has its inner opening opaque (dark brown), because in the photo that opening shows deep-shadowed wall that is the same colour as the hand's inner surface; the right hand clip's opening is transparent. The right hand's inner edge has a ~3 px bump.
- The power glove is translucent in the photo; it is kept as photographed (with its own coloured rim, no wall pixels behind it), not made semi-transparent in the sprite.
- `assets/PXL_20261227_083152302.jpg` (both figures lying down) was not used.
