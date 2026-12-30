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
| `rules.ts` | Pure constants + helpers: 8-house grid, collision, seasons, phases/timers, HUD helpers, stash generator (2–3 per house, 60/40 colors, guaranteed red + green per round), score helpers (collect +10/+20, attack wipe), knock tracker/action resolution (`promptHouse`/`resolveAction`, `mushroomsInAttackRange`, `isActiveMushroomState`, `ATTACK_RADIUS`), collect step (`stepCollection`, `collectEndReason`, `waitLabel`), mushroom spawn spots, input sides, intro/prompt/whiff copy |
| `rules.test.ts` | 57 pure tests (grid/layout/collision, seasons, stashes, scoring/penalty/winner, knock rules + mushroom-hit vs whiff attack resolution + exact attack radius, phases/rounds/HUD, 1 s collection wait/sticky/ties/reset, spawn spots, input/hints) |
| `art.ts` | Procedural runtime canvas art: seasonal 1280×720 backdrop (ring road, boulevard, cobble lanes, 8 lots with lawns/gardens/fences/backyards, plaza + blocky mushroom mosaic + decorative planters, seasonal trees/dressing), 8 house palettes × 4 seasons (roof sign board, door, windows, flower boxes, snow caps), open-door overlay, door glow, green/red mushrooms, FX (star, puff, red hit swat arc, pale whiff arc, spark), weather sprites. **Heroes reuse Block Bros. Brawl art:** `HERO_TEX` maps Mario/Luigi to the preloaded photo sprites (`/sprites/mario.png`, `/sprites/luigi.png`, keys `mario`/`luigi`) and Peach/Daisy/Bowser/Waluigi to `mh-hero-<id>` canvases drawn with the platformer's shared `drawHeroArt` / `HERO_ART` (`../platformer/hero-art`) |
| `scene.ts` | `MushroomHuntScene` (Phaser.Scene): `preload()` loads `/sprites/mario.png` + `/sprites/luigi.png` under the same keys as Brawl; phase machine, input, players (shared hero textures, 92 px standing height), houses, mushrooms, 1 s collect ring/bar, mushroom-hit penalty FX, harmless whiff FX, weather, chips/banners, HUD push, debug methods |
| `sfx.ts` | Try/catch-guarded WebAudio synth SFX (start chime, knock, door open, spawn, collect start, green/red collect dings, soft whiff swish, penalty, round end, no-knock, tick, time up), `close()` on destroy |

No new dependencies, no external assets or network. The only image files loaded are the two existing
platformer/Brawl sprites `/sprites/mario.png` and `/sprites/luigi.png`; the four voxel heroes are the exact
same pixels as Brawl via the shared `drawHeroArt`.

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
- **Action key rule (core, v2):** F / Num 0 is a valid, safe **knock** ONLY when pressed during `knock` phase,
  within `KNOCK_RADIUS = 52` px of a **closed** house's door, by a hero who has **not knocked yet** that round.
  Knock always takes precedence over nearby mushrooms. In every other situation the hero swings: it is an
  **attack penalty** ONLY when at least one active mushroom (spawned this round and not yet collected/gone:
  `spawning`, `ready` or `collecting`) is within `ATTACK_RADIUS = 60` px of the hero — the hero's whole
  cumulative score becomes 0. If **no** active mushroom is in reach (empty air, away from doors, at an open
  house with no active mushrooms nearby, a second press away from mushrooms, intro / round beats / zero-knock
  rounds, or a lone `collected`/`gone` mushroom) the swing is a harmless **WHIFF**: no penalty, no score
  change, no banner, no red flash. Attacking/hitting never collects a mushroom and never gives points.
- Lobby copy: tagline `Knock on doors, collect mushrooms — attack a mushroom and your points drop to 0!`;
  description explains green +10 / red +20, the 1 s wait, that hitting a mushroom with a swing is an attack
  that wipes the whole score to 0, that swinging at empty air is a harmless whiff, 4 rounds and the seasons.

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
  season tagline, `P1  W A S D + F  KNOCK!`, `P2  ARROW KEYS + NUM 0  KNOCK!`, then three rule lines:
  `F / NUM 0 AT A DOOR = KNOCK` (cream), `ATTACKING A MUSHROOM = YOUR SCORE 0!` (red) and
  `SWINGING AT NOTHING IS HARMLESS!` (green) — arrow keys spelled out, no thin arrow glyphs in hints.
