- 19 houses in a grid, with gardens and backyards, connected by roads; one contains a red mushroom, the others shiitake mushrooms.
- 2 players, start in the middle.
- 10 rounds; each round players have 20 seconds to pick a house and knock on it.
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
| `rules.ts` | Pure constants + helpers: town grid (20 lots, 19 houses, plaza, doors, knock radius), collision/movement, seasons, phases/timings, HUD helpers, red-house pick, per-player knock state/opening/outcome/finder/status helpers, per-door shiitake rolls, shiitake count/HP/spawns, swat table (6 heroes) + radial hit test + swat knockback helpers, detour planner for blocked chasers, score outcomes (kill/found/wipe), contact windup, input sides |
| `rules.test.ts` | 50 pure tests (town grid, collision, input for all 6 heroes, seasons, knocking/opening/outcomes/status, zero-knock rounds, rounds/timers/HUD with 6 keys, spawns, swat table/balance/knockback for Bowser & Waluigi, detour planning) |
| `art.ts` | Procedural pixel art textures: seasonal backdrop (roads, lots, gardens, backyards, plaza), 6 house palettes × 4 seasons, cleared overlay, fountain, door glow, 6 hero sprites (Peach/Daisy via platformer `drawHeroArt`; Bowser & Waluigi self-contained blocky voxel art in this file), hero weapons/FX (sword/glove/wand/hammer/flame/racket + slash/shock/heart pulse/flower shock/fire burst/fire jet/racket whirl), shiitake, red mushroom, weather sprites |
| `scene.ts` | `LittleHousesScene` (Phaser.Scene): phase machine, input, players (all 6 heroes), shiitakes, red mushroom, FX, weather, HUD push, debug API |
| `sfx.ts` | Try/catch-guarded WebAudio synth SFX (knock, door, spawn, slash/whoosh/wand/hammer/fire-burst/racket, hit, pop, puff, hurt, KO, respawn, fanfare, bonus, sad, tick, time-up) |

Hero art: Peach and Daisy reuse `drawHeroArt` from `src/games/platformer/hero-art.ts`; Mario and Luigi
load `/sprites/mario.png` and `/sprites/luigi.png` unchanged; **Bowser and Waluigi are drawn procedurally
inside `little-houses/art.ts`** (4 px voxel blocks, same blocky Minecraft style and 80 px town display height
as the other heroes, no dependency on platformer files). No new dependencies, no external assets or network.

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
  bowser: { move: 'Move', jump: '', attack: 'Knock / Swat' },
  waluigi: { move: 'Move', jump: '', attack: 'Knock / Swat' },
},
```

Tagline: `Knock on doors, swat shiitake and find the red mushroom — but never squish it!` Description
mentions all six heroes and their signature weapons (sword, power glove, heart wand, flower hammer,
Bowser's Fire Burst, Waluigi's Racket Whirl).

- ROUND LENGTH is hidden in the lobby while Little Houses is selected and the results kicker omits the
  duration (`ROUND COMPLETE · NORMAL · SPRING`). Difficulty and season stay visible and are honored.
- Controls cards show two rows per active hero: `W A S D` Move + `F` Knock / Swat (P1), `← ↑ ↓ →` Move +
  `Num 0` Knock / Swat (P2). Hint: `P1 left keys: W A S D + F · P2 right keys: ← ↑ ↓ → + Num 0 · P2 gets
  the other hero.`
- **Input (physical `event.code`, capture-phase window listeners):** P1 left side = `KeyW` `KeyA` `KeyS`
  `KeyD` move, `KeyF` action; P2 right side = `ArrowUp` `ArrowDown` `ArrowLeft` `ArrowRight` move, `Numpad0`
  action. The two sides map to `config.leftHero` (P1) and `config.rightHero` (P2) — any of the 30 ordered
  rosters (6 heroes) works; characters, weapons, HP and scores stay with the hero, keys and spawn/respawn
  positions follow the side.
- Movement is 4-directional at 220 px/s; diagonals are normalized (each axis × 1/√2). Facing flips with the
  last horizontal direction (P1 starts facing right, P2 facing left).
- While the scene is active, keydown ignores `ctrlKey/metaKey/altKey` chords and calls `preventDefault()`
  on the ten mapped codes only. `P` and `Escape` are never read or prevented by the game (engine pause).
  Held keys are cleared on scene pause, window blur and shutdown. Nothing is recorded or prevented while
  paused.
- Action key (level-triggered, hold repeats on the cooldown):
  - **Pick phase:** each player may knock **at most one** house per round. An unlocked player with an
    uncleared house door within 52 px → records that player's pending knock (house wobble, knock SFX,
    `P1 KNOCK!`/`P2 KNOCK!` float, P1/P2 badge on the door, 300 ms knock hop, `knocked #n · waiting` status
    pill) and is **locked in** for the rest of the pick: further action presses do nothing and the near-door
    prompt/glow is hidden for that player only. Knocking a cleared house instead gives the harmless `EMPTY!`
    puff and does **not** lock the player in (so they can still knock an uncleared house). Nothing in reach →
    harmless swat animation. Knocks never resolve a door by themselves: doors open together when **both**
    players have knocked, or at the 20 s pick timeout (any player who knocked gets their door opened; if
    nobody knocked, no door opens at all — there is no auto-knock and no random pick).
  - **Fight / red phase:** swat with the hero's weapon. During a mixed red + wrong-door round, shiitake AND
    the red mushroom are both active and hit by swats (and shiitake contact still hurts); swats can hit the
    red mushroom too — that is the danger.

