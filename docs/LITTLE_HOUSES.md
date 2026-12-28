- 19 houses in a grid, with gardens and backyards, connected by roads; one contains a red mushroom, the others shiitake mushrooms.
- 2 players, start in the middle.
- 10 rounds; each round players have 10 seconds to pick a house and knock on it.
- Wrong house selected → random number of shiitake spawn out; players must fight.
- Killing the red mushroom resets points to 0 for the player that killed it.
- Camera angle is nearly top level.
- Multiple seasons again.
- Red mushroom found and not killed → game ends; player that found it gets a lot of poitns (balance this vs shiitake).

# Little Houses — implementation notes

Minigame 2 of Block Bros. Minigames (`id: 'little-houses'`, registered second in `src/engine/registry.ts`,
after Block Bros. Brawl which stays the default). Two players share one keyboard in a fixed blocky town
(5 × 4 lots = 19 numbered houses + a central plaza) shown from a near-top-down 3/4 camera on a single
1280×720 screen. Code lives in `src/games/little-houses/` and owns everything inside the 16:9 mount.

## Files

| File | Role |
| --- | --- |
| `index.ts` | `littleHousesGame: MinigameDefinition` (metadata, `usesRoundLength: false`, `sideKeys`, `controls`, Node-import-safe `create`), season resolution per match, lazy Phaser + scene import, boot-failure fallback card + cache-busted chunk retry, Phaser 3.90 visibility-listener leak cleanup, dev-only `window.__littleHousesDebug` |
| `rules.ts` | Pure constants + helpers: town grid (20 lots, 19 houses, plaza, doors, knock radius), collision/movement, seasons, phases/timings, HUD helpers, red-house pick, knock resolution, auto-knock credit, shiitake count/HP/spawns, swat table + radial hit test, detour planner for blocked chasers, score outcomes (kill/found/wipe), contact windup, input sides |
| `rules.test.ts` | 40 pure tests (town grid, collision, input, seasons, knocking, rounds/timers/HUD, spawns, swat/balance, detour planning) |
| `art.ts` | Procedural pixel art textures: seasonal backdrop (roads, lots, gardens, backyards, plaza), 6 house palettes × 4 seasons, cleared overlay, fountain, door glow, hero weapons/FX, shiitake, red mushroom, weather sprites |
| `scene.ts` | `LittleHousesScene` (Phaser.Scene): phase machine, input, players, shiitakes, red mushroom, FX, weather, HUD push, debug API |
| `sfx.ts` | Try/catch-guarded WebAudio synth SFX (knock, door, spawn, slash/whoosh/wand/hammer, hit, pop, puff, hurt, KO, respawn, fanfare, bonus, sad, tick, time-up) |

Hero art reuses `drawHeroArt` from `src/games/platformer/hero-art.ts` for Peach and Daisy; Mario and Luigi
load `/sprites/mario.png` and `/sprites/luigi.png` unchanged. No new dependencies, no external assets or
network.

## Lobby metadata & controls

```ts
id: 'little-houses', title: 'Little Houses',
usesRoundLength: false,
sideKeys: {
  left:  { move: 'W A S D', jump: '', attack: 'F' },
  right: { move: '← ↑ ↓ →', jump: '', attack: 'Num 0' },
},
controls: {
  mario: { move: 'Move', jump: '', attack: 'Knock / Swat' },
  luigi: { move: 'Move', jump: '', attack: 'Knock / Swat' },
  peach: { move: 'Move', jump: '', attack: 'Knock / Swat' },
  daisy: { move: 'Move', jump: '', attack: 'Knock / Swat' },
},
```

- ROUND LENGTH is hidden in the lobby while Little Houses is selected and the results kicker omits the
  duration (`ROUND COMPLETE · NORMAL · SPRING`). Difficulty and season stay visible and are honored.
- Controls cards show two rows per active hero: `W A S D` Move + `F` Knock / Swat (P1), `← ↑ ↓ →` Move +
  `Num 0` Knock / Swat (P2). Hint: `P1 left keys: W A S D + F · P2 right keys: ← ↑ ↓ → + Num 0 · P2 gets
  the other hero.`
- **Input (physical `event.code`, capture-phase window listeners):** P1 left side = `KeyW` `KeyA` `KeyS`
  `KeyD` move, `KeyF` action; P2 right side = `ArrowUp` `ArrowDown` `ArrowLeft` `ArrowRight` move, `Numpad0`
  action. The two sides map to `config.leftHero` (P1) and `config.rightHero` (P2) — any of the 12 ordered
  rosters works; characters, weapons, HP and scores stay with the hero, keys and spawn/respawn positions
  follow the side.
