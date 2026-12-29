# Gold Mountain car sprites

> **Reference only (v2):** these four photo cutouts are kept as visual inspiration/reference for the
> Gold Mountain cars. The game no longer loads `/sprites/cars/*.png`; gameplay uses procedural
> side/rear/front pixel-art sprites with the visible drivers baked in (`src/games/gold-mountain/art.ts`,
> three views per hero). The pipeline below still reproduces these reference PNGs.

Game-ready transparent sprites cut out of the four toy-car photos supplied for **Gold Mountain**.
Each sprite is a real photographed toy car (not clipart, not redrawn), horizontally mirrored so the
canonical sprite faces **right** (nose/windshield on the viewer-right, rear/wing on the viewer-left),
ready for side-view driving at ~140–190 px display width.

**Drivers are not part of these PNGs.** The cars are delivered clean (no figure in the seat/window);
the game overlays its own visible blocky drivers on top of the sprites.

| Sprite | Source photo | Car (source photo description) | Output canvas | Content (trimmed car) | Facing |
|---|---|---|---|---|---|
| `public/sprites/cars/mario.png` | `assets/cars/mario.jpg` (4000×3000, md5 `f701255a769334141b18610d282da7bd`) | Blue/red Hot Wheels-style open-wheel race car: yellow windshield, red nose/accents, "HOT" side decals, black wheels with red rims, rear wing | **429×356** RGBA (153,506 B) | 413×340 px + 8 px transparent padding | Right (nose/red tip right, wing left) |
| `public/sprites/cars/luigi.png` | `assets/cars/luigi.jpg` (4000×3000, md5 `dc637f530199f6fe01f8c156175be78d`) | Black sports car: yellow windows, big black rear spoiler/wing, grey front splitter + chin bumper, side livery, dark wheels with copper hubs | **439×356** RGBA (146,926 B) | 423×340 px + 8 px padding | Right (hood/splitter right, spoiler left) |
| `public/sprites/cars/peach.png` | `assets/cars/peach.jpg` (4000×3000, md5 `54380a4e6a09cde78cf5e61d1ac6e7b9`) | Blue classic VW Beetle: wood side panels, chrome bumpers, patina/scratches, white-wall-ish steel wheels | **446×356** RGBA (151,098 B) | 430×340 px + 8 px padding | Right (headlights/hood right, rear fender left) |
| `public/sprites/cars/daisy.png` | `assets/cars/daisy.jpg` (4000×3000, md5 `a8f27a6098744cee410430d15a00138e`) | Silver/grey classic racer: checker roof + red stripes, red interior, "106" race number + checker door panel, silver rear wing, chrome grille/bumpers | **405×356** RGBA (188,824 B) | 389×340 px + 8 px padding | Right (grille/bumper right, rear wing left) |

- Format: 8-bit RGBA PNG, transparent background, RGB = 0 under fully transparent pixels.
- All four share the same content height (**340 px**) and fit inside a **520×340** content box
  (aspect ratio preserved, widths 389–430 px), plus 8 px transparent padding on every side →
  canvases **405–446 × 356 px**. Displayed in the same 520×340 box in-game they read as one balanced set.
- Source photos were not modified (md5 and 4000×3000 dimensions are re-checked by the verifier).

## How they are generated

Scripts and previews live in `assets/cars/processed/` (ownership: `assets/cars/**`,
`public/sprites/cars/**`). Regenerate everything with:

```sh
python3 assets/cars/processed/prepare_cars.py
python3 assets/cars/processed/verify_cars.py
```

`prepare_cars.py` uses **Pillow + numpy only** (`cv2`/OpenCV is not installed in this environment,
so no GrabCut was used). Deterministic, no network, ~45 s for all four cars:

1. Each 4000×3000 photo is resized to a 1600×1200 working canvas.
2. **Background flood fill**: per-car colour predicate for wood table + table shadows, flood-filled
   4-connected from the image border only. Enclosed wood-coloured details (Peach's wood side panels,
   windows) are never entered. The table clutter/highlights at the top of the photos are dropped with
   the main-component filter.
3. **Hand-traced polygon refinements** (defined in a 1000×750 reference frame, scaled ×1.6):
   `remove` polygons cut the table-shadow strips the flood fill leaves attached under the cars
   (bumpers, sills, wheels, rear wings); `protect` polygons restore car parts the colour predicate
   eats because they are neutral/pale like the table: Luigi's grey splitter, chin bumper and bumper
   end plate; Peach's chrome front bumper blade + clamp; Daisy's silver grille/bumper panel and front
   fender/wheel. Luigi's predicate additionally requires warm (R−B) tones for mid-tone background so
   its neutral grey bumper parts survive. Coordinates were traced from zoomed crops of the raw photos
   and checked on magenta/green overlays.
