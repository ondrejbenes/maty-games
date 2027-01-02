# Engine Contract

The shell in `src/engine/` and `src/ui/` owns navigation, the lobby, match settings, the HUD, pause
handling and the results screen. A minigame only owns what happens inside its 16:9 mount, driven
through the `MinigameContext` passed to `create(ctx)`.

**Implementation status (2027-01-02):** six games and six heroes implemented. Registry order (also
lobby order, first = default): **Block Bros. Brawl** (`platformer`, `src/games/platformer/`), **Little
Houses** (`little-houses`, `src/games/little-houses/`), **Gold Mountain** (`gold-mountain`,
`src/games/gold-mountain/`), **Mushroom Hunt** (`mushroom-hunt`, `src/games/mushroom-hunt/`),
**Ghost Hunt** (`ghost-hunt`, `src/games/ghost-hunt/`) and **Fishing Rods** (`fishing-rods`,
`src/games/fishing-rods/`). All six share the six-hero roster (`mario`, `luigi`, `peach`, `daisy`,
`bowser`, `waluigi`) and swappable hero/keyboard sides. Brawl, Little Houses and Mushroom Hunt use
seasons; Gold Mountain, Ghost Hunt and Fishing Rods do not. E6 adds the 4 MIN round length
(`DurationSec = 60 | 120 | 240 | 300`), per-game round-length lists (`roundLengthOptions`,
`getDurationOptions`, `resolveDurationForGame`) and per-game session memory (`savedDurations` in the
engine instance), so the lobby rebuilds ROUND LENGTH radios per game, restores each game's remembered
choice when switching back, and uses a non-persisted fallback when a duration is not offered. E7 adds
`usesTimer?: boolean` (default true) and `gameUsesTimer(game?)`: when false (Fishing Rods) the engine
hides the HUD timer (`[data-time]`), ignores `HudState.timeLeftMs` formatting/urgency and keeps the
center Pause/Quit controls centered; switching to a timer game restores the timer display/aria.

- **Block Bros. Brawl** includes six distinct weapons (melee, Peach's Heart Wand and Bowser's Fire
  Flower projectiles, Waluigi's long Racket), always-visible held weapons and ground facing cues, the
  Sleepy anti-camping rule, seasons/weather, five arena layouts, Boo Phantoms, the rare fused Bob-omb
  (defuse for points or flee its blast) and 1/2/5 min round lengths. Gameplay rules, constants and dev
  hook: `docs/PLATFORMER.md`.
- **Little Houses** is a near-top-down 5×4 town with 19 numbered houses + central plaza, 10-round match
  structure, and a 20 s pick / 15 s fight / 10 s red phase cycle. During pick each player may register at
  most one **pending knock** on an uncleared door (they lock in); there is **no auto-knock** — doors open
  together once both players have knocked (same or different houses) or at the 20 s timeout for any
  houses actually knocked, while a zero-knock timeout burns the round with a `NO KNOCKS!` beat (no house
  cleared, no spawns, no score change). Opened wrong houses each spawn their own 2–4 shiitake for the
  fight; if the red house opens, its 10 s red phase starts with the first knocker as finder (same-frame
  tie → P1) and any wrong-door shiitake also stay active during it. Red mushroom surviving → finder
  +300; squishing it wipes the killer's whole score to 0; shiitake swats per hero (Mario/Luigi/Peach/
  Daisy + Bowser's Fire Burst and Waluigi's Racket Whirl); four seasons/weather; **no round length**
  (`usesRoundLength: false`). Gameplay rules/constants and dev hook: `docs/LITTLE_HOUSES.md`.