- Transient flash banners (depth 2200 at y = 392, delta-driven, cleared on round start): `COLLECT! · WAIT 1s AT
  EACH MUSHROOM!`, `HOUSE #n OPEN!` + `k MUSHROOMS!` floaters at the house, `NO ATTACKING! · POINTS WIPED!
  <NAME> · HIT A MUSHROOM!` (or `HIT 2 MUSHROOMS!` when several were in reach), `ROUND n DONE! · P1 <NAME>
  <score> · P2 <NAME> <score>`, `NO KNOCKS! · NO MUSHROOMS THIS ROUND!`, `TIME'S UP! · k MUSHROOMS GONE · 0 PTS`.
- Attack penalty feedback (only when the swing hits ≥1 active mushroom): hero swats (lunge + tilt) with a
  red/white swat-arc sprite, red tint flash, 420 ms full-screen red flash (alpha up to 0.3), floating
  `-<lost> PTS!` (or `0 PTS!` when they had nothing) above the nameplate, `NO ATTACKING!` banner naming the
  hero and hit count, small red burst at each hit mushroom (its wait progress restarts from 0), camera shake,
  sad descending SFX, HUD score → 0 immediately. One swing hitting two mushrooms is one penalty.
- Harmless whiff feedback: same swing animation in a pale-blue swat arc (no red flash, no red tint, no
  banner, no shake, no score change), a small neutral `WHIFF!` floater above the nameplate and a soft swish
  SFX. `whiffs` increments per hero; `lastWhiff = { hero, side, round }` is recorded; `lastPenalty` is
  untouched. Both floaters sit at `y - 124/126` so they clear the (now taller) nameplate.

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
  nameplates 1800, collect ring/bar 1850, wait labels 1880, roof number badges + `OPEN!` signs 2050, floating text
  2080 (above signs so `WHIFF!` / `-N PTS!` / `+10` floaters stay readable at doors; below chips/banners), chips 2100,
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
| `ATTACK_SWING_MS` | 420 | swing animation length for both hits and whiffs; red penalty flash length |
| `ATTACK_RADIUS` | 60 px | **attack reach**: a swing is a penalised attack only when an active mushroom is within this centre-to-centre distance; kept ≥ `COLLECT_RADIUS` so standing at a collectable mushroom is always a hit |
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
   with 0 knock counters and 0 timers (cumulative scores, attack-penalty counts and whiff counts persist);
   intro banner shows `ROUND n / 4 · MUSHROOM HUNT!`; `intro` 1.5 s; start chime.
2. **intro (1.5 s):** movement and timers are inert except countdown (HUD shows `00:10`); an action press
   swings harmlessly (whiff — no mushrooms are spawned yet, so it can never penalise).
3. **knock (10 s):** heroes move; closed-house doors show prompt + glow for heroes who may still knock. A valid
   action press calls `registerKnock(side, houseNumber)`:
   - records `knocks[side] = n`, `knockedHouse = n`, `knockCount += 1`, hero hops, faces the door;
   - marks the house opened (`opened = true`, `knockedBy = hero`), wobbles it 320 ms, shows the warm open-door
     overlay and `OPEN!` sign, sparks + `HOUSE #n OPEN!` / `k MUSHROOMS!` floaters, knock + door + spawn SFX;
   - immediately spawns that house's stash mushrooms in its front garden (`spawning` 320 ms → `ready`);
   - if **both** players have knocked now (same or different houses), the knock phase ends immediately and
     `collect` begins (`COLLECT!`, `collectStart` SFX, 20 s clock). A single knock never ends knock early: the
     knocked hero keeps walking but gets no prompt; a further action press is a swing — harmless whiff if no
     active mushroom is within 60 px, or an attack penalty if one of the just-spawned mushrooms is in reach.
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
   - Pressing F / Num 0 during collect is a swing: near an active mushroom (including the one being waited
     on) it hits → attack penalty, and the hit mushroom's wait resets to 0 (the hero keeps collecting only by
     waiting a fresh full second while in range); away from every active mushroom it is a harmless whiff.
     A penalty does not otherwise pause collecting: after a wipe a hero can earn again from 0.
5. **noKnock (900 ms):** zero-knock timeout. `NO KNOCKS! · NO MUSHROOMS THIS ROUND!` banner, no house opened, no
   mushrooms spawned, scores unchanged, round still consumed. Then next round intro, or finish after round 4.