- Movement is 4-directional at 220 px/s; diagonals are normalized (each axis × 1/√2). Facing flips with the
  last horizontal direction (P1 starts facing right, P2 facing left).
- While the scene is active, keydown ignores `ctrlKey/metaKey/altKey` chords and calls `preventDefault()`
  on the ten mapped codes only. `P` and `Escape` are never read or prevented by the game (engine pause).
  Held keys are cleared on scene pause, window blur and shutdown. Nothing is recorded or prevented while
  paused.
- Action key (level-triggered, hold repeats on the cooldown):
  - **Pick phase:** uncleared house door within 52 px → knock it (first knock resolves the pick; the 450 ms
    knock beat locks both players so a second action in the same frame is ignored). Only a cleared house in
    reach → harmless `EMPTY!` puff (no re-knock). Nothing in reach → harmless swat animation.
  - **Fight / red phase:** swat with the hero's weapon. Swats can hit the red mushroom too — that is the
    danger.

## Roster & HUD

- HUD via `ctx.updateHud`: `timeLeftMs` = current phase clock (pick counts down from 10000, fight from
  15000, red from 10000; intro shows the full 10000; knock/fightEnd/redBonus/redWipe/ending show 0),
  `score`/`hp`/`maxHp` keyed by all four heroes (inactive zero, active 5 max hearts). HUD pushes happen on
  every frame (the engine diffs DOM) and immediately on score/HP changes.
- Final result: `ctx.finish(makeResult(score, hp, maxHp, { leftHero, rightHero }, reason))` called exactly
  once after the ending beat. Reasons: `Red mushroom found by <Name>!`, `Red mushroom squished by <Name>!`,
  `10 rounds complete`. The engine recomputes the winner from the two active scores (draw allowed) and
  renders both active heroes in side order.
- In-canvas UI: top-left season chip `SPRING · BLOSSOM SHOWERS` / `SUMMER · SUNNY SPARKLES` /
  `AUTUMN · FALLING LEAVES` / `WINTER · SNOWFALL`; top-centre persistent round chip
  `ROUND n / 10 · PICK A HOUSE!` / `KNOCK KNOCK!` / `FIGHT!` / `NICE SWATTING!` / `RED MUSHROOM!` /
  `RED BONUS!` / `OH NO!` / `COMPLETE!` (`GET READY!` during the intro beat); `FOUND BY <NAME>!` chip
  (hero-coloured) under the round chip once the red house is knocked; 1.3 s intro banner
  `LITTLE HOUSES` + season tagline + `ROUND <N> / 10 · PICK A HOUSE!` where `<N>` is the current round
  (`ROUND 1 / 10` on round 1, `ROUND 2 / 10` on round 2, … `ROUND 10 / 10` on round 10; the plate is sized
  for the widest two-digit label, and the line is re-synced in `startRound()` on every round, so it resets
  to round 1 on Play Again). While the intro banner shows `ROUND <N> / 10 · PICK A HOUSE!`, the top chip
  shows the same round with its intro label `ROUND <N> / 10 · GET READY!`. Engine HUD/overlay sit outside
  the canvas.
- Transient centre-screen flash banners (`FIGHT! · n SHIITAKE! SWAT THEM!`, `TIME'S UP!` auto-knock /
  burrow, `RED MUSHROOM!`, `+300 RED BONUS!`, `POINTS WIPED!`) live 800–1250 ms in the delta-driven FX
  list (depth 2200, below the intro banner at 2300) and are tagged as banners:
  `startRound()` destroys any banner still alive (`clearFlashBanners()`) before the next intro beat, so a
  fast-cleared fight can never leave `FIGHT!` peeking behind the next round's intro banner. Only banners
  are cleared on a round transition; knock puffs, slash/ring FX, hit sparks, `+20`/`-1` floaters, KO and
  red poof/burst FX are regular FX and keep running (or expire on their own schedule). Pausing freezes all
  of them because FX age with the clamped frame delta, and `shutdownScene()` destroys whatever is left.

## Town layout (fixed 5 × 4 grid)

