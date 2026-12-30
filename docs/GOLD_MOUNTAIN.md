- evil turtles chase heroes, everyone has a car
  - inspiration for car sprites saved under assets/cars
  - driver needs to be visible in the car as well
- turtle in contact with a car for > X sec (balance this) -> HP lost. after doing damage, turtle wait Y sec and the reattacks. losing all HP -> out of the race
- goal: get out of a maze that is under a mountain
- camera: from the side, ie mountain top on top of screen, lowest level of undergraound at bottom of the screen
- multiple exit nodes: the typical mario cylinders, the lead out of the underground to the surface
- points collected for picking up shitake (stationary)
- difficulty: time limit to get out
- overall winner: best of three rounds

# Gold Mountain — implementation notes (v2)

Minigame 3 of Block Bros. Minigames (`id: 'gold-mountain'`, registered third in `src/engine/registry.ts`,
after Block Bros. Brawl and Little Houses). Two players share one keyboard and drive toy cars in four
directions through an **8×6 mine-tunnel maze** under a mountain, shown as a side-view cross-section on a
single 1280×720 screen (sky + summit road in the top 116 px, 48 grid cells below). The v2 redesign
replaced the 4-level jump/hatch maze and photo car cutouts after user feedback: bigger maze, no jumping,
all 3 exits on the top underground row, and small procedural side/rear/front car views with visible
drivers. Six heroes are selectable (Mario, Luigi, Peach, Daisy, **Bowser** and **Waluigi**), each with
their own 3-view procedural car and baked driver. Code lives in `src/games/gold-mountain/` and owns
everything inside the 16:9 mount; no engine code beyond the registry entry and its tests was touched
(E4 metadata: `usesRoundLength: false`, `usesSeason: false`, `trustWinner: true`, `difficultyHints`,
`sideKeys`, per-hero `controls` for all six heroes).

## Files

| File | Role |
| --- | --- |
| `index.ts` | `goldMountainGame: MinigameDefinition` (metadata above, Node-import-safe `create`), lazy Phaser + scene import, boot-failure fallback card + cache-busted chunk retry, Phaser 3.90 visibility-listener leak cleanup, dev-only `window.__goldMountainDebug` |
| `rules.ts` | Pure constants + helpers: time limits/hints, the fixed 8×6 maze (`MAZE_H`/`MAZE_V`), lane geometry, `openMask`/`bfsDistances`/`shortestDirPath`/`shortestCellPath`/`firstStepTowards`/`nearestCell`, exits/pickups/starts/turtles, `validateMaze`, lane-locked `createWalker`/`pressWalkerDir`/`reverseWalker`/`stepWalker` (turn buffer, corner snap, wall stop, reversal), buffered fresh-press input `createTapBuffer`/`bufferTap`/`clearTapBuffer`/`stepBufferedWalker` (tap priority over held keys, post-tap held lock, TTL expiry), `viewForDir`/`facingForDir`/`walkerView`/`walkerFacing`, contact windup + turtle wait + pickup score helpers, `resolveRound`/`resolveRaceEnd`, best-of-three match (`applyRoundOutcome`, `isMatchDecided`, `decideMatchWinner`, `matchFinishReason`), HUD/input helpers (`SIDE_KEY_CODES`, `GAMEPLAY_KEY_CODES`, `keyToSideDir`, `pickDirFromHeld`, `INTRO_HINTS`, `winPips`, `roundChipText`) |
| `rules.test.ts` | **91 pure tests**: time limits/hints, 8×6 maze structure/loops/dead ends, 3 top-row exits + BFS distances/paths, 22 pickups, turtle starts, `validateMaze()`, view/facing mapping, lane-locked walker (speed, wall stop, reversal, corner snap, turn buffer, diagonal fuzz), buffered fresh-press taps (QA repro with forward held, expiry, replacement, opposite reverse lock, late snap, clear, roll-to-wall), turtle BFS chase helpers, contact X/wait Y/pickups, round resolution + `resolveRaceEnd` timeout-vs-bothOut, best-of-three/tiebreaks/trustWinner, HUD/input/intro copy/`winPips`, **six-hero roster & 3-view car metadata** (6 heroes = `PLAYER_IDS`, 18 unique `gm-car-<hero>-<view>` keys, side 80×38 / rear+front 48×46 dims inside lanes, `goldMountainGame.controls` Drive for all 6, `heroMap`/`initialHud`/swapped Bowser+Waluigi sides) |
| `art.ts` | Procedural canvas textures: 1280×720 two-layer maze background `gm-bg` (sky, snow peak + Gold Mountain sign board, summit road, solid rock with strata/ore/lanterns/timber supports, carved 8×6 corridor network, checkered start line + coloured start pads) and `gm-fg` (outer frame/road lip), green warp pipe, shiitake, FX (sparkle/star/smoke/flame/glow/ring/confetti/pips), **6 heroes × 3 views** (`side` 80×38, `rear`/`front` 48×46 = 18 textures incl. Bowser and Waluigi) and **3 turtle karts × 3 views**, each with a visible driver baked into the sprite; exports `CAR_HEROES`, `CAR_VIEWS`, `CAR_VIEW_KEYS`, `CAR_VIEW_DIMS` |
| `scene.ts` | `GoldMountainScene` (Phaser.Scene): round/match state machine, capture-phase 8-code input, lane-locked players via `stepWalker`, BFS turtle chasers via `firstStepTowards` + `stepWalker(choose)`, contact windups / WAIT / recoil / OUT, pickups, exits, surface pop + confetti, telegraphs, in-canvas UI/HUD push, debug methods |
| `sfx.ts` | Try/catch-guarded WebAudio synth SFX (pickup, engine start, turn blip, alarm, thud, wait over, warp, round win, out, neutral, match fanfare, tick, time up) |

Hero cars (6 heroes × 3 views = 18 textures) and turtle karts are **procedural pixel art** generated
at runtime in `art.ts`; no `/sprites/cars/*.png` requests are made during play (the legacy four photo
cutouts stay in `public/sprites/cars/` as visual reference/inspiration only — see its README). No new
dependencies, no external network, no audio files.

## Lobby metadata & controls

```ts
id: 'gold-mountain', title: 'Gold Mountain',
usesRoundLength: false,
usesSeason: false,
trustWinner: true,
difficultyHints: { easy: '100s to escape', normal: '80s to escape', hard: '60s to escape' }, // derived from TIME_LIMITS_MS
sideKeys: {
  left:  { move: 'W A S D',    jump: '', attack: '' },
  right: { move: '← ↑ ↓ →',   jump: '', attack: '' },
},
controls: { mario: { move: 'Drive', jump: '', attack: '' }, luigi: {...}, peach: {...}, daisy: {...}, bowser: {...}, waluigi: {...} },
```

- Selecting Gold Mountain hides ROUND LENGTH and SEASON (no gap; DIFFICULTY, both hero rows, hint and
  Start remain), shows difficulty hints `100s to escape` / `80s to escape` / `60s to escape`, one
  controls row per side (`W A S D Drive` / `← ↑ ↓ → Drive`; no jump/attack rows) and the hint line
  `P1 left keys: W A S D · P2 right keys: ← ↑ ↓ → · P2 gets the other hero.` Switching to Brawl or
  Little Houses restores their fieldsets/hints/cards; switching back preserves the Gold Mountain
  settings. Auto-swap roster picks keep hero names/cards/hint in sync. Results kicker:
  `ROUND COMPLETE · <DIFFICULTY>` (no duration, no season).
- **Mapped keys (physical `event.code`, capture-phase `window` listeners):** exactly 8 codes — P1
  `KeyW`/`KeyA`/`KeyS`/`KeyD`, P2 `ArrowUp`/`ArrowLeft`/`ArrowDown`/`ArrowRight`. No jump, attack, or
  numpad key; `P`/`Escape` are engine-only (never read or prevented here). While active, `keydown`
  ignores `ctrlKey`/`metaKey`/`altKey` chords and `preventDefault()`s the eight mapped codes. Held keys
  are ordered newest-first (`pickDirFromHeld`), cleared on scene pause, window blur, and shutdown. Any
  of the 30 ordered rosters (6 heroes) works: characters, HP, points and nameplates follow the hero;
  keys, start cells and P1/P2 tags follow the side. Swapped Bowser/Waluigi, auto-swap picks, Play
  Again and round resets all keep cars, chip/nameplate colours and HUD panels in sync.

