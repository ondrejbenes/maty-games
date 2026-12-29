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

# Gold Mountain — implementation notes

Minigame 3 of Block Bros. Minigames (`id: 'gold-mountain'`, registered third in `src/engine/registry.ts`,
after Block Bros. Brawl (default) and Little Houses). Two players share one keyboard and race toy cars
out of a mine-tunnel maze under a mountain, shown as a side-view cross-section on a single 1280×720
screen (summit road + sky in the top 140 px band, four tunnel levels below). Code lives in
`src/games/gold-mountain/` and owns everything inside the 16:9 mount; no engine code beyond the
registry entry and its tests was touched (it uses the E4 metadata: `usesRoundLength: false`,
`usesSeason: false`, `trustWinner: true`, `difficultyHints`, `sideKeys`, per-hero `controls`).

## Files

| File | Role |
| --- | --- |
| `index.ts` | `goldMountainGame: MinigameDefinition` (metadata above, Node-import-safe `create`), lazy Phaser + scene import, boot-failure fallback card + cache-busted chunk retry, Phaser 3.90 visibility-listener leak cleanup, dev-only `window.__goldMountainDebug` |
| `rules.ts` | Pure constants + helpers: time limits/difficulty hints, car physics (`stepCar`, `CAR`, `JUMP_APEX_PX`), maze geometry (floors, hatches, solids, exits, pickups, starts, collision boxes), reachability planner (`hopFeasible`, `hatchClimb`, `buildPlatformGraph`, `reachablePlatforms`, `validateMaze`), turtle waypoint graph (`WAYPOINTS`, `WAYPOINT_EDGES`, `buildWaypointGraph`, `shortestWaypointPath`, `nearestWaypointId`, `roomBoundsAt`, `stepToward`), contact windup + wait timers, pickup score, round resolution (`resolveRound`, `firstEscape`), best-of-three match (`applyRoundOutcome`, `isMatchDecided`, `decideMatchWinner`, `matchFinishReason`), HUD/input helpers |
| `rules.test.ts` | 72 pure tests (time limits/hints, round resolution + `resolveRaceEnd` timeout-vs-both-out kinds/labels, best-of-three/tiebreaks/trustWinner scenarios, contact X/Y, pickups, car physics incl. real-physics hatch climbs for all 16 hatch-side combinations, maze validation/reachability/waypoint graph, intro key-hint copy + `winPips`, HUD/input) |
| `art.ts` | Procedural canvas textures: two-layer background (`gm-bg` sky + mountain surface + rock interior + tunnel air + lanterns/ore/ladders, `gm-fg` slab road/rock foreground that clips cars inside tunnels), green warp pipe + glow, shiitake pickup, three turtle karts, four blocky hero driver busts, sparkle/star/smoke/flame/ring/glow/confetti FX; car display metrics + per-hero driver anchors (`DRIVER_ANCHORS`) |
| `scene.ts` | `GoldMountainScene` (Phaser.Scene): round/match state machine, capture-phase input, cars + drivers, kinematic turtle chasers, pickups, exits, telegraph/WAIT/OUT visuals, layered FX, in-canvas UI, HUD push, debug methods |
| `sfx.ts` | Try/catch-guarded WebAudio synth SFX (pickup, engine start, hop, alarm, thud, wait over, warp, round win, out, neutral, match fanfare, tick, time up) |

Car sprites are the existing dashboards cutouts `public/sprites/cars/{mario,luigi,peach,daisy}.png`
(loaded as `/sprites/cars/*.png`, unchanged; see `public/sprites/cars/README.md`). No new dependencies,
no external network, no audio files.

## Lobby metadata & controls

```ts
id: 'gold-mountain', title: 'Gold Mountain',
usesRoundLength: false,
usesSeason: false,
trustWinner: true,
difficultyHints: { easy: '100s to escape', normal: '80s to escape', hard: '60s to escape' }, // derived from TIME_LIMITS_MS
sideKeys: {
  left:  { move: 'A / D', jump: 'W', attack: '' },
  right: { move: '← / →', jump: '↑', attack: '' },
},
controls: { mario: { move: 'Drive', jump: 'Hop', attack: '' }, luigi: {...}, peach: {...}, daisy: {...} },
```

- Selecting Gold Mountain hides ROUND LENGTH and SEASON (no gap; DIFFICULTY, both hero rows, hint and
  Start remain), shows difficulty hints `100s to escape` / `80s to escape` / `60s to escape`, two-row
  controls cards (`A / D` Drive + `W` Hop; `← / →` Drive + `↑` Hop; no attack row) and the hint line
  `P1 left keys: A / D + W · P2 right keys: ← / → + ↑ · P2 gets the other hero.` Switching to Brawl or
  Little Houses restores their fieldsets/hints. Results kicker: `ROUND COMPLETE · <DIFFICULTY>` (no
  duration, no season).
- **Mapped keys (physical `event.code`, capture-phase `window` listeners):** 6 codes — P1 left side
  `KeyA`/`KeyD` drive, `KeyW` hop; P2 right side `ArrowLeft`/`ArrowRight` drive, `ArrowUp` hop. No
  attack key, no `KeyS`/`ArrowDown`. `P`/`Escape` are engine-only (never read or prevented here).
  While active, `keydown` ignores `ctrlKey/metaKey/altKey` chords and `preventDefault()`s the six mapped
  codes; jump is edge-triggered (no auto-hop while held; a queued press is consumed only during `race`).
  Held keys/queues clear on scene pause, window blur, and shutdown. Any of the 12 ordered rosters works:
  characters, HP, points and nameplates follow the hero; keys, start positions and P1/P2 tags follow the
  side.

## Difficulty, scoring & best-of-three rules

| Difficulty | Round escape time limit | HUD at intro / start |
| --- | --- | --- |
| EASY | `100000` ms | `01:40` |
| NORMAL | `80000` ms | `01:20` |
| HARD | `60000` ms | `01:00` |