- Screen 1280×720. `COLS = 5`, `ROWS = 4`, `CELL_W = 248`, `CELL_H = 164`, `GRID_ORIGIN_X = 20`,
  `GRID_ORIGIN_Y = 38`. Lot centres: columns `144, 392, 640, 888, 1136`; rows `120, 284, 448, 612`. Lot
  lawn `LOT_W = 188`, `LOT_H = 122`; between lots run 60 px vertical and 42 px horizontal cobble lanes, plus
  a 28 px ring road around the map with curb, cobble tiles and dashed centre lines.
- **Plaza** at `col 2, row 1` (centre `640, 284`), paved with checker tiles, benches, potted trees and a
  blocky fountain (collision box `PLAZA_FOUNTAIN = { x: 608, y: 236, w: 64, h: 38 }`). Hero spawns:
  P1 `(596, 310)`, P2 `(684, 310)` (also respawn points).
- **Houses 1..19** numbered in reading order skipping the plaza cell: row 0 = 1–5; row 1 = 6, 7, [plaza],
  8, 9; row 2 = 10–14; row 3 = 15–19. Each lot: lawn, picket fence + backyard strip (tree or shed, vegetable
  patch) behind the roof, house in the middle, front garden with stepping-stone path, flower beds, mailbox
  and fence stubs.
- **House footprint (collision):** `HOUSE_BODY = { halfW: 60, top: -34, bottom: 38 }` relative to the lot
  centre (120×72: roof + walls, so nobody walks through a roof). **Door point** `DOOR = { dx: 0, dy: 46 }`
  (front garden just below the front wall). **Knock radius** `KNOCK_RADIUS = 52` around the door point.
- Number badge sits above each door (1–19, always legible). Cleared houses get a grey tint, dark overlay
  with boarded windows/door and cobwebs, and an `EMPTY` roof sign; they can never be knocked again.
- `OBSTACLES` = 19 house bodies + the fountain (20 rects). Play bounds `PLAY_BOUNDS = {16, 16, 1248, 688}`
  (players clamped inside). Collision is circle-vs-expanded-rect resolved axis-separately
  (`moveWithCollision`), so heroes/mushrooms slide along walls. `validateTownLayout()` returns `[]` for the
  fixed town (unique cells/numbers/doors, no overlaps, everything in bounds, doors outside bodies).
- Rendering order: backdrop 0, weather-behind 12, fountain/houses/ground entities `100 + y` (houses use
  their front base `cy + 38`; players and shiitakes use their ground y; the red mushroom uses `y + 2`), so
  heroes south of a house draw in front of it and heroes behind its roof (backyard strip is decorative and
  blocked by the footprint) are occluded. Ground rings `100 + y - 2`, weather-front 1500, FX 1600, door
  prompt 1700, nameplates 1800, telegraphs/HP pips 1850, floating text 1900, chips 2100, flash banners
  2200, intro banner 2300.

## Constants & balance

| Constant | Value | Notes |
| --- | --- | --- |
| `HOUSE_COUNT` | 19 | houses 1..19 + 1 plaza = 20 lots |
| `TOTAL_ROUNDS` | 10 | red found ends the match early |
| `PICK_MS` | 10000 | pick-a-house timer per round |
| `FIGHT_MS` | 15000 | fight cap; remaining shiitake burrow at 0 for 0 points |
| `RED_MS` | 10000 | survive with the red mushroom alive |
| `INTRO_MS` | 1300 | round intro banner, no timers tick |
| `KNOCK_LOCK_MS` | 450 | knock animation/input lock beat |
| `FIGHT_END_MS` | 450 | beat after all shiitake die or time out |
| `ENDING_MS` | 900 | red bonus / red wipe / round-10 finish beat |
| `MAX_HP` | 5 | refilled at every new pick round and on respawn |
| `PLAYER_SPEED` | 220 px/s | normalized diagonals, 4-dir |
| `SPAWN_MS` | 2–4 shiitake | uniform inclusive via `randomShiitakeCount(rand)` |
| `SHIITAKE_HP` | easy 2 / normal 3 / hard 4 | difficulty changes HP only |
| `SHIITAKE_POINTS` | 20 | final swat blow only; burrow/timeout kills pay 0 |
| `RED_FINDER_BONUS` | 300 | = 15 shiitake kills; finder only; once |
| `RED_HP` | 3 | killing it wipes the killer's whole score to 0 |
| `CONTACT_WINDUP_MS` | 650 | telegraph bubble + filling bar; resets out of contact |
| `CONTACT_DAMAGE` | 1 heart | |
| `PLAYER_IFRAMES_MS` | 1300 | invulnerability after a hit |
| `RESPAWN_MS` | 1200 | KO → respawn at the plaza spawn |
| `SPAWN_INVULN_MS` | 1500 | invulnerability after respawn |
| `HURT_KNOCKBACK_SPEED` | 340 px/s | decays to 0 over 220 ms |
| `SHIITAKE_SPEED` / radius / range | 78 px/s / 16 / 38 px | contact range centre-to-centre |
| `SHIITAKE_STAGGER_MS` | 220 | after a hit; interrupts contact windup/attack |
| `RED_SPEED` / radius | 64 px/s / 20 | wanders its front garden + lane below |