## Difficulty, scoring & best-of-three rules

| Difficulty | Round escape time limit | HUD at intro / start |
| --- | --- | --- |
| EASY | `100000` ms | `01:40` |
| NORMAL | `80000` ms | `01:20` |
| HARD | `60000` ms | `01:00` |

- Difficulty changes **only** the round time limit. Constants: `ROUNDS_TO_WIN = 2`, `MAX_ROUNDS = 3`,
  `MAX_HP = 5`, `PICKUP_POINTS = 10`, `TURTLE_CONTACT_X_MS = 1200`, `TURTLE_WAIT_Y_MS = 3000`,
  `PLAYER_IFRAMES_MS = 900`, `TURTLE_DAMAGE = 1`, `TURTLE_SPEED = 156` px/s, `CAR_SPEED = 190` px/s,
  `INTRO_MS = 1500`, `ROUND_END_MS = 1800`, `MATCH_END_MS = 1400`.
- **Round flow:** `intro` (1.5 s banner `GOLD MOUNTAIN` + `ROUND n / 3 · ESCAPE GOLD MOUNTAIN!`, cars
  and turtles frozen, HUD shows the full limit) → `race` (full timer counts down; inputs live) → when a
  round ends, `roundEnd` (1.8 s overlay) → either next round (`intro`, max 3 rounds) or `matchEnd`
  (1.4 s match banner) → `ctx.finish()` exactly once.
- **Round ends immediately when:**
  1. a living car's centre comes within `EXIT_RADIUS = 34` px of any of the three exit pipe centres
     (all row 0) → that player ESCAPES and wins the round. Sides are checked left/P1 first, so a
     same-frame double touch goes to P1 (`firstEscape`); an escape beats a same-frame timeout/both-out.
     Non-exit top cells never exit.
  2. the race timer reaches 0 → the player with more shiitake points **this round** wins; level points
     → drawn round (no round win, points still banked). `kind: 'time'`, heading `TIME'S UP! …`, reason
     `Time's up! …`, clock set to `0`.
  3. both cars are out (0 HP) before any escape/timeout → same points rule. This is **kind `bothOut`**,
     never a timeout: heading `BOTH CARS WRECKED! <NAME> WINS THE ROUND!` / `BOTH CARS WRECKED! DRAW
     ROUND!`, reason `Both cars wrecked! <NAME> scored more shiitake (hi–lo).` / `Both cars wrecked!
     Shiitake points level at lo–lo — draw round.`, and the remaining race clock is **preserved** (not
     zeroed; still visible in `snapshot().timeLeftMs`). The engine HUD clock shows `00:00` during every
     `roundEnd` beat. If both cars are out on the same frame the clock reaches 0, the timeout wins.
     One car being out never ends the round by itself; the other keeps racing/collecting/running the
     clock, and turtles ignore the out car. Per-frame order in `race`: clock tick → input + lane
     movement → pickups → turtles/contact → exits (P1 first) → timeout → both-out.
- **Points:** each of the 22 stationary shiitake is `+10` to the collector's round points and
  cumulative total (no points for escaping/turtles). Collection is centre distance ≤ `PICKUP_RADIUS =
  26` px (P1 priority when both overlap the same shiitake). Points bank into the match total when the
  round resolves; totals persist across rounds, round points reset each round.
- **Overall winner** (`decideMatchWinner`): more **round wins**; if tied, more **total shiitake
  points**; otherwise `'draw'`. The winner can therefore have fewer total points (e.g. two escapes
  with 0 pickups beat 60+ shiitake points) — `trustWinner: true` makes the engine keep that explicit
  winner while the results cards still show both players' point totals.
- **Finish reasons** (`matchFinishReason`): wins differ → `Best of 3: Peach wins 2–1 (60–120 pts)` /
  `Best of 3: Mario wins 2–0 (0–60 pts)`; wins tied, points differ → `Best of 3 tied 1–1 — Luigi wins
  on points 90–70`; level → `Draw — levels on rounds and points`. Match ends at 2 round wins (early,
  e.g. 2–0 after two rounds) or after round 3 (never a 4th round).
- **HUD (`ctx.updateHud`):** `timeLeftMs` = full limit during `intro`, race countdown during `race`,
  `0` during `roundEnd`/`matchEnd`; `score` = cumulative total shiitake across the match (6-key map,
  inactive heroes 0); `hp`/`maxHp` = current-round hearts (5 max, inactive 0; out car = 0). Pushed from
  `create()` (`initialHud`) and every frame.

## The 8×6 maze

Screen 1280×720, `GRID_X = 64`, `GRID_Y = 136`, `CELL_W = 144`, `CELL_H = 94` (48 cells);
sky + summit road occupy y 0–132 (`SURFACE_Y = 116`, `ROCK_TOP_Y = 132`). Lane centres:
`laneX(col) = 64 + col * 144 + 72` (136, 280, 424, 568, 712, 856, 1000, 1144);
`laneY(row) = 136 + row * 94 + 47` (183, 277, 371, 465, 559, 653). Horizontal tunnel corridors are
58 px tall (`LANE_HALF = 29`), vertical corridors 62 px wide (`V_LANE_HALF = 31`). The fixed layout is
a perfect-maze backtracker (seed 2831) plus 4 loop openings: **51 passages (4 loops), 8 dead ends,
fully connected**; `validateMaze()` returns `[]`.

```
MAZE_H (rows 0..5, 7 chars: open right from col c to c+1)
  0110111  1011011  1111111  1111101  1110100  0111011
MAZE_V (row r -> r+1, 8 chars: open down from (c,r) to (c,r+1))
  10101100  01000001  10001001  10101010  11010111
```

Cell map (row 0 = top; **bold** = exit/start, `t*` = turtle spawn, `p*` = shiitake pickup; `(4,3)` is the single 4-way junction, 8 dead ends are marked `dead`):

| Row | c0 | c1 | c2 | c3 | c4 | c5 | c6 | c7 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | **EXIT 1** dead | p1 dead | – | **EXIT 2** dead | p2 | – | p3 | **EXIT 3** dead |
| 1 | p4 | t1 SPIKE | p5 | t3 SNAP | – | p6 | – | p7 |
| 2 | – | p8 | – | p9 | p10 | – | p11 | t2 SHELLBY |
| 3 | p12 | – | p13 | – | 4-way | p14 dead | – | p15 |
| 4 | p16 | – | – | p17 | – | – | p18 | p19 dead |
| 5 | p20 dead | – | p21 | **P1 start** | **P2 start** dead | – | – | p22 |

(Exact pass/block data is `MAZE_H`/`MAZE_V` in `rules.ts`; the table above is a visual overview only.)

**Starts:** P1 `(3,5)` at `(568, 653)` facing right (`dir: 'right'`); P2 `(4,5)` at `(712, 653)`
facing left (`dir: 'left'`). Both are on the bottom row near centre; the checkered start line is drawn
between columns 3 and 4 at x = 640, with red (P1) and green (P2) start pads on the lane floor.

**Exits — EXACTLY 3 classic green warp pipes, all on the top underground row (row 0), each a dead-end
cell** (`EXITS`, 56×48 px pipe art at the lane centre, glow + `EXIT n` label at y = 143; trigger radius
34 px; touching one wins the round immediately):