## Roster & HUD

- HUD via `ctx.updateHud`: `timeLeftMs` = current phase clock (pick counts down from 20000, fight from
  15000, red from 10000; intro shows the full 20000; knock/noKnock/fightEnd/redBonus/redWipe/ending show 0),
  `score`/`hp`/`maxHp` keyed by all six heroes (inactive zero, active 5 max hearts; engine HUD binds the
  active pair in side order with hero colours). HUD pushes happen on
  every frame (the engine diffs DOM) and immediately on score/HP changes. When the second knock opens the
  doors early the pick countdown stops and the doors-open beat pushes `timeLeftMs: 0` (`00:00`).
- Final result: `ctx.finish(makeResult(score, hp, maxHp, { leftHero, rightHero }, reason))` called exactly
  once after the ending beat. Reasons: `Red mushroom found by <Name>!`, `Red mushroom squished by <Name>!`,
  `10 rounds complete`. The engine recomputes the winner from the two active scores (draw allowed) and
  renders both active heroes in side order.
- In-canvas UI: top-left season chip `SPRING · BLOSSOM SHOWERS` / `SUMMER · SUNNY SPARKLES` /
  `AUTUMN · FALLING LEAVES` / `WINTER · SNOWFALL`; top-centre persistent round chip
  `ROUND n / 10 · PICK A HOUSE!` / `DOORS OPEN!` / `NO KNOCKS!` / `FIGHT!` / `NICE SWATTING!` /
  `RED MUSHROOM!` / `RED BONUS!` / `OH NO!` / `COMPLETE!` (`GET READY!` during the intro beat);
  `FOUND BY <NAME>!` chip (hero-coloured) under the round chip once the red house is opened; a pick
  status pill under the round chip (`P1: KNOCK A DOOR! · P2: KNOCK A DOOR!` → `P1 KNOCKED #7 · WAITING
  FOR P2!` / `P2 KNOCKED #12 · WAITING FOR P1!`, accent changes when someone is locked in; hidden outside
  `pick`); P1/P2 door knock badges on each knocked door (gold P1 / blue P2, both side-by-side when both
  knocked the same door; depth 2050 above heroes/nameplates/floating text so they stay readable even when
  a hero stands on the door); 1.3 s intro banner
  `LITTLE HOUSES` + season tagline + `ROUND <N> / 10 · PICK A HOUSE!` where `<N>` is the current round
  (`ROUND 1 / 10` on round 1, `ROUND 2 / 10` on round 2, … `ROUND 10 / 10` on round 10; the plate is sized
  for the widest two-digit label, and the line is re-synced in `startRound()` on every round, so it resets
  to round 1 on Play Again). While the intro banner shows `ROUND <N> / 10 · PICK A HOUSE!`, the top chip
  shows the same round with its intro label `ROUND <N> / 10 · GET READY!`. Engine HUD/overlay sit outside
  the canvas.
- Transient centre-screen flash banners (`DOORS OPEN! · HOUSE #n!` / `HOUSES #a & #b!`, `NO KNOCKS! ·
  TIME'S UP! NO DOOR OPENED!`, `FIGHT! · n SHIITAKE! SWAT THEM!`, `TIME'S UP! · THEY BURROWED AWAY!`,
  `RED MUSHROOM! · FOUND BY <NAME>! [+ n SHIITAKE!]`, `+300 RED BONUS!`, `POINTS WIPED!`) live 650–1250 ms
  in the delta-driven FX list (depth 2200, below the intro banner at 2300) and are tagged as banners:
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
| `PICK_MS` | 20000 | pick-a-house timer per round |
| `FIGHT_MS` | 15000 | fight cap; remaining shiitake burrow at 0 for 0 points |
| `RED_MS` | 10000 | survive with the red mushroom alive |
| `INTRO_MS` | 1300 | round intro banner, no timers tick |
| `DOOR_OPEN_MS` | 450 | doors-open beat (`knock` phase): opened doors shake/open, both players locked |
| `KNOCK_HOP_MS` | 300 | hero hop when their pending knock registers |
| `NO_KNOCK_MS` | 700 | `noKnock` beat when pick times out with zero knocks |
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

| Hero | Weapon | Damage | Cooldown | Reach (+8 px target pad) | Knockback (shiitake / red) | Kind | Visual |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Mario | Sword | 1 | 300 ms | 74 px | 230 / 150 px/s (base) | `melee` | held sword swing + cyan slash arc |
| Luigi | Power Glove | 2 | 600 ms | 64 px | 230 / 150 px/s (base) | `melee` | held glove thrust + blue shockwave |
| Peach | Heart Wand | 1 | 420 ms | 88 px | 230 / 150 px/s (base) | `pulse` | held wand wave + pink heart pulse ring |
| Daisy | Flower Hammer | 2 | 650 ms | 80 px | 230 / 150 px/s (base) | `melee` | held hammer smash + gold petal shockwave |
| Bowser | Fire Burst | 2 | 680 ms | 86 px | 380 / 248 px/s (strong) | `burst` | held Fire Flower + radial orange/red/yellow flame ring + forward flame jet from mouth + ember burst |
| Waluigi | Racket Whirl | 1 | 340 ms | 96 px | 270 / 176 px/s (light-medium) | `whirl` | held purple/yellow racket + spinning purple/yellow racket-arcs whirl (with yellow balls) + spark burst |

