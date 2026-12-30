- similar to little houses minigame
- grid of 8 houses, containing green or red mushrooms
- no combat, just knock on door and collect the mushrooms -> attacking drops player to 0 points
- after knocking, mushrooms spawn, players must come and wait 1 sec per mushroom
- 4 rounds
- new characters, add to all existing games (including their cars, weapons etc):
  - bowser
  - waluigi

# Mushroom Hunt — implementation notes

Minigame 4 of Block Bros. Minigames (`id: 'mushroom-hunt'`, registered fourth in `src/engine/registry.ts`,
after Gold Mountain). Two players share one keyboard in a cozy blocky neighborhood of **8 numbered houses**
(4 × 2 grid) with gardens, picket fences, a central boulevard + plaza and four cosmetic seasons, shown from a
near-top-down 3/4 camera on a fixed 1280×720 single screen. Code lives in `src/games/mushroom-hunt/` and owns
everything inside the 16:9 mount.

## Files

| File | Role |
| --- | --- |
| `index.ts` | `mushroomHuntGame: MinigameDefinition` (metadata, `usesRoundLength: false`, `usesDifficulty: false`, `usesSeason: true`, `sideKeys`, 6-hero `controls`, Node-import-safe `create`), season resolution once per match, lazy Phaser + scene import, boot-failure card + cache-busted chunk retry, Phaser 3.90 visibility-listener leak cleanup, dev-only `window.__mushroomHuntDebug` |
| `rules.ts` | Pure constants + helpers: 8-house grid, collision, seasons, phases/timers, HUD helpers, stash generator (2–3 per house, 60/40 colors, guaranteed red + green per round), score helpers (collect +10/+20, attack wipe), knock tracker/action resolution (`promptHouse`/`resolveAction`), collect step (`stepCollection`, `collectEndReason`, `waitLabel`), mushroom spawn spots, input sides, intro/prompt copy |
| `rules.test.ts` | 53 pure tests (grid/layout/collision, seasons, stashes, scoring/penalty/winner, knock rules + attack reasons, phases/rounds/HUD, 1 s collection wait/sticky/ties/reset, spawn spots, input/hints) |
| `art.ts` | Procedural runtime canvas art: seasonal 1280×720 backdrop (ring road, boulevard, cobble lanes, 8 lots with lawns/gardens/fences/backyards, plaza + blocky mushroom mosaic + decorative planters, seasonal trees/dressing), 8 house palettes × 4 seasons (roof sign board, door, windows, flower boxes, snow caps), open-door overlay, door glow, 6 blocky hero sprites, green/red mushrooms, FX (star, puff, swat arc, spark), weather sprites |
| `scene.ts` | `MushroomHuntScene` (Phaser.Scene): phase machine, input, players, houses, mushrooms, 1 s collect ring/bar, attack penalty FX, weather, chips/banners, HUD push, debug methods |
| `sfx.ts` | Try/catch-guarded WebAudio synth SFX (start chime, knock, door open, spawn, collect start, green/red collect dings, penalty, round end, no-knock, tick, time up), `close()` on destroy |

No image files are loaded at runtime (all six heroes — including Mario and Luigi — are self-contained
procedural blocky sprites), no new dependencies, no external assets or network.

## Lobby metadata & controls

```ts
id: 'mushroom-hunt', title: 'Mushroom Hunt',
usesRoundLength: false, usesDifficulty: false, usesSeason: true,
sideKeys: {
  left:  { move: 'W A S D', jump: '', attack: 'F' },
  right: { move: '← ↑ ↓ →', jump: '', attack: 'Num 0' },
},
controls: {
  mario:   { move: 'Move', jump: '', attack: 'Knock' },
  luigi:   { move: 'Move', jump: '', attack: 'Knock' },
  peach:   { move: 'Move', jump: '', attack: 'Knock' },
  daisy:   { move: 'Move', jump: '', attack: 'Knock' },
  bowser:  { move: 'Move', jump: '', attack: 'Knock' },
  waluigi: { move: 'Move', jump: '', attack: 'Knock' },
},
```

- ROUND LENGTH and DIFFICULTY are hidden in the lobby while Mushroom Hunt is selected; SEASON stays visible
  (Random default / fixed, resolved once per match and kept for all four rounds). Difficulty and
  `config.durationSec` are ignored. Results kicker: `ROUND COMPLETE · <SEASON>` (e.g. `ROUND COMPLETE · SPRING`;
  no duration, no difficulty).
- Controls cards show two rows per active hero: `W A S D` Move + `F` Knock (P1), `← ↑ ↓ →` Move + `Num 0`
  Knock (P2). Hint: `P1 left keys: W A S D + F · P2 right keys: ← ↑ ↓ → + Num 0 · P2 gets the other hero.`
- **Input (physical `event.code`, capture-phase window listeners):** P1 left side = `KeyW` `KeyA` `KeyS` `KeyD`
  move, `KeyF` action; P2 right side = `ArrowUp` `ArrowDown` `ArrowLeft` `ArrowRight` move, `Numpad0` action.
  The sides map to `config.leftHero` (P1) and `config.rightHero` (P2); any ordered pair of the six heroes works
  (30 rosters). Movement keys are level-held; action keys are **edge-triggered** on fresh keydown
  (`event.repeat` ignored) and processed once per frame in arrival order (left before right on a same-frame
  tie), so holding or double-tapping F / Num 0 can never repeat-fire an attack.
