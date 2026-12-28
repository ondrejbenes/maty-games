# Player sprites

Game-ready transparent sprites cut out of the two supplied photographs of the LEGO-style figures.
Both canonical sprites face **right** (the game flips them horizontally with `flipX = facing < 0` when moving left).

| Sprite | Size | Source photo | Figure | Letter |
|---|---|---|---|---|
| `public/sprites/mario.png` | 460 x 768 px, RGBA | `assets/mario.jpg` (1332 x 2004) | cyan hat + cyan torso, purple overalls (Mario); cutout mirrored horizontally so it faces right | blocky cream **M** with dark outline on upper chest (unmirrored) |
| `public/sprites/luigi.png` | 416 x 768 px, RGBA | `assets/luigi.jpg` (1632 x 1768) | orange figure, blue visor, black C-hand; photographed blue power glove **removed** from the sprite (the game draws its own always-visible blue power glove) (Luigi) | blocky cream **L** with dark outline on upper chest |

Source filenames match the character identity: `assets/mario.jpg` -> `mario.png` (cyan figure, letter **M**),
`assets/luigi.jpg` -> `luigi.png` (orange figure, letter **L**). Source files were not modified.
The source photo of Luigi still contains the blue power glove; the sprite does not.

## Specs

- Format: 8-bit RGBA PNG, transparent background.
- Normalised height: **768 px** each, aspect ratio preserved (no stretching).
- Padding: 8 px fully transparent on all four sides; content bbox is 444 x 752 px (mario) and 400 x 752 px (luigi); content is trimmed (touches the padding edge on every side).
- Both sprites share the same 768 px canvas height, so scaling them to the same in-game height keeps them proportional.
- Letters: 5 x 7 block grid, 16 px cells, 4 px dark outline, cream fill `#FFF8E1` / ink `#141420`, placed on the upper chest (not touching the face).
  - `mario.png` letter bbox: (199, 330) - (287, 450) (mirrored chest position; the M itself is drawn unmirrored and is symmetric)
  - `luigi.png` letter bbox: (203, 276) - (291, 396)

## How they were produced

Script: `assets/processed/prepare_sprites.py` (Pillow + numpy only, deterministic, no network).

1. **Background removal**: edge-connected flood fill from the image border over "wall-like" pixels (low chroma, not too dark). Because the fill only enters pixels connected to the border, enclosed light details (eye whites, face prints, torso details) are preserved. The predicate is tuned per photo to include the wall cast shadows.
2. **Protection fixes**:
   - cyan figure (Mario): the grey side face of the head is low-chroma like the wall, so it is forced foreground via a polygon; bluish-purple overall pixels are excluded from the background predicate so the lit side of the leg survives; a small dark wall-shadow sliver under the hat brim is forced to background.
   - orange figure (Luigi): black C-shaped hand, visor, stripes and torso prints stay foreground; wall noise (nail, dust) is dropped with the connected-component filter. The photographed blue power glove (translucent blue/indigo body, rim, emblem and wisps on viewer-right) is removed via a forced-background polygon that follows a clean sleeve cut at the arm (flat at shoulder-sleeve height) and the torso/hip edge a few pixels inside the glove's translucent purple bleed. No glove pixel remains.
3. **Mask cleanup**: keep the single main connected component, morphological opening (2 px), 3x3 + 5x5 majority smoothing, 1 px erosion to remove wall-coloured edge pixels.
4. **Export**: crop to alpha bbox, premultiplied LANCZOS resize to 752 px content height, 8 px transparent padding, 768 px total height, RGBA PNG. For Mario the padded cutout is mirrored horizontally before scaling/lettering (equivalent to flipping before scaling).
5. **Letters**: drawn after scaling and mirroring, directly on the final pixel grid as crisp block rectangles (no anti-aliasing), unmirrored, with a thick dark outline and subtle top/left highlight.

The figures themselves are not redrawn, recoloured or generated: every opaque pixel comes from the source photograph (plus the letter overlay).

## Verification

Script: `assets/processed/verify_sprites.py` (exits non-zero on any failed assertion):

- RGBA mode, exact height 768 px, expected widths (mario 460 px, luigi 416 px).
- All four corners and the whole 8 px padding frame have alpha 0.
- Non-empty alpha bbox exactly `(8, 8, W-8, 760)`; content height exactly 752 px.
- Exactly 1 connected opaque component (no stray specks/islands).
- Letter grid verified cell by cell (fill pixels at all `#` cell centres, empty at all `.` centres) plus outline pixel and fill/ink pixel counts; M asserted on mario, L asserted on luigi.
- Mario orientation: grey side-face pixels (low-chroma head side) centroid is left of the sprite centre, proving the cutout is mirrored to face right (unmirrored it sits right of centre).
- Luigi glove removal: outside the visor zone (x 200-390, y <= 200) there are 0 blue-dominant and 0 indigo pixels with alpha >= 8; visor itself still has > 3000 blue pixels; the old glove region (`x >= 382` for y 410-700, `x >= 386` for y >= 700) has alpha 0.
- Source JPEGs verified untouched by md5 (`mario.jpg`, `luigi.jpg`; unused `PXL_20261227_083152302.jpg` if present).
- Alpha stats: mario 33.6% fully transparent / 2.4% anti-aliased edge pixels / 64.0% opaque; luigi 29.7% / 2.3% / 67.9%.

Visual check sheets (rendered by the verify script, inspected manually):

- `assets/processed/preview/verify_checker_768.png` - both sprites 1:1 over a checkerboard (mario left, luigi right).
- `assets/processed/preview/verify_game_sizes.png` - both sprites at 190 px, 100 px, and 100 px enlarged 2x nearest-neighbour (top portion), over sky blue, grass green, dark and white backgrounds; both letters read clearly at 100 px and below.
- `assets/processed/preview/final_magenta_both.png` - both final sprites over magenta (leftover-fringe check).
- `assets/processed/preview/mario_mask_magenta.png`, `luigi_mask_magenta.png` - source-resolution cutouts over magenta used to spot leftover wall/shadow/glove.
- `assets/processed/preview/mario_cut_black.png`, `luigi_cut_black.png`, `mario_final_preview.png`, `luigi_final_preview.png` - source cutouts on black and 1:1 final previews.

Regenerate everything with:

```sh
python3 assets/processed/prepare_sprites.py
python3 assets/processed/verify_sprites.py
```

## Known minor imperfections

- Edges are cut from a phone photo, so the silhouette is slightly soft at 1:1 on the 768 px sprite (invisible at 90-110 px game size).
- Mario (cyan figure, mirrored): the right hand clip in the sprite (viewer-right) has its inner opening opaque (dark brown), because in the photo that opening shows deep-shadowed wall that is the same colour as the hand's inner surface; the left hand clip's opening is transparent. The left hand's inner edge has a ~3 px bump.
- Luigi (orange figure): hip edge directly below the black hand is slightly ragged for a few pixels (shadow gradient over muted orange). The bottom edge of its feet retains a faint 1 px contact-shadow tint.
- Luigi arm/glove cut: the photographed power glove hid the viewer-right hand and part of the arm, so the sprite's arm ends at a flat shoulder-sleeve cut and the torso/hip edge is trimmed ~2-3 px inside the glove's translucent purple bleed (slightly straighter than the raw photo silhouette). The game's drawn blue power glove sits over this side.
- `assets/PXL_20261227_083152302.jpg` (both figures lying down) was not used and is not present in this workspace.