- **Existing four heroes are unchanged** (`SWAT` entries keep exactly their name/cooldown/damage/reach/
  swingMs/kind and base 230 px/s shiitake knockback = 150 px/s red knockback). New heroes use the optional
  `SwatSpec.knockback` field (shiitake px/s, default `SHIITAKE_KNOCKBACK_SPEED = 230`); pure helpers
  `swatKnockback(hero)` and `swatRedKnockback(hero)` (base `RED_KNOCKBACK_SPEED = 150` scaled by the
  knockback ratio) drive `damageShiitakeInternal` / `damageRedInternal` in the scene.
- **New hero balance:** Bowser's Fire Burst is a slow heavy radial pulse — 2 dmg kills normal-HP (3)
  shiitake in 2 swats ~680 ms apart, wider than Mario (`86 > 74`) with the strongest knockback (380 px/s),
  so it also sweeps 2–3 clustered shiitake at once; Waluigi's Racket Whirl is the fastest long-reach swatter
  — 1 dmg, 340 ms cooldown and 96 px reach (> Peach's 88), killing normal-HP shiitake in 3 swats ~680 ms
  apart with light-medium knockback (270 px/s). Both stay inside the validation envelope (cooldown
  250–700 ms, damage 1–2, reach 60–100 px, swingMs ≤ cooldownMs) and neither has a special red-mushroom
  rule: both can still squish the red mushroom and wipe their own score.
- A swat hits **every** active shiitake (and the red mushroom) inside the radial reach, at most once per
  swing (per-target `hitIds`/`redHit`); swings are independent of facing; no friendly fire; holding the
  action key repeats on the cooldown. Harmless swats (pick phase, nothing in reach) animate (including the
  signature Bowser/Waluigi FX) and take the cooldown but deal no damage.
- **Balance:** 2–4 shiitake per wrong house, +20 each (max 80 per fight); the red bonus is 300 = 15 kills,
  bigger than any single fight and roughly 3–4 perfect rounds, but a 10-round match can yield up to 800
  shiitake points, so it is a huge swing rather than an automatic win if the other hero has been farming.
  Squishing the red mushroom wipes the killer's **cumulative** score to 0 (including any points from
  earlier rounds), gives nobody a bonus, ends the game immediately and leaves the other hero's score
  untouched (the winner can be a draw). If the finder squishes it, the finder keeps nothing. Pure score
  helpers `applyShiitakeKill`, `applyRedFound`, `applyRedWipe` return new maps and never mutate.

## Flow / state machine

Phases (`Phase`): `intro → pick → (knock | noKnock)`; `knock → fight | red`;
`fight → fightEnd → (intro … | ending → finish)`; `noKnock → (intro … | ending → finish)`;
`red → redBonus | redWipe → finish`. Every phase counts down `phaseTimeLeftMs` by clamped frame delta
(`MAX_FRAME_MS = 100`); `PHASE_MS` holds each length. There is **no auto-knock**: doors only open for
houses a player actually knocked.

1. **Match start:** red house picked uniformly from 19 (`pickRedHouse`) and kept secret; scores 0; round 1
   intro (1.3 s, both heroes already standing at their plaza spawns, full hearts, timer held, banner
   `LITTLE HOUSES` / season tagline / `ROUND 1 / 10 · PICK A HOUSE!`). Every later round re-enters the same
   intro beat through `startRound()` with its own round number in the banner (`ROUND 2 / 10` … `ROUND 10 /
   10`) and with any leftover flash banner from the previous fight removed first.
2. **pick (20 s):** heroes move and knock. Per-player pending knock state `knocks = { left, right }` (house
   number or null) plus `knockOrder` (registration order) is reset every round. Near-door highlight:
   pulsing additive door glow + bouncing prompt chip `F: KNOCK!` (P1) or `Num 0: KNOCK!` (P2) for the
   nearest uncleared house in reach among **unlocked** living players (both unlocked in reach → the closer
   one). The prompt normally sits above the roof (`y = house.y - 68`), but when that 28 px prompt rect would
   overlap a visible top HUD chip (season/round/status/finder) it drops BELOW the door at
   `y = doorY + 28` (over the front garden/lane, clear of hero feet/weapon/nameplate and top chips) — in
   practice the row-0 centre houses (house 3 always, and `Num 0: KNOCK!` at houses 2/4 when its wider pill
   would clip the status pill). Locked-in players get no prompt/glow. The status pill shows who has knocked
   and who the game is waiting for; P1/P2 badges sit on the knocked doors. Timer ticks in the last 3 s.
3. **Registering a knock** (shared by real F/Num 0 action presses and debug `knockHouse`): requires
   `phase === 'pick'`, an integer uncleared house number, a living hero, and `canKnock(knocks, side, phase)`
   (that player has not knocked yet — locked-in presses do nothing). It records `knocks[side] = house`,
   appends the side to `knockOrder` (updatePlayers visits left before right, so a true same-frame tie puts
   P1/left first), starts the 300 ms knock hop, faces the door, wobbles the house door, plays knock SFX/FX,
   and locks that player in. Knocking a cleared house instead gives the harmless `EMPTY!` puff and does not
   lock the player in. As soon as **both** players have knocked (same or different houses), `openDoors()`
   runs immediately — one knock alone never resolves a door.