6. **roundEnd (1000 ms):** `ROUND n DONE!` banner with both cumulative scores (`P1 <NAME> <score> · P2 <NAME>
   <score>`), round-end fanfare; HUD clock 0. When the beat expires: round < 4 → `startRound(round + 1)`;
   after round 4 → finish. Other heroes' keys stay inactive; a stray action press during either beat is a
   harmless whiff (the collect mushrooms are already collected/gone, so nothing can be hit).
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

### Attack penalty & harmless whiff (core rule)

Pure helpers in `rules.ts`:

- `ATTACK_RADIUS = 60` (px, centre to centre; ≥ `COLLECT_RADIUS = 40`).
- `isActiveMushroomState(state)` → true only for `spawning`, `ready`, `collecting` (`collected` / `gone` can
  never be hit).
- `mushroomsInAttackRange(x, y, mushrooms, radius = ATTACK_RADIUS)` → active mushrooms within the radius
  (inclusive boundary, `<= radius + 1e-9`), nearest first and then lower id; ignores non-finite coordinates.
- `resolveAction(phase, knockedHouse, x, y, opened, mushrooms = [], attackRadius = ATTACK_RADIUS, knockRadius = KNOCK_RADIUS)`
  returns one of:
  - `{ kind: 'knock', houseNumber }` — only during `knock` phase, for a hero who has not knocked yet, when a
    closed house's door is within `KNOCK_RADIUS`. **Knock always wins**, even if a mushroom is also in reach.
  - `{ kind: 'attack', hits }` — otherwise, when `mushroomsInAttackRange(...)` finds ≥ 1 active mushroom;
    `hits` lists every hit mushroom (id, x, y, state, color) and is read-only (never mutates or collects).
  - `{ kind: 'whiff' }` — otherwise (no active mushroom in reach).

Scene handling (shared by real keys and debug `attack`):

- **Attack hit → `registerAttack(side, hits)`:** `score = applyAttackPenalty(score, hero)` (that hero's whole
  **cumulative** score → 0; the other hero unchanged; also "wipes" a score that is already 0),
  `attackPenalties += 1`, every hit mushroom that was `collecting` resets to `ready` with `progressMs = 0`
  and `collectorId = null` (never removed, never collected, no points), `lastPenalty = { hero, side, hitIds,
  lostPoints, scoreBefore, round }`, `lastReason = "<Name> swung at a mushroom (n) — points wiped to 0!"`,
  red swat arc + red flash + banner `NO ATTACKING! / POINTS WIPED! <NAME> · HIT A MUSHROOM!` (or
  `HIT n MUSHROOMS!`) + `-<lost> PTS!`/`0 PTS!` floater + red burst on each hit mushroom + shake + sad SFX.
  Several mushrooms in reach = one swing, one penalty, all listed in `hitIds`.
- **Whiff → `registerWhiff(side)`:** `whiffs += 1`, swing animation with a pale-blue swat arc, neutral
  `WHIFF!` floater, soft swish SFX; `lastWhiff = { hero, side, round }`, `lastReason = "<Name> swung at
  nothing — harmless whiff!"`; no score change, no penalty, no banner/red flash/shake, `lastPenalty`
  untouched.