- While the scene is active, keydown ignores `ctrlKey/metaKey/altKey` chords and calls `preventDefault()` on
  the ten mapped codes only. `P` and `Escape` are never read or prevented by the game (engine pause). Held
  keys and queued action presses are cleared on scene pause, window blur and shutdown. Nothing is recorded or
  prevented while paused.
- Movement is 4-directional at 230 px/s; diagonals are normalized (each axis × 1/√2). Facing flips with the
  last horizontal direction (P1 starts facing right, P2 facing left). Collision is circle-vs-expanded-rect
  axis-separated sliding against the 8 house bodies + play bounds.
- **Action key rule (core):** F / Num 0 is a valid, safe **knock** ONLY when pressed during `knock` phase, within
  `KNOCK_RADIUS = 52` px of a **closed** house's door, by a hero who has **not knocked yet** that round. In every
  other situation it is an **attack**: away from any door, a second press (including at the house the hero just
  knocked), at an already-opened house, or at any time during `intro` / `collect` / `noKnock` / `roundEnd`.
  Attacking never collects mushrooms.

## Roster & HUD

- HUD via `ctx.updateHud`: `timeLeftMs` = knock/collect phase clock (`00:10` → `00:00` in knock; `00:20` →
  `00:00` in collect; `intro` shows the full knock clock `00:10`; `noKnock`/`roundEnd` show `00:00`),
  `score`/`hp`/`maxHp` keyed by all six heroes (inactive zero; active heroes 5/5 hearts — no damage exists).
  HUD pushes happen every frame and immediately after knock/collect/penalty changes.
- Final result: `makeResult(score, hp, maxHp, { leftHero, rightHero }, '4 rounds complete')` called once after
  round 4's result beat. Winner = higher cumulative score, equal = draw (engine standard; no `trustWinner`).
- In-canvas UI: top-left season chip `SPRING · BLOSSOM SHOWERS` / `SUMMER · SUNNY SPARKLES` /
  `AUTUMN · FALLING LEAVES` / `WINTER · SNOWFALL`; top-centre persistent round chip
  `ROUND n / 4 · GET READY!` / `KNOCK A DOOR!` / `COLLECT MUSHROOMS!` / `NO KNOCKS!` / `ROUND DONE!`;
  four round-progress chips `R1`–`R4` at top right (done = green, current = season accent, upcoming = dim);
  second-row status pill during `knock` (`P1: KNOCK A DOOR! · P2: KNOCK A DOOR!` → `P1 KNOCKED #3 · P2: KNOCK
  A DOOR!` → …) and `collect` (`3 LEFT · WAIT 1s AT EACH MUSHROOM!` / `3 LEFT · STAND NEXT TO A MUSHROOM!`);
  near-door prompt chips `F: KNOCK!` / `Num 0: KNOCK!` with pulsing additive door glow, shown **only** when
  that hero has a valid safe knock (hidden for knocked heroes, opened houses and outside knock phase);
  `OPEN!` sign on opened houses (depth 2050, on the roof below the number badge); P1/P2 + hero-name plates
  above heads (right plate lifts 22 px when both heroes are close so names stay readable).
- Prompt placement: preferred above the roof (`house.y - 92`); when that rect would overlap the season/round/
  status chips or the R1–R4 chips, the prompt drops below the door (`doorY + 32`) so it stays readable and
  never sits under a chip.
- Intro banner (depth 2300, fades in/out during the 1.5 s `intro`): title `ROUND n / 4 · MUSHROOM HUNT!`,
  season tagline, `P1  W A S D + F  KNOCK!`, `P2  ARROW KEYS + NUM 0  KNOCK!`,
  `F / NUM 0 AT A DOOR = KNOCK` and `ANYWHERE ELSE = ATTACK! YOUR SCORE = 0!` (arrow keys spelled out; no
  thin arrow glyphs in hints).
- Transient flash banners (depth 2200 at y = 392, delta-driven, cleared on round start): `COLLECT! · WAIT 1s AT
  EACH MUSHROOM!`, `HOUSE #n OPEN!` + `k MUSHROOMS!` floaters at the house, `NO ATTACKING! · POINTS WIPED!
  <NAME> · <reason>`, `ROUND n DONE! · P1 <NAME> <score> · P2 <NAME> <score>`, `NO KNOCKS! · NO MUSHROOMS THIS
  ROUND!`, `TIME'S UP! · k MUSHROOMS GONE · 0 PTS`.
- Attack penalty feedback: hero swats (lunge + tilt) with a red/white swat-arc sprite, red tint flash, 420 ms
  full-screen red flash (alpha up to 0.3), floating `-<lost> PTS!` (or `0 PTS!` when they had nothing) above the
  hero, `NO ATTACKING!` banner naming the hero and reason (`NOT AT A DOOR` / `ONE KNOCK PER ROUND` / `HOUSE
  ALREADY OPEN` / `KNOCK ONLY IN KNOCK TIME`), camera shake, sad descending SFX, HUD score → 0 immediately.

## House grid & layout (fixed 4 × 2)

- `COL_X = [190, 490, 790, 1090]`, `ROW_Y = [136, 556]`: top row houses **1–4**, bottom row houses **5–8**
  (reading order). All houses face south (door on the front/south wall, at `house.y + 52`).