| Label | id | Cell | Pipe x,y | Moves from P1 / P2 | Ideal drive from P1 (`190` px/s) |
| --- | --- | --- | --- | --- | --- |
| `EXIT 1` | `pipe-left` | `(0,0)` | 136, 183 | 10 / 11 | 10 moves = 1190 px ≈ **6.26 s** (`up, left, up, left, left, up, right, up, left, up`) |
| `EXIT 2` | `pipe-mid` | `(3,0)` | 568, 183 | 19 / 20 | 19 moves = 2386 px ≈ **12.56 s** |
| `EXIT 3` | `pipe-right` | `(7,0)` | 1144, 183 | 15 / 16 | 15 moves = 1910 px ≈ **10.05 s** |

`exitDistanceStats()` returns sorted `[10, 15, 19]` (`byId`: left 10, right 15, mid 19 — minimum over
both starts; P1 distances are 10/19/15, P2 are 11/20/16). `EXIT_MIN_DISTANCES` enforces nearest ≥ 10,
second ≥ 14, farthest ≥ 18 moves. There are no exits below row 0; the closest exit is a real journey
across the maze (no drive-from-spawn escape). A full real-key P1 run along the pipe-left path also
passes 5 shiitake cells (p17, p13, p12, p8, p4 = +50 points) and is used in prod QA.

**Pickups — 22 stationary shiitake** (`PICKUPS`, ids `p1`..`p22`, `+10` each, reset every round, `PICKUP_RADIUS = 26` px, gentle bob/sparkle, never move): cell coordinates
`[1,0] [4,0] [6,0] · [0,1] [2,1] [5,1] [7,1] · [1,2] [3,2] [4,2] [6,2] · [0,3] [2,3] [5,3] [7,3] ·
[0,4] [3,4] [6,4] [7,4] · [0,5] [2,5] [7,5]`. None sits on an exit, start, or turtle-start cell;
7 are in rows 0–1, 4 in dead ends, and all 6 rows contain pickups.

## Lane-locked grid driving (no jumping)

Pure `WalkerState` + `stepWalker(state, speed, dtMs, choose?)` shared by heroes and turtles:
- movement is always centre-to-centre along open passages at `CAR_SPEED = 190` px/s (a horizontal
  144 px cell takes ~758 ms; a vertical 94 px cell ~495 ms) — never diagonal/off-lane;
- `pressWalkerDir(state, dir)` sets the desired direction and refreshes a `TURN_BUFFER_MS = 160` ms
  buffer, so a direction pressed slightly before an intersection is taken at the next centre. Scene
  input uses `stepBufferedWalker` with a per-side `TapBuffer`: every **fresh key press** (ignoring
  `event.repeat` and keys already held) buffers a tap for 160 ms that has priority over still-held
  keys until it executes or expires. **Keyup never cancels a pending tap**, so holding forward and
  tapping a turn shortly before a junction turns at that junction even after the tapped key is
  released. A fresh press of another direction replaces the pending tap (last event in the same
  frame wins deterministically); keyup only removes the key from the held-order fallback. After a
  tap executes (start/turn/reverse or already moving in that direction) the still-held fallback is
  locked out for the rest of that segment (no immediate corner snap-back / re-reverse mid-lane) and
  re-arms on the frame that approaches the next cell centre (or when stopped), so the car continues
  in the tapped direction until the next centre/wall before held fallback takes over at the next
  intersection. Pause, window blur, round reset, debug teleport and shutdown clear pending taps and
  the held lock. `clearTapBuffer` / `createTapBuffer` / `bufferTap` / `stepBufferedWalker` are pure
  and unit-tested;
- at each cell centre the buffered/held direction is taken if that passage is open, else the current
  direction continues if open, else the car stops exactly at the centre (`dir = null`);
- pressing the opposite direction mid-lane reverses instantly (`reverseWalker`) without leaving the
  lane; a perpendicular press within `CORNER_SNAP_PX = 24` px after leaving a centre snaps back to
  that centre and turns (Pac-Man-style late-corner forgiveness);
- the car's `viewDir`/`view`/`facing` update immediately with movement: left/right → `side`
  (right = facing +1, left = −1), up → `rear`, down → `front`; idle keeps the last view (P1 defaults
  side facing right, P2 side facing left at round start). `viewForDir`, `facingForDir`, `walkerView`,
  `walkerFacing`, `walkerMoving` are pure and tested.
- There is **no jump, fall, gravity, hop or attack**, and no off-grid position: debug teleports snap to
  the nearest grid cell centre.

## Contact rule (turtle vs hero car)

| Constant | Value | Behaviour |
| --- | --- | --- |
| `TURTLE_CONTACT_X_MS` (X) | `1200` ms | Contact windup per turtle × hero. While a chasing (not waiting) turtle's centre is within `CONTACT_DIST = 30` px of a vulnerable hero's centre (not out/escaped, `iframesMs == 0`), the windup fills; if they separate before X it resets to 0 (no damage). Telegraph: `!` bubble + red filling bar on the turtle and above the hero, red tint flash + wiggle on both. |
| Damage | 1 heart | At X the hero loses 1 HP, gets `PLAYER_IFRAMES_MS = 900` ms i-frames (blink) and a decaying visual recoil offset (`PLAYER_RECOIL_PX = 20`, `RECOIL_DECAY_MS = 280`; the turtle gets `TURTLE_RECOIL_PX = 12`), and all that hero's turtle windups reset. At 0 HP the hero is OUT for the round (`OUT OF THE RACE!` chip, grey tilted wreck, smoke + flames, cannot move/collect/exit, turtles ignore it, HUD `0/5`). |
| `TURTLE_WAIT_Y_MS` (Y) | `3000` ms | After landing a hit that turtle freezes in WAIT (dizzy orbiting stars, wobbling kart, yellow `WAIT` bubble, yellow cooldown bar): it cannot chase, wind up or deal damage regardless of overlap. When Y reaches 0 it resumes chasing and needs a fresh full X for the next hit. Each of the 3 turtles has its own wait timer. |
| `PLAYER_IFRAMES_MS` | `900` ms | Per-hero hurt invulnerability after a hit: prevents a second turtle from starting a windup on the same hero in that window; windups do not accumulate against invulnerable or out heroes. |

Pure helpers: `advanceContactWindup(currentMs, overlapping, dtMs, thresholdMs?)` (clamps at X, triggers
on crossing frame), `contactProgress`, `advanceTurtleWait`, `waitProgress`, `isTurtleWaiting`,
`walkersInContact` (centre distance ≤ 30).

## Turtles ("everyone has a car")

Three evil turtle karts (`TURTLE_STARTS`) chase heroes along the maze passages:

| id | Name | Kart colour | Start cell | Spawn px | Distance from nearest start |
| --- | --- | --- | --- | --- | --- |
| `t1` | SPIKE | red `0xe23b3b` | `(1,1)` | (280, 277) | 8 moves (P1) / 9 (P2) |
| `t2` | SHELLBY | purple `0x8a52d9` | `(7,2)` | (1144, 371) | 9 moves (P1) / 10 (P2) |
| `t3` | SNAP | green `0x2e9e5e` | `(3,1)` | (568, 277) | 16 moves (P1) / 17 (P2) |

- **Chase:** each frame every non-waiting turtle runs `firstStepTowards` from its current cell to the
  cells of all living active heroes (BFS on the maze graph), targeting the nearest hero, and drives
  one `stepWalker(..., chooser)` step at `TURTLE_SPEED = 156` px/s (slower than heroes, so clean
  driving can outrun them). If it is already on the target hero's cell the chooser returns `null` and
  the turtle stops at that cell centre; when the hero moves to another cell the BFS retargets it next
  frame. Turtles are lane-locked on the same validated graph as the heroes — they never clip walls,
  jump, or get stuck; with no living heroes they idle. Turtles do not collect pickups, escape or take
  damage.
- **Views:** `side` (flips for left) · `rear` when driving up · `front` when driving down; each kart
  has a visible evil turtle driver (shell + angry eyes) and its own flag/kart colour. Views switch
  with the walker direction and keep the last view while stopped.

## Art, layout & customization