- `applyAttackPenalty(score, attacker)` is a pure helper returning a new score map. Points are only ever
  gained by the 1 s collection wait, never by a swing.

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
- **Heroes — same art as Block Bros. Brawl (shared, not redrawn):**
  - **Mario & Luigi:** the exact platformer photo sprites `/sprites/mario.png` (460×768, cyan figure with
    unmirrored **M**) and `/sprites/luigi.png` (416×768, orange figure with **L**), loaded in
    `MushroomHuntScene.preload()` under texture keys `mario` / `luigi` (identical to Brawl's preload).
  - **Peach, Daisy, Bowser & Waluigi:** the platformer's shared voxel art — `art.ts` imports
    `HERO_TEX_W`/`HERO_TEX_H`/`drawHeroArt` (`HeroArtId`) from `../platformer/hero-art` and builds
    `mh-hero-<id>` canvases (80×128) with `drawHeroArt(g, id)`. Mushroom Hunt no longer has its own hero
    grids/palettes or `drawMatrix`; the old custom sprites are deleted.
  - `HERO_TEX` maps each `PlayerId` to its texture key; every hero is displayed **92 px tall**
    (`HERO_DRAW_H = 92` for all six, width follows each texture's aspect: photo Mario ≈ 55 px, Luigi ≈ 50 px,
    voxel heroes 57.5 px; Brawl uses 124 px). Origin is bottom-centre `(0.5, 1)` at feet, scale =
    `92 / sprite.height` (works for the 768 px PNGs and the 128 px voxel canvases alike), `flipX` mirrors for
    left facing. Each has a 57 px ground shadow (scale 0.95), hero-coloured facing chevron, `P1`/`P2` + hero
    name plate anchored at `feet y - 92 - 10`, hop on knock, swat lunge/tilt with red tint on a hit, idle
    walk bob. Movement/collision is unchanged (`PLAYER_RADIUS = 15` at the feet; sprites are visual only).
  - Verified against Brawl with side-by-side crops of all six heroes (`mh2-compare-{mario,luigi,peach,daisy,
    bowser,waluigi}.png`): identical art apart from the scale.
- **Mushrooms (`mh-mush-green` / `mh-mush-red`, 64×64 canvas displayed 46 px):** blocky outline, green cap
  with cream spots / red cap with white spots, highlight + shade, big cute eyes with pupils/sparkle, blush,
  smile, tan stem with shade, little brown feet, growing pop-in, gentle idle wobble/bob + orbiting sparkle.
- **SFX (`sfx.ts`):** optional WebAudio synth, every call try/catch-guarded and fail-silent; `close()` on
  destroy closes the AudioContext. Sounds: start chime, knock, door open, spawn, collect start, collect green
  (two-note ding), collect red (higher jackpot), whiff (soft quick swish — no sad tone), penalty (descending
  buzzer, only when a swing hits a mushroom), round end fanfare, no-knock womp, tick (last 3 s, higher on the
  last second), time up.

## Debug hook (dev only)

`window.__mushroomHuntDebug` exists only when `import.meta.env.DEV`, is installed at `create()` and removed in
`teardown()` if still ours; absent from production builds (verified by grep). All methods drive the real code
paths and the wrapper returns boot snapshots before the scene is ready; boolean methods return `false` when
not applicable, `attack` returns `null` when the hero is inactive/ended/destroyed.

```ts
interface MushroomHuntSwingResult { outcome: 'knock' | 'attack' | 'whiff'; penalty: boolean; hitIds: number[] }

interface MushroomHuntDebugApi {
  snapshot(): MushroomHuntLiveSnapshot | MushroomHuntBootSnapshot;
  placePlayer(hero: PlayerId, x: number, y: number): boolean;   // active hero -> nearest walkable spot
  knockHouse(houseNumber: number, byHero?: PlayerId): boolean;  // real knock path, position-independent (knock phase only)
  attack(hero: PlayerId): MushroomHuntSwingResult | null;       // real action-key swing (knock / hit-penalty / whiff)
  setPhaseTimeLeft(ms: number): boolean;                        // clamp 0..PHASE_MS[phase]
  collectMushroom(id: number, hero?: PlayerId): boolean;        // real collect path (+10/+20)
  setMushroomProgress(id: number, ms: number): boolean;         // 0..1000 ms on a ready/collecting mushroom; 1000 completes
  forceRoundEnd(): boolean;                                     // knock+knocks / collect -> vanish + roundEnd; knock+none -> noKnock
}
```

- Live snapshot: `{ phase, round, totalRounds, phaseTimeLeftMs, resolvedSeason, leftHero, rightHero, sides,
  scores, hp, maxHp, houses, mushrooms, players, lastPenalty, lastWhiff, lastReason, input, constants, paused,
  ended }`.
  - `houses`: 8 × `{ number, col, row, x, y, doorX, doorY, opened, knockedBy, mushrooms: [{ id, color }] }`
    (`mushrooms` = spawned mushrooms of that house this round, ids + colors).
  - `mushrooms`: `[{ id, house, color, points, x, y, state: 'spawning' | 'ready' | 'collecting' | 'collected' |
    'gone', progressMs, collectorId }]` — kept for the whole round (collected/gone stay listed until the next
    round resets the list).
  - `players`: the two active players in side order `[{ id, side, tag, x, y, score, knockedHouse, knockCount,
    attackPenalties, whiffs, collectingId }]` (`knockCount` = knocks this round; `attackPenalties` = cumulative
    penalised swings that hit a mushroom this match; `whiffs` = cumulative harmless swings that hit nothing;
    `collectingId` = mushroom id currently being collected or null).
  - `lastPenalty`: `{ hero, side, hitIds: number[], lostPoints, scoreBefore, round }` or null — latest
    mushroom-hit penalty of the match (persists across rounds; `hitIds` = every active mushroom the swing hit).
  - `lastWhiff`: `{ hero, side, round }` or null — latest harmless swing.
  - `lastReason`: latest event text (knock, collect, mushroom-hit wipe, whiff, round result) or
    `'4 rounds complete'`.
  - `input`: `{ held, left, right }` side inputs; `constants`: gameplay timings/points/`ATTACK_RADIUS` used by
    the scene.
- `knockHouse(n, byHero?)`: requires `knock` phase, integer house 1..8 still closed, `byHero` (default
  `leftHero`) active and not yet knocked, and calls the same `registerKnock()` as real keys (so the second
  knock opens `collect` immediately). Position-independent.
- `attack(hero)`: runs the **same real action-key path** as pressing F / Num 0 at the hero's current spot —
  it is no longer an unconditional penalty. Returns `{ outcome, penalty, hitIds }`:
  - `{ outcome: 'knock', penalty: false, hitIds: [] }` when the hero is at a valid closed door in knock phase
    (it opens the house like a real press);
  - `{ outcome: 'attack', penalty: true, hitIds: [...] }` only when an active mushroom is within 60 px (score
    wiped to 0, hit mushrooms' wait reset);
  - `{ outcome: 'whiff', penalty: false, hitIds: [] }` otherwise (harmless swing, `whiffs += 1`).
  To QA a hit: `placePlayer(hero, m.x, m.y + 20)` near a spawned mushroom first, then `attack(hero)`.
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

`npx vitest run src/games/mushroom-hunt` → **57 tests** in `rules.test.ts`; `npx vitest run
src/engine/registry.test.ts` → **19 tests**. Full suite at handoff: **355 tests** — engine 59 (40
`config.test.ts` + 19 `registry.test.ts`), `platformer` 98, `little-houses` 50, `gold-mountain` 91,
`mushroom-hunt` 57.

Mushroom Hunt rule tests cover: 8-house grid (numbers/cells/variants, validation, doors, obstacles/spawns);
collision (house blocking/sliding, bounds, nudge, 4-dir normalized speed, facing); seasons (fixed/random
uniformity, clamping, taglines); stash generation (counts 2–3, 60/40 boundaries, points, 16–24 per round,
guaranteed red+green, determinism across seeds, all-green/all-red forcing, reduced house counts); scoring
(`+10`/`+20`, cumulative, immutable maps, malformed scores) and winner by points (draw, inactive heroes
ignored); knock rules (`canKnockHouse` per phase/house/player, early end only when both knocked, timeout
needs a knock, nearest-door tie-breaks, prompt only for a valid knock, every door is a safe knock);
**v2 attack/whiff rules** (`ATTACK_RADIUS = 60 >= COLLECT_RADIUS`, `isActiveMushroomState`, inclusive exact
radius boundary + diagonal + ordering + custom radius + NaN in `mushroomsInAttackRange`; spawning/ready/
collecting count, collected/gone ignored; empty-air whiff in knock phase away from doors / at an opened house /
after knocking / during intro, collect, noKnock and roundEnd; knock precedence over any nearby mushroom;
attack with hits when a mushroom is in reach in every non-knock context including second press near own
spawned mushroom; multiple hits in one swing; hits read-only and never collect/pay; hit/whiff banner,
floater, copy); phases/timers/HUD (pinned constants, HUD clock per phase, chips, intro title + 3 rule lines,
4-round progression, six-key HUD with 5/5 hearts, six roster identities); collection (1 s wait at ≥1000 ms,
leave resets to 0, radius edge, nearest-first and one-at-a-time, P1 tie-break and closer-hero wins, two heroes
independently, sticky collector, takeover from 0 after reset, ignored states, immutability/zero/negative/NaN
dt, custom radius/wait, progress + wait labels, end reasons all-collected vs timeout); spawn spots (2/3
walkable in every garden, spread, avoid heroes, crowd fallback); input (10 unique codes, P1/P2 mappings,
`P`/`Escape` unmapped, side/hint copy without thin arrows). `registry.test.ts` was not modified (still
passes: `usesRoundLength: false`, `usesDifficulty: false`, `usesSeason: true`, keyword checks).

`registry.test.ts` (updated for the six-hero, four-game roster): registry basics; six-hero roster
(`PLAYER_IDS`, `SIDE_OPTIONS`); every game exposes controls for all six heroes; app order
`['platformer', 'little-houses', 'gold-mountain', 'mushroom-hunt']`; platformer untouched metadata + six
unique attacks (`Sword`, `Power Glove`, `Heart Wand`, `Flower Hammer`, `Fire Flower`, `Racket`); Little Houses
`Knock / Swat` ×6 and two lobby rows; Gold Mountain `Drive` ×6, single row, difficulty hints, no season /
round length, trusted winner; **Mushroom Hunt** metadata (`usesRoundLength: false`, `usesDifficulty: false`,
`usesSeason: true`, no `trustWinner`, kid-friendly description keywords), side keys, `Move`/`Knock` ×6, two
lobby rows + hint, and results kickers (`ROUND COMPLETE · SPRING`, `ROUND COMPLETE · RANDOM SEASON`, while
Gold Mountain keeps `HARD` and Little Houses keeps `NORMAL · SPRING`).

## Browser QA summary (v2 follow-up: hit-only penalty + shared Brawl sprites)

Dev server on own port `:5236` (`--bypass-lock`), production preview on `:4230`, headless Chromium
`--enable-gpu --use-angle=gl`. Scripts `/tmp/opencode/mh2_{play,heroes,crops,prod}.py`; screenshots
`/tmp/opencode/mh2-*.png` (`mh2-00-intro`, `mh2-02-mario-luigi-knock`, `mh2-03-r1-p1-knocked`,
`mh2-04-r1-collect`, `mh2-05-paused`, `mh2-06-r1-penalty`, `mh2-07-whiff`, `mh2-08-r1-p2-progress`,
`mh2-08b-r1-round-done`, `mh2-09-r2-p1-knocked5`, `mh2-10-r2-second-press-penalty`,
`mh2-11-r2-opened-house-whiff`, `mh2-12-r2-collect`, `mh2-13-r3-debug-attack`, `mh2-14-r4-intro`,
`mh2-15-r4-intro-whiff`, `mh2-16-r4-no-knocks`, `mh2-17-results`, `mh2-18-play-again-whiff`,
`mh2-20-lobby-1280x720`, `mh2-hero-{mario-luigi,peach-daisy,bowser-waluigi,waluigi-bowser}`,
`mh2-walk-mario-luigi`, `mh2-zoom-<hero>`, `mh2-compare-<hero>` (MH left, Brawl right),
`mh2-brawl-<pair>`, `mh2-prod-*`).

- `npm run typecheck` clean; `npx vitest run src/games/mushroom-hunt` **57/57**; `npm test` **355/355**;
  `npm run build` OK (only the known Phaser chunk-size warning); grep for `__mushroomHuntDebug` /
  `__minigameDebug` in `dist/assets/*.js` → no matches.
- **Lobby (1280×720):** Mushroom Hunt selected; ROUND LENGTH + DIFFICULTY hidden, SEASON visible; tagline
  `Knock on doors, collect mushrooms — attack a mushroom and your points drop to 0!`; description explains
  green +10 / red +20, the 1 s wait, hitting a mushroom = attack = score 0, empty-air swings = harmless whiff,
  4 rounds, seasons; six hero radios per side (Mario, Luigi, Peach, Daisy, Bowser, Waluigi); controls cards
  `W A S D Move` / `F Knock` and `← ↑ ↓ → Move` / `Num 0 Knock` + hint; fit verified: document height 720 =
  viewport, lobby column bottom 679, controls panel bottom 644, START bottom 361, description 141 px tall.
- **Shared sprites (dev):** network requests at match boot include `/sprites/mario.png` and
  `/sprites/luigi.png` (no other `/sprites/` files). Rendered every roster: Mario + Luigi (spring), Peach +
  Daisy (summer), Bowser + Waluigi (autumn) and swapped Waluigi + Bowser (winter); real-key walking flipped
  facing (after holding A, Mario at x = 543 facing left; after ArrowRight, Luigi at x = 737 facing right).
  Zoom crops (`mh2-zoom-<hero>.png`) and six side-by-side strips against Block Bros. Brawl
  (`mh2-compare-{mario,luigi,peach,daisy,bowser,waluigi}.png`, same hero scaled to the same pixel height)
  show identical art: photo M/Luigi cutouts and the same Peach/Daisy/Bowser/Waluigi voxel pixels.
- **Round 1, real keys (spring, Mario P1 / Luigi P2):** F at closed door 1 → valid knock (house 1 opens, 2
  mushrooms spawn, `attackPenalties 0`, `whiffs 0`), Num 0 at closed door 4 → both knocked → collect
  immediately (`00:20`). P1 collected a real green `+10` (waited 1 s); P2 collected a real green `+10`.
  Paused mid-wait with `P`: clock and `progressMs` frozen, mushroom list identical across 0.65 s, overlay
  shown; resumed. P1 stood on an active mushroom (collecting 433 ms) and pressed F → **attack penalty**:
  score 10 → 0, `lastPenalty { hero: mario, hitIds: [mushroom], lostPoints: 10, scoreBefore: 10, round: 1 }`,
  `attackPenalties 1`, `whiffs 0`, the hit mushroom reset to `ready` (progress 0), P2 score untouched, red
  swat arc + red flash + `NO ATTACKING! / POINTS WIPED! MARIO · HIT A MUSHROOM!` banner + `-10 PTS!` floater;
  stepping away at once left P1 at 0 (no points from the hit). P1 walked to the open road (no active
  mushroom within 110 px) and pressed F → **harmless whiff**: `whiffs 1`, `attackPenalties` stays 1, scores
  unchanged, `lastWhiff { hero: mario, side: left, round: 1 }`, `lastPenalty` unchanged, `lastReason`
  `Mario swung at nothing — harmless whiff!`, pale `WHIFF!` floater + pale arc, no banner/red flash. Round
  finished 10–30 after debug-collecting the rest.
- **Round 2:** at knock, P1 F and P2 Num 0 on the empty plaza → both harmless whiffs (`whiffs` 2 / 1, scores
  10–30 and penalties unchanged). P1 walked around to house 5, real F → valid knock (no penalty), walked to
  its own spawned mushroom and pressed F again → **attack penalty** (`hitIds` `[that mushroom]`, score
  10 → 0, `attackPenalties 2`, P2 50 untouched, phase stays `knock`, hit mushroom `ready` again). House-5
  mushrooms were then collected (P2 80) while the house stayed open; P2 walked to that **opened house door
  with no active mushrooms nearby** and pressed Num 0 → **whiff** (`whiffs 2`, `attackPenalties 0`, score 80
  unchanged). P2 walked to closed house 6, Num 0 → valid knock → collect early; `forceRoundEnd` → remaining
  mushrooms `gone` for 0 pts.
- **Round 3 (debug helpers):** `attack('mario')` on the plaza → `{ outcome: 'whiff', penalty: false,
  hitIds: [] }` (`whiffs 3`). `knockHouse(2,'mario')` + `knockHouse(3,'luigi')` → collect; `placePlayer`
  next to a house-2 mushroom then `attack('mario')` → `{ outcome: 'attack', penalty: true, hitIds: [m1, m2] }`
  (two mushrooms in range = one penalty, `lostPoints 0`), `attackPenalties 3`; rest collected via debug →
  Mario 10, Luigi 150.
- **Round 4 / zero knocks / results:** during the intro real F + Num 0 → both harmless whiffs (scores
  10–150 unchanged, no new penalty); during knock F on the plaza → whiff (`whiffs 5`); zero knocks →
  `NO KNOCKS!` (no mushrooms/houses) → results `WINNER: LUIGI`, `ROUND COMPLETE · SPRING`,
  `4 rounds complete`, both 5/5 hearts; hook absent on results. **Play Again:** fresh round 1, 0–0, all
  penalties/whiffs/`lastPenalty`/`lastWhiff` reset; real F on the plaza → `whiffs 1`, no penalty.
- **Production preview (:4230):** all five debug hooks `undefined` in lobby and play; four-game lobby;
  winter Mario + Luigi run: `mario.png` + `luigi.png` requested, plaza F whiff, real knocks at doors 1 and 4
  → `00:20` collect, real collect `+10` (HUD `10`), then real F next to a mushroom → HUD `0`; 0 console
  errors/warnings, 0 failed requests, 0 HTTP ≥ 400. (`mh2-prod-knock/whiff/knocked/collect/after-f.png`.)
- **Other games:** unchanged by this follow-up (no platformer/engine/registry edits); full `npm test`
  (including the 19 registry tests and the other three games' suites) and `npm run build` stay green.

## Deviations, shortcuts & known limitations

- **4 × 2 grid with south-facing doors:** top row houses 1–4 face the boulevard; bottom row houses 5–8 face
  the lower lane, so reaching a bottom-row door means walking around the house through its 56 px side strips.
  Decorative fences/hedges/flower beds/planters have no collision (`OBSTACLES` = 8 house bodies only) so kids
  cannot snag on scenery; the direct lanes from the plaza to houses 2 and 3 are kept clear.
- **Houses are per-round:** every round closes and restocks all 8 houses. Each house can be knocked once per
  round by one hero: it opens immediately on the first knock, so the other hero pressing the action key at
  that door only gets a knock if it is still closed; otherwise it is a swing (whiff away from mushrooms, or a
  penalised hit if an active mushroom is within 60 px).
- **Hit-only attack penalty (v2):** the swing penalises ONLY when an active mushroom (`spawning`, `ready` or
  `collecting`) is within `ATTACK_RADIUS = 60` px centre-to-centre of the hero at press time. Every other
  press is a harmless whiff. Knock at a valid closed door always wins even if a mushroom is also in reach
  (houses are 300 px apart and spawn spots sit in their own garden, so this is effectively unreachable in
  normal play, but the rule is explicit and tested). A hit never collects/removes a mushroom and never pays
  points; it resets any wait in progress on the hit mushroom(s) to 0 so the same swing can never be followed
  by the old 1 s wait completing. A hit while the hero already has 0 points still counts as a penalty
  (`attackPenalties += 1`, `lostPoints 0`, banner + `0 PTS!` floater). One swing hitting two mushrooms is one
  penalty listing both `hitIds`.
- **Mushrooms pop in 320 ms** (`spawning`) before they are collectable; collecting is blocked until `ready`.
  Spawning mushrooms are already hittable (they are active). Collecting ends as soon as nothing is left
  (`spawning` counts until it becomes ready/gone).
- **Sticky collection:** a hero who started collecting keeps the mushroom while in range even if the other hero
  is closer; a hero leaving range resets that mushroom to 0 so anyone in range can restart it.
- **Shared hero sprites:** Mario/Luigi are the photo PNGs from `public/sprites/` (`/sprites/mario.png`,
  `/sprites/luigi.png`), Peach/Daisy/Bowser/Waluigi are generated with the platformer's `drawHeroArt`; MH
  keeps no hero art of its own (old grids/palettes/`drawMatrix` removed). All six display 92 px tall
  (`HERO_DRAW_H`), so Luigi is slightly narrower than Mario/voxel heroes because of the photo aspect ratio.
  Movement/hit boxes are unchanged (`PLAYER_RADIUS = 15` at the feet; sprites are visual only), so the wider
  sprites can visually overlap a house wall by a few pixels when hugging it from the side. If the platformer
  ever changes `hero-art.ts` or the PNGs, Mushroom Hunt follows automatically.
- **Attack key is edge-triggered** (auto-repeat ignored). Debug `attack(hero)` now runs the same real
  action-key path (knock / hit-penalty / whiff) and returns `{ outcome, penalty, hitIds } | null`; it no
  longer forces a penalty at a door — QA places the hero near a mushroom with `placePlayer` first.
- **`lastPenalty`, `lastWhiff`, `attackPenalties`, `whiffs` persist for the match**; `knockCount` and
  `knockedHouse` reset each round. After results the engine destroys the instance, so debug snapshots are
  unavailable until Play Again.
- **Prompt/nameplate overlap:** standing right at a door puts a hero's nameplate near the roof number badge
  (and the `OPEN!` sign can sit over the plate of a hero at an opened house); the right player's plate lifts
  22 px when both heroes are within 84 px horizontally / 44 px vertically. Prompts drop below the door when
  they would overlap a top chip; `WHIFF!`, penalty and `+10`/`+20` floaters spawn above the nameplate and
  render at depth 2080 (above the 2050 roof badges and `OPEN!` signs, below the 2100 chips and 2200 banners), so
  they stay legible at opened-house doors (whiff, hit penalty and collection alike).
- **SFX not audibly checked** (all calls are try/catch-guarded and ran without console errors); the
  boot-failure card was not force-triggered in a browser (same verified pattern as the other games).
- **P2 needs a numpad** for `Numpad0` (same as Brawl and Little Houses). `P`/`Esc` are engine-only.
- **Docs untouched by this task:** README, AGENTS.md, ENGINE_CONTRACT.md, PLATFORMER.md, registry and the
  other game docs were left for the docs sync; this file keeps the original request bullets at the top and
  the implementation notes below. `dist/` was rebuilt for the production preview check.