4. **openDoors (second knock or pick timeout with at least one knock):** `collectOpenedHouses(knocks,
   knockOrder)` returns the unique knocked house ids (same-house pairs dedupe to one door). If the red house
   is among them, `finderFor(knocks, redHouseId, knockOrder)` picks the player whose knock registered first
   (first-knocker; same-frame tie → P1), and `resolvePickOutcome(opened, redHouseId, finder)` yields
   `none | fight | red (+ wrongHouses)`. Every opened house is added to `cleared`, wobbles for the beat and
   shows a door-open doorway overlay; the prompt/glow hides, SFX door-open plays, banner
   `DOORS OPEN! · HOUSE #n!` / `HOUSES #a & #b!` flashes and the game enters **knock** for 450 ms with the
   pick timer zeroed/frozen (`hudTimeForPhase` → 0). `redRevealed`/`finder` are set here only when the red
   house is actually opened.
5. **knock (450 ms, doors-open beat):** movement and inputs for both players are locked. When it expires
   the opened houses are boarded (`EMPTY` overlay) and the beat resolves:
   - **fight:** every opened wrong house rolls its own 2–4 shiitake (`rollShiitakeCounts`, one
     `randomShiitakeCount` per door) and `spawnShiitakePositions(house, count, rand, avoid)` places them at
     walkable spots around that house (front garden / side strips / lane below), preferring ≥ 64 px from
     living heroes and ≥ 42 px apart, never inside house bodies/fountain/outside bounds. Dual wrong doors
     therefore spawn two combined waves (4–8 shiitake, no total cap; adjacent lots' spots cannot overlap).
     Phase is **fight** (15 s, `FIGHT! · n SHIITAKE! SWAT THEM!`). Shiitake chase the nearest living hero
     at 78 px/s (see detour below), collide with houses, telegraph contact for 650 ms (`!` bubble + filling
     bar) then deal 1 heart, knock back and set 1300 ms i-frames; the attacker recovers 420 ms. Hero KO →
     invisible/respawn timer 1200 ms → respawn at plaza with 5 HP + 1500 ms invulnerability, score kept.
     Kill = +20 to the final swatter, white hit flash, knockback, poof + `+20` float.
     - All active shiitake dead → `fightEnd` (450 ms beat, chip `NICE SWATTING!`).
     - Timer 0 → remaining active shiitake burrow (poof, 0 points), `TIME'S UP! · THEY BURROWED AWAY!`,
       `fightEnd`.
   - **red (10 s):** the red mushroom (3 HP, harmless by contact) spawns in the red house's front garden
     (`redSpawnPoint`), hops and wanders nervously inside its front garden + lane box (`redWanderBounds`),
     with orbiting gold sparkles, pulsing target ring, HP pips and the hero-coloured `FOUND BY <NAME>!`
     chip. If a wrong door was opened in the same beat, its 2–4 shiitake also spawn at the start of the red
     phase (banner `RED MUSHROOM! · FOUND BY <NAME>! + n SHIITAKE!`) and stay fully active during the red
     timer: same chase/contact-dangerous AI, swattable by both heroes, kills still +20 to the attacker, and
     the HUD clock is the red timer (`RED_MS = 10000`). Both end rules are unchanged:
     - **Timer expires with red alive:** `score[finder] += 300` (finder only), remaining shiitake vanish with
       a puff for 0 points, `+300 RED BONUS!` banner, float on the finder, red celebrates → **redBonus**
       (900 ms) → finish with `Red mushroom found by <Name>!`. No more rounds. Timer-wins: the phase check
       runs before input, so a red at 1 HP still survives when the clock hits 0.
     - **Swatted to 0 HP (last hit's hero):** `score[killer] = 0` (including any points from shiitake killed
       earlier, even in the same red phase), no bonus for anyone, other scores unchanged, remaining shiitake
       vanish for 0 points, `POINTS WIPED! · OH NO! <NAME> SQUISHED IT!`, `0 PTS!` float, red sad poof +
       burst → **redWipe** (900 ms) → finish with `Red mushroom squished by <Name>!`. Ends the match
       regardless of round; the engine recomputes the winner (may be a draw).
6. **Zero-knock pick timeout (`noKnock`, 700 ms):** when the pick timer reaches 0 and neither player
   knocked, NO door opens: no house is cleared, no shiitake/red spawns, `redRevealed` stays false, scores
   are unchanged. `TIME'S UP!` SFX, banner `NO KNOCKS! · TIME'S UP! NO DOOR OPENED!`, chip
   `ROUND n / 10 · NO KNOCKS!`; the round still counts and after 700 ms play advances to the next round
   (or **ending** with `10 rounds complete` after round 10). One-knock timeouts instead call `openDoors()`
   and open only the knocked player's door.
7. **fightEnd / noKnock →** `startRound(round + 1)` (both heroes reset to plaza spawns, alive, 5 HP, pending
   knocks/locks/badges/door overlays/outcome cleared; cleared houses and scores persist; the intro line and
   chip update to the new round) or, after round 10, **ending** (900 ms) with reason
   `10 rounds complete`.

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
  are always legible on cream door badges. A pending knock wobbles the house/door for 320 ms and shows the
  door knock badges; the doors-open beat shakes each opened house and overlays a procedural open-doorway
  texture (`TEX.doorOpen`, warm light spilling out) for the 450 ms before the `EMPTY` overlay/spawns.
- Heroes (6): all displayed at 80 px tall (scaled from a 128 px-tall texture by `HERO_DRAW_H / height` so
  every hero shares town scale; smaller than the platformer's 124 px so the town reads well), each with
  ground shadow, always-visible held weapon (sword / drawn blue power glove / heart wand / flower hammer /
  **Bowser's Fire Flower** / **Waluigi's purple-yellow racket**), hero-tinted facing chevron, swing
  animation + weapon FX, invulnerability blink, white hurt flash, KO hide + respawn sparkle, and a
  `P1`/`P2` + hero-name chip above the head using engine `PLAYERS` names/colours (the right chip lifts
  20 px when both heroes stand together so they stay readable). Dead (KO/out) heroes hide sprite, weapon,
  cue, shadow and chip; living heroes keep the same idle/move/hop/swat/procedural-bob visuals in the red
  phase too. All six sprites are canonically right-facing; body & held weapon flip with facing (`flipX`),
  and the held weapon sits at the hero's feet-relative rest pose, mirrored on the left.
- **Bowser sprite** (`lh-hero-bowser`, 96×128 canvas = 24×32 blocks of 4 px, self-contained in
  `art.ts`, displayed ~60 px wide → hulking silhouette): orange body, dark-green shell with cream rim and
  cream spikes around the shoulders/sides, red mane tuft and angry red brows, cream horns, big snout with
  nostrils/mouth/white teeth, red eyes, tan segmented belly plates, black spiked cuffs on both wrists,
  orange legs and three-clawed cream feet.
- **Waluigi sprite** (`lh-hero-waluigi`, 80×128 canvas = 20×32 blocks of 4 px, self-contained in `art.ts`,
  displayed ~50 px wide → tall lanky silhouette): purple cap with yellow inverted-L `Γ` emblem and brim,
  pointy ears, long pale face with angry eyes, pink nose, jagged black mustache, dark shirt, purple
  overalls bib/straps with two yellow buttons, white gloves, long thin purple legs, pointy purple shoes
  with yellow tips.
- **Signature swat visuals:** Bowser's held Fire Flower (`lh-flame`, 40×48) swings forward on a swat while
  `lh-fire-burst` (200×200 orange/red/yellow radial flame ring with flame tongues, ~98 px outer radius)
  expands around his feet, `lh-fire-jet` (112×56 additive flame cone, flipped by facing) shoots forward
  from his mouth, and ember blocks burst out; Waluigi's held racket (`lh-racket`, 64×64 purple frame +
  yellow strings) swings while `lh-racket-whirl` (200×200, two opposite purple/yellow racket arcs with
  yellow balls) spins 300° around him over 280 ms and yellow/purple sparks burst out. Existing four
  heroes' swing FX are untouched. No separate weapon pickup system: every hero always holds their weapon
  (same always-held pattern as before), and the new FX also play for harmless pick-phase swats.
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
  knockHouse(houseId: number, byHero?: PlayerId): boolean;   // records pending knock; byHero defaults to leftHero
  placePlayer(hero: PlayerId, x: number, y: number): boolean; // living active hero -> nearest walkable spot
  damageShiitake(id: number, amount: number, byHero: PlayerId): boolean; // fight or red phase
  damageRed(amount: number, byHero: PlayerId): boolean;       // red phase only
  setPhaseTimeLeft(ms: number): boolean;                      // clamp 0..PHASE_MS[phase]
}
```

- `knockHouse(houseId, byHero?)` records that active hero's pending knock through the same
  `registerKnock()` path as the real keys, independent of hero position. It validates pick phase, an
  uncleared house, that the hero has not knocked yet (and is alive), returns `false` otherwise, and does
  **not** open doors by itself — unless it is the second player's knock, in which case the normal
  both-knocked trigger calls `openDoors()` immediately. To exercise a timeout, call `knockHouse` once and
  `setPhaseTimeLeft(0)` (or use the real keys/clock); to exercise zero knocks, just let the pick clock run
  out or `setPhaseTimeLeft(0)` with no knocks.
- Live snapshot (`{ phase, round, phaseTimeLeftMs, resolvedSeason, leftHero, rightHero, sides, scores, hp,
  maxHp, redHouseId, redRevealed, finder, houses, players, shiitakes, redMushroom, lastReason, input, knocks,
  lockedIn, knockOrder, openedHouses, pickOutcome, paused, ended, difficulty }`):
  - `knocks`: all six hero keys → pending knock house number or `null` (inactive heroes always `null`);
    reset every round. `lockedIn`: all six hero keys → boolean (`knocks[hero] !== null`).
  - `knockOrder`: sides in registration order (`['left']`, `['left', 'right']`, `['right', 'left']`; left
    is registered before right within a frame, so a true same-frame tie is `['left', 'right']`).
  - `openedHouses`: unique house numbers resolved by the latest doors-open beat (empty before it and after
    the next `startRound`); `pickOutcome`: `'none' | 'fight' | 'red'` for the latest beat (stays set
    through the fight/red/ending beat until the next round reset). `redRevealed`/`finder` become true/set
    only in `openDoors()` when the red house is one of the knocked houses.
  - No auto-knock fields exist (removed with the auto-knock behavior).
  - `houses`: 19 × `{ number, col, row, x, y, doorX, doorY, cleared, isRed }` (`x/y` = lot centre).
  - `players`: the two active players in side order `[{ id, side, tag, x, y, hp, score, alive, facing,
    attacking, cooldownMs, invulnMs, knockMs, respawnMs, weapon, heldVisible, heldTexture, flipX }]`
    (`x/y` = feet/ground position; `hp` 0 while dead).
  - `shiitakes`: `[{ id, x, y, hp, maxHp, state: 'active' | 'dying', facing, contact: Record<PlayerId, number> }]`.
  - `redMushroom`: `{ x, y, hp, maxHp, alive }` or `null` (remains with `alive: false` during the wipe beat).
  - `scores`/`hp`/`maxHp`: all six hero keys, inactive zero. `players[].weapon` is the `SWAT` name
    (`Fire Burst` / `Racket Whirl` for the new heroes) and `heldTexture` is `lh-flame` / `lh-racket`.
  - `input`: `{ held: string[], left: SideInput, right: SideInput }` (`{ up, down, left, right, action }`).
- Booting/destroyed snapshot: `{ phase: 'booting' | 'destroyed', paused, ended, resolvedSeason, leftHero,
  rightHero, sides, roster }` (season and roster are resolved before Phaser finishes booting, so the initial
  HUD already shows 0 points, 5/5 hearts and `00:20`).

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

`npx vitest run src/games/little-houses` → **50 tests** passing in `src/games/little-houses/rules.test.ts`
(the whole-repo `npm test` count also includes engine/platformer/gold-mountain suites owned by other passes).
The 50 pure tests cover: 20-lot grid/19 unique numbered houses/plaza cell/numbering skip/layout
validation/lookup+variants; spawns walkable & fountain; movement blocking/sliding, bounds clamping, nudge,
4-dir + normalized diagonals, facing, physical key mapping per side/hero (including Bowser/Waluigi on
either side, inactive new heroes get no input); season resolution + copy; uniform red-house pick; nearest
uncleared house in radius, cleared exclusion, tie-break; action outcome per phase (knock/puff/swat/none);
per-player `canKnock` (pick only, independent locks); unique `collectOpenedHouses` (same-house dedupe,
first-knocked order); `shouldOpenDoors` (both knocked early / timeout with a knock / never with zero
knocks); `resolvePickOutcome` (none / single wrong / dual wrong / red only / red + wrong combined, including
Bowser/Waluigi finders); `finderFor` (first knocker on same-red ties, P2-first order, true tie →
P1/left, null when red not knocked); `rollShiitakeCounts` (independent 2–4 per door, dedupe, seeded);
`pickStatusText` (nobody/one/both knocked); 10 zero-knock rounds consuming all rounds and ending; timings
(`DOOR_OPEN_MS` 450, `KNOCK_HOP_MS` 300, `NO_KNOCK_MS` 700, `PHASE_MS.knock`/`PHASE_MS.noKnock`) / rounds
1..10 / HUD clock / chip copy (`DOORS OPEN!`, `NO KNOCKS!`) / contact windup / contact progress; HUD
builder (all six keys incl. Bowser/Waluigi active pair, inactive zeros); shiitake count endpoints/range, HP
per difficulty, spawn positions walkable/clear/spread + door-camping fallback, red spawn/wander bounds,
detour planning; swat table for all six heroes (exact values for the unchanged four + Fire Burst/Racket
Whirl specs), per-entry validation envelope + new-hero viability, radial hit tests at 94 px (Bowser) and
104 px (Waluigi), knockback helpers (`swatKnockback`/`swatRedKnockback`, base heroes unchanged, Bowser >
Waluigi > base), kill points, balance (+300 = 15 kills, single-fight bounds), score outcomes for
kills/found/wipe including Bowser/Waluigi, six-key hero maps/rosters, and ending reasons for all six hero
names. All auto-knock helpers/tests (`pickRandomUncleared`, `autoKnockSide`, `knockOutcome`,
`KNOCK_LOCK_MS`) remain removed.

## Browser QA summary (dev :5202 + preview :4197, headless Chromium `--enable-gpu --use-angle=gl`)

- `npm run typecheck` clean; `npm test` 175/175 passing; `npm run build` OK (only the known Phaser
  chunk-size warning); `dist/` grep for
  `__littleHousesDebug|__minigameDebug|__platformerDebug|setEnemyFuse` → no matches.
- Pick/knock real keys (dev): P1 walked to a wrong door and pressed F → pending knock registered, phase
  stayed `pick`, door not cleared/opened, P1 `lockedIn` true, P2 false, timer still counting (`00:08`),
  status pill `P1 KNOCKED #7 · WAITING FOR P2!`, P1 badge on the door, prompt gone for P1; P1's further F
  presses (same door and another door) did nothing; P2 walked to another door and pressed Num 0 → as soon
  as P2's knock registered the HUD froze to `00:00`, chip `DOORS OPEN!` / banner `DOORS OPEN! · HOUSES
  #a & #b!` + door-open overlay/wobble played, `openedHouses = [a, b]`; fight spawned 2–4 shiitake per door
  (observed 3 + 4 = 7, normal HP 3, 15 s timer); debug kill +20; fight timeout burrowed leftovers, round 2
  reset knocks/locks/timers and kept cleared houses/scores; knocked cleared house puffed and did not lock;
  same-house dual knock (both at door 1) opened one door with one 2–4 wave and both P1+P2 badges during the
  open beat.