- Difficulty changes **only** the round time limit (everything else — turtle count/speed, shiitake
  points, HP — is identical). Constants: `ROUNDS_TO_WIN = 2`, `MAX_ROUNDS = 3`, `MAX_HP = 5`,
  `PICKUP_POINTS = 10`, `TURTLE_CONTACT_X_MS = 1200`, `TURTLE_WAIT_Y_MS = 3000`,
  `PLAYER_IFRAMES_MS = 900`, `TURTLE_DAMAGE = 1`, `TURTLE_SPEED = 186` px/s,
  `INTRO_MS = 1500`, `ROUND_END_MS = 1800`, `MATCH_END_MS = 1400`.
- **Round flow:** `intro` (1.5 s banner `GOLD MOUNTAIN` + `ROUND n / 3 · ESCAPE GOLD MOUNTAIN!`, cars
  and turtles frozen, HUD shows the full limit) → `race` (full timer counts down; inputs live) → when a
  round ends, `roundEnd` (1.8 s overlay) → either next round (`intro`, round max 3) or `matchEnd`
  (1.4 s match banner) → `ctx.finish()` exactly once.
- **Round ends immediately when:**
  1. a player's car (not out) touches any exit pipe rect → that player ESCAPES and wins the round. Exits
     are checked left/P1 first and the round resolves on the first escape, so a same-frame double touch
     goes to P1 deterministically (`firstEscape`); an escape also beats a same-frame timeout or
     both-out.
  2. the race timer reaches 0 → the player with more shiitake points **this round** wins; level points →
     drawn round (no round win, points still banked).
  3. both cars are out (0 HP) before any escape/timeout → same points rule (higher round points wins,
     tie → drawn round). This is **kind `bothOut`**, never a timeout: overlay heading
     `BOTH CARS WRECKED! <NAME> WINS THE ROUND!` (or `BOTH CARS WRECKED! DRAW ROUND!`), reason
     `Both cars wrecked! <NAME> scored more shiitake (hi–lo).` / `Both cars wrecked! Shiitake points
     level at lo–lo — draw round.`, and the remaining race clock is **preserved** (not zeroed; it is
     still visible in `snapshot().timeLeftMs`). The engine HUD clock shows `00:00` during every
     `roundEnd` beat, as for escapes.
  One car being out never ends the round by itself; the other keeps racing (can escape, collect, or run
  the clock) and turtles ignore out cars. Per-frame order in `race`: clock tick → car physics →
  pickups → turtles/contact → exits (P1 first) → timeout (`timeLeftMs <= 0`) → both-out. The scene
  resolves both timeout and both-out through `resolveRaceEnd({ escaped: null, timeLeftMs, leftOut,
  rightOut, leftPoints, rightPoints, leftName, rightName })`, which derives `timeUp` from the real
  clock (`timeLeftMs <= 0`): a real timeout is `kind: 'time'` with heading `TIME'S UP! …`, reason
  `Time's up! …` and the clock set to `0`; both cars out while time remains is `kind: 'bothOut'` with
  the copies above and the clock untouched. If the clock reaches 0 in the same frame both cars become
  out, the timeout wins (`kind: 'time'`, `TIME'S UP!`).
- **Points:** each stationary shiitake is `+10` to the collector's round points and cumulative total
  (no points for escaping or for turtles). Points are banked into the match total when the round
  resolves; totals persist across rounds, round points reset each round. Overall winner = more
  **round wins**; if round wins are tied, more **total shiitake points**; otherwise `'draw'`. The
  overall winner can therefore have fewer total points (e.g. two escapes with 0 pickups beat 60+
  shiitake points) — `trustWinner: true` makes the engine keep this explicit winner while the results
  cards still show both players' point totals.
- **Finish reasons** (`matchFinishReason`): wins differ → `Best of 3: Peach wins 2–1 (60–120 pts)` /
  `Best of 3: Mario wins 2–0 (0–60 pts)`; wins tied, points differ → `Best of 3 tied 1–1 — Luigi wins
  on points 90–70`; level → `Draw — levels on rounds and points`. The match ends at 2 round wins
  (early, e.g. 2–0 after two rounds) or after round 3; a 4th round is never played (`nextRoundOrFinish`
  also defensively ends the match at `round >= MAX_ROUNDS`).
- **HUD (`ctx.updateHud`):** `timeLeftMs` = full limit during `intro`, the race countdown during
  `race`, `0` during `roundEnd`/`matchEnd`; `score` = cumulative total shiitake across the match
  (4-key map, inactive heroes 0); `hp`/`maxHp` = current-round hearts (5 max, inactive 0; out car = 0).
  Pushed from `create()` (via `initialHud` in `index.ts`) and every frame.

## Contact rule (turtle vs hero car)

| Constant | Value | Behaviour |
| --- | --- | --- |
| `TURTLE_CONTACT_X_MS` (X) | `1200` ms | Contact windup per turtle × hero. While a chasing (not waiting) turtle's 52×44 box overlaps a vulnerable hero's car box (not out, not escaped, `iframesMs == 0`), the windup fills; if the boxes separate before X it resets to 0 (no damage). Telegraph: `!` bubble + red bar on the turtle and on the hero, flashing wiggle + red tint. |
| Damage | 1 heart | When the windup reaches X: hero loses 1 HP, is knocked away (`vx ±330`, `vy -300`), gets `PLAYER_IFRAMES_MS` i-frames (blink), all that player's turtle windups reset. At 0 HP the hero is OUT of the round (`OUT OF THE RACE!` chip, grey wrecked car, tilted driver, smoke + flames, cannot move/collect/exit, turtles ignore it, HUD `0/5`). |
| `TURTLE_WAIT_Y_MS` (Y) | `3000` ms | After landing a hit that turtle freezes in WAIT (dizzy stars, wobbling kart, `WAIT` bubble, yellow cooldown bar): it cannot chase, wind up or deal damage regardless of overlap. When Y reaches 0 it resumes chasing and needs a fresh full X for the next hit. Each of the 3 turtles has its own wait timer. |
| `PLAYER_IFRAMES_MS` | `900` ms | Global per-hero hurt invulnerability after a hit: prevents a second turtle from starting a windup on the same hero in that window; windups are not accumulated against invulnerable or out heroes. |