- **Gold Mountain** (v2 redesign) is a fixed side-view car race through an **8×6 lane-grid mine-tunnel
  maze** (48 cells) under a mountain. Cars drive centre-to-centre in four directions through the
  passages — **no jump, gravity or attack** (fresh direction taps are buffered 160 ms with priority
  over still-held keys until executed/expired; pause, blur and round resets clear pending taps);
  **3 green warp-pipe exits** all on the top underground row
  (any exit wins the round), **22 stationary shiitake pickups** (+10 each, reset each round), and 3
  chasing turtle karts that follow the maze graph (contact windup 1.2 s → −1 heart; after a hit that
  turtle WAITs 3 s; 5 hearts, 0 = out for the round). It is **best of three** (`ROUNDS_TO_WIN = 2`, max
  3): round won by escaping first, else at timer 0 by higher this-round shiitake points (tie = drawn
  round), and both cars out resolves on the same points rule as `bothOut` (`BOTH CARS WRECKED!`) rather
  than a timeout; overall winner = more round wins, then higher total shiitake points, else draw — so
  the overall winner can have fewer total points. Difficulty changes only the round time limit
  (Easy 100 s / Normal 80 s / Hard 60 s, advertised via `difficultyHints`). It sets
  `usesRoundLength: false`, `usesSeason: false`, `trustWinner: true`, `difficultyHints` and a single-row
  `sideKeys` layout (`W A S D` / `← ↑ ↓ →` Drive, empty jump/attack); results kicker is
  `ROUND COMPLETE · <DIFFICULTY>`. All six heroes have procedural 3-view cars (incl. Bowser "Shell
  Crusher", Waluigi "Purple Racket"). Gameplay rules/constants and dev hook: `docs/GOLD_MOUNTAIN.md`.
- **Mushroom Hunt** is a near-top-down 4×2 grid of **8 numbered houses** + plaza with **4 rounds** and
  four seasons. Each round: 10 s **knock** phase (each hero may safely knock once at a closed-house
  door; the house opens immediately and spawns 2–3 mushrooms, 60% green / 40% red with ≥1 red and ≥1
  green per round) then 20 s **collect** phase (stand within 40 px and wait 1.0 s per mushroom; green
  +10, red +20; leaving resets progress; one collector per mushroom, sticky, greedy nearest matching
  with P1 tie-break). Any action press that is not a valid knock is a **swing**: **hit-only attack
  penalty** — only when at least one active mushroom (`spawning`/`ready`/`collecting`) is within
  `ATTACK_RADIUS = 60` px of the hero does it wipe the attacker's entire cumulative score to 0
  immediately (the other hero untouched; hit mushroom's collect wait resets to 0; one penalty for
  multiple hits; never collects/pays). With no active mushroom in range the swing is a harmless
  **whiff** (pale arc, `WHIFF!` floater, no penalty/banner/red flash/score change) — applies to empty
  air, opened houses, collect phase, intro/roundEnd and zero-knock rounds. Both heroes always have
  5/5 hearts (no combat/damage). Zero knocks at timeout → `NO KNOCKS!` round consumed. After round 4,
  higher cumulative score wins (tie = draw; no `trustWinner`), reason `4 rounds complete`, kicker
  `ROUND COMPLETE · <SEASON>` (`ROUND COMPLETE · SPRING` / `ROUND COMPLETE · RANDOM SEASON`). Metadata:
  `usesRoundLength: false`, `usesDifficulty: false`, `usesSeason: true`, 4-direction move + `Knock`
  controls, no `trustWinner`. Gameplay rules/constants and dev hook: `docs/MUSHROOM_HUNT.md`.
- **Ghost Hunt** is a single-round near-top-down dark graveyard at night (1280×720, no scroll). The
  first game to declare `roundLengthOptions: [60, 120, 240]` (lobby **1 / 2 / 4 MIN**, HUD
  01:00/02:00/04:00); difficulty visible, **season hidden** (`usesSeason: false`), no `trustWinner`.
  Two heroes move 4-directionally and aim their flashlight + fish net in 8 directions; 5 ghosts have
  three reveal states: `hidden` (faint alpha 0.12 + glints, drifting 40 px/s), `close` (within
  `CLOSE_REVEAL_RADIUS = 80` px of any hero, or tied to a net — normal look at full alpha with cyan/
  gold spotted ring, **not** beam-lit, still 40 px/s), and `lit` (inside a flashlight cone, 360 px
  range constant — scared and flees toward the difficulty max). Close proximity is **not** light:
  only beam-light triggers fleeing. A ghost is netted/snared while any hero is in net contact or any
  hold timer is above 0; netted ghosts stay revealed even outside beam/80 px, and a beam-lit + netted
  ghost flees at × `NETTED_SPEED_FACTOR = 0.6` (`GHOST_NETTED_SPEED`: Easy 63 / Normal 78 / Hard 96
  px/s vs un-netted 105 / 130 / 160). Difficulty changes **only** beam full angle and ghost max
  speed (`BEAM_ANGLE_DEG` / `GHOST_MAX_SPEED`: Easy 90° / 105, Normal 66° / 130, Hard 44° / 160
  px/s; `difficultyHints`: `Wide beam · slow ghosts` / `Medium beam · quick ghosts` / `Narrow beam ·
  fastest ghosts`). Netting/catching never requires light — hidden, close and lit ghosts are all
  catchable: keep a ghost within `NET_RADIUS = 46` px continuously for `NET_HOLD_MS = 594` ms (~0.6 s,
  ring + `NETTING` cue counting in 0.1 s steps); leaving resets that hero's progress to 0 and
  un-snares the ghost (breaking contact restores a lit ghost's normal speed; an unlit ghost leaving
  80 px while un-netted fades hidden). Both heroes can net the same ghost independently and the
  first to complete catches it (same-frame tie → closer hero, then P1); +10 per catch; caught ghosts
  respawn hidden after 1.4 s. Lobby/intro copy tells players ghosts near a hero stay visible and a
  ghost in the net stays snared/slowed (`Ghost outside the light? get close and net it anyway!`).
  Heroes move inside `PLAYER_BOUNDS` (same x/bottom as the graveyard
  arena, feet `y >= PLAYER_MIN_Y = 188`), keeping the 90 px hero, nameplate and raised net below
  the top HUD chips (`TOP_HUD_BAND_BOTTOM = 44`); the two upper-side tombstones sit lower at
  `y = 262`, and `validateArena()` checks bounds, nameplate clearance and spawns. Ghosts still use
  the full `GHOST_BOUNDS` and pass through props. No combat, no action key (F and `Numpad0`
  unmapped), 5/5 hearts always. When the timer hits 0, `enterTimeUp()`/`finishMatch()` clear every
  ghost's `netContact`/`netProgress`/`nettingBy`/`netted` and `vx`/`vy` plus both players'
  `nettingId`/`netHoldMs` (no late catch; frozen alive ghosts keep refreshed reveal flags with
  `netted=false`, so one within 80 px stays `close`/visible but un-netted); after the 0.8 s time-up
  beat results show with reason `Time's up`: higher catch points wins, tie = draw, kicker
  `ROUND COMPLETE · <DURATION> · <DIFFICULTY>` (no season, e.g. `ROUND COMPLETE · 4 MIN · HARD`).
  Metadata: `usesRoundLength: true`, `roundLengthOptions: [60, 120, 240]`, `usesDifficulty: true`,
  `usesSeason: false`, no `trustWinner`, single `Move` row per side with `sideKeys` `W A S D` /
  `← ↑ ↓ →` (empty jump/attack) and all six heroes `{ move: 'Move', jump: '', attack: '' }`. Shares
  Brawl hero art at 90 px tall. Gameplay rules/constants and dev hook: `docs/GHOST_HUNT.md`.
- **Fishing Rods** is a fixed 1280×720 **pier over a lake viewed ~45° down** (wooden trapezoid deck,
  water/boat/lilies/waves, **8 numbered coloured rod stands** 1–4 left rail / 5–8 right rail), shared
  Brawl hero art for all six heroes (90 px, P1/P2 tags), held rod + line + bobber when fishing, no
  combat/damage (5/5 hearts always). It hides **all four settings**: no round length, difficulty,
  season or HUD timer (`usesRoundLength: false`, `usesDifficulty: false`, `usesSeason: false`,
  `usesTimer: false`), sets `trustWinner: true`, has no `roundLengthOptions`/`difficultyHints`, is
  controlled with `W A S D`+`F` / arrows+`Num 0` (`move: 'Move'`, `jump: ''`, `attack: 'Pick Rod'` for
  all six heroes, two lobby rows per side) and shows a bare `ROUND COMPLETE` results kicker. Each match
  hides exactly **2 evil + 6 good** fish (`createRodSet(Math.random)` Fisher-Yates shuffle fresh per
  instance/Play Again); each rod is claimed once and each angler holds at most one. Every selection
  round uses **one shared 15 s pick window** (`AUTO_PICK_MS = 15000`): the first picker casts and waits
  (`WAITING FOR P2…`) — no bites start until both hold rods (at 0 s still-free anglers auto-claim
  random distinct remaining rods; the clock never resets on the first pick; same-stand race → first
  claim wins, loser stays free). Then both bites roll independently in **900–1800 ms**: good fish
  gives **+1** (rod consumed, angler waits), evil fish starts the ending immediately (other angler
  wins even with fewer points; pending other rod retired `caught`); good+evil in the same batch
  applies +1 first then ends; both evil → both thrown → draw; both good → next pick round with a fresh
  15 s (rods 8→6→4→2→0); exhaustion fallback (all rods, no evil) uses points/tie draw (real all-good
  run 4–4). **Evil ending (~2.2 s):** spiky fish leaps from the water, latches on, hurls hero+rod in a
  long tumbling arc across the pier into the water on the opposite side (left stand → right lake,
  right → left, 92 px past the far rail, in bounds), crown splash/ripples/droplets, banner at splash
  (`SPLASH! EVIL FISH! <CATCHER> IS ALL WET — <WINNER> WINS!` or `BOTH ANGLERS ARE ALL WET — DRAW!`),
  fish gloats/sinks; pause freezes mid-flight; results reasons e.g. `<Name> hooked an evil spiky fish
  — <Winner> wins!`, `Both anglers hooked evil fish — draw!`, `All rods used — <Name> wins on points
  a–b!`; the declared winner is kept by `trustWinner` even with fewer points. Gameplay
  rules/constants and dev hook: `docs/FISHING_RODS.md`.

Hero sprites are canonically right-facing. Mario and Luigi use photo cutouts in Brawl, Little Houses,
Mushroom Hunt, Ghost Hunt and Fishing Rods (Mario's cutout is mirrored before the M is drawn; Luigi's
photographed power glove is removed from the sprite and drawn in-game); Peach, Daisy, Bowser and
Waluigi are procedural voxel art (`src/games/platformer/hero-art.ts`). Mushroom Hunt, Ghost Hunt and
Fishing Rods share Brawl's hero art — the same `/sprites/mario.png` + `/sprites/luigi.png` photo sprites
and `drawHeroArt` voxels — displayed 92 px tall in Mushroom Hunt and 90 px in Ghost Hunt and Fishing
Rods (Brawl 124 px), so changes to those assets/`hero-art.ts` flow into all three. Gold Mountain cars are procedural 3-view
sprites (side 80×38, rear/front 48×46) for all six heroes with visible drivers baked in; the photo
cutouts in `public/sprites/cars/` are kept as reference/inspiration only and are not loaded at runtime.
This document remains the authority for the shell contract and the boundary between engine and
minigames.

## Ownership

| Area | Owner | Rules |
| --- | --- | --- |
| `src/games/<id>/**` | Game | Owns everything inside the 16:9 mount. Keep the game's exported `MinigameDefinition`. Pure rules/constants belong in `rules.ts`, not duplicated in the scene. |
| `src/engine/**`, `src/ui/**`, `src/main.ts`, `index.html` | Engine | Do not edit for gameplay needs. If a real contract gap blocks a game, make the smallest change, update this document, and report it. |
| `public/sprites/mario.png`, `public/sprites/luigi.png` | Sprites | Do not create, overwrite or delete. Load them from Phaser with `/sprites/mario.png` and `/sprites/luigi.png`. Source identity: `assets/mario.jpg` = cyan figure (M) -> `mario.png` 460×768, cutout mirrored to face right, M unmirrored; `assets/luigi.jpg` = orange figure (L) -> `luigi.png` 416×768, photographed blue power glove removed from the sprite (source photo still has it; the game draws Luigi's glove); never swap them or restore the glove. Both face right canonically (`flipX = facing < 0`). Peach, Daisy, Bowser and Waluigi are procedural right-facing voxel art (`src/games/platformer/hero-art.ts` / each game's `art.ts`), not photos. Brawl, Little Houses, Mushroom Hunt, Ghost Hunt and Fishing Rods load the same two `/sprites/{mario,luigi}.png` files; Mushroom Hunt, Ghost Hunt and Fishing Rods have no hero art of their own and import `src/games/platformer/hero-art.ts` (`drawHeroArt`/`HERO_ART`/`HeroArtId`) for the other four, so edits there affect Brawl, Mushroom Hunt, Ghost Hunt and Fishing Rods. |
| `public/sprites/cars/{mario,luigi,peach,daisy}.png` | Sprites (reference) | Toy-car photo cutouts from `assets/cars/*.jpg` (4000×3000 photos), mirrored to face right, content height 340 px, no drivers baked in. **Reference/inspiration only since Gold Mountain v2** — the game draws its own procedural 3-view cars and makes no `/sprites/cars/*.png` requests at runtime. Do not overwrite or restore unmirrored/untrimmed versions. Pipeline/verification: `assets/cars/processed/`, `public/sprites/cars/README.md`. |
| `assets/`, `assets/cars/` | Source photos | Do not modify the source photos. Player-sprite scripts/previews live in `assets/processed/` (`public/sprites/README.md`); car scripts/meta/previews live in `assets/cars/processed/` (`public/sprites/cars/README.md`). |

## File map

```
index.html                     #app root, favicon, loads src/main.ts
src/main.ts                    imports bundled pixel font + stylesheet, creates MinigameEngine, installs dev debug hook
src/ui/style.css               blocky Minecraft/LEGO lobby, HUD, pause and results styles
src/engine/types.ts            every shared contract type (source of truth)
src/engine/config.ts           preset metadata, DURATION_OPTIONS (60/120/240/300), DEFAULT_ROUND_LENGTH_OPTIONS ([60,120,300]), SIDE_KEYS, ACTION_SLOTS, SIDE_OPTIONS (6 heroes), DEFAULT_CONFIG, validators, roster/side helpers (pickHero, getSides, getSideForHero, getHeroForSide, getActiveHeroes), per-game helpers (getGameSideKeys, getControlRows, buildControlsHint, gameUsesRoundLength, gameUsesSeason, gameUsesDifficulty, gameUsesTimer, getDurationOptions, resolveDurationForGame, buildDifficultyOptions, buildResultsKicker), formatTime
src/engine/result.ts           getWinner(score, leftHero, rightHero), sanitizeResult(input, roster, options?), makeResult(..., roster, reason?, winnerOverride?)
src/engine/registry.ts         MinigameRegistry class + app singleton `registry` (registers platformerGame, littleHousesGame, goldMountainGame, mushroomHuntGame, ghostHuntGame, fishingRodsGame in that order)
src/engine/engine.ts           MinigameEngine: screens, lobby auto-swap 6-hero roster, per-game side keys/controls + ROUND LENGTH radios rebuild/fallback + per-game `savedDurations` session memory + ROUND LENGTH/SEASON/DIFFICULTY visibility + per-game difficulty hints + E7 HUD timer hide/restore (`usesTimer`/`gameUsesTimer`), active-two HUD/results, optional trusted winner, pause, finish, Play Again, debug API, generic unload guard
src/engine/config.test.ts      pure tests for presets, 6-hero roster/auto-swap/side helpers, validators, per-game side keys/controls rows/hint/kicker, usesRoundLength/usesSeason/usesDifficulty/difficulty hints, E6 duration options/fallback/kicker 4 MIN, E7 `gameUsesTimer`, formatTime, active-only/trusted winner/result (44 tests)
src/engine/registry.test.ts    pure tests for registry rules/order + all six games' registration metadata incl. Fishing Rods flags/timer-off/controls/kicker (28 tests)
src/games/platformer/index.ts  platformerGame definition + create(ctx) (resolves season + layout once per round, copies both heroes), pause/resume/destroy, boot-failure fallback, Phaser visibility-listener cleanup, dev hook, lazy Phaser import
src/games/platformer/rules.ts  pure constants + helpers (layouts, seasons, physics, 6-hero weapons + Peach heart/Bowser fireball projectiles, always-held weapon mounts/poses `HELD_WEAPONS`/`heldWeaponPose`/`FACING_CUE`, Sleepy idle helper, enemies incl. Boo and Bob-omb + fuse/blast/rarity helpers, spawning, input sides, side spawns, windup, clock, HUD)
src/games/platformer/scene.ts  BrawlScene (Phaser.Scene): world, seasonal weather, input (capture-phase codes, modifier-chord guard), active-roster players (6 heroes) with always-held weapons + facing cues, projectiles (Peach heart, Bowser fireball), sleepy state, enemies (incl. Bob-omb waddle/fuse UI/defuse/blast), combat, visuals
src/games/platformer/hero-art.ts procedural right-facing voxel figures (Peach/Daisy 20×32 grid, Bowser/Waluigi sprites, drawHeroArt)
src/games/platformer/art.ts    procedural canvas textures (backdrops per season/layout, enemies incl. Bob-omb/key/explosion/scorch, 6-hero/weapon textures incl. Fire Flower/fireball/racket/racket arc, `TEX.cue` facing chevron, weather, FX)
src/games/platformer/sfx.ts    WebAudio-synth SFX (incl. Bob-omb ignite/fuse beep/explosion, racket)
src/games/platformer/rules.test.ts pure gameplay rule tests (98 tests)
src/games/little-houses/index.ts  littleHousesGame definition (usesRoundLength: false, 4-dir sideKeys/6-hero controls) + create(ctx), season resolution, pause/resume/destroy, boot fallback, visibility cleanup, dev hook, lazy Phaser import
src/games/little-houses/rules.ts  pure constants + helpers (5×4 town grid/19 houses+plaza, collision/movement, seasons, phases/timings, red-house pick, pending knocks/doors-open/finder/outcome helpers, 6-hero shiitake/swat/red outcomes incl. Bowser Fire Burst/Waluigi Racket Whirl, score helpers, chase detour, input sides)
src/games/little-houses/scene.ts  LittleHousesScene (Phaser.Scene): phase state machine, input, 6-hero players/shiitake/red entities, FX, weather, HUD push, debug methods
src/games/little-houses/art.ts    procedural town/season backdrop, houses, 6 hero sprites (Bowser/Waluigi here; Peach/Daisy via hero-art), fx, enemy, weather textures
src/games/little-houses/sfx.ts    WebAudio-synth SFX (knock, door, swat, hit, pop, hurt, KO, respawn, fanfare/bonus/sad, tick, time-up)
src/games/little-houses/rules.test.ts pure Little Houses rule tests (50 tests)
src/games/gold-mountain/index.ts  goldMountainGame definition (usesRoundLength: false, usesSeason: false, trustWinner: true, difficultyHints, WASD/arrow Drive-only sideKeys/controls for 6 heroes) + create(ctx), pause/resume/destroy, boot fallback, visibility cleanup, dev hook, lazy Phaser import
src/games/gold-mountain/rules.ts  pure constants + helpers (time limits/hints, 8×6 maze `MAZE_H`/`MAZE_V` + `openMask`/`bfsDistances`/`shortestDirPath`/`shortestCellPath`/`firstStepTowards`/`nearestCell`/`validateMaze`, exits/pickups/starts/turtles, lane-locked walker `createWalker`/`pressWalkerDir`/`reverseWalker`/`stepWalker`, fresh-press tap buffer `createTapBuffer`/`bufferTap`/`clearTapBuffer`/`stepBufferedWalker`, views `viewForDir`/`facingForDir`/`walkerView`, contact X/Y + pickup score, `resolveRound`/`resolveRaceEnd` + best-of-three/tiebreak, HUD/input helpers)
src/games/gold-mountain/scene.ts  GoldMountainScene (Phaser.Scene): round/match state machine, capture-phase 8-code input with fresh-press tap buffer (priority over held keys; cleared on pause/blur/reset), lane-locked cars via `stepBufferedWalker`/`stepWalker`, BFS cell-graph turtle chasers, pickups, exits, telegraph/WAIT/OUT visuals, in-canvas UI, HUD push, debug methods
src/games/gold-mountain/art.ts    procedural 2-layer mountain/8×6-tunnel board, pipes/pickups/FX, 6 heroes × 3 views (side 80×38, rear/front 48×46 incl. Bowser "Shell Crusher"/Waluigi "Purple Racket") + 3 turtle karts × 3 views with baked drivers; `CAR_HEROES`/`CAR_VIEW_KEYS`/`CAR_VIEW_DIMS`
src/games/gold-mountain/sfx.ts    WebAudio-synth SFX (pickup, engine, turn blip, alarm, thud, wait, warp, round win, out, fanfare, tick, time-up)
src/games/gold-mountain/rules.test.ts pure Gold Mountain rule tests (91 tests)
src/games/mushroom-hunt/index.ts  mushroomHuntGame definition (usesRoundLength: false, usesDifficulty: false, usesSeason: true, 4-dir sideKeys + 6-hero Move/Knock controls) + create(ctx), season resolution, pause/resume/destroy, boot fallback, visibility cleanup, dev hook, lazy Phaser import
src/games/mushroom-hunt/rules.ts  pure constants + helpers (4×2 grid/8 houses+plaza, collision, seasons, phases/timers, stash generator 2–3/house 60/40 with forced red+green, `ATTACK_RADIUS`/`isActiveMushroomState`/`mushroomsInAttackRange`/`resolveAction` knock/attack(hits)/whiff + `WHIFF_FLOATER`, `stepCollection` 1 s wait/sticky/nearest matching, score helpers + attack wipe + winner, spawn spots, input/copy)
src/games/mushroom-hunt/scene.ts  MushroomHuntScene (Phaser.Scene): preloads shared `/sprites/{mario,luigi}.png`, phase machine, 10-code input, players (shared Brawl hero textures, 92 px tall), houses, mushrooms, collect ring/bar, mushroom-hit penalty FX + harmless whiff FX, weather, chips/banners, HUD push, debug methods
src/games/mushroom-hunt/art.ts    procedural seasonal backdrop, houses, green/red mushrooms, FX, weather sprites; hero textures via shared `../platformer/hero-art` (`HERO_TEX`: photo keys for Mario/Luigi, `mh-hero-<id>` canvases via `drawHeroArt` for Peach/Daisy/Bowser/Waluigi; no own hero grids)
src/games/mushroom-hunt/sfx.ts    WebAudio-synth SFX (start chime, knock, door open, spawn, collect start/green/red, soft whiff swish, penalty, round end, no-knock, tick, time up)
src/games/mushroom-hunt/rules.test.ts pure Mushroom Hunt rule tests (57 tests)
src/games/ghost-hunt/index.ts  ghostHuntGame definition (usesRoundLength: true, roundLengthOptions: [60, 120, 240], usesDifficulty: true, usesSeason: false, no trustWinner, difficultyHints, WASD/arrow Move-only sideKeys + 6-hero Move-only controls) + create(ctx), pause/resume/destroy, boot fallback, visibility cleanup, dev hook, lazy Phaser import
src/games/ghost-hunt/rules.ts  pure constants + helpers (duration options/fallback, beam-angle/ghost-speed difficulty tables incl. `GHOST_NETTED_SPEED` 63/78/96 + `NETTED_SPEED_FACTOR=0.6`, 1280×720 arena/props/`PLAY_BOUNDS`/`GHOST_BOUNDS`/`PLAYER_BOUNDS` + `PLAYER_MIN_Y`/`PLAYER_SPRITE_H`/`NAMEPLATE_LIFT`/`NAMEPLATE_HALF_HEIGHT`/`TOP_HUD_BAND_BOTTOM` + `validateArena` top-HUD clearance/bounds/spawn checks, collision, 8-dir aim/move/facing, beam math `isPointInBeam`/`isGhostInBeam`, close reveal `CLOSE_REVEAL_RADIUS=80`/`isGhostCloseRevealed`, visibility `ghostVisibility` (`hidden`|`close`|`lit`), snare `isGhostNetted`, speed `ghostSpeedTarget` (`ghostTargetSpeed` legacy)/flee/wander/step, net contact `NET_RADIUS=46`/`NET_HOLD_MS=594`/`advanceNetHold`/`stepNetHold`/`nettingSide`, scoring/winner, `tickRespawn`/`spawnGhostSpot`, phases/HUD/input/copy helpers)
src/games/ghost-hunt/scene.ts  GhostHuntScene (Phaser.Scene): preloads shared `/sprites/{mario,luigi}.png`, darkness RenderTexture + per-hero flashlight cones/auras, 5 ghosts in 3 reveal looks (`hidden`/`close`/`lit`, close/net glow + spotted ring), fish-net hold rings/progress, time-up/finish `clearAllNetState` (net fields + `netted` + velocity + player netting; frozen reveal flags refreshed), darkness/FX/props, 8-code capture-phase input, HUD push, debug methods
src/games/ghost-hunt/art.ts    procedural night graveyard (haunted house, moon, tombstones, dead trees, pumpkins, fog, fireflies), flashlight beam/aura, ghosts (3 colours, 3 reveal looks: hidden/scared/normal close-net), fish net + flashlight overlays, FX; hero textures via shared `../platformer/hero-art` (`HERO_TEX`: photo keys for Mario/Luigi, voxel canvases for the other four; no own hero grids)
src/games/ghost-hunt/sfx.ts    WebAudio-synth SFX (start bell, ghost reveal, net swoosh, catch, poof, ticks, time up)
src/games/ghost-hunt/rules.test.ts pure Ghost Hunt rule tests (58 tests)
src/games/fishing-rods/index.ts  fishingRodsGame definition (usesRoundLength: false, usesDifficulty: false, usesSeason: false, usesTimer: false, trustWinner: true, no roundLengthOptions/difficultyHints, WASD+F/arrows+Num 0 sideKeys, 6-hero Move+Pick Rod controls) + create(ctx), pause/resume/destroy, boot fallback, visibility cleanup, dev hook, lazy Phaser import
src/games/fishing-rods/rules.ts  pure constants + helpers (45° pier/lake `PIER`/`onPier`/`inWater`/`clampToPier`/`moveOnPier`/`validateLayout`, 8 rods/defs/colours/stands, `createRodSet` 2 evil + 6 good Fisher-Yates, `rollBiteMs` 900–1800, `pickAutoRod`, `rodInPickRange`/`canPickRod`/`nearestAvailableRod`, shared pick clock `tickPickTimer`/`pickTimerText`/`bothPicked`/`bothWaiting`, `resolveBites`/`applyGoodCatch`/`decideWinner`/`finishReason`/`endingCopy`/`winnerName`, evil throw `acrossPierLanding`/`throwArcPoint`/`evilCatchStage`, HUD/input/copy helpers)
src/games/fishing-rods/scene.ts  FishingRodsScene (Phaser.Scene): preloads shared `/sprites/{mario,luigi}.png`, 45° pier/lake scene, 8 numbered rod stands, shared 15 s pick clock + auto-pick, synchronized bites, evil fish leap/latch/arc throw across pier/splash ending, 10-code capture-phase input, HUD push, debug methods
src/games/fishing-rods/art.ts    procedural lake/water sparkles/waves/fish shadows/boat/lilies/reeds, trapezoid pier planks/ropes/posts, numbered stand flags + 8 coloured rods, bobbers/lines, evil spiky fish leap/latch/throw/splash/ripples/droplets, FX; hero textures via shared `../platformer/hero-art` (`HERO_TEX`: photo keys for Mario/Luigi, voxel canvases for the other four; no own hero grids)
src/games/fishing-rods/sfx.ts    WebAudio-synth SFX (intro, cast plop, bite ding, good fanfare, evil sting, leap whoosh, chomp, splash, auto-pick ticks, pick-round/fishing-start chimes, ending win/draw cadence)
src/games/fishing-rods/rules.test.ts pure Fishing Rods rule tests (45 tests)
public/sprites/                mario.png, luigi.png + README.md (cutout pipeline and verification); cars/{mario,luigi,peach,daisy}.png + cars/README.md (reference-only cutouts, not loaded by gameplay)
assets/                        source photos + assets/processed/ sprite scripts/previews + assets/cars/ (car photos + processed/ scripts/meta/previews)
docs/ENGINE_CONTRACT.md        this file
docs/PLATFORMER.md             Block Bros. Brawl gameplay rules, physics, enemy tables, audio, dev hook API
docs/LITTLE_HOUSES.md          Little Houses spec + implementation notes (town grid, phases, balance, red flows, debug hook)
docs/GOLD_MOUNTAIN.md          Gold Mountain v2 spec + implementation notes (metadata, time limits, best-of-three/trustWinner, 8×6 maze, lane driving, 6-hero 3-view cars, turtles, debug hook)
docs/MUSHROOM_HUNT.md          Mushroom Hunt spec + implementation notes (8-house grid, stashes, knock/collect, 1 s waits, attack penalty, debug hook)
docs/GHOST_HUNT.md             Ghost Hunt spec + implementation notes (1/2/4 min single round, dark graveyard/beams, `PLAYER_BOUNDS` top-HUD clearance, hidden/close/lit reveal & 80 px close reveal, snare speed damping, difficulty beam/speed tables, 594 ms fish-net hold, time-up/finish net clearing, respawn, debug hook, limitations)
docs/FISHING_RODS.md           Fishing Rods spec + implementation notes (45° pier/lake, 8 rods 2 evil/6 good, shared 15 s pick window/auto-pick, 900–1800 ms bites, +1 good fish, evil leap/arc throw/splash ending, winner trust/exhaustion fallback, debug hook, limitations)
docs/...                       gameplay docs for other/future games
README.md                      user-facing overview: quick start, controls, scripts, adding a game
AGENTS.md                      operating guide for coding agents
vite.config.ts                 dev/preview host+ports, Vitest node environment, test include pattern
```

## Types (`src/engine/types.ts`)

```ts
type PlayerId = 'mario' | 'luigi' | 'peach' | 'daisy' | 'bowser' | 'waluigi';
type Difficulty = 'easy' | 'normal' | 'hard';
type DurationSec = 60 | 120 | 240 | 300; // 1, 2, 4 or 5 minutes
type Winner = PlayerId | 'draw';

type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
/** Lobby choice. `'random'` means the game resolves a fresh SeasonId each round (layout is game-defined too). */
type SeasonSetting = 'random' | SeasonId;

/** Fixed keyboard sides: left = A/D, W, F; right = ←/→, ↑, Numpad 0. */
type ControlSide = 'left' | 'right';
type ActionSlot = 'move' | 'jump' | 'attack';
interface SideKeys { move: string; jump: string; attack: string; }
/**
 * Per-hero action labels, e.g. { move: 'Move', jump: 'Jump', attack: 'Sword' }.
 * Keys come from SIDE_KEYS unless MinigameDefinition.sideKeys overrides them.
 * An empty action label hides that row in the lobby controls card and hint.
 */
type HeroControls = Record<ActionSlot, string>;

type EnginePhase = 'lobby' | 'playing' | 'paused' | 'results';

interface MatchConfig {
  durationSec: DurationSec;   // 60 | 120 | 240 | 300; normalized per selected game's roundLengthOptions + savedDurations memory
  difficulty: Difficulty;
  season: SeasonSetting;      // 'random' | 'spring' | 'summer' | 'autumn' | 'winter'
  leftHero: PlayerId;         // hero on the left keyboard side (P1, keys A/D/W/F)
  rightHero: PlayerId;        // hero on the right keyboard side (P2, arrows + Num 0); always !== leftHero
}

type Scores = Record<PlayerId, number>;
type HpMap = Record<PlayerId, number>;

interface HudState {
  timeLeftMs: number;         // round clock owned by the game
  score: Scores;
  hp: HpMap;                  // current hearts
  maxHp: HpMap;               // total hearts drawn
}

interface MatchResult {
  winner: Winner;             // recomputed from active scores by default; trusted active hero/'draw' kept when trustWinner is set
  score: Scores;
  hp: HpMap;
  maxHp: HpMap;
  reason?: string;            // optional, e.g. "Time up"
}

interface MinigameContext {
  mount: HTMLElement;                 // empty 16:9 element owned by the engine
  config: Readonly<MatchConfig>;      // frozen copy of the lobby settings for this match
  updateHud(state: HudState): void;
  finish(result: MatchResult): void;
}

interface MinigameInstance {
  pause(): void;
  resume(): void;
  destroy(): void;
}

interface MinigameDefinition {
  id: string;
  title: string;
  tagline: string;
  description: string;
  /** Action labels for all six heroes; the lobby pairs each active hero with its side's resolved side keys. */
  controls: Record<PlayerId, HeroControls>;
  /** Default true. When false the lobby hides ROUND LENGTH and the results kicker omits the duration. */
  usesRoundLength?: boolean;
  /**
   * Round lengths this game offers in the lobby, in display order (values must be DurationSec;
   * invalid/duplicate entries are ignored). Missing, empty or all-invalid falls back to
   * DEFAULT_ROUND_LENGTH_OPTIONS = [60, 120, 300]. Ghost Hunt uses [60, 120, 240].
   */
  roundLengthOptions?: readonly DurationSec[];
  /** Default true. When false the lobby hides SEASON and the results kicker omits the season. */
  usesSeason?: boolean;
  /** Default true. When false the lobby hides DIFFICULTY and the results kicker omits the difficulty. */
  usesDifficulty?: boolean;
  /**
   * Default true. When false the game has no HUD clock (E7): the engine hides the HUD timer,
   * skips formatting/urgency for `HudState.timeLeftMs`, and the center Pause/Quit controls stay
   * centered. The game itself owns any in-scene timers. Fishing Rods uses false.
   */
  usesTimer?: boolean;
  /**
   * Default false. When true, `finish(result)` keeps `result.winner` if it is an active hero or `'draw'`
   * (e.g. best-of-three round wins); otherwise the score-derived winner is used.
   */
  trustWinner?: boolean;
  /** Optional per-difficulty lobby hint overrides; missing entries fall back to `DIFFICULTY_OPTIONS`. */
  difficultyHints?: Partial<Record<Difficulty, string>>;
  /**
   * Per-game key-label overrides merged over SIDE_KEYS (left/right independently; missing or undefined
   * fields fall back to SIDE_KEYS). An empty key label hides that row in the lobby controls card and hint.
   */
  sideKeys?: { left?: Partial<SideKeys>; right?: Partial<SideKeys> };
  create(ctx: MinigameContext): MinigameInstance;
}
```

Also exported from `src/engine/config.ts`:

- `PLAYER_IDS` (`['mario','luigi','peach','daisy','bowser','waluigi']`), `PLAYERS` (`{ name, color }` per hero: Mario `#e53935`, Luigi `#2e9e3e`, Peach `#ff86c2`, Daisy `#ffb52e`, Bowser `#e8812c`, Waluigi `#9d6bff`), `DURATION_OPTIONS` (four entries: `60` `1 MIN` `Quick round`, `120` `2 MIN` `Standard round`, `240` `4 MIN` `Longer hunt`, `300` `5 MIN` `Long round`), `DEFAULT_ROUND_LENGTH_OPTIONS` (`[60, 120, 300]`), `DIFFICULTY_OPTIONS`.
- `SEASON_IDS` (`['spring','summer','autumn','winter']`), `SEASON_OPTIONS` (`RANDOM`/`SPRING`/`SUMMER`/`AUTUMN`/`WINTER` with short hints), `SIDE_OPTIONS` (all six heroes: `MARIO` Sword, `LUIGI` Power Glove, `PEACH` Heart Wand, `DAISY` Flower Hammer, `BOWSER` Fire Flower, `WALUIGI` Racket; used for both side selectors).
- `SIDE_KEYS`: default `{ left: { move: 'A / D', jump: 'W', attack: 'F' }, right: { move: '← / →', jump: '↑', attack: 'Num 0' } }`. The physical right attack code is `Numpad0`; `Ctrl` and `/` are not mapped.
- `ACTION_SLOTS`: `['move', 'jump', 'attack']` (fixed controls row order).
- Per-game helpers: `getGameSideKeys(overrides?)` returns fresh `{ left, right }` `SideKeys` merged over `SIDE_KEYS` (left/right independently; missing or `undefined` fields fall back; empty-string labels are kept; never mutates `SIDE_KEYS`); `getControlRows(keys, actions)` returns `{ slot, keys, action }[]` skipping slots whose key label or action label is empty/whitespace; `buildControlsHint(sideKeys, leftActions, rightActions)` builds the lobby hero-rows hint from the visible key labels; `gameUsesRoundLength(game?)` returns `game?.usesRoundLength !== false`; `gameUsesSeason(game?)` returns `game?.usesSeason !== false`; `gameUsesDifficulty(game?)` returns `game?.usesDifficulty !== false`; `gameUsesTimer(game?)` returns `game?.usesTimer !== false`; `getDurationOptions(game?)` returns the lobby ROUND LENGTH `{ value, label, hint }[]` for the game's `roundLengthOptions` in declared order, ignoring invalid/duplicate values and falling back to `DEFAULT_ROUND_LENGTH_OPTIONS` (`[60, 120, 300]`) when missing/empty/all-invalid, with labels/hints from `DURATION_OPTIONS` (never mutates `DURATION_OPTIONS`); `resolveDurationForGame(current, game?)` returns `current` if it is in `getDurationOptions(game)`, else `120` if allowed, else that list's first value, else `120`; `buildDifficultyOptions(game?)` returns `{ value, label, hint }[]` cloned from `DIFFICULTY_OPTIONS` with `game?.difficultyHints[value] ?? option.hint` (missing game/entries fall back; never mutates `DIFFICULTY_OPTIONS`); `buildResultsKicker(durationSec, difficulty, season, usesRoundLength = true, usesSeason = true, usesDifficulty = true)` returns `ROUND COMPLETE · [<duration> · ][<difficulty> · ]<season>` with each disabled part omitted and no dangling separators (`RANDOM SEASON` when season is on and random); duration resolves via `DURATION_OPTIONS` (`240` → `4 MIN`, `300` → `5 MIN`). Examples: all on → `ROUND COMPLETE · 2 MIN · NORMAL · SPRING`; Ghost Hunt 4 min hard → `ROUND COMPLETE · 4 MIN · HARD`; Little Houses (duration off) → `ROUND COMPLETE · NORMAL · SPRING`; Gold Mountain (duration + season off) → `ROUND COMPLETE · HARD`; Mushroom Hunt (duration + difficulty off) → `ROUND COMPLETE · SPRING` / `ROUND COMPLETE · RANDOM SEASON`.
- `DEFAULT_CONFIG`: frozen `{ durationSec: 120, difficulty: 'normal', season: 'random', leftHero: 'mario', rightHero: 'luigi' }`.
- Validators: `isDurationSec`, `isDifficulty`, `isSeasonId`, `isSeasonSetting`, `isPlayerId`, `isLeftHero`, `isRightHero`, `isValidRoster(left, right)` (both known heroes and `left !== right`).
- Pure helpers: `getSeasonLabel(setting)` (returns option label, e.g. `'WINTER'`, `'RANDOM'`), `pickHero(config, side, hero)` (applies a lobby pick: if `hero` is on the other side, that side auto-swaps to the picker's previous hero, so both sides stay distinct), `getSides(config)` -> `{ left, right }` (needs `leftHero` + `rightHero`), `getHeroForSide(config, side)`, `getSideForHero(config, hero)` -> `'left' | 'right' | null` (null for an inactive hero), `getActiveHeroes(config)` -> `[leftHero, rightHero]` in side order, `HeroRoster = Pick<MatchConfig, 'leftHero' | 'rightHero'>`.
- `formatTime(ms)`.

From `src/engine/result.ts`:

- `getWinner(score, leftHero, rightHero)` — compares only the two active heroes' floored scores; higher wins, tie is `'draw'`; inactive heroes never win.
- `sanitizeResult(input, roster, options?)` — all six hero keys are kept in the returned maps; inactive heroes are zeroed (`score`/`hp`/`maxHp`), active counts are floored/clamped, `hp` clamped to `0..maxHp`, `reason` trimmed. By default (`options?.trustWinner` omitted or `false`) `winner` is recomputed from the active pair. With `options: { trustWinner: true }`, `input.winner` is preserved when it is `leftHero`, `rightHero` or `'draw'`; an inactive, unknown, missing or non-string winner falls back to the score-derived winner. Scores/HP are still sanitized/zeroed the same way.
- `makeResult(score, hp, maxHp, roster, reason?, winnerOverride?)` — convenience wrapper over `sanitizeResult`. Without `winnerOverride` it behaves as before (winner derived from active scores). With `winnerOverride` it calls `sanitizeResult(..., { trustWinner: true })`, so an active hero or `'draw'` is kept and an inactive value falls back to the score winner.

## Match lifecycle

```
lobby --Start Game--> playing <--P/Esc/blur/HUD button--> paused
                        |  \                                  |
                        |   \--ctx.finish() (deferred 1 microtask)--> results
                        |                                     |
                        +--Quit / End Round------------------> lobby
results --Play Again (same config, fresh instance)--> playing
results --Change Settings--------------------------> lobby
```

- Lobby defaults: duration **2 MIN** (`120`), difficulty **NORMAL**, season **RANDOM**, left hero
  **MARIO** (`leftHero: 'mario'`), right hero **LUIGI** (`rightHero: 'luigi'`); the selected game is the
  first registered game. Settings persist across Play Again, Quit, End Round and Change Settings.
- Lobby setup includes two 6-option hero rows (`opt-row-6`): **P1 · LEFT KEYS** (`mg-left-hero` ->
  `leftHero`) and **P2 · RIGHT KEYS** (`mg-right-hero` -> `rightHero`). `isLeftHero`/`isRightHero`
  validate picks; `pickHero` enforces the roster invariant `leftHero !== rightHero` by auto-swapping
  the other side to the picker's previous hero. After each pick the engine syncs both radio rows and
  re-renders the controls cards. There are 30 ordered rosters (15 unordered pairs).
- Lobby renders game options, game title/description and the controls cards from the registry, so a
  new game requires only a definition + one `registry.register(...)` call in `src/engine/registry.ts`.
  Selected game id persists through Play Again / End Round / Change Settings; the default is the first
  registered game (`platformer`); `little-houses` is second, `gold-mountain` third, `mushroom-hunt`
  fourth, `ghost-hunt` fifth and `fishing-rods` sixth.
- **ROUND LENGTH / SEASON / DIFFICULTY visibility + per-game duration radios/memory + HUD timer:**
  the setup fieldsets `[data-duration-group]`, `[data-season-group]` and `[data-difficulty-group]` are
  hidden when the selected game sets `usesRoundLength: false`, `usesSeason: false` and/or
  `usesDifficulty: false` respectively (initial render respects the first registered game; game
  switches and hero picks re-render visibility). The ROUND LENGTH radios (`[data-durations]`) are
  rebuilt from `getDurationOptions(game)` whenever the selected game changes (initial render respects
  the first game): Brawl offers 1/2/5 MIN (`DEFAULT_ROUND_LENGTH_OPTIONS`), Ghost Hunt offers 1/2/4
  MIN (`roundLengthOptions: [60, 120, 240]`), Little Houses/Gold Mountain/Mushroom Hunt/Fishing Rods
  hide ROUND LENGTH. E7 `usesTimer` is separate from the lobby fieldsets: `renderSelectedGame` and
  `startMatch` call `syncTimerVisibility(gameUsesTimer(game))` — when false (Fishing Rods) the HUD
  `[data-time]` is hidden/display:none, `aria-hidden="true"`, `role` removed, `aria-label="No timer"`
  and text emptied; `renderHud` skips time formatting/urgency and the center Pause/Quit controls stay
  centered. Switching to any timer game restores `hidden=false`, `aria-hidden="false"`,
  `role="timer"`, `aria-label="Time remaining"` and live formatting. The engine instance keeps `savedDurations: Map<gameId, DurationSec>` — in-memory lobby
  memory that survives Play Again, End Round, Quit and Change Settings but **resets on page reload**.
  On a game switch it (1) saves the outgoing game's `config.durationSec` in `savedDurations` if that
  duration is allowed for the outgoing game, (2) uses the incoming game's remembered duration if one
  exists and is still allowed, otherwise (3) falls back via `resolveDurationForGame(config.durationSec,
  game)` — keep the current duration if allowed, else prefer 120, else the game's first option, else
  120 — and **does not write that fallback into the incoming game's saved slot**. Examples: Brawl
  5 MIN → Ghost Hunt shows the 2 MIN fallback, then switching back to Brawl restores its remembered
  5 MIN; Ghost Hunt 4 MIN ↔ Brawl restores each game's choice; with no remembered Brawl choice,
  Ghost Hunt 4 MIN → Brawl falls back to 2 MIN. Choosing a duration radio validates `isDurationSec`
  and that the value is allowed for the current game (`getDurationOptions`), updates
  `config.durationSec` and saves it in `savedDurations`. Hidden-duration games (Little Houses, Gold
  Mountain, Mushroom Hunt, Fishing Rods) do not disturb other games' saved choices. `config.durationSec`
  (default `120`) always holds the current normalized value even while hidden; `config.season`
  (default `'random'`) and `config.difficulty` (default `'normal'`) are plain fieldsets that keep
  their values and stay changeable normally once a game that uses them is selected again. Hidden
  fieldsets leave no gap; the setup panel shrinks to fit (with all three hidden only the two hero rows
  and Start remain — Little Houses/Mushroom Hunt hide 2 fields, Gold Mountain hides 2, Fishing Rods
  hides all 3 and additionally hides the HUD timer; with only Difficulty hidden Mushroom Hunt shows
  Season + hero rows; Ghost Hunt hides only Season).
- **Per-game difficulty hints:** the difficulty radios (`[data-difficulties]`) are rebuilt whenever the
  selected game changes, using `buildDifficultyOptions(game)`: each option keeps its `EASY`/`NORMAL`/
  `HARD` label and shows `game.difficultyHints[difficulty] ?? DIFFICULTY_OPTIONS hint` (Gold Mountain
  maps them to escape-time limits; Ghost Hunt maps them to `Wide beam · slow ghosts` / `Medium beam ·
  quick ghosts` / `Narrow beam · fastest ghosts`). The checked radio always reflects
  `config.difficulty`, and the root-level change handler still reads `mg-difficulty`. Games without
  `difficultyHints` show the default hints (`Lighter enemy HP` / `Standard enemy HP` / `Tougher enemy
  HP`).
- **Controls cards / hint / legends:** cards use the game's resolved side keys
  (`getGameSideKeys(game.sideKeys)`) instead of raw `SIDE_KEYS`. Slots whose resolved key label or the
  active hero's action label is empty are skipped (e.g. a game with `jump: ''` shows only Move and its
  attack row); card headers and `P1 · LEFT KEYS` / `P2 · RIGHT KEYS` tags are unchanged. The hero-row
  legends and the hint line under the hero rows (`[data-hero-hint]`, e.g. `P1 left keys: A / D + W + F ·
  P2 right keys: ← / → + ↑ + Num 0 · P2 gets the other hero.`) are generated from the same resolved keys
  and visible slots; the `P` / `Esc` controls note is unchanged.
- `Start Game` / `Play Again` always create a brand-new instance: the previous instance is destroyed
  and `ctx.mount` is emptied first. Play Again reuses the saved lobby settings (including `season`,
  `leftHero` and `rightHero`); resolving `'random'` and rolling a fresh arena layout is the game's job
  per new instance.
- HUD: the two slots (`hud-slot-left`, `hud-slot-right`) are bound per match to the active heroes in
  side order — left panel = `leftHero` (`P1`), right panel = `rightHero` (`P2`) — with hero name,
  per-hero colour class/data attribute, side tag, score, hearts and accessible `"<Name> HP: hp of
  maxHp"` label. Inactive heroes are never shown; the engine keeps its HUD panel refs keyed by side
  (`left`/`right`), not by fixed hero.
- Results: kicker shows round length, difficulty and the **configured** season (`RANDOM SEASON` when
  `season: 'random'`, otherwise e.g. `WINTER`) only for the parts a game uses (`ROUND COMPLETE · 2 MIN ·
  NORMAL · SPRING` for Brawl). `usesRoundLength: false` omits the duration (Little Houses: `ROUND
  COMPLETE · HARD · SPRING`); `usesSeason: false` omits the season (Gold Mountain: `ROUND COMPLETE ·
  HARD`; Ghost Hunt 4 min on Hard: `ROUND COMPLETE · 4 MIN · HARD`); `usesDifficulty: false` omits the
  difficulty (Mushroom Hunt: `ROUND COMPLETE · SPRING` / `ROUND COMPLETE · RANDOM SEASON`);
  Fishing Rods hides all three (bare `ROUND COMPLETE`); combinations omit each disabled part with no
  dangling separators.
  The game is looked up from the registry by the persisted selected game id (falling back to the first
  registered game if missing). The kicker does not know the resolved season. Only the two
  active heroes are rendered, in side order, with side tags (`P1 · LEFT KEYS` / `P2 · RIGHT KEYS`),
  names, colours, hearts and scores. Title is `WINNER: <NAME>` or `DRAW!`; sub copy uses the winner's
  name; a `★ WINNER` badge appears only on the winner's card (none on a draw). Both the winner and the
  displayed players come from the active roster only. The title/badge use the sanitized result winner:
  games with `trustWinner: true` can therefore show an overall match winner (e.g. best-of-three round
  wins) whose displayed points are lower than the opponent's.

## What `create(ctx)` must do

1. Build everything inside `ctx.mount`. Do not query or modify the rest of the page, and do not
   inject engine-level UI (HUD, pause overlay, results). The engine owns those.
2. Read `ctx.config` once at start (`durationSec`, `difficulty`, `season`, `leftHero`, `rightHero`).
   It is frozen and always holds two distinct active heroes. Difficulty is gameplay-defined (e.g.
   enemy HP or the escape time limit advertised by the game's `difficultyHints`); the engine applies
   no multipliers. `season === 'random'` must be
   resolved to a concrete `SeasonId` (and a fresh arena layout chosen) by the game on every new
   instance/round; games with `usesSeason: false` (Gold Mountain, Ghost Hunt, Fishing Rods) may
   ignore `config.season`; games with `usesDifficulty: false` (Mushroom Hunt, Fishing Rods) ignore
   `config.difficulty`. Games with `usesRoundLength: false` ignore `config.durationSec`; Ghost Hunt
   clamps/falls back to its own 1/2/4 min options (`resolveGhostDuration`). A game with
   `usesTimer: false` (Fishing Rods) has no engine HUD clock: it keeps any in-scene timers itself and
   reports `timeLeftMs: 0` in `HudState`.
   Only the two active heroes (`leftHero`, `rightHero`) play; the other four are
   inactive, receive no input and must stay zeroed. Weapons/abilities stay tied to hero identity
   (platformer: Mario Sword, Luigi Power Glove, Peach Heart Wand ranged projectile, Daisy Flower
   Hammer, Bowser Fire Flower fireball, Waluigi Racket; Little Houses swats: 6 heroes incl. Fire
   Burst/Racket Whirl). In the platformer, keys and start/respawn positions follow the keyboard side (left-side
   hero at x = 220, right-side hero at x = 1060, via `SIDE_SPAWNS` / `playerSpawn(leftHero, hero)` /
   `spawnXForHero` in `rules.ts`), while characters, weapons, HP, scores and HUD panels stay with the
   hero. The default side keys are `SIDE_KEYS`: left side P1 = A/D, W, F; right side P2 = ←/→, ↑, Num 0
   (`Numpad0`). A game's lobby key labels may be overridden via `sideKeys`, but the game itself reads
   its own physical keys and must keep the actual key handling consistent with what its lobby copy shows.
   Games can import pure constants/helpers from `src/engine/config.ts`; do not import engine state.
3. Recommended Phaser setup (design resolution 1280x720, FIT to the mount, pixel art):

   ```ts
   const game = new Phaser.Game({
     type: Phaser.AUTO,
     parent: ctx.mount,
     width: 1280,
     height: 720,
     backgroundColor: '#7ec8f2',
     pixelArt: true,
     scale: {
       mode: Phaser.Scale.FIT,
       autoCenter: Phaser.Scale.CENTER_BOTH,
     },
     scene: [BrawlScene],
   });
   ```

   The engine gives `ctx.mount` an exact 16:9 box sized to the viewport and centers it. Phaser's
   `Scale.FIT` handles all resizing inside it. Do not resize `ctx.mount`, the stage or `document.body`.
   The platformer also sets `roundPixels: true`, `audio: { noAudio: true }` and `physics.arcade` gravity.
   **Keep `index.ts` Node-import-safe:** `registry.test.ts` imports game definitions in Node (no DOM),
   and Phaser touches `window` at module load, so load `phaser` and the scene with dynamic `import()`
   inside `create()` (see `src/games/platformer/index.ts`).

4. Push HUD updates with `ctx.updateHud(state)` whenever timer, scores, HP or max HP change. The
   engine only renders; it never advances or freezes the clock.
   - `timeLeftMs`: milliseconds remaining. Formatted as `mm:ss` rounding **up** (`formatTime`), so
     `120000` shows `02:00` and the last second shows `00:01`. At `<= 10000` and `> 0` the timer
     gets the urgent red style. Negative/NaN values display `00:00`. **When the game sets
     `usesTimer: false` (E7)** the engine hides the HUD timer instead, ignores `timeLeftMs` entirely
     for display/urgency (the field is still present in `HudState`; Fishing Rods sends `0`), and
     leaves the center Pause/Quit controls centered. The timer is restored automatically when
     switching to any game with `usesTimer` true (or omitted).
   - `score`: non-negative integers keyed by all six `PlayerId`s; the HUD reads only the two active
     heroes, showing `leftHero` on the left P1 panel and `rightHero` on the right P2 panel (bound at
     match start from the roster; inactive keys are ignored).
   - `maxHp` / `hp`: `maxHp[player]` heart icons are drawn, the first `hp[player]` filled (`♥`),
     the rest empty (`♡`). Values are clamped/floored by the engine. The HUD also shows `hp/maxHp`
     text and an accessible `"<Name> HP: <hp> of <maxHp>"` label. Use whole hearts (e.g. 3, 5);
     `hp = 0` with `maxHp > 0` renders all empty hearts. `maxHp = 0` renders a dash.
   - Before the first `updateHud`, the HUD shows the configured round length (unless the game has
     `usesTimer: false`, in which case the timer stays hidden), score `0` and a dash for HP. Call
     `updateHud` once from `create()` with the initial state.
   - HUD stays visible and last values remain while paused. Updates pushed after `finish()` or from
     a destroyed instance are ignored.

5. Call `ctx.finish(result)` when the round ends (timer reaches 0 or another end condition). You may
   pass any `MatchResult` with all six hero keys; the engine runs
   `sanitizeResult(result, roster, { trustWinner: game.trustWinner === true })`:
   - counts are floored to non-negative integers;
   - `hp` is clamped to `0..maxHp`;
   - inactive heroes (anyone other than `leftHero`/`rightHero`) are zeroed in `score`, `hp` and `maxHp`;
   - by default (`trustWinner` omitted/false) **`winner` is always recomputed from the two active
     heroes' scores only**: higher score wins, equal scores are a draw; the `winner` field you pass is
     ignored and an inactive hero can never win;
   - with `trustWinner: true` on the definition, a `winner` that is `leftHero`, `rightHero` or `'draw'`
     is preserved (e.g. best-of-three round wins / total points tiebreak); an inactive, unknown or
     missing winner still falls back to the score-derived winner, and scores/HP are sanitized as usual.
     `makeResult(score, hp, maxHp, roster, reason?)` derives the winner from score; pass an optional
     6th `winnerOverride` (or build the result object and call `sanitizeResult`) for a custom winner.
   - The same path is used by `window.__minigameDebug.finish`.
   - After the first accepted `finish()` call, further `finish()` and `updateHud()` calls for that
     instance are ignored.
   - Teardown is deferred by one microtask, so calling `ctx.finish()` from inside a Phaser
     `update()` callback is safe. The engine then calls `instance.destroy()`, empties `ctx.mount`,
     shows the results screen and focuses **Play Again**.
   - `ctx.finish()` may be called while paused; the results screen is then shown directly.

6. Return `{ pause, resume, destroy }`:
   - `pause()` — the engine calls this for P, Escape, the HUD Pause/Resume toggle, the HUD Pause
     button, and automatically when the window loses focus or the tab becomes hidden (only while
     playing). **The engine never freezes time itself**, so freeze gameplay and the round clock
     here. Recommended: pause the Phaser scene (`game.scene.pause(SCENE_KEY)`) and keep the timer in
     the scene's `update` / `this.time` so it stops with it. If you need the whole loop frozen, also
     use `game.loop.sleep()` / `game.loop.wake()`; guard against double pause/resume and
     double-destroy so every method is idempotent. If your timer uses wall-clock time, compensate on
     resume.
   - `resume()` — undo `pause()`. The engine hides the overlay and gives focus back to the stage.
   - `destroy()` — called on Quit, End Round, results, Play Again and engine teardown/HMR. Release
     everything: `game.destroy(true)`, all listeners, timers, tweens, audio, object URLs and any DOM
     you added. It must be safe to call more than once. After it returns, `ctx.mount` must be reusable
     for a new Phaser game immediately (Play Again creates a new instance right after). All six
     current games also compensate for a Phaser 3.90 leak in `destroy()` (remove Phaser's `document`
     `visibilitychange` listener and restore the `window.onblur`/`onfocus` handlers it overwrote; see
     `docs/PLATFORMER.md`, `docs/LITTLE_HOUSES.md`, `docs/GOLD_MOUNTAIN.md`, `docs/MUSHROOM_HUNT.md`,
     `docs/GHOST_HUNT.md` and `docs/FISHING_RODS.md`). All six also show a mount-local boot-failure
     card and cache-bust retry a failed scene chunk on the next Start.
   - If `create()` throws, the engine logs the error, cleans `ctx.mount` and returns to the lobby
     with an inline error. Attach global listeners late or clean them up on failure.
   - `updateHud`/`finish` passed to an old instance are token-guarded; stale async callbacks from a
     destroyed round can never affect a newer round.

## Pause, focus and keyboard rules

- Engine-level keyboard listener (`document` `keydown`, bubble phase): **P** or **Escape** toggles
  pause while playing or paused (ignoring auto-repeat). Do not bind P or Escape to gameplay actions.
  Any keydown carrying `ctrlKey`, `metaKey` or `altKey` is ignored by the engine, so modified chords
  such as **Ctrl+P never pause**; plain `P` / `Esc` pauses and resumes (and the HUD PAUSE button
  always works). Other keys are not consumed by the engine, except the scroll guard below.
- **Right-side attack/action is `Numpad0`** (numpad zero; displayed as `Num 0`; Pick Rod in Fishing
  Rods). `Ctrl`, `/`, `P` and `Esc` are not mapped; Ctrl is no longer a gameplay key, so no Ctrl chord
  handling or `Ctrl+P` suppression exists anywhere in the shell or the game.
- **Leave-page guard:** the engine keeps a generic `beforeunload` prompt (bound in `bindEvents`,
  removed in `destroy()`): while phase is `playing` or `paused` it calls `preventDefault()` and sets
  `returnValue = ''`, which triggers the browser's leave-page confirmation. In lobby/results it does
  nothing. This is a general accidental-leave safety net and does not and cannot block browser
  shortcuts (e.g. Ctrl+W/T/N); it only prompts before losing an in-progress round.
- While playing (not paused), the engine calls `preventDefault()` on scroll keys: Space, Arrow keys,
  PageUp, PageDown, Home, End — unless the event target is inside a `button`, `input`, `select`,
  `textarea`, `a` or `[contenteditable="true"]` (so keyboard users can still operate HUD buttons).
  Games must preventDefault every key they map in their own input handling. All six current games use
  capture-phase `window` handlers that ignore events carrying `ctrlKey`, `metaKey` or `altKey` (so
  browser shortcuts such as `Ctrl+P` behave normally), then preventDefault only their mapped codes while
  the scene is active (nothing is prevented while paused; the overlay keeps normal keys). The platformer
  maps eight codes (`KeyA`, `KeyD`, `KeyW`, `KeyF`, `ArrowLeft`, `ArrowRight`, `ArrowUp`, `Numpad0`);
  Little Houses maps ten for 4-directional movement + action (`KeyW`, `KeyA`, `KeyS`, `KeyD`, `KeyF`,
  `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `Numpad0`); Gold Mountain maps eight for
  4-directional lane driving (`KeyW`, `KeyA`, `KeyS`, `KeyD`, `ArrowUp`, `ArrowLeft`, `ArrowDown`,
  `ArrowRight`; no jump/attack key, held keys newest-first via `pickDirFromHeld`); Mushroom Hunt maps
  ten for 4-directional movement + edge-triggered action (`KeyW`, `KeyA`, `KeyS`, `KeyD`, `KeyF`,
  `ArrowUp`, `ArrowDown`, `ArrowLeft`, `ArrowRight`, `Numpad0`; fresh keydowns only, repeats ignored,
  queued presses processed once per frame left-before-right); Ghost Hunt maps eight for 4-directional
  movement + 8-direction aim (`KeyW`, `KeyA`, `KeyS`, `KeyD`, `ArrowUp`, `ArrowLeft`, `ArrowDown`,
  `ArrowRight`; held diagonals aim diagonally; `KeyF` and `Numpad0` are unused/ignored, no jump/attack,
  no numpad needed); Fishing Rods maps ten for 4-directional pier movement + edge-triggered Pick Rod
  (`KeyW`, `KeyA`, `KeyS`, `KeyD`, `KeyF`, `ArrowUp`, `ArrowLeft`, `ArrowDown`, `ArrowRight`,
  `Numpad0`; P1 `W A S D` + `F`, P2 arrows + `Num 0`; fresh keydowns only, repeats ignored, queued
  presses processed left-before-right; P2 needs a numpad, no jump/attack/combat). `sideKeys` only
  changes lobby labels; each game's real key handling stays in its own scene.
- **Phaser keyboard caveat:** Phaser's keyboard plugin ignores events that are already
  `defaultPrevented`, so engine-prevented Arrow/Space keydowns never reach Phaser key objects. A
  Phaser game that needs those keys must either:
  - read physical `event.code` from capture-phase `window` listeners (runs before the engine's
    bubble-phase `document` listener), removing them on shutdown/destroy — this is what
    `BrawlScene.buildInput()` in `src/games/platformer/scene.ts` does; or
  - deliberately change/centralize the engine's scroll handling (for example, only preventDefault on
    keys the active game does not use) and update this document and the engine tests with it.
  Do not assume Phaser keys see prevented events. See `docs/PLATFORMER.md` ("Engine contract note").
- All engine buttons blur themselves after a click so Space/Enter used as gameplay keys cannot
  re-trigger the last clicked button. Focus returns to the stage on Start/Resume and to **Play
  Again** on results.
- Pause overlay: Resume (primary, focused when paused by keyboard/button) and End Round (destroys
  the instance and returns to the lobby; no results screen). While paused, the HUD Pause button
  reads `RESUME` and toggles resume.
- HUD Quit button destroys the instance immediately and returns to the lobby.
- Engine non-interactive HUD parts use `pointer-events: none`; Pause/Quit buttons re-enable
  `pointer-events: auto`. Nothing overlaps the 16:9 stage except the pause overlay.

## Controls copy conventions

`MinigameDefinition.controls` is `Record<PlayerId, HeroControls>` with an entry for **all six**
heroes: `{ mario: { move, jump, attack }, luigi: {...}, peach: {...}, daisy: {...}, bowser: {...},
waluigi: {...} }`. Resolved side
keys are `getGameSideKeys(definition.sideKeys)` (default `SIDE_KEYS`). The lobby renders two side cards
for the active roster (`config.leftHero` / `config.rightHero`):

- Card 1 (left keys, P1): header = `leftHero` name colored with `PLAYERS[hero].color` plus tag
  `P1 · LEFT KEYS`; rows pair resolved `left` keys with that hero's actions.
- Card 2 (right keys, P2): header = `rightHero` name plus tag `P2 · RIGHT KEYS`; rows pair
  resolved `right` keys with that hero's actions.
- Row order is fixed `move`, `jump`, `attack` as `<kbd>{keys}</kbd> {action}`. A row is skipped when
  the resolved key label or the hero's action label is empty (`''`, or whitespace only), so a game with
  no jump row simply sets `jump: ''` in its hero `controls` (and optionally `jump: ''` in `sideKeys`).
- `action` labels: short Title Case verb/noun tied to the hero (`Move`, `Jump`, then `Sword`,
  `Power Glove`, `Heart Wand`, `Flower Hammer`, `Fire Flower`, `Racket`; Little Houses `Knock / Swat`;
  Gold Mountain `Drive`; Mushroom Hunt `Move`/`Knock`; Ghost Hunt `Move` with only the Move row shown;
  Fishing Rods `Move`/`Pick Rod` with two rows per side).
  Keys are never embedded in `controls`; they come from
  `getGameSideKeys(sideKeys)` (default: `A / D`, `W`, `F` left; `← / →`, `↑`, `Num 0` right).
- Changing either hero re-renders both cards, so action labels always pair with the keys of that
  hero's side (e.g. Peach on left shows `F` Heart Wand; Daisy on right shows `Num 0` Flower Hammer).
- The hero-row legend chips and the hint line under the hero rows are also generated from the resolved
  keys and visible slots, e.g. default: `P1 left keys: A / D + W + F · P2 right keys: ← / → + ↑ +
  Num 0 · P2 gets the other hero.`
- Header, tagline and description should be kid-friendly and mention what the game is; the engine
  already adds the shared pause hint (`P` or `Esc`).

Current platformer controls metadata (action labels only; keys come from default `SIDE_KEYS`):

```ts
controls: {
  mario: { move: 'Move', jump: 'Jump', attack: 'Sword' },
  luigi: { move: 'Move', jump: 'Jump', attack: 'Power Glove' },
  peach: { move: 'Move', jump: 'Jump', attack: 'Heart Wand' },
  daisy: { move: 'Move', jump: 'Jump', attack: 'Flower Hammer' },
  bowser: { move: 'Move', jump: 'Jump', attack: 'Fire Flower' },
  waluigi: { move: 'Move', jump: 'Jump', attack: 'Racket' },
}
```

Rendered with the default roster (`leftHero: 'mario'`, `rightHero: 'luigi'`): P1 left Mario (`A / D`
Move, `W` Jump, `F` Sword); P2 right Luigi (`← / →` Move, `↑` Jump, `Num 0` Power Glove). With e.g.
`leftHero: 'peach'`, `rightHero: 'daisy'`: P1 left Peach (`F` Heart Wand), P2 right Daisy (`Num 0`
Flower Hammer); `bowser` shows Fire Flower and `waluigi` shows Racket.

Example for a game without jump that uses a custom four-way key layout (e.g. Little Houses):

```ts
usesRoundLength: false,
sideKeys: {
  left: { move: 'W A S D', jump: '', attack: 'F' },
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

Lobby result: ROUND LENGTH hidden; cards show P1 `W A S D` Move and `F` Knock / Swat, P2 `← ↑ ↓ →`
Move and `Num 0` Knock / Swat; hint `P1 left keys: W A S D + F · P2 right keys: ← ↑ ↓ → + Num 0 ·
P2 gets the other hero.`; results kicker omits the duration (e.g. `ROUND COMPLETE · NORMAL · SPRING`).
Gameplay keys themselves are read by the game; `sideKeys` only controls lobby copy.

Example for a game without round length, seasons, jump or attack that trusts its own winner (Gold
Mountain):

```ts
usesRoundLength: false,
usesSeason: false,
trustWinner: true,
difficultyHints: { easy: '100s to escape', normal: '80s to escape', hard: '60s to escape' },
sideKeys: {
  left: { move: 'W A S D', jump: '', attack: '' },
  right: { move: '← ↑ ↓ →', jump: '', attack: '' },
},
controls: {
  mario: { move: 'Drive', jump: '', attack: '' },
  luigi: { move: 'Drive', jump: '', attack: '' },
  peach: { move: 'Drive', jump: '', attack: '' },
  daisy: { move: 'Drive', jump: '', attack: '' },
  bowser: { move: 'Drive', jump: '', attack: '' },
  waluigi: { move: 'Drive', jump: '', attack: '' },
},
```

Lobby result: ROUND LENGTH and SEASON hidden; difficulty hints show the escape time limits; cards show
one row per side — P1 `W A S D` Drive, P2 `← ↑ ↓ →` Drive; hint `P1 left keys: W A S D · P2 right keys:
← ↑ ↓ → · P2 gets the other hero.`; results kicker is `ROUND COMPLETE · <DIFFICULTY>` (no duration or
season) and the game's declared active-hero/`'draw'` winner is preserved by `trustWinner: true` even when
its displayed points are lower.

Example for a game that keeps seasons but hides round length and difficulty (Mushroom Hunt):

```ts
usesRoundLength: false,
usesDifficulty: false,
usesSeason: true,
sideKeys: {
  left: { move: 'W A S D', jump: '', attack: 'F' },
  right: { move: '← ↑ ↓ →', jump: '', attack: 'Num 0' },
},
controls: {
  mario: { move: 'Move', jump: '', attack: 'Knock' },
  luigi: { move: 'Move', jump: '', attack: 'Knock' },
  peach: { move: 'Move', jump: '', attack: 'Knock' },
  daisy: { move: 'Move', jump: '', attack: 'Knock' },
  bowser: { move: 'Move', jump: '', attack: 'Knock' },
  waluigi: { move: 'Move', jump: '', attack: 'Knock' },
}
```

Lobby result: ROUND LENGTH and DIFFICULTY hidden, SEASON visible; cards show P1 `W A S D` Move + `F`
Knock, P2 `← ↑ ↓ →` Move + `Num 0` Knock; hint `P1 left keys: W A S D + F · P2 right keys: ← ↑ ↓ → +
Num 0 · P2 gets the other hero.`; results kicker is `ROUND COMPLETE · <SEASON>` (`ROUND COMPLETE ·
SPRING` / `ROUND COMPLETE · RANDOM SEASON`), winner derived from cumulative points.

Example for a game with custom round lengths that hides seasons and uses a single Move row (Ghost
Hunt):

```ts
usesRoundLength: true,
roundLengthOptions: [60, 120, 240],
usesDifficulty: true,
usesSeason: false,
difficultyHints: {
  easy: 'Wide beam · slow ghosts',
  normal: 'Medium beam · quick ghosts',
  hard: 'Narrow beam · fastest ghosts',
},
sideKeys: {
  left: { move: 'W A S D', jump: '', attack: '' },
  right: { move: '← ↑ ↓ →', jump: '', attack: '' },
},
controls: {
  mario: { move: 'Move', jump: '', attack: '' },
  luigi: { move: 'Move', jump: '', attack: '' },
  peach: { move: 'Move', jump: '', attack: '' },
  daisy: { move: 'Move', jump: '', attack: '' },
  bowser: { move: 'Move', jump: '', attack: '' },
  waluigi: { move: 'Move', jump: '', attack: '' },
},
```

Lobby result: ROUND LENGTH offers **1 MIN / 2 MIN / 4 MIN** (radios rebuilt per game, remembered per
game for the page session, unsupported durations fall back to 2 MIN without overwriting the
remembered choice); SEASON hidden, DIFFICULTY visible with the beam/ghost
hints; cards show one row per side — P1 `W A S D` Move, P2 `← ↑ ↓ →` Move; hint `P1 left keys: W A S D ·
P2 right keys: ← ↑ ↓ → · P2 gets the other hero.`; results kicker is `ROUND COMPLETE · <DURATION> ·
<DIFFICULTY>` (e.g. `ROUND COMPLETE · 4 MIN · HARD`, no season); winner derived from catch points
(no `trustWinner`).

Example for a game that hides every setting and the HUD timer, has no difficulty hints, and trusts
its own winner (Fishing Rods):

```ts
usesRoundLength: false,
usesDifficulty: false,
usesSeason: false,
usesTimer: false,
trustWinner: true,
sideKeys: {
  left: { move: 'W A S D', jump: '', attack: 'F' },
  right: { move: '← ↑ ↓ →', jump: '', attack: 'Num 0' },
},
controls: {
  mario: { move: 'Move', jump: '', attack: 'Pick Rod' },
  luigi: { move: 'Move', jump: '', attack: 'Pick Rod' },
  peach: { move: 'Move', jump: '', attack: 'Pick Rod' },
  daisy: { move: 'Move', jump: '', attack: 'Pick Rod' },
  bowser: { move: 'Move', jump: '', attack: 'Pick Rod' },
  waluigi: { move: 'Move', jump: '', attack: 'Pick Rod' },
},
```

Lobby result: ROUND LENGTH, DIFFICULTY and SEASON all hidden (only the hero rows and Start remain);
the HUD timer is hidden and Pause/Quit stay centered; cards show two rows per side — P1 `W A S D`
Move + `F` Pick Rod, P2 `← ↑ ↓ →` Move + `Num 0` Pick Rod; hint `P1 left keys: W A S D + F · P2
right keys: ← ↑ ↓ → + Num 0 · P2 gets the other hero.`; results kicker is the bare `ROUND COMPLETE`;
the declared winner is preserved by `trustWinner: true` (the dry angler can win with fewer points).
No `roundLengthOptions` or `difficultyHints` are declared.

## Registry

`src/engine/registry.ts` exports `MinigameRegistry` (`register`, `has`, `get`, `list`) and the app
singleton `registry`. `register` throws on empty ids and duplicate ids; `list()` preserves
registration order. `registry` currently registers `platformerGame` (`src/games/platformer/index.ts`)
first, `littleHousesGame` (`src/games/little-houses/index.ts`) second, `goldMountainGame`
(`src/games/gold-mountain/index.ts`) third, `mushroomHuntGame` (`src/games/mushroom-hunt/index.ts`)
fourth, `ghostHuntGame` (`src/games/ghost-hunt/index.ts`) fifth and `fishingRodsGame`
(`src/games/fishing-rods/index.ts`) sixth. Adding a game: create
`src/games/<new-id>/index.ts` exporting a `MinigameDefinition` (Node-import-safe; lazy-load Phaser and
the scene inside `create()`), import it in `src/engine/registry.ts` and call
`registry.register(newGame)` once. No engine changes needed; the lobby lists games in registration
order and renders each game's `controls` cards and hint automatically. Optional definition fields:
set `usesRoundLength: false` to hide the lobby ROUND LENGTH field and omit the duration from the
results kicker; set `roundLengthOptions` to choose which round lengths the game offers in the lobby
(`readonly DurationSec[]`, order preserved, invalid/dupes ignored, missing/empty → `[60, 120, 300]`;
Ghost Hunt uses `[60, 120, 240]`) — the engine rebuilds the radios via `getDurationOptions`, remembers
each game's allowed choice in `savedDurations` for the page session, and falls back via
`resolveDurationForGame` (prefers 120) when a duration is unsupported without saving that fallback; set
`usesSeason: false` to hide the lobby SEASON field and omit the season from the kicker; set
`usesDifficulty: false` to hide the lobby DIFFICULTY field and omit the difficulty from the
kicker (any combination may be used); set `usesTimer: false` to hide the HUD timer and ignore
`HudState.timeLeftMs` (Fishing Rods must then provide its own in-scene timers and report `0`); set
`trustWinner: true` to keep a valid active-hero or `'draw'` winner passed to `finish()` instead of
recomputing from points; set `difficultyHints` to override the
short lobby hint per difficulty (`{ easy: '...', normal: '...', hard: '...' }`, missing entries fall
back to `DIFFICULTY_OPTIONS`); set `sideKeys` to override lobby key labels per side (merged over
`SIDE_KEYS`; `''` hides that row); set hero `controls` action labels to `''` to hide a row (e.g.
`jump: ''`). The game still owns its actual keyboard handling and ignores unused
`config.durationSec`/`config.season`/`config.difficulty` when it opts out. `MatchConfig` and
`ctx.config` are unchanged (all fields are still present and valid, with `durationSec` always one of
`60 | 120 | 240 | 300`). Fishing Rods is the reference for hiding all three settings plus the timer
(`usesRoundLength/Difficulty/Season/Timer: false`, `trustWinner: true`, no `roundLengthOptions` or
`difficultyHints`).

## Test / debug hooks

- `npm test` runs Vitest in `node` environment over `src/**/*.test.ts` (no DOM): **471 tests** today —
  44 config + 28 registry (engine 72), 98 platformer rules (`platformer/rules.test.ts`), 50 Little
  Houses rules (`little-houses/rules.test.ts`), 91 Gold Mountain rules
  (`gold-mountain/rules.test.ts`), 57 Mushroom Hunt rules (`mushroom-hunt/rules.test.ts`), 58 Ghost
  Hunt rules (`ghost-hunt/rules.test.ts`) and 45 Fishing Rods rules
  (`fishing-rods/rules.test.ts`). `config.test.ts` includes two E7 `gameUsesTimer` tests and
  `registry.test.ts` covers Fishing Rods' all-false flags (including `usesTimer: false`), controls and
  bare `ROUND COMPLETE` kicker while the other five keep the timer on. Pure gameplay helpers can be
  tested the same way. Because `registry.test.ts` imports the registered game definitions (and asserts
  order `['platformer', 'little-houses', 'gold-mountain', 'mushroom-hunt', 'ghost-hunt',
  'fishing-rods']`), every game `index.ts` must be Node-import-safe (no top-level `phaser`/DOM access).
- In dev builds only (`npm run dev`), `window.__minigameDebug` implements `EngineDebugApi`:

  ```ts
  interface EngineDebugApi {
    getPhase(): EnginePhase;
    getConfig(): MatchConfig;
    pushHud(state: HudState): boolean;   // same path as ctx.updateHud; false if no active round
    finish(result: MatchResult): boolean; // same path as ctx.finish; false if no active round
  }
  ```

  It exists for browser smoke tests of the shell and does not advance the round clock; drive the HUD
  and results via `pushHud`/`finish` or real gameplay. `getConfig()` returns the full `MatchConfig`
  (including `leftHero`/`rightHero`); `pushHud`/`finish` take the 6-hero-keyed `HudState`/`MatchResult`.
- The platformer additionally exposes `window.__platformerDebug` in dev builds only (gated by
  `import.meta.env.DEV`, deleted on destroy): `snapshot()`, `spawnEnemy` (turtle/mushroom/boo/bobomb;
  debug Bob-ombs start active with the 5000 ms fuse lit), `damageEnemy`, `setEnemyFuse(id, ms)` (QA
  only, clamps to 0..5000; 0 explodes next frame), `placePlayer`, `clearInvuln`, `setPlayerHp`,
  `setTimeLeft`. `setPlayerHp(hero, 0)` only sets HP and pushes the HUD — it does not knock out, burst
  or respawn. Live snapshots include `leftHero`, `rightHero`, `activeHeroes`, `sides`, `heroControls`
  (active two only), `players` for the two active heroes (with `side`, `tag`, `idleMs`, `sleepy`,
  `weapon`, `texture`, `depth`, plus held-weapon/facing QA fields `flipX`, `heldVisible`, `heldTexture`,
  `heldX`, `heldY`, `heldDepth`, `heldFlipX`, `heldAngle`, `heldAlpha`, `facingCueX`, `facingCueVisible`;
  `idleMs` stays 0 during the 1500 ms intro grace, so a stationary hero sleeps at ~4000 ms scene
  time), `projectiles` (Peach's in-flight hearts and Bowser's fireballs, each with `texture`),
  `enemies` with `flying`/`shyMs`/`depth`/`fuseLeftMs` (`null` unless lit and active) and 6-hero
  `contact`, `blastRadius`, `bobomb { fuseMs, blastRadius, playerBlastDamage, enemyBlastDamage,
  spawnChance, minElapsedMs, respawnGapMs, maxAlive, lastLeftElapsedMs }`, `points { turtle, mushroom,
  boo, bobomb }`, `resolvedSeason`, `layoutId`, `layoutName`, and all six hero keys in `score`/`hp`/
  `maxHp` (inactive heroes `0`). Depth bands:
  ground facing cue 14, ground enemies including Bob-ombs 15, players 20, always-held weapons 21,
  Boo 22, projectiles/attack FX 24–26, nameplates 44, `Zzz` 45, telegraph 60. Booting/destroyed
  snapshots expose `resolvedSeason`, `layoutId`, `layoutName`, `leftHero`, `rightHero`, `sides`.
  See `docs/PLATFORMER.md` for the full API and snapshot shape.
- Little Houses exposes `window.__littleHousesDebug` in dev builds only (gated by `import.meta.env.DEV`,
  deleted on destroy): `snapshot()`, `knockHouse(houseId, byHero?)` (records a **pending** knock through
  the real `registerKnock` path: pick phase only, integer uncleared house, living active hero not yet
  knocked; `byHero` defaults to `leftHero`; does not open doors alone — a second player's knock or the
  pick timeout triggers the normal open), `placePlayer(hero, x, y)`, `damageShiitake(id, amount,
  byHero)`, `damageRed(amount, byHero)` (red phase only), `setPhaseTimeLeft(ms)` (clamped to the current
  phase length). Live snapshots include `phase`, `round`, `phaseTimeLeftMs`, `resolvedSeason`,
  `leftHero`, `rightHero`, `sides`, `scores`/`hp`/`maxHp` (all six keys, inactive 0), `redHouseId`,
  `redRevealed`, `finder`, `houses`, `players` (active two in side order with weapon/held fields),
  `shiitakes`, `redMushroom`, `lastReason`, `input` (`held`, `left`, `right`), `knocks` (all six hero
  keys → pending knock house or `null`), `lockedIn` (all six keys → boolean), `knockOrder` (sides in
  registration order), `openedHouses` (unique houses from the latest doors-open beat), `pickOutcome`
  (`'none' | 'fight' | 'red'`), `paused`, `ended`, `difficulty`; booting/destroyed snapshots return
  `resolvedSeason`, `leftHero`, `rightHero`, `sides`, `roster`. See `docs/LITTLE_HOUSES.md` for full
  shapes.
- Gold Mountain exposes `window.__goldMountainDebug` in dev builds only (gated by
  `import.meta.env.DEV`, deleted on destroy): `snapshot()` (live state: `phase`, `round`, timers,
  `difficulty`, roster/sides, `wins`/`roundWins`, `points`/`totalPoints`/`totals`, `roundPoints`,
  `hp`/`maxHp`, active-two `players` with `col`/`row`/`dir`/`viewDir`/`view`/`moving`/`facing`/
  `driverVisible`, `turtles` with `col`/`row`/`dir`/`view`/`state`/`waitMs`, `pickups`/`exits` with
  `col`/`row`, `maze` dims+starts, `matchWinner`, `lastRoundReason`, `roundHistory`, `constants`,
  `paused`/`ended`; booting/destroyed snapshot has resolved roster defaults), `placePlayer(hero, x, y)`
  (snaps to nearest grid cell centre), `setPlayerCell(hero, col, row)`, `enterExit(hero, exitId?)`
  (top-row pipes, e.g. `pipe-left`/`EXIT 1`), `collectPickup(id, hero?)` (`p1`..`p22`),
  `damagePlayer(hero, amount)`, `placeTurtle(id, x, y)` / `setTurtleCell(id, col, row)`,
  `setTurtleWait(id, ms)` (clamped 0..3000), `setPhaseTimeLeft(ms)` (current phase countdown; during
  `race` sets the round clock), `forceRoundWinner(heroOrDraw)` (race only; hero escape path or
  `'draw'`), `resolveRoundNow()` (race only; real timeout path — natural both-out resolves itself as
  `bothOut`). See `docs/GOLD_MOUNTAIN.md` for full shapes.
- Mushroom Hunt exposes `window.__mushroomHuntDebug` in dev builds only (gated by
  `import.meta.env.DEV`, deleted on destroy): `snapshot()` (live state: `phase`, `round`,
  `totalRounds`, `phaseTimeLeftMs`, `resolvedSeason`, `leftHero`/`rightHero`/`sides`, 6-key
  `scores`/`hp`/`maxHp`, `houses` 8 × `{ number, col, row, x, y, doorX, doorY, opened, knockedBy,
  mushrooms }`, `mushrooms` `{ id, house, color, points, x, y, state: 'spawning' | 'ready' |
  'collecting' | 'collected' | 'gone', progressMs, collectorId }`, `players` active two with
  `score`/`knockedHouse`/`knockCount`/`attackPenalties`/`whiffs`/`collectingId`, `lastPenalty`
  (`{ hero, side, hitIds, lostPoints, scoreBefore, round }`, no reason field), `lastWhiff`
  (`{ hero, side, round }` or null), `lastReason`, `input`, `constants` (incl. `ATTACK_RADIUS = 60`),
  `paused`/`ended`; booting/destroyed snapshot has resolved season + roster), `placePlayer(hero, x, y)`,
  `knockHouse(houseNumber, byHero?)` (real knock path, position-independent, knock phase only, closed
  house 1..8, active hero not yet knocked), `attack(hero)` (runs the **real action-key swing path** at
  the hero's position and returns `{ outcome: 'knock' | 'attack' | 'whiff', penalty, hitIds }`, or
  `null` for an inactive/ended/destroyed hero; hits only when an active mushroom is within 60 px, so
  place the hero near a mushroom to force a hit; never a forced penalty), `setPhaseTimeLeft(ms)`
  (clamped to phase length), `collectMushroom(id, hero?)` (real collect path +10/+20),
  `setMushroomProgress(id, ms)` (0..1000; 1000 completes), `forceRoundEnd()` (collect or
  knock-with-knocks → remaining vanish for 0 → roundEnd; knock with no knocks → noKnock). See
  `docs/MUSHROOM_HUNT.md` for full shapes.
- Ghost Hunt exposes `window.__ghostHuntDebug` in dev builds only (gated by `import.meta.env.DEV`,
  deleted on destroy): `snapshot()` (live state: `phase: 'intro' | 'hunt' | 'timeUp'`, `timeLeftMs`,
  `durationSec` (60/120/240), `difficulty`, `beamAngleDeg`, `ghostMaxSpeed`, `beamRange`,
  `leftHero`/`rightHero`/`sides`/`heroControls`, 6-key `scores`/`hp`/`maxHp`, `players` active two
  `{ id, side, tag, x, y, aimDir, aimAngle, facing, speed, nettingId }`, `ghosts` 5 × `{ id, x, y, vx,
  vy, state: 'hidden' | 'close' | 'lit', litBy, color, points, speed, speedTarget, beamLit,
  closeRevealed, visible, netted, alive, respawnMs, netProgressMs, netProgress: { left, right },
  nettingBy, netContact }` (`lit` = beam-lit; `close` = revealed without a beam via 80 px proximity or
  a net; `hidden` otherwise; dead slots report `hidden`, reveal flags false, `speedTarget 40`),
  `constants` (`BEAM_RANGE`, `BEAM_ANGLE_DEG`, `GHOST_MAX_SPEED`, `GHOST_NETTED_SPEED` (63/78/96),
  `NETTED_SPEED_FACTOR` (0.6), `CLOSE_REVEAL_RADIUS` (80), `GHOST_SLOW_SPEED`, `GHOST_ACCEL_MS`,
  `GHOST_SPEED_RATE`, `GHOST_COUNT`, `GHOST_POINTS`, `NET_RADIUS` (46), `NET_HOLD_MS` (594),
  `RESPAWN_MS`, `PLAYER_SPEED`, `PLAYER_RADIUS`, `INTRO_MS`, `TIME_UP_MS`, `DARK_ALPHA`,
  `HIDDEN_ALPHA`), `lastCatch`, `catchCounts`, `input`, `ghostFrozen`, `paused`/`ended`;
  booting/destroyed snapshot has duration/difficulty/roster), `placePlayer(hero, x, y[, aimDir])`
  (clamps/nudges to walkable `PLAYER_BOUNDS`, feet `y >= PLAYER_MIN_Y = 188`, e.g. `(1120, 136)` →
  `(1120, 188)`), `placeGhost(id, x, y)`, `setPlayerAim(hero, dir)`, `catchGhost(id, hero?)`
  (requires real net contact), `setGhostFrozen(frozen)`, `setGhostVelocity(id, vx, vy)`,
  `setPhaseTimeLeft(ms)` (clamped to the current phase), and `setNetProgress(id, ms[, hero?])` (sets
  one side's hold timer to 0..594 on an alive ghost, hunt phase only; real per-frame contact rules
  still apply — stay in contact and the next frame completes the catch, leave and it resets to 0). On
  entering `timeUp` / finishing the match, `clearAllNetState()` resets all ghost
  `netContact`/`netProgress`/`nettingBy`/`netted` and `vx`/`vy` plus both players'
  `nettingId`/`netHoldMs` (no late catch/stale net state; frozen alive ghosts get refreshed reveal
  flags with `netted=false`, so one within 80 px stays `close`/visible but un-netted). See
  `docs/GHOST_HUNT.md` for full shapes.
- Fishing Rods exposes `window.__fishingRodsDebug` in dev builds only (gated by `import.meta.env.DEV`,
  deleted on destroy): `snapshot()` (live state: `phase: 'intro' | 'pick' | 'fishing' | 'ending' |
  'finished'`, `pickLeftMs` shared 15 s window while `pick` else null, `pickRound` (1-based),
  `endingElapsedMs` while `ending` else null, `leftHero`/`rightHero`/`sides`/`heroControls`, 6-key
  `scores`/`hp`/`maxHp` (active 5/5), `players` active two `{ id, side, tag, x, y, facing, score,
  state: 'free' | 'picked' | 'fishing' | 'waiting' | 'thrown' | 'safe', heldRod, biteLeftMs }` (`null`
  unless `fishing`), `rods` 8 × `{ id, number, color, x, y, standX, standY, state: 'stand' | 'held' |
  'caught' | 'good' | 'evil', content: 'good' | 'evil', claimedBy }` (content exposed to QA only),
  `rodsLeft`, `lastCatch` (`{ side, hero, rodNumber, content, points, atMs }` or null), `lastOutcome`
  (`{ reasonKind: 'evil' | 'exhausted', winner, threwSides, points: { left, right }, reason, atMs }` or
  null), `winner`, `constants` (`ROD_COUNT: 8`, `EVIL_RODS: 2`, `GOOD_RODS: 6`, `BITE_MIN_MS: 900`,
  `BITE_MAX_MS: 1800`, `AUTO_PICK_MS: 15000`, `GOOD_FISH_POINTS: 1`, `PICK_RADIUS: 56`,
  `PLAYER_SPEED: 225`, `INTRO_MS: 1500`, `ENDING_MS: 2200`, `MAX_HP: 5`), `input`, `paused`/`ended`;
  booting/destroyed snapshot is `{ phase: 'booting' | 'destroyed', paused, ended, leftHero,
  rightHero, sides, roster, heroControls }`), `placePlayer(hero, x, y)` (free active hero only,
  clamped to the pier via `clampToPier`), `pickRod(hero, rodNumber)` (real claim path: pick phase,
  free angler, unclaimed rod 1..8, position-independent; starts fishing immediately when both now hold
  rods), `setBiteLeft(hero, ms)` (fishing angler's bite countdown clamped 0..1800; 0 resolves next
  frame; setting both to 0 in one JS turn resolves them in the same batch), `setPickTimeLeft(ms)`
  (shared pick-window countdown clamped 0..15000 during `pick`; 0 triggers auto-pick next frame),
  `setAutoPickLeft(hero, ms)` (compatibility alias for the same shared clock, only while `hero` is
  free in `pick`; there are no per-player timers), and `setRodContent(rodNumber, 'good' | 'evil')`
  (overwrites an unclaimed `stand` rod's hidden content during `intro`/`pick`). All return false on
  invalid state/phase/hero/number and no-op after finish/destroy. See `docs/FISHING_RODS.md` for full
  shapes.
- None of the debug hooks (`__minigameDebug`, `__platformerDebug`, `__littleHousesDebug`,
  `__goldMountainDebug`, `__mushroomHuntDebug`, `__ghostHuntDebug`, `__fishingRodsDebug`) is installed
  in production builds (`vite build`); keep new hooks dev-only, minimal, and cleaned up on destroy.
  `setEnemyFuse` and the other dev-hook identifiers are absent from the production bundle.

## Scripts

- `npm run dev` — Vite on `0.0.0.0:5173` (works via localhost or container address).
- `npm run build` — `tsc --noEmit && vite build` to `dist/`.
- `npm run preview` — serve `dist/` on `0.0.0.0:4173`.
- `npm run typecheck` — `tsc --noEmit`.
- `npm run test` — `vitest run`.