- House collision footprint `HOUSE_BODY = { halfW: 62, top: -78, bottom: 40 }` (124 × 118 roof + wall);
  door point `DOOR = { dx: 0, dy: 52 }`; `KNOCK_RADIUS = 52`. A 15 px hero stands right in front of the wall
  (`doorY + 24` max approach from the south) and is inside knock reach.
- Lots: top row `y 34..256`, bottom row `y 444..684`, each `x = house.x ± 118`. Each lot has a mown lawn,
  picket-fenced backyard strip (bottom row: little trees peeking above the roof), stepping stones from the
  door, flower beds, mailbox, picket fence with gate gap and side hedges. All of it is decorative; only the
  8 house bodies are solid (`OBSTACLES` = 8 rects). The two plaza planters are decorative too (heroes never
  get stuck on the central routes).
- Roads: 22 px ring road around the screen, a 124 px central boulevard (`y 300..424`) with dashed line, three
  44 px cobble lanes at `x = 340 / 640 / 940` connecting boulevard to top/bottom, and the plaza
  (`x 448..832, y 286..438`) with checker tiles, a blocky mushroom mosaic and planters at its top corners.
- Spawns on the plaza: P1 `(604, 368)`, P2 `(676, 368)`; P1 faces right, P2 faces left. The straight lanes
  left/right along the boulevard and up at `x = 490 / 790` to houses 2 and 3 are free of obstacles. Bottom-row
  doors (5–8) are on the south side: heroes walk around their house through the 56 px side strips or along
  the lower garden lane.
- `validateHouseGrid()` returns `[]`: 8 unique cells/numbers/variants, bodies in bounds and non-overlapping,
  doors in bounds and outside all bodies, fronts reachable, spawns free and on the plaza.
- Rendering order: backdrop 0, weather behind 12, houses & ground entities `100 + y` (houses use their front
  base `house.y + 40`; players use feet y; mushrooms use ground y), weather front 1500, FX 1600, prompts 1700,
  nameplates 1800, collect ring/bar 1850, wait labels 1880, floating text 1900, `OPEN!` signs 2050, chips 2100,
  flash banners 2200, intro banner 2300, red penalty flash 2400.

## Constants & balance

| Constant | Value | Notes |
| --- | --- | --- |
| `HOUSES` / `HOUSE_COUNT` | 8 | 4 columns × 2 rows, numbered 1–8 |
| `TOTAL_ROUNDS` | 4 | always four rounds; no early finish |
| `INTRO_MS` | 1500 | intro banner; no timer/input effects |
| `KNOCK_MS` | 10000 | knock phase timer |
| `COLLECT_MS` | 20000 | collect phase timer |
| `NO_KNOCK_MS` | 900 | `NO KNOCKS!` beat when nobody knocked |
| `ROUND_END_MS` | 1000 | `ROUND n DONE!` beat before next round / results |
| `MUSHROOM_WAIT_MS` | 1000 | per-mushroom wait to collect |
| `MUSHROOM_SPAWN_MS` | 320 | pop-in time (`spawning` → `ready`) |
| `KNOCK_HOP_MS` | 260 | hero hop when a knock registers |
| `ATTACK_SWING_MS` | 420 | attack swat / red flash / penalty flash length |
| `KNOCK_RADIUS` | 52 px | around a closed door for a valid knock |
| `COLLECT_RADIUS` | 40 px | hero-to-mushroom centre distance to start/keep collecting |
| `MUSHROOM_RADIUS` | 17 px | spawn validity radius |
| `PLAYER_SPEED` | 230 px/s | normalized diagonals, 4-dir |
| `MAX_HP` | 5 | full hearts always; no damage |
| `GREEN_POINTS` / `RED_POINTS` | 10 / 20 | cumulative across rounds |
| `STASH_MIN` / `STASH_MAX` | 2 / 3 | mushrooms per house, rolled per round |
| `RED_ROLL_THRESHOLD` | 0.4 | 60 % green / 40 % red per mushroom, then ≥1 red and ≥1 green per round |

- **Stash generation (`generateRoundStashes(rand)`):** for each house in number order rolls a count (2 or 3 via
  `randomStashCount`) then that many colors (red if `rand() < 0.4`, else green). After generation the round is
  forced to contain at least one red (last mushroom of the last house if none) and at least one green (first
  mushroom of the first house if none), so both colors and both scores always appear. Total 16–24 mushrooms
  per round. Stashes are hidden until a house is opened; a fresh set is rolled for every round (and every new
  match / Play Again).
- **Mushroom spawn spots (`spawnMushroomPositions`):** 12 candidate offsets in the house's front garden below
  the door (`y + 64..98`, `x ± 80`), shuffled with `rand`; prefers ≥ 58 px from both heroes and ≥ 40 px apart,
  relaxing in passes; always yields the requested 2–3 walkable spots (never inside a house body, planter or
  outside bounds).

## Flow / state machine

Phases: `intro → knock → collect → roundEnd → (intro of next round | finish)`, plus `knock → noKnock → (intro |
finish)` when nobody knocked. `PHASE_MS` holds each length; `phaseTimeLeftMs` ticks down by clamped frame
delta (`MAX_FRAME_MS = 100`). Timer expiry is processed before input each frame.