### Swat table (`SWAT`, radial top-down hit zone around the hero's feet)

| Hero | Weapon | Damage | Cooldown | Reach (+8 px target pad) | Visual |
| --- | --- | --- | --- | --- | --- |
| Mario | Sword | 1 | 300 ms | 74 px | held sword swing + cyan slash arc |
| Luigi | Power Glove | 2 | 600 ms | 64 px | held glove thrust + blue shockwave |
| Peach | Heart Wand | 1 | 420 ms | 88 px | held wand wave + pink heart pulse ring |
| Daisy | Flower Hammer | 2 | 650 ms | 80 px | held hammer smash + gold petal shockwave |

- A swat hits **every** active shiitake (and the red mushroom) inside the radial reach, at most once per
  swing (per-target `hitIds`/`redHit`); swings are independent of facing; no friendly fire; holding the
  action key repeats on the cooldown. Harmless swats (pick phase, nothing in reach) animate and take the
  cooldown but deal no damage.
- **Balance:** 2–4 shiitake per wrong house, +20 each (max 80 per fight); the red bonus is 300 = 15 kills,
  bigger than any single fight and roughly 3–4 perfect rounds, but a 10-round match can yield up to 800
  shiitake points, so it is a huge swing rather than an automatic win if the other hero has been farming.
  Squishing the red mushroom wipes the killer's **cumulative** score to 0 (including any points from
  earlier rounds), gives nobody a bonus, ends the game immediately and leaves the other hero's score
  untouched (the winner can be a draw). If the finder squishes it, the finder keeps nothing. Pure score
  helpers `applyShiitakeKill`, `applyRedFound`, `applyRedWipe` return new maps and never mutate.

## Flow / state machine

Phases (`Phase`): `intro → pick → knock → fight → fightEnd → (intro … | ending → finish)` and
`knock → red → redBonus | redWipe → finish`. Every phase counts down `phaseTimeLeftMs` by clamped frame
delta (`MAX_FRAME_MS = 100`); `PHASE_MS` holds each length.

1. **Match start:** red house picked uniformly from 19 (`pickRedHouse`) and kept secret; scores 0; round 1
   intro (1.3 s, both heroes already standing at their plaza spawns, full hearts, timer held, banner
   `LITTLE HOUSES` / season tagline / `ROUND 1 / 10 · PICK A HOUSE!`). Every later round re-enters the same
   intro beat through `startRound()` with its own round number in the banner (`ROUND 2 / 10` … `ROUND 10 /
   10`) and with any leftover flash banner from the previous fight removed first.
2. **pick (10 s):** heroes move and knock. Near-door highlight: pulsing additive door glow + bouncing
   prompt chip `F: KNOCK!` (P1) or `Num 0: KNOCK!` (P2) above the house for the nearest uncleared house in
   reach (both players in reach → the closer one). Timer ticks in the last 3 s.
3. **Knock resolution (shared by real F/Num 0, pick-timeout auto-knock and debug `knockHouse`):**
   `resolveKnock(houseNumber, bySide)` requires `phase === 'pick'` and an uncleared house; marks the house
   cleared, faces the knocker toward the door, sets the 450 ms knock hop animation (`knockMs`), hides the
   prompt, plays the knock FX/SFX and enters **knock**. If the house is the red house: `redRevealed = true`
   and `finder = knocker` immediately.
   - **Pick timeout:** `pickRandomUncleared(cleared)` picks a random uncleared house; the credited side is
     the player closer to that door at expiry (`autoKnockSide`), exact ties → left side (P1).
     `TIME'S UP! · AUTO KNOCK!` banner, then the same `resolveKnock`.