- **Hero cars — 6 heroes × 3 procedural views = 18 textures** (`art.ts`, no photo cutouts loaded in
  game; `CAR_HEROES` = `PLAYER_IDS`, `CAR_VIEWS = ['side','rear','front']`, `CAR_VIEW_DIMS`):
  - `side`: 80×38 px, canonical right-facing; flipped horizontally for left movement. **`rear`** and
    **`front`**: 48×46 px, symmetric. Wheels/bumper/body sit inside the lane corridor so nothing is
    clipped (side height 38 ≤ 58 px lane, tall width 48 ≤ 62 px lane). Anchors: side cockpit hole
    `(24..57, 7..27)` with 14×14 driver grid at `(26,0)` 2 px cells (Waluigi at `(26,1)`); rear/front
    driver split bust/head above the body (`drawRearDriver` at `cx=24`; front grid at `(10,0)`).
  - **Mario:** blue/red low racer with yellow cockpit + red nose/wing; driver cyan cap with M, face
    and red shirt visible in the cockpit. Rear shows the back of the cyan cap (white emblem) + red
    shoulders; front shows the M-capped face above the blue/red nose.
  - **Luigi:** black sports car with a big rear wing, yellow windows/pillars, copper hubs; driver
    orange cap with L and green shirt visible through the yellow cockpit. Rear shows the back of the
    orange cap + green shoulders under the large black wing; front shows the face above the black
    hood/yellow stripe.
  - **Peach:** blue VW Beetle with a wood side door panel (plank lines), chrome bumpers, round
    headlight; driver blonde hair + gold crown + pink dress visible in the cab. Rear shows the blonde
    hair/back-of-crown, pink shoulders, wood engine lid and round tail lights; front shows the
    crown/hair/face above the wood hood strip and round headlights.
  - **Daisy:** grey classic racer with checker roof (checker wings visible either side of the
    driver), red stripes, red interior/window, red hubs, chrome grille, race number `106` on a dark
    door plate; driver brown bob + gold/orange crown + orange dress. Rear shows brown bob/crown, orange
    shoulders, red seat, checker band, tail lights; front shows face/crown above the checker hood
    band, red stripe, chrome grille and `106`-plate door.
  - **Bowser — "Shell Crusher":** hulking green spiked-shell muscle/monster car. Side (80×38): green
    shell roof over the rear half with cream rim, dark-green hex plates and three big cream spikes
    (stepped pixel spikes), orange/red muscle body with red flame stripes, green wing stub with red
    membrane, chunky orange hood with red flame badge, two stacked curved cream horns pointing
    forward, angry red-brow yellow headlight slit, cream/gold windshield, gold/black 8 px wheels and
    gold bumper; driver Bowser grid (orange blocky head, cream horns, red mane/brows, cream muzzle
    with white teeth, eyes, green collar) sits in the shell cockpit. Rear (48×46): spread dark-green
    wings with cream claw tips and orange/red membrane, five big cream shell spikes radiating around
    a large green shell with cream rim + plates, chunky orange chassis with red stripe, Bowser seen
    from behind (orange head, red mane ridge, cream horns, green spiked collar with cream rim/studs),
    gold wheels/bumper. Front (48×46): green shell fender shoulders with cream rims + spikes, flanking
    cream horns, angry red-brow headlights (yellow lens/glint), toothy black grille with cream fangs,
    orange body with red flame hood accents, gold bumper, cream/gold windshield pillars, Bowser face
    above the hood.
  - **Waluigi — "Purple Racket":** long, low sleek purple/violet roadster with yellow/gold accents.
    Side (80×38): tennis-racket rear wing (gold hoop + criss-cross strings + purple/gold handle),
    pointed swept-up tail with gold tip, long low purple body (top y 25 vs 23 for the others) with
    gold stripe, pointed wedge nose with gold rake teeth, yellow **Γ** (inverted-L) decal on the door,
    tennis-ball yellow hood ornament, gold windshield frame, black/gold 6.5 px wheels; driver Waluigi
    grid (purple cap with yellow Γ, pale long face, pink nose, black mustache, pointy pale ears,
    purple shirt with yellow trim) sits 1 px lower in the long cabin. Rear (48×46): pointed swept tail
    fins with gold tips, low purple chassis with yellow stripe + small Γ tabs, tennis-ball yellow
    round tail lights, gold-rimmed racket-shaped rear vent with strings, Waluigi from behind (purple
    cap with yellow Γ, pointy pale ears, black sideburns, pale neck, purple shirt with yellow collar
    trim), black/gold wheels, gold bumper with dark inlays. Front (48×46): gold-framed racket wing
    tips on struts, low purple body, raised centre pointed-nose ridge, yellow Γ hood marks, round
    gold-rimmed racket grille with criss-cross strings, tennis-ball yellow round headlights, gold rake
    bumper with dark tine gaps, purple/gold pillars, Waluigi face above the hood.
  - **Colours in scene:** `HERO_TEXT_COLOR`/`HERO_NUM` cover all 6 heroes (Bowser orange
    `#ffb36b`/`0xe8812c`, Waluigi violet `#c9a8ff`/`0x9d6bff`, matching `PLAYERS` colours); confetti
    palette includes both. Nameplates/chips/HUD/floater tints use these tables and `PLAYERS[hero].name`.
  - Every driver is **baked into its car sprite** (not a separate overlay) and `driverVisible` stays
    true in snapshots; drivers bob gently and the car wiggles/flashes on contact, blinks with
    i-frames, turns grey with smoke/flames when OUT, and pops out at the exit's surface x on escape.
  - Nameplates `P1 <NAME>` / `P2 <NAME>` (hero-coloured on a dark plate) float above each car; the
    OUT chip (`OUT OF THE RACE!`) stacks above the nameplate.
- **Turtle karts — 3 karts × 3 views:** same dimensions (`side` 80×38, `rear`/`front` 48×46);
  red/purple/green karts with distinct shell/flag colours, rear spoiler + flag, visible evil turtle
  driver (green head, white eyes + black pupils, angry brows, yellow beak, shell, arms), 3 views.
- **Board:** `gm-bg` draws sky gradient, sun, clouds, far hills, snowy Gold Mountain silhouette with
  gold veins and the `GOLD MOUNTAIN` sign board (sign text drawn by the scene at `(880, 90)`), summit
  road strip y 116–132, rock from y 132 down with strata/ore flecks/lanterns/timber supports, the
  carved 8×6 tunnel network (warm dark air, cool rim, ceiling shadows, floor lines, faint lane guide
  dashes), the checkered start line and coloured start pads. `gm-fg` (depth 40) draws only the outer
  frame/road lip, so cars are never occluded by foreground rock. Pipes glow/pulse; gold twinkles are
  delta-animated.
- **In-canvas UI:** chips top-left/right (`P1 <NAME>` + two 11×11 blocky round-win pip tiles from
  `winPips()` — filled gold gem = round won, dark recessed slot = still to win, never an `∞` glyph; a
  `ROUND +n`/`OUT` line below with hero-coloured 2 px top accent), top-centre `ROUND n / 3 · GET
  READY! / ESCAPE GOLD MOUNTAIN! / ROUND OVER / MATCH OVER`, intro banner (gold `GOLD MOUNTAIN`,
  `ROUND n / 3 · ESCAPE GOLD MOUNTAIN!`, two bright plain-ASCII key lines from `INTRO_HINTS`:
  `P1   W A S D  DRIVE` in warm gold and `P2   ARROW KEYS  DRIVE` in light cyan, 13 px stroked,
  760×206 panel), round-end overlay (title from outcome: `ROUND n: <NAME> ESCAPED!`, `TIME'S UP! …`,
  `BOTH CARS WRECKED! …`, reason, tally, total shiitake, next-round/final footer), match-end banner
  (`<NAME> WINS THE MATCH!` / `IT'S A DRAW!` + finish reason). Escape celebration: the hero's side
  car pops out on the summit road at the exit's x (clamped 84..1196), bounces/wiggles with 42 confetti
  pieces. Floaters `+10` / `-1 ♥`, sparkle bursts, smoke/flame wreck FX, exit glows all delta-driven.