Pure helpers: `advanceContactWindup(currentMs, overlapping, dtMs, thresholdMs?)` (returns
`{ ms, triggered }`; clamps at X and triggers on the crossing frame), `contactProgress`,
`advanceTurtleWait`, `waitProgress`, `isTurtleWaiting`. QA: overlap ~620 ms then break → contactMs 0,
HP unchanged; continuous overlap → hit at ~1.21 s, HP 5→4, knockback (-330, -300), iframes 900,
turtle wait 3000; no further damage during wait; second hit ~5.7 s after the first overlap began.

## Car physics

| Constant | Value |
| --- | --- |
| Collision body | 52×44 (`halfW 26`, `halfH 22`), smaller than the ~134–148×118 px car sprites for forgiving hits |
| Display | every car is drawn 118 px tall (widths follow each PNG: Mario 142, Luigi 146, Peach 148, Daisy 134), wheels on the floor line, `flipX`/container `scaleX` by facing (P1 starts facing right, P2 facing left) |
| Accel / air accel / brake / friction / air drag | `1700` / `1500` / `3200` / `2200` / `300` px/s² |
| Max speed | `265` px/s (pressing against momentum brakes at 3200 px/s², then accelerates the other way) |
| Gravity / max fall | `1900` px/s² / `900` px/s |
| Jump velocity / apex | `760` px/s → `152` px free apex (`JUMP_APEX_PX`) |
| Coyote / jump buffer | `90` ms / `130` ms |
| Substep | fixed `≤ 8` ms substeps (axis-separated AABB vs static solids), frame delta clamped to 100 ms |

- **Movement feel:** inertia drive with instant facing flips, no auto-hop while holding jump, small
  tilt (nose up while rising, nose down while falling, lean with speed on the ground). Driving left on
  the D floor at max speed: 265 px/s; hop in the open start hatch rises 60 px (slab ceiling caps it),
  inside an open hatch the full 152 px arc is available.
- **Hatches / climbing:** the four tunnel levels are 120 px apart (floor to floor) with 16 px slabs.
  A car climbs with a single jump: stand in a 100 px hatch and jump while holding toward the room on
  the right or left of the hatch. Bumping the upper floor's edge wall and jumping works from a
  standstill (rise 120 px opens at 0.217 s, the 52 px slide onto the floor takes 0.26 s at air accel
  1500, the window closes at 0.584 s). Inside a room the slab ceiling caps the hop at 60 px (76 px on
  the top level A), which is enough for the air pickups (26 px needed) but far too short to jump across
  a 100 px hatch — travel between rooms always goes through hatches up/down.
- Drivers: blocky 42×42 busts (`mario`: cyan cap with M, mustache, red shirt; `luigi`: orange cap with
  L, green shirt; `peach`: blonde bob + gold crown with blue gems, pink dress; `daisy`: brown bob +
  gold/orange crown, orange dress) are overlaid in front of the car art at per-hero cockpit anchors
  (`DRIVER_ANCHORS` fx/fy, e.g. Mario 0.615/0.52, Luigi 0.515/0.43, Peach 0.49/0.43, Daisy 0.525/0.42),
  clamped so the head never rises above the tunnel clip line (`DRIVER_TOP_LIMIT = 63` px). They bob,
  tilt and flip with the car, blink with i-frames, slump grey when out, and pop out at the surface
  with the car on escape. Nameplates `P1 <NAME>` / `P2 <NAME>` (hero-coloured on a dark plate) float
  above each car.

## Maze under Gold Mountain

Screen 1280×720 on a 20 px grid; interior `WALL_L = 40` … `WALL_R = 1240`. Top band 0–140 px: sky,
sun, clouds, far hills, snowy gold-veined Gold Mountain silhouette with the `GOLD MOUNTAIN` sign on the
summit road (surface y = `SURFACE_Y` 140); solid rock cap 0–160 (`ROCK_TOP_Y`). Floors: **A = 280,
B = 400, C = 520, D = 640** (16 px slabs, bedrock 640–720). Corridors are 104 px clear (A: 120).
Floors/rooms (`FLOORS`) and the eight 100 px hatches (`HATCHES`, holes in the slabs) are:

| Level | Rooms (x spans) | Hatches in the slab above (x spans, connects to) |
| --- | --- | --- |
| D (bottom, start) | `D` 40–1240 | — (start chamber around x 440–840; P1 at 560 facing right, P2 at 720 facing left, both y = 618) |
| C | `C1` 40–280, `C2` 380–660, `C3` 760–1000, `C4` 1100–1240 | in C slab: `HC_L` 280–380 (D ↔ C1/C2), `HC_M` 660–760 (D ↔ C2/C3), `HC_R` 1000–1100 (D ↔ C3/C4) |
| B | `B1` 40–160, `B2` 260–560, `B3` 660–900, `B4` 1000–1240 | in B slab: `HB_L` 160–260 (C1 ↔ B1/B2), `HB_M` 560–660 (C2 ↔ B2/B3), `HB_R` 900–1000 (C3 ↔ B3/B4) |
| A (top) | `A1` 40–380, `A2` 480–760, `A3` 860–1240 | in A slab: `HA1` 380–480 (B2 ↔ A1/A2), `HA2` 760–860 (B3 ↔ A2/A3) |

Room graph (pure, tested): D climbs to every C room; C1→B1/B2, C2→B2/B3, C3→B3/B4 (C4 is a dead-end
pipe room with no hatch above); B2→A1/A2, B3→A2/A3 (B1 and B4 are dead ends); A1/A2 are the top-left
"gold vault" with 4 pickups and only drop back down (`A1` left edge → B2, `A2` right edge → B3). Every
platform is reachable from D (`reachablePlatforms('D').size === 12`), and every exit and pickup sits on
a reachable room (`validateMaze()` returns `[]`).

**Exits — 5 classic green warp pipes** (`EXITS`, 64×84 px art, trigger rect 56×68 px, glow + `EXIT n`
label; touching any one wins the round instantly):