1. **Round start (`startRound(round)`):** round number set; knocks reset (`{ left: null, right: null }`);
   previous round's mushrooms destroyed; flash banners cleared; all 8 houses closed (open overlay and `OPEN!`
   sign hidden, badge restored, wobble/tint reset); stashes regenerated; both heroes reset to their plaza spawn
   with 0 knock counters and 0 timers (cumulative scores and cumulative attack-penalty counts persist);
   intro banner shows `ROUND n / 4 · MUSHROOM HUNT!`; `intro` 1.5 s; start chime.
2. **intro (1.5 s):** movement, action keys and timers are inert except countdown; HUD shows `00:10`.
3. **knock (10 s):** heroes move; closed-house doors show prompt + glow for heroes who may still knock. A valid
   action press calls `registerKnock(side, houseNumber)`:
   - records `knocks[side] = n`, `knockedHouse = n`, `knockCount += 1`, hero hops, faces the door;
   - marks the house opened (`opened = true`, `knockedBy = hero`), wobbles it 320 ms, shows the warm open-door
     overlay and `OPEN!` sign, sparks + `HOUSE #n OPEN!` / `k MUSHROOMS!` floaters, knock + door + spawn SFX;
   - immediately spawns that house's stash mushrooms in its front garden (`spawning` 320 ms → `ready`);
   - if **both** players have knocked now (same or different houses), the knock phase ends immediately and
     `collect` begins (`COLLECT!`, `collectStart` SFX, 20 s clock). A single knock never ends knock early: the
     knocked hero keeps walking but gets no prompt, and further action presses are attacks.
   - **Knock timer hits 0:** at least one knock → `collect` begins with whatever spawned; zero knocks →
     `noKnock`.
4. **collect (20 s):** spawned mushrooms are collectible through `stepCollection` (see below). Hero standing
   within 40 px of a ready mushroom starts a 1 s wait; the mushroom shows a blocky progress ring around it,
   a progress bar above it and a wait label (`WAIT 1s!` → `0.9s` → … → `0.0s`) coloured by the collector's
   hero colour. On completion (`progressMs >= 1000`): `+10` green / `+20` red is added to that hero's cumulative
   score, star/puff burst + coloured `+10`/`+20` floater + ding SFX + HUD update; the mushroom becomes
   `collected` (sprite hidden, stays in debug list). Collection does not use the action key.
   - Collect ends as **all collected** as soon as no `spawning`/`ready`/`collecting` mushroom remains → `roundEnd`.
   - Collect timer 0 (or `forceRoundEnd`) → every remaining `spawning`/`ready`/`collecting` mushroom becomes
     `gone` for 0 points (puff + `TIME'S UP! · k MUSHROOMS GONE · 0 PTS` banner + time-up SFX) → `roundEnd`.
   - Attacking does not stop or block collecting; after a wipe a hero simply continues earning from 0.
5. **noKnock (900 ms):** zero-knock timeout. `NO KNOCKS! · NO MUSHROOMS THIS ROUND!` banner, no house opened, no
   mushrooms spawned, scores unchanged, round still consumed. Then next round intro, or finish after round 4.
6. **roundEnd (1000 ms):** `ROUND n DONE!` banner with both cumulative scores (`P1 <NAME> <score> · P2 <NAME>
   <score>`), round-end fanfare; HUD clock 0. When the beat expires: round < 4 → `startRound(round + 1)`;
   after round 4 → finish. Other heroes' keys stay inactive; a stray action press during either beat is an
   attack (`wrong-phase`) and wipes that hero's cumulative score.
7. **finish:** once after round 4's result beat: `makeResult(score, hp, maxHp, roster, '4 rounds complete')`
   (higher cumulative score wins, tie = draw). The engine destroys the instance on results, which removes the
   dev hook until Play Again creates a fresh instance (round 1, 0–0, fresh stashes, season re-rolled if Random).

### Collection rules (`stepCollection(players, mushrooms, dtMs)` in `rules.ts`)

- Only `ready` / `collecting` mushrooms participate; `spawning`, `collected`, `gone` are returned untouched.
- **Sticky collector:** a hero already collecting keeps that mushroom while they stay within 40 px, even if
  the other hero walks closer. Step out of range → that mushroom resets to `ready` with `progressMs = 0`,
  `collectorId = null`; walking back in restarts from 0.
- **Matching free heroes:** build all in-range (free hero, ready mushroom) pairs, sort by distance ascending,
  ties → left/P1 first, then lower mushroom id; greedily assign. Each hero works on at most one mushroom and
  each mushroom has at most one collector; a lone hero always starts on their nearest in-range mushroom.
- Progress adds `max(0, dt)` clamped to 1000 ms; reaching ≥ 1000 ms emits a `collected` event and marks the
  mushroom `collected`. The function is pure (never mutates inputs, returns fresh arrays), handles
  zero/negative/NaN dt and empty player lists.

### Attack penalty (core rule)