- **SFX** (`Sfx`, guarded WebAudio synth): pickup ding, engine start, turn blip on turn/reverse,
  contact alarm, damage thud, wait-over wobble, warp + round-win stinger, out womp, neutral blip,
  match fanfare, final-10 s ticks, time-up; `close()` on destroy. `audio: { noAudio: true }` (Phaser's
  sound manager is not used).

## Pause, teardown & lifecycle

- `index.ts` follows the Little Houses pattern: dynamic `import('phaser')` + `import('./scene')`
  inside `create()`, mount-local boot-failure card with cache-busted chunk retry, Phaser 3.90
  visibility listener capture + `window.onblur`/`onfocus` restore in teardown, `sfx.close()`,
  idempotent `pause/resume/destroy`, token-guarded `updateHud`/`finish` hooks.
- `pause()` pauses the Phaser scene (all timers, movement, turtles, telegraphs, banners, FX and the
  round clock freeze); `resume()` resumes; scene `PAUSE` clears held keys, pending fresh-press taps
  and walker turn buffers (`clearInput`).
  The engine auto-pauses on window blur / tab hidden; the game's own capture-phase `blur` listener
  also clears held keys and buffered turns so a held drive key does not linger as a buffered turn
  after resume (a car already mid-lane still rolls straight to the next cell centre/wall per the
  lane rules until fresh input). `P`/`Esc` pause only.
  `finish()` is called once after the final round-end + match-end beats; the engine then destroys
  the instance.
- Visibility/listener cleanup verified in dev: `document` `visibilitychange` listeners go 1 (lobby)
  → 2 (in play: engine + Phaser) → 1 (results/lobby), `window` `blur` 1 → 2 → 1, `keydown` 0 → 2 → 0;
  counts stay 2 in play across 3 repeat Play Again matches and return to baseline after Change
  Settings/Quit.

## Dev-only debug hook — `window.__goldMountainDebug`

Installed only when `import.meta.env.DEV`, deleted on `destroy()` only if still ours; absent from
production builds (`__goldMountainDebug` appears 0 times in `dist/`). All methods guard invalid state
and return `false` when rejected (non-integer/out-of-grid cells, inactive hero, wrong phase, out/escaped
hero, non-positive/non-integer damage, unknown ids, NaN).

| Method | Behaviour |
| --- | --- |
| `snapshot()` | Live state (below) or a booting/destroyed snapshot: `{ phase: 'booting' 'destroyed', paused, ended, round: 1, roundPhase: 'intro', phaseTimeLeftMs, timeLeftMs, timeLimitMs, difficulty, leftHero, rightHero, sides, roster, wins, totalPoints, roundPoints, hp, maxHp, matchWinner: null, lastRoundReason: '', roundHistory: [] }` |
| `placePlayer(hero, x, y)` | `intro`/`race`/`roundEnd`, living non-escaped active hero: snaps to the grid cell nearest `(x, y)` (lane centre), zeroes iframes/recoil/contact; `setPlayerCell(hero, col, row)` does the same with integer grid coords (0..7, 0..5) |
| `placeTurtle(id, x, y)` | `id` = `t1`..`t3`, turtle name or index; snaps the kart to the cell nearest `(x, y)`, clears path/target/contact/recoil (wait timer untouched); `setTurtleCell(id, col, row)` takes integer grid coords |
| `enterExit(hero, exitId?)` | `race` only, living active hero: puts the car on the exit pipe cell (`exitId` or label, e.g. `pipe-left` / `EXIT 1`; omitted → nearest pipe) and runs the same `escapeWith` path as a real touch → round ends |
| `collectPickup(id, hero?)` | `race` only: collects an uncollected shiitake (`p1`..`p22`) for `hero` (default P1) through the shared pickup path (+10, floater, burst, HUD) |
| `damagePlayer(hero, amount)` | `race` only, positive integer: shared damage path (HP → 0 sets OUT, smoke burst, chip, SFX; both out resolves as `bothOut` next frame) |
| `setTurtleWait(id, ms)` | Overwrites a turtle's WAIT timer clamped 0..3000 ms; 0 lets it reattack immediately (needs a fresh full X) |
| `setPhaseTimeLeft(ms)` | Overwrites the current phase countdown clamped to its length: during `race` it sets the round clock (0..timeLimitMs; `0` triggers timeout next frame), otherwise the intro/roundEnd/matchEnd beat |
| `forceRoundWinner(heroOrDraw)` | `race` only: ends the round for a living active hero through the escape outcome path, or as a drawn round (`'draw'`, banks current round points, no round win, kind `time`) |
| `resolveRoundNow()` | `race` only: forces the real timeout path right now — zeroes the race clock, resolves through `resolveRaceEnd` (kind `time`, `TIME'S UP!`). Natural both-out rounds with time left resolve on their own as kind `bothOut` without this call |

Live snapshot shape: `phase` (`intro|race|roundEnd|matchEnd`), `round` (1..3), `phaseTimeLeftMs`,
`timeLeftMs`, `timeLimitMs`, `difficulty`, `leftHero`, `rightHero`, `sides`, `roster`, `heroControls`
(active two: `{ move: 'Drive', jump: '', attack: '' }`), `wins` (hero→round wins, 4 keys),
`roundWins` (`{left,right}`), `points`/`totalPoints` (hero→cumulative live total), `totals`
(`{left,right}`), `roundPoints` (hero→current-round points), `hp`/`maxHp` (hero maps), `players`
(active two in side order: `id`, `side`, `tag`, `col`, `row`, `x`, `y`, `dir`, `viewDir`, `view`,
`moving`, `facing`, `alive`, `out`, `escaped`, `hp`, `score`, `iframesMs`, `contactMs` (max windup
against this hero), `touchingExit`, `driverVisible`), `turtles` (`id`, `name`, `color`, `col`, `row`,
`x`, `y`, `dir`, `viewDir`, `view`, `moving`, `facing`, `state` `'chase'|'wait'|'idle'`, `waitMs`,
`chasing`, `targetId`, `targetSide`, `contactWith`/`contact` side arrays, `contactMs {left,right}`,
`nextCol`, `nextRow`, `progress`), `pickups` (`id`, `col`, `row`, `x`, `y`, `value`, `collected`,
`collectedBy`), `exits` (`id`, `label`, `col`, `row`, `x`, `y` — all `row: 0`), `maze` (`cols` 8,
`rows` 6, `cellW`, `cellH`, `gridX`, `gridY`, `starts`), `matchWinner` (hero id, `'draw'` or `null`),
`lastRoundReason`, `roundHistory` (`round`, `kind`, `winner`, `escaped`, `leftPoints`,
`rightPoints`, `reason`), `paused`, `ended`, `matchOver`, `constants` (`contactXMs`, `waitYMs`,
`iframesMs`, `pickupPoints`, `roundsToWin`, `maxRounds`, `maxHp`, `carSpeed`, `turtleSpeed`,
`contactDist`, `exitRadius`, `pickupRadius`).

## Registry & tests

- `src/engine/registry.ts` registers `platformerGame`, `littleHousesGame`, `goldMountainGame` (in that
  order; Brawl stays default). `src/engine/registry.test.ts` expects three games and Gold Mountain
  metadata tests: metadata/no round length/no season/trusted winner, 4-way drive side keys + Drive
  controls with no jump/attack for all six heroes, one lobby row per side + hint, difficulty hints +
  `ROUND COMPLETE · HARD` kicker.
- **Gold Mountain suite: 91/91 tests** (`npx vitest run src/games/gold-mountain`) — up from 86 with 5
  new six-hero tests (6-hero/PLAYER_IDS roster, 18 unique side/rear/front texture keys, documented
  dims inside lanes, `goldMountainGame.controls` Drive for all 6 + tagline/description, swapped
  Bowser/Waluigi roster/HUD helpers). Earlier v2 run was 272 tests overall (engine 51 + platformer 88
  + little-houses 47 + GM 86); the full-suite total now changes under the parallel E5 six-hero engine
  and other-game agents, who own their suites. `gold-mountain` has zero `tsc --noEmit` errors; full
  `npm run build` was not re-run for GM-6 while other games/engine were mid-update (dev-server QA
  only, port 5228). `dist/` grep for
  `__goldMountainDebug|__minigameDebug|__platformerDebug|__littleHousesDebug|setEnemyFuse` = 0 matches
  from the previous v2 build.