4. **knock (450 ms):** inputs and movement for both players are locked; when it expires →
   `fight` (wrong house) or `red` (red house).
5. **fight (15 s):** `spawnShiitakePositions(house, count, rand, avoid)` places 2–4 shiitake at walkable
   spots around the knocked house (front garden / side strips / lane below), preferring ≥ 64 px from living
   heroes and ≥ 42 px apart, never inside house bodies/fountain/outside bounds. Shiitake chase the nearest
   living hero at 78 px/s (see detour below), collide with houses, telegraph contact for 650 ms (`!` bubble
   + filling bar) then deal 1 heart, knock back and set 1300 ms i-frames; the attacker recovers 420 ms.
   Hero KO → invisible/respawn timer 1200 ms → respawn at plaza with 5 HP + 1500 ms invulnerability, score
   kept. Kill = +20 to the final swatter, white hit flash, knockback, poof + `+20` float.
   - All active shiitake dead → `fightEnd` (450 ms beat, chip `NICE SWATTING!`).
   - Timer 0 → remaining active shiitake burrow (poof, 0 points), `TIME'S UP! · THEY BURROWED AWAY!`,
     `fightEnd`.
6. **fightEnd (450 ms) →** `startRound(round + 1)` (both heroes reset to plaza spawns, alive, 5 HP, timers
   cleared; cleared houses and scores persist) or, after round 10, **ending** (900 ms) with reason
   `10 rounds complete`.