| Label | id | Level / room | Pipe x | surfaceX (summit pop-out) | Typical route from the start |
| --- | --- | --- | --- | --- | --- |
| `EXIT 1` | `pipe-c-left` | C / `C1` | 150 | 396 | left to hatch `HC_L` (x≈330), hop up-left onto C1, drive left into the pipe (shortest; ~3–4 s) |
| `EXIT 2` | `pipe-c-right` | C / `C4` | 1180 | 1120 | right to hatch `HC_R` (x≈1050), hop up-right onto C4, drive right (short) |
| `EXIT 3` | `pipe-b-left` | B / `B1` | 100 | 560 | `HC_L` → C1 → hatch `HB_L` (x≈210), hop up-left onto B1 (lands in the pipe zone) |
| `EXIT 4` | `pipe-b-right` | B / `B4` | 1180 | 780 | `HC_R` → C3 → hatch `HB_R` (x≈950), hop up-right onto B4, drive right; or `HC_M` → C3 |
| `EXIT 5` | `pipe-a-top` | A / `A3` | 1180 | 1030 | longest: e.g. `HC_M` → C2 → `HB_M` hop right onto B3 → `HA2` hop right onto A3 → drive right; or the left tower `HC_L` → C1 → `HB_L` → B2 → `HA1` → B3 → `HA2` → A3 |

There are no exits on the start level D, so no round can be won by simply driving from the spawn.