`resolveAction(phase, knockedHouse, x, y, opened)` returns `{ kind: 'knock', houseNumber }` or
`{ kind: 'attack', reason }` with reasons checked in order: `wrong-phase` (not knock phase), `already-knocked`
(hero already knocked this round), then a closed door within 52 px → knock; else `house-open` (an opened
house's door is in reach) or `no-door`. Every attack calls `registerAttack(side, reason)`:
`score = applyAttackPenalty(score, hero)` (that hero's whole **cumulative** score → 0; other hero unchanged;
works when the score is already 0), `attackPenalties += 1`, `lastPenalty = { hero, side, reason, lostPoints,
scoreBefore, round }`, `lastReason = "<Name> attacked (<reason>) — points wiped to 0!"`, swat + red flash +
banner + floater + sad SFX (see HUD section). `applyAttackPenalty` returns a new score map. Because knocks are
the only safe action presses, scoring points and then pressing F / Num 0 at the wrong moment always costs
everything earned so far.

## Seasons & weather (cosmetic)

`resolveSeason(config.season)` once per match in `create()`; the same season applies to all four rounds
(`random` rolls a fresh season per instance / Play Again). Season changes only palette, backdrop dressing,
house dressing and weather particles — never timings, hit zones or scoring. Weather is delta-driven and
freezes with pause/blur/teardown.

| Season | Tagline | Palette | Weather |
| --- | --- | --- | --- |
| Spring | `SPRING · BLOSSOM SHOWERS` | fresh greens, blossom flowers, vines on eaves | 24 drifting petals (back) + 12 subtle rain streaks (front) |
| Summer | `SUMMER · SUNNY SPARKLES` | lush saturated greens, sunflowers/leaf sprigs on roofs | 26 rising golden sun sparks + 5 big additive sparks (front) + 3 fluttering butterflies |
| Autumn | `AUTUMN · FALLING LEAVES` | golden grass/lawns, leaf piles, orange roof tufts, pumpkins | 24 swirling leaves (back) + 5 big leaves (front) |
| Winter | `WINTER · SNOWFALL` | snow lawns, slate roads, snow caps/icicles on roofs, warm windows, snow drifts | 46 snowflakes (back) + 12 big flakes (front) |

## Art & presentation

- **Backdrop (`mh-bg-<season>`, 1280×720, built once per match):** grass with blocky tufts/flowers, ring road
  with curb + dashes, boulevard with dashed centre line, three cobble lanes, 8 dressed lots, plaza with
  checker tiles + blocky mushroom mosaic + decorative planters, seasonal margin trees and season dressing
  (petals/flower clumps, daisies, leaf piles, snow drifts/snow-capped curbs and lot corners).
- **Houses (`mh-house-<season>-<0..7>`, 184×150 canvas, origin bottom-centre at the wall base):** 8 distinct
  palettes (red, blue, green, purple, orange, teal, pink, yellow roofs with matching doors/accents), blocky
  stepped shingle roof with ridge cap + chimney, roof sign board (the Phaser number badge `1..8` sits on it),
  front wall with trim/shade/brick lines, two framed windows with flower boxes (or snow), door with porch
  canopy + step, seasonal roof dressing (winter snow cap + icicles + chimney snow; spring blossom clusters +
  vines; summer leaf sprigs; autumn leaves + pumpkins). Open houses overlay a warm doorway (`mh-door-open`)
  and an `OPEN!` sign.
- **Heroes (`mh-hero-<id>`, 20×32 grid at 4 px cells = 80×128; Bowser 24×32 = 96×128):** all six are
  self-contained blocky sprites displayed 82 px tall (Bowser 86 px): Mario cyan cap with white **M**, cyan
  shirt, purple overalls, white gloves, mustache; Luigi orange cap with white **L**, orange shirt, blue
  overalls; Peach blonde hair, crown, pink dress, blue brooch; Daisy brown hair, flower crown, orange dress;
  Bowser bulky with cream horns, red mane, orange body, green spiked shell rim, yellow belly, spiked cuffs;
  Waluigi purple cap with yellow **Γ**, lanky purple body, dark overalls, pink nose, zigzag mustache. Each
  has ground shadow, hero-coloured facing chevron, `P1`/`P2` + name plate, hop on knock, swat lunge/tilt +
  red tint on attack, idle walk bob.
- **Mushrooms (`mh-mush-green` / `mh-mush-red`, 64×64 canvas displayed 46 px):** blocky outline, green cap
  with cream spots / red cap with white spots, highlight + shade, big cute eyes with pupils/sparkle, blush,
  smile, tan stem with shade, little brown feet, growing pop-in, gentle idle wobble/bob + orbiting sparkle.
- **SFX (`sfx.ts`):** optional WebAudio synth, every call try/catch-guarded and fail-silent; `close()` on
  destroy closes the AudioContext. Sounds: start chime, knock, door open, spawn, collect start, collect green
  (two-note ding), collect red (higher jackpot), penalty (descending buzzer), round end fanfare, no-knock womp,
  tick (last 3 s, higher on the last second), time up.

## Debug hook (dev only)

`window.__mushroomHuntDebug` exists only when `import.meta.env.DEV`, is installed at `create()` and removed in
`teardown()` if still ours; absent from production builds (verified by grep). All methods drive the real code
paths, return `false` when not applicable/ended/destroyed, and the wrapper returns boot snapshots before the
scene is ready.

```ts
interface MushroomHuntDebugApi {
  snapshot(): MushroomHuntLiveSnapshot | MushroomHuntBootSnapshot;
  placePlayer(hero: PlayerId, x: number, y: number): boolean;   // active hero -> nearest walkable spot
  knockHouse(houseNumber: number, byHero?: PlayerId): boolean;  // real knock path, position-independent (knock phase only)
  attack(hero: PlayerId): boolean;                              // real penalty, always a wipe (even at a door)
  setPhaseTimeLeft(ms: number): boolean;                        // clamp 0..PHASE_MS[phase]
  collectMushroom(id: number, hero?: PlayerId): boolean;        // real collect path (+10/+20)
  setMushroomProgress(id: number, ms: number): boolean;         // 0..1000 ms on a ready/collecting mushroom; 1000 completes
  forceRoundEnd(): boolean;                                     // knock+knocks / collect -> vanish + roundEnd; knock+none -> noKnock
}
```

- Live snapshot: `{ phase, round, totalRounds, phaseTimeLeftMs, resolvedSeason, leftHero, rightHero, sides,
  scores, hp, maxHp, houses, mushrooms, players, lastPenalty, lastReason, input, constants, paused, ended }`.
  - `houses`: 8 × `{ number, col, row, x, y, doorX, doorY, opened, knockedBy, mushrooms: [{ id, color }] }`
    (`mushrooms` = spawned mushrooms of that house this round, ids + colors).
  - `mushrooms`: `[{ id, house, color, points, x, y, state: 'spawning' | 'ready' | 'collecting' | 'collected' |
    'gone', progressMs, collectorId }]` — kept for the whole round (collected/gone stay listed until the next
    round resets the list).
  - `players`: the two active players in side order `[{ id, side, tag, x, y, score, knockedHouse, knockCount,
    attackPenalties, collectingId }]` (`knockCount` = knocks this round, `attackPenalties` = cumulative attacks
    this match, `collectingId` = mushroom id currently being collected or null).
  - `lastPenalty`: `{ hero, side, reason: 'wrong-phase' | 'already-knocked' | 'house-open' | 'no-door',
    lostPoints, scoreBefore, round }` or null (latest penalty of the match, persists across rounds).
  - `lastReason`: latest event text (knock, collect, attack wipe, round result) or `'4 rounds complete'`.
  - `input`: `{ held, left, right }` side inputs; `constants`: the gameplay timings/points used by the scene.
- `knockHouse(n, byHero?)`: requires `knock` phase, integer house 1..8 still closed, `byHero` (default
  `leftHero`) active and not yet knocked; calls the same `registerKnock()` as real keys (so the second knock
  opens `collect` immediately). Position-independent.
- `attack(hero)`: active hero → always applies the real penalty; reason is taken from `resolveAction` at the
  hero's current spot when that is an attack, otherwise `'no-door'`.
- `collectMushroom(id, hero?)`: a `ready`/`collecting` mushroom is awarded through `completeCollect()` to
  `hero` (must be active) or, when omitted, its current collector or the nearest active hero; ends the round
  if nothing remains.
- `setMushroomProgress(id, ms)`: a `ready`/`collecting` mushroom becomes `collecting` by its collector or the
  nearest active hero with progress clamped to 0..1000; 1000 collects it immediately. For a natural finish,
  place the hero within 40 px first (out-of-range progress resets on the next frame).
- `forceRoundEnd()`: `collect` → timeout path (remaining vanish for 0 pts → `roundEnd`); `knock` with at least
  one knock → same vanish + `roundEnd`; `knock` with no knocks → `noKnock`; other phases `false`.
- Booting/destroyed snapshot: `{ phase: 'booting' | 'destroyed', paused, ended, resolvedSeason, leftHero,
  rightHero, sides, roster }`. After a match finishes and the engine shows results, the instance is destroyed
  and the hook is removed (`undefined`) until Play Again boots a new instance.

## Pause, lifecycle, fallback

- `index.ts` mirrors the other games: `create()` pushes `initialHud(roster)` synchronously, resolves the season
  once, lazily imports Phaser + scene, constructs the scene with `{ season, leftHero, rightHero }` and exposes
  `{ pause, resume, destroy }`. `pause()`/`resume()` pause/resume the Phaser scene; every timer, collect
  progress ring, weather particle, FX, banner and chip animation is driven from clamped frame delta inside
  `update()`, so all of it freezes (verified by identical canvas screenshots across a 0.7 s pause). Held keys
  and queued action presses clear on scene pause, window blur and shutdown.
- Window blur (engine auto-pause) and pause during progress freeze the 1 s wait and the phase clock; resume
  continues from the same progress value. Boot-time pause requests are retried on a microtask once the scene
  is running.
- `destroy()` is idempotent: removes the debug hook, detaches input, destroys mushrooms/FX, calls
  `game.destroy(true)`, releases captured Phaser 3.90 `visibilitychange` listeners and restores
  `window.onblur`/`window.onfocus`, closes the SFX context. Boot failure shows a mount-local blocky "GAME
  FAILED TO START" card and retries a failed scene chunk with a cache-busted URL on the next Start.
- Engine pause (`P`, `Esc`, HUD buttons), blur auto-pause, `beforeunload` guard, results, Play Again (fresh
  instance: season re-rolled if Random, round 1, 0 scores, all houses closed/restocked, penalties reset) and
  Change Settings are engine-owned.

## Tests

`npx vitest run src/games/mushroom-hunt` → **53 tests** in `rules.test.ts`; `npx vitest run
src/engine/registry.test.ts` → **19 tests**. Full suite at handoff: **351 tests** — engine 59 (40
`config.test.ts` + 19 `registry.test.ts`), `platformer` 98, `little-houses` 50, `gold-mountain` 91,
`mushroom-hunt` 53 (other game counts are owned by the parallel six-hero update).

Mushroom Hunt rule tests cover: 8-house grid (numbers/cells/variants, validation, doors, obstacles/spawns);
collision (house blocking/sliding, bounds, nudge, 4-dir normalized speed, facing); seasons (fixed/random
uniformity, clamping, taglines); stash generation (counts 2–3, 60/40 boundaries, points, 16–24 per round,
guaranteed red+green, determinism across seeds, all-green/all-red forcing, reduced house counts); scoring
(`+10`/`+20`, cumulative, immutable maps, malformed scores) and winner by points (draw, inactive heroes
ignored); knock rules (`canKnockHouse` per phase/house/player, early end only when both knocked, timeout
needs a knock, nearest-door tie-breaks, prompt only for a valid knock, every door is a safe knock, all four
attack reasons, copy); phases/timers/HUD (pinned constants, HUD clock per phase, chips, intro title, 4-round
progression, six-key HUD with 5/5 hearts, six roster identities); collection (1 s wait at ≥1000 ms, leave
resets to 0, radius edge, nearest-first and one-at-a-time, P1 tie-break and closer-hero wins, two heroes
independently, sticky collector, takeover from 0 after reset, ignored states, immutability/zero/negative/NaN
dt, custom radius/wait, progress + wait labels, end reasons all-collected vs timeout); spawn spots (2/3
walkable in every garden, spread, avoid heroes, crowd fallback); input (10 unique codes, P1/P2 mappings,
`P`/`Escape` unmapped, side/hint copy without thin arrows).

`registry.test.ts` (updated for the six-hero, four-game roster): registry basics; six-hero roster
(`PLAYER_IDS`, `SIDE_OPTIONS`); every game exposes controls for all six heroes; app order
`['platformer', 'little-houses', 'gold-mountain', 'mushroom-hunt']`; platformer untouched metadata + six
unique attacks (`Sword`, `Power Glove`, `Heart Wand`, `Flower Hammer`, `Fire Flower`, `Racket`); Little Houses
`Knock / Swat` ×6 and two lobby rows; Gold Mountain `Drive` ×6, single row, difficulty hints, no season /
round length, trusted winner; **Mushroom Hunt** metadata (`usesRoundLength: false`, `usesDifficulty: false`,
`usesSeason: true`, no `trustWinner`, kid-friendly description keywords), side keys, `Move`/`Knock` ×6, two
lobby rows + hint, and results kickers (`ROUND COMPLETE · SPRING`, `ROUND COMPLETE · RANDOM SEASON`, while
Gold Mountain keeps `HARD` and Little Houses keeps `NORMAL · SPRING`).

## Browser QA summary

Dev server on own port `:5229` (`--bypass-lock`; other agents had dev servers on the shared workspace),
production preview on `:4230`, headless Chromium `--enable-gpu --use-angle=gl`, scripts in
`/tmp/opencode/mh_*.py`, screenshots `/tmp/opencode/mh-*.png` (main flow `mh-01`…`mh-25`, extra
`mh-30`…`mh-38`, prod `mh-prod-*.png`, seasons `mh-knock-{spring,summer,autumn,winter}.png`).

- `npm run typecheck` clean; `npm test` 351/351; `npm run build` OK (only the known Phaser chunk-size
  warning); grep for all debug hook names in `dist/assets/*.js` → no matches.
- **Lobby (1280×720 and 1400×900):** four game cards with Mushroom Hunt fourth and selected; ROUND LENGTH and
  DIFFICULTY hidden, SEASON visible; six hero radios per side; all six selectable, right-side pick auto-swaps;
  controls cards `W A S D Move` / `F Knock` and `← ↑ ↓ → Move` / `Num 0 Knock`; hint
  `P1 left keys: W A S D + F · P2 right keys: ← ↑ ↓ → + Num 0 · P2 gets the other hero.`; at 1280×720 no page
  scroll (document height 720, controls panel visible, START inside its panel).
- **Seasons:** spring / summer / autumn / winter all boot (fixed or `random`, which resolved spring/summer/
  autumn/winter across runs) with distinct palettes and animated weather; intro-banner and knock screenshots
  captured for all four.
- **Real-key round 1 (Bowser P1 + Waluigi P2, spring):** P1 moved with A/D/W/S to door 1 (x≈186, y≈191),
  prompt `F: KNOCK!` appeared; real `F` opened house 1 with 2–3 mushrooms (`spawning`→`ready`), P1
  `knockedHouse = 1`, no penalty, phase stayed `knock`; P2 walked with arrows to door 4, `Num 0` → both
  knocked → `collect` at `00:20` immediately with both houses opened and 4–6 mushrooms. P1 stepped into range
  → ring + bar + countdown reached 333–583 ms, stepped out → `ready`, progress 0, score 0; returned, waited
  the full second for real → collected `+20` red / `+10` green, HUD updated. P2 likewise waited for real
  (green `+10`, red `+20`), both colors verified. Real `F` in collect → P1 score 20/30 → **0**, red flash +
  swat + banner + `-20 PTS!` floater + sad SFX, P2 score untouched and P2 kept collecting; a second test
  showed P1's half-finished collect still completing for P2 while P1 was wiped.
- **Round flow:** collecting every mushroom → `ROUND 1 DONE!` beat (HUD `00:00`, scores in banner) → round 2
  intro → knock with houses closed, no mushrooms, players back at plaza spawns, scores + penalty counts kept;
  round 2: P1 walked around house 5, valid `F` knock (no penalty), second `F` at the now-open house → attack
  `already-knocked`, score 20 → 0; P2 at the same opened house `Num 0` → attack `house-open`, score 50 → 0,
  phase stayed `knock`; P2 walked to closed house 6, `Num 0` → valid knock → `collect` early; collect timeout
  → all remaining mushrooms `gone`, 0 points, `ROUND 2 DONE!`; round 3 zero knocks → `NO KNOCKS!` beat, no
  mushrooms/houses/scores, round consumed; round 4 debug knocks houses 2 & 3 → collect, `setMushroomProgress(450)`
  + real wait finished the collect, remaining via `collectMushroom` → all collected → `ROUND 4 DONE!` →
  results `WINNER: WALUIGI`, `ROUND COMPLETE · SPRING`, `4 rounds complete`, 5/5 hearts, winner crown.
  A full zero-knock match (Season autumn, Peach + Daisy) finished `DRAW!` with `ROUND COMPLETE · AUTUMN` and
  `4 rounds complete`.
- **Lobby/registration extras:** Play Again restarted at round 1 / 0–0 / plaza spawns / no penalties and real
  keys moved the hero again; Change Settings returned to the lobby with Mushroom Hunt + season + heroes +
  side keys preserved; switching games restored fieldsets (platformer all visible, Little Houses
  `d=true,f=false,s=false`, Gold Mountain `d=true,f=false,s=true`, Mushroom Hunt `d=true,f=true,s=false`).
- **Pause / blur:** `P` during a collect at 350 ms froze the phase clock (17900 ms unchanged), `progressMs`
  (350), weather/FX (two mount screenshots 0.7 s apart byte-identical) with the pause overlay shown; resume
  continued progress to 517 ms → 1000 ms → collected (`+20`). Synthetic window `blur` auto-paused the same
  way (progress 517 ms frozen, overlay visible) and resumed to collection.
- **Other games smoke (dev and prod):** Block Bros. Brawl (Mario + Bowser), Little Houses (Bowser + Waluigi)
  and Gold Mountain (Waluigi + Daisy) all booted from the four-game lobby with six-hero controls and no
  console errors/warnings.
- **Production preview (:4230):** all five debug hooks `undefined` in lobby and during play; four games in
  the lobby; real-key Mushroom Hunt run: intro → knock `00:09` → P1 knock at house 1 → P2 knock at house 4 →
  `00:20` collect → P1 swept the garden and collected a real `+10` (HUD `10` → `00:16`) → real `F` wiped to
  `0`; screenshots `mh-prod-*.png`; platformer / Little Houses / Gold Mountain also started in prod; 0 console
  errors/warnings, 0 failed requests, 0 HTTP ≥ 400 responses. (One earlier dev run logged transient
  `requestfailed` entries for Vite module URLs while parallel agents were editing those files; a clean run
  had none.)

## Deviations, shortcuts & known limitations

- **4 × 2 grid with south-facing doors:** top row houses 1–4 face the boulevard; bottom row houses 5–8 face
  the lower lane, so reaching a bottom-row door means walking around the house through its 56 px side strips.
  Decorative fences/hedges/flower beds/planters have no collision (`OBSTACLES` = 8 house bodies only) so kids
  cannot snag on scenery; the direct lanes from the plaza to houses 2 and 3 are kept clear.
- **Houses are per-round:** unlike Little Houses (permanently cleared across rounds), every Mushroom Hunt
  round closes and restocks all 8 houses. Each house can be knocked once per round by one hero: it opens
  immediately on the first knock, so a second hero pressing the action key at that door gets an `house-open`
  attack instead of a knock (the hero who opened it gets `already-knocked`).
- **Mushrooms pop in 320 ms** (`spawning`) before they are collectable; collecting is blocked until `ready`.
  Collecting ends as soon as nothing is left (`spawning` counts until it becomes ready/gone).
- **Sticky collection:** a hero who started collecting keeps the mushroom while in range even if the other hero
  is closer; a hero leaving range resets that mushroom to 0 so anyone in range can restart it.
- **Attack key is edge-triggered** (auto-repeat ignored); debug `attack(hero)` always applies a penalty even
  when the hero stands at a valid knock door (QA convenience), while real keys use `resolveAction`.
- **`lastPenalty` / `attackPenalties` persist for the match**; `knockCount` (per round) and `knockedHouse`
  reset each round. After results the engine destroys the instance, so debug snapshots are unavailable until
  Play Again.
- **Prompt/nameplate overlap:** standing right at a door puts a hero's nameplate near the roof number badge; the
  right player's plate lifts 22 px when both heroes are within 84 px horizontally / 44 px vertically. Prompts
  drop below the door when they would overlap a top chip.
- **No external assets / no audio files:** everything is procedural canvas + WebAudio synth; SFX could not be
  listened to in headless QA (all calls are try/catch-guarded and ran without console errors). Boot-failure
  card was not force-triggered in a browser (same verified pattern as the other games).
- **P2 needs a numpad** for `Numpad0` (same as Brawl and Little Houses). `P`/`Esc` are engine-only.
- **Docs untouched by this task:** README, AGENTS.md, ENGINE_CONTRACT.md, PLATFORMER.md and the other game
  docs were left for the docs sync; this file keeps the original request bullets at the top and appends the
  implementation notes below. `dist/` was rebuilt for the production preview check.