- Timeouts (real clock): P1-only knock stayed `pick` for ~7 s (no early open/auto-knock), then at 9.6 s
  timeout opened P1's door alone into a 2–4 fight wave; zero-knock round stayed untouched for 7 s, then
  entered `noKnock` (`redRevealed=false`, `finder=null`, `redMushroom=null`, no shiitake, no house cleared,
  scores 0, HUD `00:00`, chip/banner `NO KNOCKS! · TIME'S UP! NO DOOR OPENED!`) and incremented to round 2
  with heroes reset to the plaza at 5 HP; 10 fast empty rounds via `setPhaseTimeLeft` all entered `noKnock`
  with nothing opened/cleared/scored and finished with `10 rounds complete`, `DRAW!`, scores 0–0, kicker
  `ROUND COMPLETE · NORMAL · SPRING`.
- Red flows: P1 knocked red, P2 knocked a wrong house → `DOORS OPEN!`, then red phase 10 s (`00:10` HUD)
  with `finder = P1`, red 3 HP alive, P2's wrong-house wave (2–4, observed 4) active during red (chased,
  damaged P2 by contact, real Mario F swat killed one for +20); surviving the red clock gave finder
  +300 on top of the +20 (320–0), remaining shiitake vanished with 0 points/kept score, `Red mushroom
  found by Mario!`, results `WINNER: MARIO`. Mixed red+wrong with red killed: P2 killed a shiitake (+20),
  P1 killed one (+20) then `damageRed(3, P1)` → `redWipe`, P1's score 0 (including the +20), P2's 20 kept,
  remaining shiitake vanished for 0, `Red mushroom squished by Mario!`, results `WINNER: LUIGI` (20–0).
  Only P2 knocked red and P1 did not → pick timeout opened red alone, finder P2; red at 1 HP with timer 0
  survived (`+300` P2, `Red mushroom found by Luigi!`, `WINNER: LUIGI`) — timer beats kill. Both knocked
  the same red house: P1 first → finder P1 (`knockOrder ['left','right']`, +300 P1 only); P2 first →
  finder P2 (`['right','left']`); both keys dispatched in the same task/frame → order `['left','right']`,
  finder P1. `FOUND BY <NAME>!` chip only appears once the red door is opened, never while a knock is
  pending.