**Pickups — 18 stationary shiitake** (`PICKUPS`, `+10` each, respawn every round, gentle bob and
sparkle; do not move or chase): D `(140, 610)`, air `(560, 556)`, `(900, 610)` · C1 `(235, 490)` · C2
`(440, 490)`, air `(520, 436)` · C3 `(820, 490)` · C4 `(1120, 490)` · B2 `(330, 370)`, air `(430, 316)`,
`(500, 370)` · B3 `(720, 370)` · A1 `(140, 250)`, `(300, 250)`, air `(220, 196)` · A2 `(600, 250)` · A3
`(950, 250)`, `(1080, 250)`. Floor pickups float 30 px above the floor (collected by driving over);
the 4 air pickups float 84 px above the floor (26 px above a resting car's roof) and need a hop
(capped rise 60 px is enough; `AIR_PICKUP_LIFT = 84`). Collection uses AABB overlap of the 52×44 car
box with the pickup's 26×26 box; every pickup is at least 6 px clear of every exit trigger when
collected on the ground (validated). Pickup count is 18 per round.

## Turtles ("everyone has a car")

Three evil turtle karts (`TURTLE_STARTS`, distinct kart colours + shell tints + spoiler flags; blocky
Koopa-style head with angry brows, shell, arms to the wheel):

| id | Name | Start node / position | Region |
| --- | --- | --- | --- |
| `t1` | SPIKE (red kart) | `d1` (80, 618) | bottom-left of D |
| `t2` | SHELLBY (purple kart) | `d10` (1210, 618) | bottom-right of D |
| `t3` | SNAP (green kart) | `b4` (700, 378) | B3 (upper tunnels) |

- **Waypoint graph:** 33 nodes (`WAYPOINTS`) on every room floor, at hatch approaches and hatch
  landings; 37 edges (`WAYPOINT_EDGES`): 21 level `drive` edges plus 16 `hop` edges of 120 px rise (one
  per hatch side, dx 60–170 px). Every node is on a room floor outside all solids; the graph is strongly
  connected and validated by `validateMaze()`.
- **Chase:** every `TURTLE_REPLAN_MS = 280` ms (or as soon as its path runs out) a turtle BFS-searches
  from its current node/segment target to the nearest waypoint of every active (not out, not escaped)
  hero and picks the hero with the shortest path; it follows the node path at `TURTLE_SPEED = 186` px/s
  on drives and 0.43–0.72 s parabolic hops on hatch edges (kart tilts mid-hop, flips by direction).
  When it reaches the target's nearest waypoint and that hero is on the same room floor, it switches to
  a direct **pursuit** along the floor toward the hero's x, clamped to the room's floor span so it never
  walks off a hatch. Turtles are purely kinematic on validated edges, so they cannot get stuck, tunnel
  or leave the maze; when both heroes are out/escaped they idle. QA sampled 11 s of live chasing: all
  three turtles closed to 0–23 px of both heroes, zero samples outside bounds.
- **Visuals/telegraphs:** kart at depth `14 + y*0.01` (behind cars), `!` bubble + red filling bar above
  the kart and above the hero, red tint flash + wiggle on both, WAIT state: yellow `WAIT` bubble,
  three orbiting dizzy stars, wobbling kart, yellow cooldown bar.

## In-canvas UI, art & audio

- Chips: top-left `P1 <NAME>` + **two blocky round-win pip tiles** (11×11 px `gm-pip-on` gold gem =
  round won, `gm-pip-off` dark hollow slot = still to win, 4 px apart and driven by `winPips(wins,
  ROUNDS_TO_WIN)`: two hollow tiles at 0 wins, one gem + one hollow tile at 1, two gems at 2 — square
  tiles, not ring glyphs, so a zero-win chip can never read like `∞`) and a `ROUND +n` line under it
  (round points, `OUT` when wrecked, hero-coloured 2 px top accent); top-right P2 chip mirrored (grows
  leftwards); top-centre `ROUND n / 3 · GET READY! / ESCAPE GOLD MOUNTAIN! / ROUND OVER / MATCH OVER`.
  Engine HUD sits outside the canvas (clock, cumulative PTS, hearts).
- Intro banner: gold `GOLD MOUNTAIN` title, `ROUND n / 3 · ESCAPE GOLD MOUNTAIN!`, and two bright
  plain-ASCII key lines from `INTRO_HINTS` — `P1   A / D  DRIVE  +  W  HOP` (warm gold `#ffe2a0`) and
  `P2   ARROW KEYS  DRIVE  +  UP ARROW  HOP` (light cyan `#a6e6ff`), 13 px with dark stroke (no thin
  `← → ↑` glyphs that nearly vanish at that size in Press Start 2P); fades in/out over the 1.5 s intro
  (delta-driven, no tweens).
- Round-end overlay (1.8 s, dim + gold-bordered panel): `ROUND n: <NAME> ESCAPED! · <NAME> WINS THE
  ROUND!` / `TIME'S UP! …` / `BOTH CARS WRECKED! …` title, outcome reason, round-win tally
  `<P1> 1 – 0 <P2>`, `TOTAL SHIITAKE <P1> x · <P2> y`, footer `GET READY FOR ROUND n+1…` or
  `FINAL RESULT COMING UP…`. Match-end banner (1.4 s): `<NAME> WINS THE MATCH!` / `IT'S A DRAW!` +
  finish reason.
- Escape celebration: the escaping car + driver pop out at the exit's `surfaceX` on the summit road
  (above the foreground layer), bounce/wiggle, 42 confetti pieces; floaters `+10` / `-1 ♥`; sparkle
  bursts; dust on landings; smoke + flames on wrecked cars; gold twinkles in tunnels and pulsing exit
  glows/pipes.
- Two-layer procedural background (`art.ts`): `gm-bg` (sky, sun, clouds, mountain silhouette with snow
  cap and gold glints, sign board painted with the GOLD MOUNTAIN lettering drawn in the scene, road
  strip, rock/slab cells with strata shading, gold/amethyst/teal ore flecks, tunnel air by depth,
  ceiling shadows + hanging lanterns with warm glows, hatch ladder rungs and wooden frames, start
  chamber lamp posts) and `gm-fg` at depth 40 (slab road strips with sleeper ties + rock faces with
  short teeth and hatch jambs, top-rock lip, side-wall faces). `gm-fg` renders in front of the cars so
  a 118 px car inside a 104 px tunnel is naturally clipped behind the slab above it (about 13 px of
  roof); drivers are clamped below the clip line so they are always fully visible. Textures are built
  once per Phaser game in `buildTextures()`; there are no tweens and no wall-clock timers — everything
  (banners, telegraphs, confetti, turbo smoke, turtle hops) is delta-driven inside `update()`, so
  scene pause freezes the whole game.
- SFX (`Sfx`, WebAudio synth, all guarded): pickup ding, engine start/rev on intro→race, hop blip,
  turtle alarm on windup start, thud on damage, wait-over wobble, warp arpeggio + whoosh on escape,
  round-win stinger, out womp, neutral blip, match fanfare, final-10 s ticks, time-up; `close()` on
  destroy. `audio: { noAudio: true }` (Phaser's sound manager is not used).

## Pause, teardown & lifecycle

- `index.ts` follows the Little Houses pattern: dynamic `import('phaser')` + `import('./scene')` inside
  `create()`, mount-local boot-failure card with cache-busted chunk retry, Phaser 3.90 visibility
  listener capture + `window.onblur`/`onfocus` restore in teardown, `sfx.close()`, idempotent
  `pause/resume/destroy`, token-guarded `updateHud`/`finish` hooks.
- `pause()` pauses the Phaser scene (all timers, cars, turtles, telegraphs, banners, FX and the round
  clock freeze); `resume()` resumes; scene `PAUSE` clears held keys. The engine auto-pauses on window
  blur / tab hidden; the game's own capture-phase `blur` listener also clears held keys, so a held
  drive key does not stick after resume. `P`/`Esc` pause only. `finish()` is called once after the
  final round-end beat + match-end beat; the engine then destroys the instance.

## Dev-only debug hook — `window.__goldMountainDebug`

Installed only when `import.meta.env.DEV`, deleted on `destroy()` only if still ours; absent from
production builds (`__goldMountainDebug` appears 0 times in `dist/`). All methods guard invalid state
and return `false` when rejected.

| Method | Behaviour |
| --- | --- |
| `snapshot()` | Live state (below) or a booting/destroyed snapshot: `{ phase: 'booting' | 'destroyed', paused, ended, round: 1, roundPhase: 'intro', phaseTimeLeftMs, timeLeftMs, timeLimitMs, difficulty, leftHero, rightHero, sides, roster, wins, totalPoints, roundPoints, hp, maxHp, matchWinner: null, lastRoundReason: '', roundHistory: [] }` |
| `placePlayer(hero, x, y)` | Teleports a living active hero's car to (x, y) (finite numbers, clamped to the world bounds; rejected if the 52×44 box would overlap rock); zeroes velocity/iframes/contact windups; allowed in `intro`, `race`, `roundEnd` (not `matchEnd`/ended) |
| `enterExit(hero, exitId?)` | `race` only, hero active and not out/escaped: puts the car on the given exit pipe (`exitId` or label, e.g. `'pipe-a-top'` / `'EXIT 1'`; omitted → nearest pipe) and runs the same `escapeWith` path as a real touch → round ends |
| `collectPickup(id, hero?)` | `race` only: collects an uncollected shiitake (`p1`..`p18`) for `hero` (default P1) through the same `collectPickup` path (+10, floater, burst, HUD) |
| `damagePlayer(hero, amount)` | `race` only: positive integer damage through the shared damage path (HP → 0 sets OUT, smoke burst, chip, SFX; both out resolves the round by points on the next frame) |
| `placeTurtle(id, x, y)` | `id` = `t1`..`t3`, turtle name or index; teleports the kart (clamped, rejected inside rock), re-anchors it to the nearest waypoint, clears its path/contact and re-plans |
| `setTurtleWait(id, ms)` | Overwrites a turtle's WAIT timer, clamped 0..3000 ms; 0 lets it reattack immediately |
| `setPhaseTimeLeft(ms)` | Overwrites the current phase countdown clamped to its length: during `race` it sets the round clock (0..timeLimitMs; `0` triggers timeout resolution next frame), during other phases the intro/roundEnd/matchEnd beat |
| `forceRoundWinner(heroOrDraw)` | `race` only: ends the round immediately for an active hero through the escape outcome path (e.g. `'mario'`) or as a drawn round (`'draw'`, banks current round points, no round win) |
| `resolveRoundNow()` | `race` only: forces the real timeout path right now — zeroes the race clock, then resolves through the timeout/points rules (kind `time`, `TIME'S UP!`, escaped/out facts included). Natural both-out rounds with time left resolve on their own as kind `bothOut` (no debug call needed) |

Live snapshot shape: `phase` (`intro|race|roundEnd|matchEnd`), `round` (1..3), `phaseTimeLeftMs`,
`timeLeftMs`, `timeLimitMs`, `difficulty`, `leftHero`, `rightHero`, `sides`, `heroControls` (active two:
`{ move: 'Drive', jump: 'Hop', attack: '' }`), `wins` (hero→round wins, 4 keys), `roundWins`
(`{left,right}`), `totalPoints` (hero→cumulative live total), `totals` (`{left,right}`), `roundPoints`
(hero→current-round points), `hp`/`maxHp` (hero maps), `players` (active two in side order: `id`,
`side`, `tag`, `x`, `y`, `vx`, `vy`, `grounded`, `alive`, `out`, `escaped`, `facing`, `hp`, `iframesMs`,
`contactMs` (max windup against this hero), `touchingExit`, `driverVisible`), `turtles` (`id`, `name`,
`x`, `y`, `node`, `next`, `waitMs`, `chasing`, `targetId`, `contactWith`, `contactMs {left,right}`,
`path`, `pursuing`), `pickups` (`id`, `x`, `y`, `value`, `collected`, `collectedBy`), `exits` (`id`,
`label`, `x`, `y`, `level`, `room`, `rect`), `matchWinner` (hero id, `'draw'` or `null`), `lastRoundReason`,
`roundHistory` (`round`, `kind`, `winner`, `escaped`, `leftPoints`, `rightPoints`, `reason`), `paused`,
`ended`, `matchOver`, `constants` (`contactXMs`, `waitYMs`, `iframesMs`, `pickupPoints`, `roundsToWin`,
`maxRounds`, `maxHp`).

## Registry & tests

- `src/engine/registry.ts` registers `platformerGame`, `littleHousesGame`, `goldMountainGame` (in that
  order; Brawl stays default). `src/engine/registry.test.ts` now expects three games and adds four
  Gold Mountain tests (metadata/no round length/no season/trusted winner, drive/hop side keys +
  controls, two lobby rows + hint, difficulty hints + `ROUND COMPLETE · HARD` kicker); the existing
  platformer/Little Houses metadata tests are unchanged.
- `npm test`: **258 tests** — 38 `config.test.ts` + 13 `registry.test.ts` (engine 51),
  88 `platformer/rules.test.ts`, 47 `little-houses/rules.test.ts`, 72 `gold-mountain/rules.test.ts`.
  `npm run typecheck` clean; `npm run build` succeeds (only the usual Phaser chunk-size warning).

## QA evidence (Playwright headless Chromium, `--enable-gpu --use-angle=gl`, dev on :5207 / preview on :4199)

- **Lobby:** 3 games (Brawl, Little Houses, Gold Mountain); Gold Mountain hides ROUND LENGTH + SEASON,
  shows `100s to escape` / `80s to escape` / `60s to escape`, controls `A / D Drive` + `W Hop` and
  `← / → Drive` + `↑ Hop`, hint `P1 left keys: A / D + W · P2 right keys: ← / → + ↑ · P2 gets the
  other hero.`, description/tagline; auto-swap roster kept hint/cards in sync (Peach/Daisy, Daisy/Mario,
  Luigi/Peach); fits 1280×720 with no page scroll; switching to Brawl/Little Houses restores their
  fieldsets/hints; Start works on EASY (`01:40`), NORMAL (`01:20`) and HARD (`01:00`).
- **Driving/maze (real keys):** P1 `D` 700 ms → x 560→725.6, vx 265, facing right; P2 `←` → vx -265;
  hop apex 60 px under the C slab and full arc in hatches (simulated); P1 `A` to the `HC_L` hatch,
  `W` + `A` → lands on C1 (202, 498), `A` into `EXIT 1` → `ROUND 1: MARIO ESCAPED!`; P2 on HARD:
  `←` + `↑` real hop under air pickup `p2` (+10), `→` to `HC_R`, `↑`+`→` climb onto C4, `→` into
  `EXIT 2` → `Luigi escaped Gold Mountain!` (30 pts incl. street pickups); P2 real drive over `p3`
  (+10, HUD `10 PTS`); blocked by walls/bounds, slab-capped jumps, hatch climbs for all 16 hatch sides
  proven in `rules.test.ts` with the real `stepCar` physics; hatches fall through to lower rooms.
- **Turtles/contact:** natural chase over 11 s reached 0–23 px of both heroes with 0 out-of-bounds
  samples and landed hits on stationary heroes; deterministic debug run: 620 ms overlap → hero
  contactMs 616, then driving away resets to 0, HP 5; continuous overlap → hit at 1212 ms (HP 4,
  iframes 900, recoil vx -330 / vy -300, turtle WAIT 3000, chasing false); 900 ms later still WAIT
  (2633→1750) with HP 4 and no contact; second hit ~5.7 s after the first overlap started (fresh
  1.2 s windup + 3 s wait); `damagePlayer` ×2 → OUT (HUD `0/5`, `OUT OF THE RACE!`, grey wreck, `D` does
  not move it, `collectPickup`/`enterExit` false, turtles ignore it); both out → round resolved by
  points (that first pass still mislabelled it as a timeout; fixed and re-verified in the QA-fix pass
  below: now `Both cars wrecked! Luigi scored more shiitake (10–0).`, kind `bothOut`).
- **Best-of-three & trustWinner:** (a) P2 collected 60 pts over two rounds while P1 escaped both with
  0 pts → match ended 2–0 after round 2 (`roundHistory` length 2, no round 3), results `WINNER: MARIO`,
  cards `Mario 0 POINTS` vs `Luigi 60 POINTS`, `★ WINNER` on Mario, reason `Best of 3: Mario wins 2–0
  (0–60 pts)`, kicker `ROUND COMPLETE · NORMAL`; Play Again → fresh round 1, wins 0, totals 0, HP 5,
  pickups respawned, history cleared, turtles reset. (b) P1 escape, P2 escape, P1 escape → 2–1 after
  round 3, `Best of 3: Mario wins 2–1 (0–0 pts)`. (c) Timeout draw (10–10) → `TIME'S UP! DRAW ROUND!`,
  wins 0–0, points banked; round 2 timeout with P2 +20 → P2 wins round 2; round 3 forced draw →
  `LUIGI WINS THE MATCH!`, `Best of 3: Luigi wins 1–0 (30–10 pts)`. (d) 4 instances / 3 Play Again
  replays with Luigi/Peach and escapes on both sides → results each time, document `visibilitychange`
  listeners = 1, `window` keydown = 1, `blur` = 1 (no leaks), `window.onblur/onfocus` restored.
- **Robustness:** pause with `P` during `intro` (phase clock 1345→1345 ms frozen), `race` (timer,
  cars, turtles frozen; held drive keys cleared; resume continues), `roundEnd` (1517→1517 ms frozen);
  synthetic `blur` → engine auto-pause; with `D` still physically held after resume the car stays put
  until a fresh press; Quit during intro / race / roundEnd removes `__goldMountainDebug`, returns to
  lobby, next Start works; Play Again works; invalid debug calls rejected; out-in-round-1 resets to
  5 HP / active / start position in round 2; 0 console errors/warnings/404s from the game in dev and
  prod (the only console line is headless Chromium's own `GL_INVALID_OPERATION … allocateMipmapLevels`
  driver warning).
- **Prod preview (:4199):** 3-game lobby, Gold Mountain fieldsets/hints/cards correct; all debug hooks
  `undefined` in lobby and in play; `grep -rE "__goldMountainDebug|__minigameDebug|__platformerDebug|
  __littleHousesDebug|setEnemyFuse" dist/` → 0 matches; HUD timer counts `01:19`→`01:18`; two real-key
  rounds (hold `A`, tap `W` at ~0.85 s, keep `A` → `HC_L` → C1 → `EXIT 1`) gave `WINNER: MARIO`, 20
  pts, `Best of 3: Mario wins 2–0`; 0 errors/warnings/404s.
- **Regression:** Little Houses booted to `pick` round 1 (`__littleHousesDebug`), Brawl booted to
  `playing` (`bridge-ledge`, `__platformerDebug`); `__goldMountainDebug` stays undefined in both.
- Screenshots: `/tmp/opencode/b8-*.png` (lobby gold / 720, intro, race start with Mario/Luigi,
  Peach/Daisy, Daisy/Mario, drive-jump, climb-hop, p2-climb-hop, p2-on-c4, p2-escape, pickup-real,
  contact-windup, turtle-wait, out-of-race, both-out, paused, timeout-draw, r3-draw, matchEnd, results,
  flow1-*, flow2-*, prod-*).

## QA-fix pass (both-out label, intro key hint, win pips, lobby fit)

Independent QA found 1 MEDIUM (both-out rounds were mislabelled as timeouts) + 3 LOW issues; all four
were fixed and re-verified:

- **Both-out vs timeout (MEDIUM, fixed):** the old scene resolver hardcoded `timeUp: true` and zeroed
  the clock on every non-escape end, so `bothOut` was unreachable. Now `rules.ts` exports
  `resolveRaceEnd(input)` (timeout is derived from `timeLeftMs <= 0`), `scene.ts#resolveRoundNow()`
  passes the real clock/out facts and only zeroes the clock for `kind: 'time'`; the debug
  `resolveRoundNow()` forces the timeout path by zeroing the clock first. Browser QA (dev :5209,
  NORMAL, time remaining ~79.3 s): P1 +10 (pickup `p1`), P2 out (`damagePlayer('luigi', 5)`), P1 out
  (`damagePlayer('mario', 5)`) → overlay `BOTH CARS WRECKED! MARIO WINS THE ROUND!`, reason `Both cars
  wrecked! Mario scored more shiitake (10–0).`, `roundHistory[0].kind = 'bothOut'`, winner `mario`,
  tally `MARIO 1 – 0 LUIGI`, totals 10–0, `snapshot().timeLeftMs` 79251 ms (> 0, preserved), round 2
  started normally; round 2 both out 0–0 → `BOTH CARS WRECKED! DRAW ROUND!`, reason `Both cars
  wrecked! Shiitake points level at 0–0 — draw round.`, kind `bothOut`, winner `draw`, wins stayed
  1–0, clock preserved; round 3 true timeout (clock 0 with P1 +10) → `TIME'S UP! MARIO WINS THE
  ROUND!`, `Time's up! Mario scored more shiitake (10–0).`, kind `time`, `timeLeftMs` 0, wins 2–0 →
  match banner → results `WINNER: MARIO`. Debug `resolveRoundNow()` with Luigi +10 → `Time's up!
  Luigi scored more shiitake (10–0).`, kind `time`, clock 0 (was 79983). Pure tests:
  `resolveRaceEnd` block (bothOut 10–0, bothOut 0–0 draw, one-out null, true timeout win/draw,
  clock-0 + both-out → time, escape priority) plus the original bothOut tests now also assert banner
  and `kind !== 'time'` (8 new tests).
- **Intro key hint (LOW, fixed):** replaced the single dim line `P1 A / D + W HOP   P2 ← / → + ↑ HOP`
  with two bright 13 px lines built from `INTRO_HINTS`: `P1   A / D  DRIVE  +  W  HOP` (gold) and
  `P2   ARROW KEYS  DRIVE  +  UP ARROW  HOP` (light cyan) inside a 760×206 panel; screenshots
  `/tmp/opencode/b8f-intro-hint.png` (Mario/Luigi), `b8f-intro-hint-v2.png` +
  `b8f-crop-intro-banner.png` (Peach/Daisy, HARD) show both lines clearly legible and fully inside
  the panel. Pure test keeps the copy arrow-glyph-free and within panel width.
- **Win pips (LOW, fixed):** chips are now containers (`buildChip`/`layoutChip`) with two 11×11
  blocky pip tiles from `winPips()`: fresh 0/0 = two dark hollow slots, 1/0 = one gold gem + one
  hollow slot, 2/0 = two gold gems (separate tiles with 4 px gaps; no ring glyphs). Screenshots
  `/tmp/opencode/b8f-pips-0-0.png`, `b8f-pips-1-0.png`, `b8f-pips-2-0-matchEnd.png` and 3× chip crops
  `b8f-crop-chips-{0-0,1-0,2-0}.png`; the new `P1`/`P2` accent line uses the hero colour.
- **Lobby fit at 1280×720 (LOW, fixed in `src/ui/style.css`):** the overflow was not Gold
  Mountain-only — measured before: Brawl 830 px, Little Houses 780 px, Gold Mountain 738 px inside
  the 720 px `.mg-lobby` (so Brawl's control card row was cut off). Added one compact rule
  `@media (min-width: 981px) and (max-height: 860px)` that tightens `.lobby-inner` padding/gap
  (8 px / 6 px), logo + title, `.panel` padding/title, game-option rows, description type
  (13 px/1.3), control cards, option groups, Start button and notes. Measured after (dev and prod
  preview): at 1280×720 **all three** report `mg-lobby.scrollHeight == clientHeight == 720`,
  `.lobby-inner` 632 (Brawl) / 592 (Little Houses) / 575 (Gold Mountain), lowest panel bottom 624 /
  584 / 567 (≤ 720), document 720/720 with no scroll; 1366×768 and even 1024×720 also fit (Brawl
  inner 632 / 680); 390×844 (mobile single-column, scrolls by design) is unchanged and intact;
  1440×900 keeps the original roomy padding (12/22/14). Screenshots
  `/tmp/opencode/b8f-lobby-after-{Brawl,Houses,Mountain}.png` (1280×720),
  `b8f-lobby-1024x720-{gold,brawl}.png`, `b8f-lobby-390x844-gold.png`.
- **Regression after fixes:** pause during intro (clock 1342→1342) and race (79980→79980) frozen; real
  key round (hold `A`, tap `W` at ~0.84 s, keep `A` → `HC_L` → C1 → `EXIT 1`) gave `Mario escaped
  Gold Mountain!`, kind `escape`; trustWinner flow (P1 two escapes 0 pts, P2 70 pts) → `WINNER:
  MARIO`, cards 0 vs 70, `Best of 3: Mario wins 2–0 (0–70 pts)`, kicker `ROUND COMPLETE · NORMAL`,
  only 2 rounds; Play Again → fresh match (round 1, 0–0, pickups/turtles reset); 0 console
  errors/warnings/404s. Prod preview (:4210): lobby fits all three games (`scroll == client == 720`,
  panels ≤ 624), hooks `undefined`, intro/race screenshots (`b8f-prod-*.png`), two real-key rounds →
  `WINNER: MARIO` 2–0, 0 errors. Dist grep for the five debug hook/system identifiers = 0 matches;
  `npm run typecheck` clean, `npm test` 258/258, `npm run build` OK.
- Screenshots from this pass: `/tmp/opencode/b8f-*.png`.

## Deviations, shortcuts & known limitations

- **Car sprite width is 134–148 px** (height 118 px), slightly under the suggested 150–175 px, so the
  cars fit the 104 px-tall tunnels with only ~13 px of roof clipped behind the slab above; drivers are
  always kept fully visible below the clip line. The photographed cars are wider-aspect in the
  original 520×340 box; 118 px display height keeps them proportional.
- **The maze is a 4-level room/hatch grid** rather than a tile maze with half-steps: every 100 px
  hatch is both a climb (bump + jump while holding toward the room) and a drop, rooms on the same level
  cannot be jumped across because the slab ceilings cap the hop at 60–76 px. Within a room the hop is
  ceiling-capped (~60 px); the 152 px apex is only used inside hatches. Horseshoe/ledge hops between
  levels are therefore replaced by hatch climbs; the jump arc is still needed for the 4 air pickups and
  for hopping hatches.
- **Three rather than two/three turtles are always active** (`t1` D-left, `t2` D-right, `t3` B3), each
  with its own WAIT timer; they are kinematic on the waypoint graph (BFS + final floor pursuit), so
  they never jump physically or collide with each other/heroes — contact is the X-second windup, not a
  push. Two turtles can pile on the same hero; the 900 ms i-frames stop same-instant double hits but
  two separate windups can chain.
- **Turtles start ~2 s of driving away from the start chamber** (80 / 1210 on D and B3), so a
  stationary player is caught after ~2.3 s; moving players get much more room. Turtles cannot exit,
  collect pickups or be harmed; there is no attack key.
- **No exits on level D** (start level) to keep rounds from ending in ~2 s; all five pipes are on C,
  B and A. Route lengths range from ~3 s (EXIT 1/2) to ~10–15 s (EXIT 5).
- **Round-end + match-end beats add ~3.2 s after the decisive round** before the results screen
  (1.8 s round overlay + 1.4 s match banner, delta-driven and pausable). During any `roundEnd` beat
  the engine HUD clock reads `00:00` (also after a both-out round, whose remaining race clock is kept
  in `snapshot().timeLeftMs` but no longer shown).
- **Lobby compact mode:** short desktop windows (`min-width: 981px` and `max-height: 860px`) use a
  denser lobby (smaller paddings/type) so all three games fit without scrolling at 1280×720; taller
  windows keep the original roomy spacing.
- **Debug teleports clamp out-of-range coordinates** into the play bounds and then reject spots inside
  rock; `placeTurtle` may deliberately overlap a hero/other karts (needed for contact QA).
- **Boot-failure card** was not triggered in a browser (would need a forced chunk failure); the code is
  the same verified pattern as the other two games. Internal-audio SFX were not audibly checked in
  headless QA (all calls are try/catch-guarded and produced no console errors).
- **Debug-only scene methods** (`debugEnterExit`, …) remain as inert methods on the bundled
  `GoldMountainScene` class (the class itself is only reachable through the dev hook); the
  `__goldMountainDebug` hook and its wiring are stripped from production.
- `dist/` was rebuilt by `npm run build` as part of verification (gitignored). Only
  `src/games/gold-mountain/**`, `src/engine/registry.ts`, `src/engine/registry.test.ts` and this doc
  were changed by this pass; README, AGENTS.md and ENGINE_CONTRACT.md were intentionally left for the
  docs sync (they do not yet mention Gold Mountain / the updated test counts).