## QA evidence (Playwright headless Chromium, `--enable-gpu --use-angle=gl`, dev :5215 / preview :4216)

- **Lobby (:5215):** 3 games; Gold Mountain hides ROUND LENGTH + SEASON (`display: none; hidden`),
  difficulty hints `100s to escape` / `80s to escape` / `60s to escape`; controls cards one row per
  side `W A S D Drive` / `← ↑ ↓ → Drive`, legends `W A S D` / `← ↑ ↓ →`, hint `P1 left keys: W A S D ·
  P2 right keys: ← ↑ ↓ → · P2 gets the other hero.`; auto-swap picks (Luigi→P1 swaps Mario to P2;
  Peach→P1 with Mario P2) keep cards/hint synced; lobby fits 1280×720 (`scrollHeight == clientHeight
  == 720`, lowest panel bottom ~560, no page scroll); Brawl (Round Length + Season visible, default
  hints, 3-row cards) and Little Houses (Round Length hidden, Season visible) restore correctly and
  Gold Mountain's settings/roster persist on return. Start HUD clocks: EASY `01:40` (100000 ms),
  NORMAL `01:20` (80000 ms), HARD `01:00` (60000 ms).
- **Driving/views (real keys):** P1 `D` 300 ms → x 624.9, dir right, view side, facing +1, y stays
  laneY(5)=653; holding `D` stops at the wall cell centre `(4,5)` x=712 with `dir: null`; `A` mid-lane
  reverses (612.3→590.2, dir left, facing −1) and stops at `(1,5)` x=280 (left wall) — never off-lane;
  `W` shows rear and stops at `(3,4)` y=559; `S` shows front and arrives `(3,5)` y=653; right→up turn
  at 4-way-ish junction: placeP1 `(3,3)`, hold `D` then `W` before the centre → arrives `(4,3)` and
  turns up (`rear`, y decreasing). P2 arrows: `←` from start drives left (view side facing −1),
  ArrowUp/ArrowDown drive rear/front; P2 `ArrowRight` from blocked start does not move. No jump keys
  exist; P1 stays on grid lanes. All 4 original heroes × side right / side left / rear / front captured in
  `b9-cars-contact.png` (playwright crops; `b9-view-*.png`), with drivers visible in every view.
- **Real-key exits/pickups:** P1 real `A` from start collected pickup `p21` (+10, HUD/roundPts update);
  top non-exit cell `(1,0)` idle stayed `race` with `touchingExit: false`; P2 real `ArrowUp` from
  `(0,1)` into pipe `pipe-left` → `Luigi escaped Gold Mountain!` (`kind: 'escape'`, roundWin,
  surface pop + confetti screenshot `b9-roundend-exit1.png`); round 2 P1 real `D` from `(2,0)` into
  `pipe-mid` → `Mario escaped Gold Mountain!`; round reset restored 5 HP, 22 pickups, turtles, scores
  persisted. **Full real-key P1 path from start to `EXIT 1`** (10 moves, `up,left,up,left,left,up,
  right,up,left,up`, 6.26 s) collected 5 shiitake = 50 pts per round and won 2–0 (`100–0 pts`).
- **Turtles/contact:** natural chase targets the nearest living hero via BFS and reaches a stationary
  hero; deterministic overlap 520 ms → `contactMs 516`, then driving up away resets to `0` with HP 5
  and turtle wait 0 (no damage). Continuous overlap → hit at ~1.2 s: HP 5→4, i-frames 900 → 533 at
  +0.75 s, turtle state `wait`, wait ~3000→2633→2117 decreasing; no damage during wait; after
  `setTurtleWait(0)` re-engage needs a fresh 600 ms→hit at 1.2 s (HP 4→3), repeat hit → HP 2; then
  `damagePlayer('mario', 3)` → OUT (`hp 0`, `out: true`, `alive: false`, phase stays race); holding
  `D`+`W` does not move the out car (delta 0, `dir: null`); `collectPickup`/`enterExit` return false
  for out hero; other turtles retarget Luigi. Screenshots `b9-contact-telegraph.png`,
  `b9-turtle-wait.png`, `b9-out.png`.
- **Both-out:** P1 OUT with 0 pts, Luigi collected +10 (and a staging pickup) then OUT →
  `phase: roundEnd`, `roundHistory[-1].kind: 'bothOut'`, winner `luigi`, reason `Both cars wrecked!
  Luigi scored more shiitake (20–0).`, overlay title `BOTH CARS WRECKED! LUIGI WINS THE ROUND!`,
  clock preserved `timeLeftMs 72951` (before 72984, not zeroed), HUD hearts 0/5 both, next round reset
  to 5 HP, pickups respawned, turtles reset, wins 0–1, totals 0–20. Screenshot `b9-bothout.png`.
- **Best-of-three / trustWinner:** (a) P2 collected 60 pts over two rounds, P1 escaped both with 0
  pts → match ends 2–0 after round 2 (`roundHistory` length 2), results `WINNER: MARIO`, cards Mario 0
  vs Luigi 60, `★ WINNER` Mario, reason `Best of 3: Mario wins 2–0 (0–60 pts)`, kicker `ROUND
  COMPLETE · NORMAL`, only 2 rounds; Play Again → round 1, wins 0–0, totals 0–0, 5 HP, 22 pickups,
  0 history. (b) P1, P2, P1 escape sequence → 2–1 after round 3, `Best of 3: Mario wins 2–1 (0–0 pts)`.
  (c) Real countdown timeout draw `10–10` → `TIME'S UP! DRAW ROUND!`, kind `time`, clock 0, wins 0–0,
  totals 10–10; round 2 timeout with P2 +20 → `TIME'S UP! LUIGI WINS THE ROUND!`, totals 10–30; round
  3 P1 +30 escape → wins 1–1, totals 40–30 → `WINNER: MARIO`, `Best of 3 tied 1–1 — Mario wins on
  points 40–30`; (d) three forced draws → `DRAW!`, `Draw — levels on rounds and points`; (e)
  `resolveRoundNow()` on HARD with P2 +10 → kind `time`, `Time's up! Daisy scored more shiitake
  (10–0).`, clock 0. Screenshots `b9-flowA-results.png`, `b9-timeout-draw.png`,
  `b9-timeout-win.png`, `b9-flowC-results.png`, `b9-flowD-results.png`.
- **Pause/lifecycle:** P pause during intro freezes `phaseTimeLeftMs` (1250.28→1250.28); during race
  freezes clock (79651→79651), cars and turtles; during roundEnd freezes phase clock
  (1616.68→1616.68); RESUME continues (clock moved 300 ms); synthetic window `blur` auto-pauses intro
  (1350.14→1350.14); P/ESC never read by the game. Quit in intro/race/roundEnd removes
  `__goldMountainDebug`, shows lobby, next Start works. Invalid debug calls (out-of-grid/float cells,
  unknown hero/exit/pickup/turtle, zero/fraction damage, NaN wait, wrong-phase force) all return
  `false`; `placePlayer('mario',300,400)` snaps to cell `(1,2)`. Listener counts: `visibilitychange`
  doc 1→2→1, window `blur` 1→2→1, `keydown` 0→2→0; stable across 3 Play Again replays; Change
  Settings after results returns to Gold Mountain lobby with hook undefined. Platformer
  (`__platformerDebug` phase `playing`) and Little Houses (`__littleHousesDebug` phase `pick`) smoke
  boot with `__goldMountainDebug` undefined. 0 console errors/warnings/404s.