- Robustness: P paused while waiting after one knock (timer 9567.35 frozen across 0.7 s, knocks/openings
  unchanged) and resumed; P paused during the doors-open beat (phase `knock`, 366.66 ms frozen across
  0.6 s, opened houses kept) and resumed into fight; P paused during fight and during red (timer, shiitake
  and red positions frozen) and resumed; Play Again from results created a fresh round 1 with 0 scores, no
  knocks/locks/cleared, no outcome/finder, heroes at plaza 5 HP and real F knock worked; Brawl regression
  smoke booted with `__platformerDebug` and no errors; dev run had 0 console errors/warnings/404s.
- Preview build (:4197): all three debug hooks undefined in lobby and during play; real-key run P1 moved
  with WASD to house 7, pressed F → pending state (`P1 KNOCKED #7 · WAITING FOR P2!`, P1 badge, timer
  `00:08`/`00:06`, doors not open); P2 moved with arrows + Num 0 → `DOORS OPEN!` beat with HUD `00:00`
  then `FIGHT! · 2 SHIITAKE!`; one-knock-only run stayed pending past 5 s then opened into a fight at the
  real 20 s timeout; zero-knock run (autumn) showed the `NO KNOCKS!` beat at `00:00` and returned to
  round 2 intro (`00:20`); 0 console errors/warnings/404s.