4. Keep the largest foreground component, fill enclosed pinholes (≤ 8000 work px), 3×3 close + open.
5. **Clean anti-aliased edge**: 1 px eroded core → Gaussian-blurred alpha rim; colours in the rim are
   propagated outward from the core so no wood colour bleeds into the edge; premultiplied LANCZOS
   resize. Final-resolution pinholes are filled from neighbours and detached resampling specks removed.
6. Mirror horizontally (canonical right-facing), trim to the alpha bbox, scale to fit the 520×340 box,
   add 8 px transparent padding, save RGBA PNG (`optimize=True`). No drivers are drawn.
7. Write `assets/cars/processed/cars_meta.json` (source md5/dims, mirrored work-space bbox, scale,
   content/canvas dims, nose probe point) and previews in `assets/cars/processed/preview/`.

Re-running `prepare_cars.py` reproduces byte-identical PNGs and `cars_meta.json` (verified by md5).

## Verification

`verify_cars.py` (Pillow + numpy, exits non-zero on failure; **139 checks, 0 failed**):

- Source JPEGs exist, are 4000×3000, md5 unchanged and match `EXPECTED_MD5` + `cars_meta.json`.
- Each output is 8-bit RGBA, exact expected canvas/content dims, fits 520×340 content box (520×340
  + 16 px padding), content height exactly 340 px, aspect preserved vs the working cutout bbox (±0.012).
- 8 px padding frame and all four corners have alpha 0; `alpha > 0` bbox is exactly `(8, 8, W-8, H-8)`
  (trimmed content touches the padding on all four sides).
- Non-empty foreground: opaque share (alpha ≥ 128) of canvas ≥ 38 % and of content bbox ≥ 42 %
  (actual: mario 43.4 % / 47.2 %, luigi 41.0 % / 44.6 %, peach 54.6 % / 59.3 %, daisy 56.9 % / 62.0 %);
  anti-aliased rim share 1.6–1.8 %.
- Exactly **1** connected component at alpha ≥ 128 and at alpha > 0 (no stray islands/specks);
  opaque component sizes 64–87 k px.
- **0** enclosed near-transparent holes left inside the car (pinholes filled).
- **Facing right**: source photos have the nose toward viewer-left/front; every cutout is mirrored
  (`mirrored: true` in meta) and a nose/front probe point recorded in source coordinates must map to
  an opaque pixel in the right part of the sprite (probe x-fraction 0.75–0.84). Orientation was also
  verified visually in the preview sheets (each car's nose/windshield sits on viewer-right).
- Wood-halo guard: wood-coloured pixels on the outer silhouette ring ≤ 8 % (actual: mario 0.09 %,
  luigi 0.17 %, peach 4.81 % (pale chrome bumper), daisy 1.39 % (silver body)).
- Preview sheets exist: `contact_checker.png`, `contact_dark.png`, `contact_light.png`,
  `contact_grass.png`, `contact_rock.png`, `contact_magenta.png`, `fringe_check_magenta.png`,
  `ingame_sizes.png` (cars at 190 / 160 / 140 px width over sky / grass / road / night bands).

Preview files (`assets/cars/processed/preview/`): the six `contact_*.png` sheets are 2×2 contact
sheets at final sprite size over checker / dark / light / grass / rock / magenta; `ingame_sizes.png`
shows the in-game read at 190/160/140 px; `fringe_check_magenta.png` is a 1:1 magenta fringe check.

## Known minor imperfections / caveats

- **Mirrored decals**: because the photos are flipped horizontally so every car faces right, printed
  text on the real toys is mirror-imaged inside the sprite — Mario's "HOT" side decal, Daisy's "106"
  number/checker door panel, Luigi's livery lettering. They are left untouched to keep the exact
  photographed cars (no repainting/generated text). At 140–190 px they read as livery detail.
- **Photo-cutout edges**: silhouettes come from phone photos; at 1:1 the rim is slightly soft, which
  is invisible at the 140–190 px in-game size. A few wheel-bottom/bumper curves are hand-traced
  approximations (within ~1–2 final px of the real outline).
- **Hand-restored pale parts**: Luigi's grey splitter/chin, Peach's chrome front bumper and Daisy's
  silver grille/bumper are protected by traced polygons because they are nearly the table's colour;
  their outer curves are therefore slightly stylised where the photo shadow blurred into the wood.
  Daisy's front-wheel bottom and Peach's rear-wheel bottom are cut along the visible tyre edge.
- **Genuine gaps stay transparent**: open gaps in Luigi's rear wing/struts, between splitter and
  wheel, under bumpers, and between body and ground show the background (no fake filled shadow);
  there is no drop-shadow baked into the sprites.
- **Colour casts from the photo lighting**: Luigi's dark spoiler/wing shows warm wood-reflected
  highlights and Daisy's silver body shows glitter + warm reflections; these are the real toys.
- **No drivers**: windows/interiors are the photographed empty cars; the game draws drivers on top.
- `cv2` was not installed; segmentation is flood fill + hand-traced polygons + numpy morphology/AA
  rather than GrabCut (kept dependency-free and deterministic).