- **Prod preview (:4216, own port):** 3-game lobby, GM fieldsets/hints/cards fit; all debug hooks
  `undefined` in lobby and play (`__goldMountainDebug`, `__minigameDebug`, `__platformerDebug`,
  `__littleHousesDebug`); real-key full P1 path to `EXIT 1` twice (6.26 s per round): HUD `50 PTS`
  after round 1 (5 pickups), round-2 intro then escape → results `WINNER: MARIO`,
  `Best of 3: Mario wins 2–0 (100–0 pts)`, kicker `ROUND COMPLETE · NORMAL`; 0 console
  errors/warnings/404s.
- Screenshots: `/tmp/opencode/b9-*.png` — `b9-lobby-gold.png`, `b9-board.png`, `b9-intro.png`,
  `b9-intro-peach-daisy.png`, `b9-cars-contact.png`, `b9-turtles-contact.png`,
  `b9-pickup-real.png`, `b9-contact-telegraph.png`, `b9-turtle-wait.png`, `b9-out.png`,
  `b9-bothout.png`, `b9-roundend-exit1.png`, `b9-timeout-draw.png`, `b9-timeout-win.png`,
  `b9-flowA-results.png`, `b9-flowA-round2.png`, `b9-flowB-r3-start.png`, `b9-flowC-results.png`,
  `b9-flowD-results.png`, `b9-paused.png`, `b9-path-round1-end.png`, `b9-path-round2-intro.png`,
  `b9-path-results.png`.

## QA-fix pass — buffered fresh-press tap priority (dev :5219)

Sole QA defect fixed: the documented 160 ms turn buffer used to be overwritten every frame by the
still-held forward key in `scene.ts#updateRace` (`pressWalkerDir(pickWalker, pickDirFromHeld(...))`),
so holding `D` and tapping `W` shortly before the `(4,3)` 4-way junction missed the turn and ran on
to `(5,3)`. `rules.ts` now provides `TapBuffer` + `stepBufferedWalker` (pure, 7 new tests → 86 GM
tests) and `scene.ts` tracks a per-side pending tap that takes priority over held keys until
executed/expired, survives keyup, is replaced by newer fresh presses, ignores key repeats/already-held
keys, and locks out stale held fallback mid-segment until the next centre/stop. Pause/blur/round
reset/Play Again/debug teleport clear taps (and lock). `clearTapBuffer` is called from `clearInput`
and `resetPlayerAtCell`; `onKeyDown` buffers only when the code was not already held; `onKeyUp` only
updates `heldOrder`.

- **Pure tests:** 7 new tests in `rules.test.ts`: exact QA repro while D held/tap W 9 px before
  `(4,3)` (also checks no snap-back and held fallback only at next centre `(4,2)`), too-early expiry
  (>160 ms), fresh replacement (down→up), mid-lane opposite reverse while forward held (no immediate
  re-reverse), late corner snap (~11 px past centre) with held forward + quick tap, `clearTapBuffer`
  cancel/lock clear, and tap-only roll-to-wall stop.
- **Real-key Chromium QA (:5219, 23/23 checks, 0 console errors/warnings/404s):**
  - QA repro ×3: hold `D` from `(3,3)`, tap `W` 25 ms at x=704.0 / 704.2 / 710.5 px (7.8–8.0 px before
    the 712 centre in runs 1–2, 1.5 px in run 3), release W while D held → all three turn up at `(4,3)` (`col 4, row 3, dir up,
    view rear, y 463.5/463.3/457.0 < 465`, x=712). P2 arrows: hold `ArrowRight` + tap `ArrowUp` at
    x≈701 → same up turn (`rear`).
  - Other junctions/taps: hold `W` up from `(4,3)`, tap `A` 4–11 px before `(4,2)` → turns left
    (`side`, facing −1); tap `D` → turns right (`side`, facing +1); P2 hold `ArrowUp` + tap
    `ArrowLeft` → turns left. Same-frame synthetic keydowns: `KeyW` then `KeyS` → turns down
    (`front`); `KeyS` then `KeyW` → turns up (`rear`), deterministic.
  - Regressions: hold-to-turn (hold `D` + hold `W` at `(4,3)` → up); release-forward-then-tap (roll
    right, tap W → up); late corner snap (D held, tap W ~10 px past `(4,3)` → snaps back and turns up,
    no snap-back); mid-lane reverse (hold D, tap A → `dir left`, facing −1, x 628→603, no immediate
    re-reverse); wall stop (hold D from start → stops `(4,5)` x=712 dir null); roll-to-wall (tap D
    from `(1,5)` with no keys held → rolls to `(4,5)` wall and stops on lane); random tap mash
    (35 samples) 0 off-lane/diagonal; synthetic `repeat:true` KeyW while D held is ignored (car
    continues to `(5,3)`), synthetic already-held KeyD after an up-turn does not re-snap.
  - Lifecycle: pending W tap + P pause → resume, no ghost turn, car rolls straight to `(5,3)` wall;
    pending W tap + synthetic `blur` → same; pending tap + `forceRoundWinner` → next round starts
    idle at `(3,5)` facing right (`dir null`, view side); Play Again after a 2–0 match starts fresh
    match idle at start.
  - Sanity: real-key pickup `p21` +10 (HUD score 40→50); contact overlap ~500 ms broken by
    driving away resets contact/HP 5; real-key `W` from `(0,1)` into `EXIT 1` ends round with
    `kind: 'escape'`, escaped `mario`. Screenshot `/tmp/opencode/b9fix-qa-turn.png`.
- `npm run typecheck` clean; `npm test` **272/272**; `npm run build` OK; dist grep for all five
  debug/system identifiers = 0.

## GM-6 — Bowser & Waluigi added (six heroes)

- **Roster/records:** every Gold Mountain `Record<PlayerId, ...>` and table now covers `bowser` and
  `waluigi`: `art.ts` (`CAR_HEROES`, `DRIVER_ART`, `drawRearDriver`, `SIDE_DRAW`/`REAR_DRAW`/
  `FRONT_DRAW` + 6 new draw functions), `scene.ts` (`HERO_TEXT_COLOR`, `HERO_NUM`, confetti), `index.ts`
  (`HERO_CONTROLS` six × `{ move: 'Drive', jump: '', attack: '' }`, boot snapshot hearts via
  `heroMap(0)` then active sides, tagline/description mention six heroes). `rules.ts` needed no code
  change: `heroMap`/`buildHud`/`initialHud` already iterate `PLAYER_IDS`, and `sideHero`/`heroSide` are
  roster-driven. Driving rules, maze, turtles, pickups, exits and best-of-three are untouched.
- **Cars:** Bowser **"Shell Crusher"** (green spiked shell with cream rim/hex plates, cream horns,
  orange/red muscle body, red flame accents, gold/black wheels, angry headlights) and Waluigi
  **"Purple Racket"** (low long purple roadster, gold tennis-racket rear wing, pointed tail + rake
  nose, yellow Γ decals, tennis-ball yellow details, racket grille, black/gold wheels). Both use the
  existing `side` 80×38 (flips for left), `rear` 48×46 (up), `front` 48×46 (down) sizes and anchors;
  drivers are baked into all 3 views (side grid at `(27,0)` Bowser / `(26,1)` Waluigi, rear bust at
  `cx=24`, front grid at `(10,0)`). No `/sprites/cars` requests; all runtime canvas.
- **Tests:** `gold-mountain/rules.test.ts` now 91 tests, all passing; 2 HUD tests updated from 4 to 6
  hero keys (`bowser: 0`, `waluigi: 0` inactive); 5 new tests in `six-hero roster & 3-view car
  metadata` cover 6-hero `PLAYER_IDS`/`CAR_HEROES`, 18 unique `gm-car-<hero>-<view>` keys, 3-view dims
  inside lanes, 6-hero Drive controls + metadata + tagline/description, and swapped Bowser/Waluigi
  sides in `sideHero`/`heroSide`/`heroMap`/`initialHud`.