Screenshots from this QA run live in `/tmp/opencode/b7-*.png` (dev: prompt, pending P1, locked P1 at
another door, doors-open beat, dual 7-shiitake fight, same-door pending/open/fight, timeout waiting/open/
fight, no-knock banner, round-2 intro, red pending/mixed/redBonus/redWipe/results, same-red both orders and
same-frame, paused waiting/open beat/fight/red, 10-empty-round results, Brawl smoke; prod: P1 pending,
doors-open, fight, timeout pending/open/fight, no-knock, round-2 intro).

### Six-hero update QA (Bowser + Waluigi, dev :5227 headless Chromium `--enable-gpu --use-angle=gl`)

- Lobby: all six hero radios render in both P1/P2 rows (`MARIO Sword`, `LUIGI Power Glove`, `PEACH Heart
  Wand`, `DAISY Flower Hammer`, `BOWSER Fire Flower`, `WALUIGI Racket`); selecting Bowser + Waluigi shows
  `W A S D Move` / `F Knock / Swat` and `← ↑ ↓ → Move` / `Num 0 Knock / Swat` cards and the description
  mentions six heroes and both new weapons; roster swaps (e.g. Waluigi + Peach, Bowser + Luigi) auto-check
  the radio rows and start the matching pair.
- In-game (Bowser + Waluigi, summer and spring): both procedural sprites render at 80 px town scale with
  readable silhouettes, P1/P2 + hero-name chips (`P1 BOWSER`, `P2 WALUIGI`) and orange/purple engine HUD
  colours; held Fire Flower (`lh-flame`) and racket (`lh-racket`) visible, flip with facing; `snapshot()`
  reports `weapon: 'Fire Burst'` / `'Racket Whirl'`. Real keys: P1 WASD moved and flipped (D +69.6 px
  facing right, A back facing left `flipX: true`, W −21 px); P2 arrows moved and flipped (Left −69.7 px,
  Up −21 px). Pick-phase harmless swats with real F/Num 0 showed the Fire Burst ring + flame jet and the
  Racket Whirl arc, with cooldowns 680/340 ms.
- Real keys at doors: P1 F knocked wrong house 7 (pending, locked in, phase stayed `pick`), P2 Num 0
  knocked wrong house 8 → `DOORS OPEN!` with `openedHouses [7, 8]`, `knockOrder ['left','right']`, then a
  7-shiitake normal fight (3 HP each). Bowser's Fire Burst with real F at 62 px hit for 2 (`hp 3 → 1`) and
  killed 3 clustered shiitake at once (+60, `hp 0`, cooldown 530 ms after 150 ms); Waluigi's Racket Whirl
  with real Num 0 killed at 76 px (+20 to Waluigi); HUD showed `BOWSER 60 PTS` / `WALUIGI 20 PTS`; round 2
  kept scores 60–80.