7. **red (10 s):** the red mushroom (3 HP, harmless by contact) spawns in the knocked house's front garden
   (`redSpawnPoint`), hops and wanders nervously inside its front garden + lane box (`redWanderBounds`),
   with orbiting gold sparkles, pulsing target ring, HP pips and the hero-coloured `FOUND BY <NAME>!` chip.
   - **Timer expires with it alive:** `score[finder] += 300` (finder only), `+300 RED BONUS!` banner,
     float on the finder, red celebrates → **redBonus** (900 ms) → finish with
     `Red mushroom found by <Name>!`. No more rounds.
   - **Swatted to 0 HP (last hit's hero):** `score[killer] = 0`, no bonus for anyone, other score unchanged,
     `POINTS WIPED! · OH NO! <NAME> SQUISHED IT!`, `0 PTS!` float, red sad poof + burst → **redWipe**
     (900 ms) → finish with `Red mushroom squished by <Name>!`. Ends the match regardless of round; the
     engine recomputes the winner (may be a draw).

### Shiitake chase detour

Direct steering toward the nearest living hero can leave a mushroom pinned against the wall below the
house it just came out of, so when a step makes < 35 % of the expected progress the chaser starts a 520 ms
sidestep (`detourPlan` in `rules.ts`): probe half a radius ahead against the radius-expanded obstacle; if
blocked, slide along `x` toward the nearer left/right edge when under/above the house, or along `y` toward
the nearer top/bottom edge when beside a side wall; flip direction if the sidestep itself is blocked; resume
direct chase once distance to the hero drops by > 0.7 × step. Contact windups reset while staggered or
recovering.

## Seasons & weather

`resolveSeason(config.season)` per match (fixed season stays; `random` rolls one of four fresh on every new
instance / Play Again). Purely cosmetic: backdrop palette (grass, lawns, roads, hedges, plaza), house
dressing (winter snow caps/icicles/warm windows, spring vines/blossoms/flower boxes, summer ivy/highlights,
autumn fallen leaves/pumpkin), and delta-driven weather particles that wrap and pause with the scene:

| Season | Tagline | Palette | Weather |
| --- | --- | --- | --- |
| Spring | `SPRING · BLOSSOM SHOWERS` | fresh greens, pink blossoms | drifting pink/white petals + light blossom-pink rain streaks (front, subtle) |
| Summer | `SUMMER · SUNNY SPARKLES` | lush saturated greens | rising golden sun sparkles (additive) + 3 fluttering butterflies |
| Autumn | `AUTUMN · FALLING LEAVES` | golden grass, orange/red roofs decor | swirling orange/red/yellow leaves (behind + a few big front leaves) |
| Winter | `WINTER · SNOWFALL` | snow lawns, slate-blue roads | many small snowflakes + fewer big front flakes; snow-capped roofs, snowy trees/fences, warm yellow windows |

Weather is cosmetic only; it never changes hit zones, timings or AI.

## Art & presentation

- Single runtime-built 1280×720 backdrop per season (`lh-bg-<season>`): grass tufts, ring road + lanes with
  curbs/cobbles/dashes, 20 dressed lots, plaza paving, hedge border and seasonal road drifts.
- Six house palettes (red, blue, green, purple, orange, slate roofs with matching walls/doors/chimneys),
  each drawn as a blocky pitched-roof house with shingled stepped roof, ridge cap, chimney, door + porch
  roof, step, two framed windows, and seasonal dressing. Houses read clearly at 1280×720 and numbers 1–19
  are always legible on cream door badges.
- Heroes: 80 px tall (smaller than the platformer's 124 px so the town reads well), each with ground shadow,
  always-visible held weapon (sword / drawn blue power glove / heart wand / flower hammer), hero-tinted
  facing chevron, 80 px swing animation + weapon FX, invulnerability blink, white hurt flash, KO hide and
  respawn sparkle, and a `P1`/`P2` + hero-name chip above the head (the right chip lifts 20 px when both
  heroes stand together so they stay readable). Dead heroes hide sprite, weapon, cue, shadow and chip.
  All four base sprites are canonically right-facing; body & held weapon flip with facing (`flipX`), and
  the held weapon sits at the hero's feet-relative rest pose, mirrored on the left.
- Shiitake: 64×60 canvas (57×52 displayed) warm-brown spotted cap, tan stem, angry brows/eyes, dark feet,
  waddle-hop bob, HP pip blocks, white hit flash, `!` bubble + filling windup bar (yellow → red > 70 %),
  knockback squash and poof/`+20` on death.
- Red mushroom: 96×92 canvas (77×72 displayed) vivid red cap with white block spots, big cute eyes, rosy
  cheeks, little arms, tan stem/feet; golden target ring, three orbiting additive sparkles, 3 red HP pips,
  happy hops when celebrating, sad shrink/spin poof when squished.
- SFX (`sfx.ts`): optional WebAudio synth, all calls try/catch-guarded and fail silent; `close()` on
  destroy closes the AudioContext.

## Debug hook (dev only)

`window.__littleHousesDebug` exists only when `import.meta.env.DEV`; it is installed at `create()` and
deleted in `teardown()` if still ours. Absent from production builds (bundle grep verified). All methods
drive the real code paths and return `false` when not applicable/ended/destroyed.

```ts
interface LittleHousesDebugApi {
  snapshot(): LittleHousesLiveSnapshot | LittleHousesBootSnapshot;
  knockHouse(houseId: number, byHero?: PlayerId): boolean;   // pick phase only; byHero defaults to leftHero
  placePlayer(hero: PlayerId, x: number, y: number): boolean; // living active hero -> nearest walkable spot
  damageShiitake(id: number, amount: number, byHero: PlayerId): boolean;
  damageRed(amount: number, byHero: PlayerId): boolean;       // red phase only
  setPhaseTimeLeft(ms: number): boolean;                      // clamp 0..PHASE_MS[phase]
}
```

- Live snapshot (`{ phase, round, phaseTimeLeftMs, resolvedSeason, leftHero, rightHero, sides, scores, hp,
  maxHp, redHouseId, redRevealed, finder, houses, players, shiitakes, redMushroom, lastReason, input, paused,
  ended, difficulty }`):
  - `houses`: 19 × `{ number, col, row, x, y, doorX, doorY, cleared, isRed }` (`x/y` = lot centre).
  - `players`: the two active players in side order `[{ id, side, tag, x, y, hp, score, alive, facing,
    attacking, cooldownMs, invulnMs, knockMs, respawnMs, weapon, heldVisible, heldTexture, flipX }]`
    (`x/y` = feet/ground position; `hp` 0 while dead).
  - `shiitakes`: `[{ id, x, y, hp, maxHp, state: 'active' | 'dying', facing, contact: Record<PlayerId, number> }]`.
  - `redMushroom`: `{ x, y, hp, maxHp, alive }` or `null` (remains with `alive: false` during the wipe beat).
  - `scores`/`hp`/`maxHp`: all four hero keys, inactive zero.
  - `input`: `{ held: string[], left: SideInput, right: SideInput }` (`{ up, down, left, right, action }`).
- Booting/destroyed snapshot: `{ phase: 'booting' | 'destroyed', paused, ended, resolvedSeason, leftHero,
  rightHero, sides, roster }` (season and roster are resolved before Phaser finishes booting, so the initial
  HUD already shows 0 points, 5/5 hearts and `00:10`).

## Pause, lifecycle, fallback

- `index.ts` mirrors the platformer lifecycle: `create()` pushes `initialHud(roster)` synchronously, loads
  Phaser + scene with dynamic `import()`, constructs the scene with the resolved season and roster, and
  exposes `{ pause, resume, destroy }`. `pause()`/`resume()` pause/resume the Phaser scene (all timers, AI,
  weather, FX, chip/intro animation and the round clock are delta-driven inside `update()`, so they freeze;
  held keys clear on the scene PAUSE event and blur). `destroy()` is idempotent: removes the debug hook,
  detaches input, destroys scene objects/FX/particles, calls `game.destroy(true)`, releases the captured
  Phaser 3.90 `visibilitychange` listener(s) and restores `window.onblur`/`window.onfocus`, closes SFX.
- Boot failure: mount-local blocky "GAME FAILED TO START" card plus cache-busted retry of a failed scene
  chunk on the next Start (same pattern as the platformer).
- Engine pause (`P`, `Esc`, HUD Pause/Resume), blur auto-pause, `beforeunload` guard, results, Play Again
  (new instance: fresh red house, new season roll if random, round 1, 0 scores, 5 HP, no cleared houses,
  same config/roster) and Change Settings are all owned by the engine.

## Tests

`npm test` → **168 tests** passing: 31 `src/engine/config.test.ts` + 9 `src/engine/registry.test.ts`
(registry order `['platformer', 'little-houses']`, platformer metadata untouched, Little Houses metadata/
sideKeys/controls/rows/hint) + 88 `src/games/platformer/rules.test.ts` (untouched) +
**40 `src/games/little-houses/rules.test.ts`**. The 40 new pure tests cover: 20-lot grid/19 unique numbered
houses/plaza cell/numbering skip/layout validation/lookup+variants; spawns walkable & fountain; movement
blocking/sliding, bounds clamping, nudge, 4-dir + normalized diagonals, facing, physical key mapping per
side/hero; season resolution + copy; uniform red-house pick; nearest uncleared house in radius, cleared
exclusion, tie-break; action outcome per phase (knock/puff/swat/none); knock lock + outcome; auto-knock
random uncleared + closer/tie credit; timings/rounds 1..10/HUD clock/chip copy/contact windup/contact
progress; HUD builder (all four keys, inactive zeros); shiitake count endpoints/range, HP per difficulty,
spawn positions walkable/clear/spread + door-camping fallback, red spawn/wander bounds, detour planning;
swat table, radial hit test, kill points, balance (+300 = 15 kills, single-fight bounds), score outcomes
for kills/found/wipe, and ending reasons.

## Browser QA summary (dev :5199 + preview :4195, headless Chromium `--enable-gpu --use-angle=gl`)

- `npm run typecheck` clean; `npm run build` OK (only the known Phaser chunk-size warning); `dist/` grep for
  `__minigameDebug|__platformerDebug|__littleHousesDebug|setEnemyFuse` → no matches.
- Lobby: 2 game cards; platformer default unchanged (ROUND LENGTH visible, 3 rows, Jump labels); Little
  Houses hides ROUND LENGTH, 2 rows per active hero, correct hint; switching back restores ROUND LENGTH.
- Seasons: fixed spring/summer/autumn/winter runs show distinct palettes, snowy roofs, weather particles
  (≈3000 changed pixels in 0.45 s while playing; 0 pixel change across 0.7 s while paused); random season
  rolled 4 different seasons over 4 Play Again runs.
- Real keys: P1 WASD + F and P2 arrows + Num 0 move 4-dir, slide on house walls (stops at `x = 69` left of
  house 6), clamp to bounds; near-door prompt appears only in range; P1 and P2 both knocked houses with
  their real action keys; simultaneous F + Num 0 resolved exactly one house; cleared house re-knock puffed
  without resolving; all ten mapped codes are `preventDefault`ed while playing, `P`/`Esc` and Ctrl chords
  are not.
- Fight: wrong house spawned 2–4 shiitake (normal HP 3, hard HP 4); real swats verified for Mario (sword,
  1 dmg, 300 ms cd, +20 per kill, 2 kills = +40), Luigi (glove, 2 dmg −2, 600 ms cd, press inside cd blocked, second swing hit two in reach and killed one for +20),
  Peach (wand pulse, 1 dmg, 420 ms cd, blocked presses inside cooldown), Daisy (hammer, 2 dmg, 650 ms cd,
  2 kills = +40); contact windup → 1 heart + 1300 ms i-frames (hits ≈ 1.95 s apart when re-placed in
  contact) → KO (held hidden, respawnMs 1200) → respawn at plaza with 5 HP and 1500 ms invulnerability;
  fight timeout burrowed 4 shiitake for 0 points; shiitake chase reaches heroes from every tested house
  (detour fix verified across rows 0–3); rounds 1→10 with resets and persistent cleared houses; 10-round
  auto-timeout smoke finished with `10 rounds complete`, reason shown, kicker `ROUND COMPLETE · HARD ·
  WINTER` (no duration).
- Red flows: P1 (Peach) knocked the red house with real F → `finder = peach`, red phase 10 s, 0 shiitake;
  timer expiry → Peach +300 only, `Red mushroom found by Peach!`, results `WINNER: PEACH`; P2 (Daisy)
  knocked the red house with real Num 0 → Daisy hammer (2) + Daisy hammer again (real, 2 kills) → Daisy's
  20 points wiped to 0, Mario's 40 kept, `Red mushroom squished by Daisy!`, results `WINNER: MARIO`; red
  contact never hurt a hero sitting on it (hp 5, invuln 0); auto-knock at pick timeout credited the closer
  player each round (tie → P1) and auto-knocking the red house credited the finder correctly (P2 closer →
  Daisy +300; tie at the same spot → P1 Peach +300).
- Robustness: P / Esc / HUD Pause freeze timer, AI, red movement and pixels (pixel diff 0) and resume
  continues; blur auto-pauses; Play Again resets round/scores/HP/cleared/red house with same roster &
  season; visibility `visibilitychange` listeners stay 1 (lobby/results) ↔ 2 (playing) across replays and
  return to 1 after Quit/destroy; Quit mid-fight and mid-red leave no hook and lobby starts cleanly.
- Preview build: all three debug hooks undefined in lobby and in play; lobby/controls/ROUND LENGTH hidden
  work; real movement + timer countdown + auto-knock fight with real AI damage works; 0 console
  errors/warnings/404s in dev and preview runs.

Screenshots from the QA run live in `/tmp/opencode/b6-*.png` (lobby, four seasons, intro banner, door
prompt, knock beat, fights, red phase/bonus/wipe, results, paused states, production run).

## Deviations, shortcuts & known limitations

- **Hero height 80 px** (within the requested 76–92 px) and weapon grip/pose data are town-scale
  approximations of the platformer's held-weapon system; the swing FX are separate one-shot arcs/rings
  while the held weapon animates in place.
- **Winter roofs** show a blocky snow cap over the upper roof half with the lower shingles still visible
  (a deliberate readable compromise); row 3 houses have a shallower red-mushroom wander box (28 px tall)
  because the bottom play bound cuts the lane short — it still wanders/hops sideways across the full
  172 px width.
- **Row 3 knock prompt**: prompts sit above the roof (`house.y - 68`), so for row 0 they appear in the top
  road strip and for rows 1–3 over the lane above; always on-screen.
- **No projectile**: Peach's swat is a radial heart pulse (as specified), not a projectile.
- **Shiitake AI** is direct chase plus wall detour (no full pathfinding). In open lanes and around every
  house it reaches the heroes; a hero standing in a spot reachable only by a very long maze-like detour
  could still make a mushroom pause before it flips detour direction.
- **Random draws** use `Math.random` (no seeded match RNG); deterministic tests inject `rand`. The red
  house is rolled once per match and never re-rolled by Play Again inside the same instance (Play Again
  creates a new instance and rolls a fresh one).
- **Boot-failure card** was not exercised in a browser (would need a forced chunk failure); the code path
  is a direct copy of the platformer's verified pattern.
- **P2 needs a numpad** for `Numpad0` (same limitation as the platformer); internal-audio SFX could not be
  listened to in headless QA (all SFX calls are try/catch-guarded and ran without console errors).
- `dist/` was rebuilt by `npm run build` as part of verification; no source outside
  `src/games/little-houses/**`, `src/engine/registry.ts`, `src/engine/registry.test.ts` and this doc was
  modified. README, AGENTS.md, ENGINE_CONTRACT.md and PLATFORMER.md were intentionally left for the docs
  sync.