- **Browser QA (Playwright headless Chromium `--enable-gpu --use-angle=gl`, own Vite dev port :5228,
  `--bypass-lock`; stopped after):** 0 console errors/warnings and 0 failed/404 requests (only Vite
  connect debug logs); 0 sprite/car image requests.
  - **Lobby:** Gold Mountain selected with Bowser (P1 left) + Waluigi (P2 right) → cards `BOWSER / P1 ·
    LEFT KEYS / W A S D / Drive` and `WALUIGI / P2 · RIGHT KEYS / ← ↑ ↓ → / Drive`, hint synced,
    tagline `Six heroes, six cars — …` and six-hero description visible, 6×2 hero radios. Swapped
    lobby Waluigi P1 / Bowser P2 also selects correctly (`gm6-lobby.png`, `gm6-lobby-swapped.png`).
  - **Views (real keys + crop inspection):** Bowser side right at start `(568,653) facing +1`; real
    `A` moving left `x≈520` `view side, facing -1` (flipped) then stops at left wall `(1,5)` collecting
    p21 (+10); real `W` rear at `(1,4) y≈624` → stops `(1,4) y=559 view rear`; real `S` front → stops
    `(1,5) view front`; real `D` side right moving `x≈321` → stops `(4,5)`. Waluigi: real
    `ArrowUp` rear from `(4,3)` → stops `(4,2) y=371 view rear`; real `ArrowDown` front → stops
    `(4,4) y=559 view front`; real `ArrowRight` side right moving `x≈323` → stops `(3,4)` (p17 +10);
    real `ArrowLeft` side left moving `x≈661` → stops `(1,5) view side facing -1`. All drivers
    `driverVisible: true`; clean crops show Bowser (orange head, red brows/mane, cream horns/muzzle,
    shell/spikes) and Waluigi (purple Γ cap, pale face, pink nose, black mustache, pointy ears,
    racket/Γ/tennis-ball details) in every view. Screenshots: `gm6-race-start.png`,
    `gm6-start-p1-bowser.png`, `gm6-start-p2-waluigi.png`, `gm6-clean-bowser-side.png`,
    `gm6-clean-bowser-rear.png`, `gm6-clean-bowser-front.png`, `gm6-clean-waluigi-side.png`,
    `gm6-clean-waluigi-rear.png`, `gm6-clean-waluigi-front.png`, `gm6-bowser-side-left.png`,
    `gm6-waluigi-side-right.png` (plus `-full` captures).
  - **Driving/pickup/exit, round reset & trustWinner:** Round 1 Bowser real-key `A` pickup p21 (+10) +
    real `W` into `EXIT 1` from `(0,1)` → `roundEnd` escape `Bowser escaped Gold Mountain!`
    (`gm6-round1-bowser-escape.png`); round totals 20–20 (pickups p21/p17/p4 along the way). Round 2
    Waluigi real `ArrowLeft` pickup p21 (+10) + 5 debug pickups (`p1..p5`) → 60 round points, then
    Bowser `enterExit('pipe-mid')` escape; results `WINNER: BOWSER`,
    `Best of 3: Bowser wins 2–0 (20–80 pts)` (trusted winner with fewer points), kicker
    `ROUND COMPLETE · NORMAL`, cards Bowser 20 / Waluigi 80 with 5/5 hearts (`gm6-results-trustwinner.png`).
    Play Again → round 1 intro/race, wins 0–0, totals 0–0, 5 HP each, 22 pickups uncollected, start
    positions `(3,5)` side right / `(4,5)` side left; Quit removes `__goldMountainDebug` and returns
    to lobby. Round 2 reset verified earlier via race start positions.
  - **Swapped sides:** Waluigi left / Bowser right start at `(568,653) side +1` / `(712,653) side -1`
    with chip/nameplate/HUD colours (violet/orange) and flipped Bowser car crop
    (`gm6-swapped-p2-bowser.png`); Bowser real `ArrowLeft` drives left + collects p21 (+10); Waluigi
    real `W` from `(0,1)` into `EXIT 1` → `Waluigi escaped Gold Mountain!`; round 2 resets swapped
    positions/wins (`gm6-swapped-start.png`, `gm6-swapped-waluigi-escape.png`).

## Deviations, shortcuts & known limitations

- **v2 grid maze replaces the v1 jump/hatch levels:** movement is strictly lane-centre to lane-centre
  with no jump, gravity, fall or attack; cars never leave a lane or move diagonally. Debug teleports
  snap to cell centres (cell-level, not free pixels). Turning requires pressing a fresh direction
  within the 160 ms buffer / 24 px corner-snap window; the buffer is not cancelled by keyup or by a
  still-held forward key, but a still-held direction takes over again at the next centre/wall after
  the tapped segment; releasing all keys lets the car roll straight to the next wall (lane-locked
  rule).
- **Turtle chase is cell-graph BFS, not floor-level physics:** turtles pursue the hero's current cell
  and stop at that cell's centre, so a hero who keeps moving between cells is chased cell-by-cell;
  contact is centre distance ≤ 30 px (car/turtle sprites may visually overlap a bit more). Turtles
  cannot jump, collect, exit, or be harmed; there are no per-turtle melee attacks.
- **Cars are smaller in v2 by design:** side 80×38 px, rear/front 48×46 px, inside 58/62 px corridors
  — fully visible with no slab clipping and no separate driver overlay. All six heroes' cars (incl.
  Bowser's spikes/horns and Waluigi's racket wing) stay inside the 80×38 / 48×46 canvases. Photo
  cutouts in `public/sprites/cars/` are retained only as inspiration/reference and are not loaded at
  runtime (`/sprites/cars/*.png` requests = 0). Drivers in side/front views are bilaterally
  symmetric blocky busts facing the viewer rather than full profile art; side views flip horizontally
  for left (so Daisy's `106` plate mirrors, and Waluigi's Γ/racket + Bowser's shell/horns mirror when
  driving left, like the v1 cutouts mirrored decals).
- **Side/rear/front views switch immediately with the walker's movement direction; idle holds the last
  view.** Surface celebration always uses the hero's side view on the summit road (flipped by exit
  side). No camera zoom/turns.
- **Exits are only the 3 top-row pipes** (`EXIT 1` left col 0, `EXIT 2` mid col 3, `EXIT 3` right col
  7), each a dead end; the left/right pipes sit at the end of long paths (10–20 moves), and the
  middle pipe is the longest (19/20 moves). No exit is near a start.
- **Round-end + match-end beats add ~3.2 s after the decisive round** before results (1.8 s round
  overlay + 1.4 s match banner, delta-driven/pausable); engine HUD clock reads `00:00` during any
  `roundEnd` beat even when the preserved both-out clock remains in `snapshot().timeLeftMs`.
- **Lobby compact mode** (`@media (min-width: 981px) and (max-height: 860px)`) from the previous QA
  pass still keeps all three lobbies fitting 1280×720.
- **Boot-failure card** was not re-triggered in browser QA (same guarded pattern as the other games);
  SFX are try/catch-guarded and were not audibly checked headless. `dist/` was rebuilt for preview QA
  (gitignored). Only `src/games/gold-mountain/**` (rules/rules.test from the partial v2 rewrite,
  art/scene/sfx/index updated), `src/engine/registry.test.ts`, `public/sprites/cars/README.md` and
  this doc were changed; README, AGENTS.md and ENGINE_CONTRACT.md were intentionally left untouched
  for the docs sync.
- **GM-6 additions:** Bowser/Waluigi are drawn with the same 14×14 blocky driver grids and side/rear/
  front canvases as the original four, so their cars are stylized pixel-art monster/roadster sprites
  (Bowser's shell plates/spikes and Waluigi's tennis-ball details are tiny at 1:1; QA crops were
  zoomed 4× with nearest-neighbour for inspection). GM-6 browser QA ran on dev :5228 only
  (`--bypass-lock`); prod preview/build was not re-run while parallel agents updated engine/other
  games, and full `npm run typecheck` / `npm test` still reflect their in-progress files. Bowser and
  Waluigi use the same gold/black wheel style (`wheel()` gained an optional `rim` parameter); the
  `HERO_NUM`/`HERO_TEXT_COLOR` values match the E5 engine `PLAYERS` colours (`#e8812c` / `#9d6bff`).