- Red flows: red house 10 found by Bowser with Waluigi opening wrong house 11 → red phase 10 s with 4
  wrong-door shiitake active, `FOUND BY BOWSER!` chip, both heroes standing by the red mushroom; timer
  expired with red at 3 HP alive → +300 Bowser (360–80), results `WINNER: BOWSER`,
  `Red mushroom found by Bowser!`. Separate run: Bowser knocked red 15, Waluigi knocked wrong 11; Waluigi
  first earned +20 on a wrong-door shiitake (20–0), then three real Num 0 Racket Whirl swats at red took
  it 3→2→1→0 → `redWipe`, Waluigi's 20 wiped to 0, Bowser untouched at 0 → results `DRAW!`, reason
  `Red mushroom squished by Waluigi!`. Play Again with Bowser + Waluigi started a fresh round 1 with 0–0,
  no cleared houses, new red house and the same roster; Change Settings → Waluigi + Peach started with
  `lh-racket` + `lh-wand` and purple/pink HUD; another lobby pick Bowser + Luigi started with `lh-flame` +
  `lh-glove` and orange/green HUD.
- Dev run had 0 console errors/warnings/pageerrors and 0 failed/404 requests. Screenshots:
  `/tmp/opencode/lh6-lobby-bowser-waluigi.png`, `lh6-start-bowser-waluigi.png`, `lh6-start-zoom.png`,
  `lh6-fx-bowser-close.png`, `lh6-fx-waluigi-close.png`, `lh6-fight-start.png`,
  `lh6-fight-bowser-fireburst.png`, `lh6-fight-waluigi-whirl.png`, `lh6-fight-after-kills.png`,
  `lh6-red-phase.png`, `lh6-red-phase-heroes.png`, `lh6-results-survive.png`, `lh6-red2-wipe-hit.png`,
  `lh6-red2-wipe.png`, `lh6-results-redwipe.png`, `lh6-swap-waluigi-peach.png`,
  `lh6-swap-bowser-luigi.png`. Production build/preview was not re-run in this six-hero pass.

## Deviations, shortcuts & known limitations

- **Hero height 80 px** (within the requested 76–92 px) and weapon grip/pose data are town-scale
  approximations of the platformer's held-weapon system; the swing FX are separate one-shot arcs/rings
  while the held weapon animates in place.
- **Winter roofs** show a blocky snow cap over the upper roof half with the lower shingles still visible
  (a deliberate readable compromise); row 3 houses have a shallower red-mushroom wander box (28 px tall)
  because the bottom play bound cuts the lane short — it still wanders/hops sideways across the full
  172 px width.
- **Knock prompt / badges layering**: prompts sit above the roof (`house.y - 68`), so for row 0 they appear
  in the top road strip and for rows 1–3 over the lane above; always on-screen. Prompts whose above-roof
  rect (`promptW` from its text + 22 px pad, 28 px tall) intersects a visible top chip are moved below the
  door at `y = doorY + 28` (inset clears the house shadow, hero feet at the door, and the plaza nameplate;
  depth 1700 stays above heroes/houses and below nameplates) — fixes the old house-3 case where the
  round/status chips (y 28 / y 62) completely covered `F: KNOCK!` / `Num 0: KNOCK!`. Prompt/chip overlap is
  evaluated after `updateChips()` each frame so dynamic status-pill widths are current. When both heroes
  stand on the exact same door the above-roof prompt can still sit behind nameplates (depth 1700 vs 1800);
  the P1/P2 door knock badges were raised to depth 2050 so they stay readable above heroes/nameplates. The
  pick status pill (depth 2100, y 62) slightly overlaps the top edge of row-0 roofs but stays clear of
  doors/numbers.
- **No auto-knock**: doors open only for houses a player actually knocked; a zero-knock timeout always
  burns the round with no house cleared and no score change (10 such rounds → `10 rounds complete`).
- **No projectile**: Peach's swat is a radial heart pulse (as specified), not a projectile. Bowser's Fire
  Burst and Waluigi's Racket Whirl are likewise radial top-down swats matching `SWAT` reach (the flame jet
  and spinning racket arcs are cosmetic FX that follow facing/spin; they do not travel, linger or hit
  outside the radial reach).
- **Bowser/Waluigi cues**: held Fire Flower (`lh-flame`) and racket (`lh-racket`) are always-visible
  character cues consistent with the other heroes' always-held weapons; there is no separate weapon pickup.
  Little Houses has no Sleepy rule and no red-only hero pose — in the red phase both new heroes use the
  same idle/move/hop/swat/flip/hurt/KO/respawn visuals as the existing four, with their hero-coloured FX.
  Bowser's stronger and Waluigi's lighter-medium knockback apply to both shiitake and the red mushroom via
  `swatKnockback`/`swatRedKnockback`. Existing four heroes' SWAT values, FX and balance are unchanged.
- **6-hero scope**: only `src/games/little-houses/**` and this doc were changed in the six-hero pass;
  README/AGENTS.md/ENGINE_CONTRACT.md/other games were left to the engine/roster pass. Little Houses
  re-ran `npx vitest run src/games/little-houses` (50/50) and dev-browser QA on its own port :5227; the
  production build/preview and the full-repo typecheck depend on the concurrent engine/platformer/gold-
  mountain updates.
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
- `dist/` was rebuilt by `npm run build` as part of verification; only `src/games/little-houses/**` and
  this doc were modified in this pass. README, AGENTS.md, ENGINE_CONTRACT.md and PLATFORMER.md were
  intentionally left for the docs sync (note: AGENTS.md/ENGINE_CONTRACT.md still describe the old
  auto-knock fields/test counts until that sync).
