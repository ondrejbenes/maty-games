# Block Bros. Minigames

A local two-player browser minigame collection for playing together on one keyboard. Pick any two of four heroes — Mario, Luigi, Peach and Daisy — and choose one of three games in the lobby:

- **Block Bros. Brawl** (default): a side-view arena brawler vs turtles, shiitake mushrooms, flying **Boo Phantoms** and the rare **Bob-omb**, across four seasons and five random arenas. Don't stand still too long or you'll get **sleepy**!
- **Little Houses**: a near-top-down blocky town of 19 numbered houses. Knock on doors, swat shiitake, and find the hidden red mushroom — keep it safe for a huge bonus, but never squish it!
- **Gold Mountain**: a side-view car race out of a mine-tunnel maze under a mountain. Everyone has a car — even the chasing turtles! Escape through a warp pipe, grab shiitake, and win the best-of-three match.

## Quick start

Requires Node.js 22+ and npm.

```sh
npm install
npm run dev
```

Open <http://localhost:5173>. The dev server listens on `0.0.0.0`, so another device on your LAN or a container port forward can reach it at this machine's address on port 5173.

Production build:

```sh
npm run build
npm run preview
```

`build` type-checks and writes `dist/`; `preview` serves it at <http://localhost:4173>.

## Lobby and setup

1. Pick a game, a difficulty and a season (**RANDOM**, Spring, Summer, Autumn or Winter). For Block Bros. Brawl also pick a round length (1, 2 or 5 minutes). Little Houses has its own fixed 10-round structure (ROUND LENGTH hidden), and Gold Mountain has best-of-three rounds with a difficulty-based escape time (ROUND LENGTH and SEASON both hidden; difficulty hints show `100s to escape` / `80s to escape` / `60s to escape`).
2. Pick a hero for **P1 · LEFT KEYS** and a hero for **P2 · RIGHT KEYS**. Any two different heroes work; picking one already used by the other side auto-swaps that side to your previous hero. Defaults: Mario left, Luigi right.
3. Hit **Start Game**. Defaults are Normal difficulty, Random season, 2 minutes (Brawl).
4. From the results screen, choose **Play Again** (same settings and heroes; Random re-rolls the season and Brawl rolls a fresh arena, Gold Mountain starts a fresh match) or **Change Settings** (back to the lobby). In Block Bros. Brawl and Little Houses the higher score wins and equal scores are a draw — only the two active heroes can win. Gold Mountain is decided by best-of-three round wins (then total shiitake points); its winner can therefore have fewer total points (see below).

Weapons, hearts, scores, HUD panels and nameplates stay with the hero; keys and start/respawn points follow the keyboard side (left-side hero spawns on the left). The HUD and results show only the two active heroes in side order (`P1` left, `P2` right). `P` or `Esc` pauses all games; pausing also offers **End Round** (back to lobby), and losing window focus pauses automatically. The HUD has Quit. The page asks for confirmation before closing or reloading mid-round; `Ctrl` shortcuts such as `Ctrl+P` behave normally.

## Block Bros. Brawl

Fight until the clock runs out in one of five random one-way-platform arenas (**Twin Towers**, **Stairway**, **Floating Isles**, **Bridge Ledge**, **Sky Garden**), all reachable from the ground by a chain of normal jumps. Every round also picks a cosmetic season: **Spring** (blossom showers), **Summer** (sunny sparkles), **Autumn** (falling leaves) or **Winter** (snowfall). An intro banner and stage chip show the season and arena.

### Heroes and weapons

| Hero | Weapon | Type | Cooldown | Damage | Notes |
| --- | --- | --- | --- | --- | --- |
| Mario | Sword | Melee | 300 ms | 1 | 110 px reach, quick and reliable |
| Luigi | Power Glove | Melee | 600 ms | 2 | 95 px reach, heavy knockback |
| Peach | Heart Wand | Ranged | 420 ms | 1 | Straight pink heart at 620 px/s for ~682 px (32×30 hitbox); lower damage per second than melee, paid back by range |
| Daisy | Flower Hammer | Heavy melee | 650 ms | 2 | 108 px reach, strongest knockback and stagger |

- Attacks hit only enemies in front of the hero (Peach's heart flies straight ahead, hits the first enemy it touches and disappears; no friendly fire). Hold attack to repeat on cooldown. Knockback pushes enemies away, so walk forward while swinging — or hang back as Peach.
- Every living hero always visibly holds their weapon (idle, walking, jumping, sleepy or attacking) and a hero-coloured ground chevron near their feet shows facing. Attacks animate the held weapon itself; arcs, shockwaves and Peach's flying heart are extra effects.
- Mario and Luigi are photo-cutout sprites (Mario's cutout is mirrored to face right; Luigi's photographed glove is removed and his blue power glove is drawn in-game). Peach and Daisy are procedural Minecraft-style voxel sprites. All four face right canonically and flip when moving left.

### Sleepy rule

Standing still and holding attack must not farm enemies forever:

- The idle timer waits out the ~1.5 second intro banner first (intro grace), then after **2.5 seconds** without real movement or jump input a living hero becomes **sleepy** (`Zzz` bubble, cool tint) — about 4 seconds after the round starts if you never touch a key.
- **Real movement** means holding exactly one direction (or jump). Holding **both** directions at once (`A`+`D` or `←`+`→`) cancels out and does not count; holding both plus jump does count (jumping). Attacking **never** resets the timer.
- While sleepy, melee swings fizzle and Peach fires no new hearts (in-flight ones finish). Holding attack only shows a grey puff and a "MOVE TO WAKE!" hint every 900 ms. Any real move/jump wakes you instantly (cooldown is normally already ready); pausing freezes the timer, and respawning resets it.

### Enemies and difficulty

Difficulty changes enemy HP only — contact damage and points stay the same:

| Enemy | Easy HP | Normal HP | Hard HP | Contact damage | Points |
| --- | --- | --- | --- | --- | --- |
| Turtle | 3 | 5 | 8 | 1 heart | 30 |
| Shiitake | 2 | 3 | 4 | 2 hearts | 20 |
| Boo Phantom | 2 | 4 | 6 | 1 heart | 40 |
| Bob-omb (rare) | 2 | 3 | 4 | 0 (touch does nothing) | 50 defused only |

- Only the killing blow scores. Turtle is the tankiest but hits softly; shiitake hurts more. Boo is a flying ghost that drifts through platforms, at most 2 at a time; hit one without finishing it and it covers its face and backs off shyly for about a second.
- **Bob-omb:** rare wind-up bomb (at most 1 alive, never in the opening pair, only eligible after 7 s of round time and 12 s after the previous one left, 12% chance per spawn attempt when a spawn slot is free). It waddles toward the nearest hero with a lit **5-second fuse**. Smack it to 0 HP first to **defuse it for +50** with no explosion. At fuse 0 it explodes in a **170 px** circle: **2 hearts** to every vulnerable hero inside (i-frames/spawn invulnerability skip; sleeping heroes are still hit) plus knockback, and **4 HP** to every other active enemy inside — the explosion and blast kills score **0 points**. A blinking danger ring at the true blast radius warns you during the last 1.5 s.
- Each player has 5 hearts. Lose them all and you are briefly knocked out, then respawn at your keyboard side's spawn point with full hearts; points are kept. Touching turtles, shiitake or Boo warns you with a `!` bubble and filling bar before hurting you; Bob-ombs never do contact damage.

### Controls (Brawl)

| Side | Keys | Action |
| --- | --- | --- |
| Left side (P1) | `A` / `D` | Move |
| Left side (P1) | `W` | Jump |
| Left side (P1) | `F` | Attack (the left hero's weapon) |
| Right side (P2) | `←` / `→` | Move |
| Right side (P2) | `↑` | Jump |
| Right side (P2) | `Num 0` (numpad `0`) | Attack (the right hero's weapon) |

## Little Houses

A cozy blocky town of **19 numbered houses** plus a central plaza, shown from a near-top-down 3/4 view on one screen. One random house hides the **red mushroom**; every other house is packed with shiitake!

### How to play

- **Rounds:** a match is up to **10 rounds**. Each round starts with a **20-second pick phase**. Each player may knock **at most one** uncleared house per round: run to a door (a prompt appears when you're close) and press your action key. The knock is **pending** — the door wobbles, your P1/P2 badge goes on it and you're locked in for the rest of the pick (further presses do nothing; the status pill shows who knocked and who we're waiting for). Knocking a cleared house just puffs `EMPTY!` and doesn't lock you in.
- **Doors open together:** as soon as **both** players have knocked (on the same or different houses) the doors open immediately; otherwise they open when the 20-second pick timer runs out, and only for houses someone actually knocked. Same-house knocks open one door for both. If **nobody** knocked by the timer, no door opens at all — a `NO KNOCKS!` beat plays, nothing spawns, no points change, and the round is simply used up (after round 10 the match ends with "10 rounds complete").
- **Wrong house:** each opened wrong house spawns its own **2 to 4 shiitake** (two wrong doors = two waves, up to 8 shiitake) and you have **15 seconds** to swat them all. Shiitake chase the nearest hero, telegraph contact with a `!` bubble for 650 ms, then deal 1 heart; getting hit grants 1300 ms of invulnerability and knockback. At 0 hearts a hero is briefly knocked out and respawns in the plaza with 5 hearts (score kept). Each shiitake you finish pays **+20** to the swatter; leftovers burrow away at the buzzer for 0 points. Cleared houses are marked **EMPTY** and cannot be knocked again.
- **Hero swats:** hold the action key to repeat on cooldown. A swat hits every target in a circle around the hero, independent of facing:

| Hero | Swat | Damage | Cooldown | Reach |
| --- | --- | --- | --- | --- |
| Mario | Sword | 1 | 300 ms | 74 px |
| Luigi | Power Glove | 2 | 600 ms | 64 px |
| Peach | Heart Wand pulse | 1 | 420 ms | 88 px |
| Daisy | Flower Hammer | 2 | 650 ms | 80 px |

- **Red mushroom:** opening the red house starts a **10-second red phase** where the red mushroom (3 HP) wanders harmlessly. The finder is the hero who knocked the red house; if both knocked the same red house, the first knocker (same-frame tie goes to P1). If the red mushroom is still alive when the timer ends, the finder gets **+300** (worth 15 shiitake) and the match ends immediately with "Red mushroom found by ...". If anyone swats it to 0 HP, that hero's **entire score is wiped to 0** and the match ends immediately with "Red mushroom squished by ..." (the other hero's score untouched; no bonus). If one player knocked the red house and the other knocked a wrong house in the same beat, the wrong house's shiitake are also active during the red phase (fightable for +20, and still contact-dangerous); they vanish for 0 points when the red phase ends either way. If the red house is never opened, the match ends after round 10 as usual.
- **Seasons:** every match plays in Spring, Summer, Autumn or Winter (Random re-rolls each Play Again). Palettes, house dressing and weather particles change; rules never do.
- A round never ends on a knockout, and all 10 rounds can be completed with "10 rounds complete" if the red mushroom is never found. Difficulty sets shiitake HP: Easy 2, Normal 3, Hard 4.

### Controls (Little Houses)

Little Houses has no jump — movement is 4-directional.

| Side | Keys | Action |
| --- | --- | --- |
| Left side (P1) | `W` `A` `S` `D` | Move |
| Left side (P1) | `F` | Knock / Swat |
| Right side (P2) | `←` `↑` `↓` `→` | Move |
| Right side (P2) | `Num 0` (numpad `0`) | Knock / Swat |

P1's attack is on `F` and P2's is on the numeric keypad's `0` (`Num 0`, works with NumLock on or off; a full-size keyboard with a numpad is needed for P2). `Ctrl` and `/` are not gameplay keys.

## Gold Mountain

A side-view cross-section of a mountain: summit road at the top, four tunnel levels of a mine maze below. Two heroes race their **toy cars** out of the maze while three **evil turtle karts** chase them. It is a **best-of-three**: first to win 2 rounds takes the match.

### How to play

- **Goal:** drive and hop through the tunnels to touch any of the **5 classic green warp-pipe exits** (spread across the upper levels; none on the starting bottom level). Touching a pipe instantly wins that round and pops your car out on the summit. There are no upgrades or attacks — just driving, hopping and dodging.
- **Pickups:** **18 stationary shiitake** are scattered on floors and in the air (some need a hop). Each is **+10 points** to the collector and respawns every round. Escaping first scores no extra points; points are the tiebreaker, not the main win condition.
- **Turtles:** three turtle karts patrol the tunnels and chase the nearest car along waypoint paths. If a turtle overlaps your car for **1.2 seconds** continuously (a `!` bubble and red bar fill as a warning), you lose **1 heart** and get knocked back with 0.9 s of blinking invulnerability. Drive away before the bar fills to reset it. After landing a hit, that turtle **WAITs for 3 seconds** (dizzy stars) and cannot chase or hurt anyone, then resumes its hunt; each turtle has its own timer.
- **Hearts:** each hero has **5 hearts per round**. At 0 you are **OUT OF THE RACE** for that round (wrecked car, cannot move, collect or exit) until the next round resets hearts to 5. A round does not end just because one car is out.
- **Hopping:** press Hop to jump; inside tunnels the ceiling caps the hop, so climbing to the room above means standing under a **hatch** (an opening in the slab above) and hopping while steering toward the next room. Driving off a hatch drops you down a level.
- **Best of three:** each round ends the moment someone escapes. If the round timer reaches 0 with no escape (or both cars are wrecked), the hero with more shiitake points **that round** wins the round; a points tie is a drawn round (it still banks the points). Round wins are shown on an overlay after each round, then cars, hearts, pickups and turtles reset. The match ends at 2 round wins (so it can finish 2–0 after two rounds) or after round 3.
- **Overall winner:** more round wins; if round wins are level, more total shiitake points across the match; otherwise a draw. Because escape is what wins rounds, **the winner can have fewer total points** — e.g. 2 escapes with 0 pickups beat 60+ shiitake points. The results screen still shows both heroes' total points, with a reason like `Best of 3: Mario wins 2–0 (0–60 pts)` and a `ROUND COMPLETE · NORMAL` kicker (no round length or season).

### Difficulty (Gold Mountain)

Difficulty changes **only the round time limit** — turtles, hearts, points and speeds are the same on every setting:

| Difficulty | Escape time limit | Lobby hint |
| --- | --- | --- |
| Easy | 100 s (`01:40` on the HUD) | `100s to escape` |
| Normal | 80 s (`01:20`) | `80s to escape` |
| Hard | 60 s (`01:00`) | `60s to escape` |

### Controls (Gold Mountain)

| Side | Keys | Action |
| --- | --- | --- |
| Left side (P1) | `A` / `D` | Drive |
| Left side (P1) | `W` | Hop |
| Right side (P2) | `←` / `→` | Drive |
| Right side (P2) | `↑` | Hop |

There is no attack key; Hop is edge-triggered (holding it does not auto-hop), so no numpad is needed for Gold Mountain. P1 starts facing right and P2 facing left.

## Art and audio

- Mario and Luigi sprites are cut from photographs of real LEGO-style figures: cyan Mario with an **M** (mirrored to face right) and orange Luigi with an **L** (the photographed blue power glove is removed from the sprite; the game draws his blue power glove as his always-held weapon). Peach and Daisy are drawn procedurally in a blocky Minecraft-style 3D-voxel look; all four hold their weapons at all times with a hero-coloured facing chevron near their feet in Brawl and Little Houses.
- Gold Mountain cars are cut from photos of real toy cars in `assets/cars/` (`public/sprites/cars/`: Mario blue/red race car, Luigi black wing car, Peach blue Beetle, Daisy grey checker racer), mirrored to face right and drawn ~134–148 px wide; clean blocky hero drivers are overlaid in each cockpit.
- Enemies (including Boo, the Bob-omb, shiitake, the red mushroom and turtle karts), the Little Houses town, Gold Mountain's mountain/tunnel cross-section, Brawl arenas, seasonal backdrops, weather, weapons and effects are drawn procedurally in a blocky Minecraft/LEGO style; the lobby and HUD share that look.
- Sound effects are synthesized in the browser (Web Audio) for all three games — including wand twinkle, hammer thud, sleepy fizzle, Bob-omb fuse beeps/explosion, Little Houses knocks/doors/fanfares/wipes, Gold Mountain engines/hops/alarms/warps; there are no audio files. If audio is unavailable, the games still run silently.

## What is in the repo

The engine shell owns the lobby, match settings, HUD, pause handling and results screen. Each minigame plugs into the registry and only draws and runs what happens inside its 16:9 stage.

| Path | What it is |
| --- | --- |
| `index.html`, `src/main.ts` | Page entry point; boots the engine |
| `src/engine/` | Shell, shared types, presets/roster/side helpers, per-game controls/kicker/difficulty helpers, result/winner rules, registry (3 games), pure tests |
| `src/ui/style.css` | Blocky lobby, HUD, pause and results styling |
| `src/games/platformer/` | Block Bros. Brawl: rules (incl. `HELD_WEAPONS`/`heldWeaponPose`/`FACING_CUE`), Phaser scene, art (`art.ts`, `hero-art.ts`), SFX, unit tests |
| `src/games/little-houses/` | Little Houses: town/swat/round rules, Phaser scene, procedural art, SFX, unit tests |
| `src/games/gold-mountain/` | Gold Mountain: car physics/maze/turtle/best-of-three rules, Phaser scene, procedural mountain art, SFX, unit tests |
| `public/sprites/` | Player sprites (`mario.png`, `luigi.png`) + `cars/` (Gold Mountain car sprites) and their READMEs |
| `assets/` | Source photos (`mario.jpg`, `luigi.jpg`, `cars/*.jpg`) and sprite-processing scripts (`processed/`, `cars/processed/`) |
| `docs/ENGINE_CONTRACT.md` | Contract between engine shell and minigames |
| `docs/PLATFORMER.md` | Gameplay internals for Block Bros. Brawl |
| `docs/LITTLE_HOUSES.md` | Spec and implementation notes for Little Houses |
| `docs/GOLD_MOUNTAIN.md` | Spec and implementation notes for Gold Mountain |
| `AGENTS.md` | Operating guide for coding agents |

Tests live next to the code as `*.test.ts` and run in Node with Vitest (no DOM or browser needed): 258 tests (38 config + 13 registry + 88 Brawl rules + 47 Little Houses rules + 72 Gold Mountain rules).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server on `0.0.0.0:5173` |
| `npm run build` | Type-check, then build production files to `dist/` |
| `npm run preview` | Serve `dist/` on `0.0.0.0:4173` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Run the unit tests once (`vitest run`) |

## Adding a new minigame

The engine contract in `docs/ENGINE_CONTRACT.md` is the full reference. In short:

1. Create `src/games/<new-id>/index.ts` exporting a `MinigameDefinition` (`id`, `title`, `tagline`, `description`, `controls`, optional `usesRoundLength`/`usesSeason`/`trustWinner`/`difficultyHints`/`sideKeys`, `create`).
2. Import it in `src/engine/registry.ts` and call `registry.register(yourGame)` once; ids must be unique and registration order is lobby order and the default game (currently `platformer`, then `little-houses`, then `gold-mountain`).
3. Fill in `controls` as action labels for all four heroes (`{ mario: { move, jump, attack }, luigi: {...}, peach: {...}, daisy: {...} }`); set a label to `''` to hide that row (e.g. no jump or no attack). Optional `sideKeys` overrides the lobby key labels per side; `usesRoundLength: false` hides ROUND LENGTH and omits the duration from results; `usesSeason: false` hides SEASON and omits the season from the kicker; `difficultyHints` replaces the short hint under each difficulty for this game; `trustWinner: true` lets `ctx.finish` pass its own active-hero or `'draw'` winner (e.g. best-of-three round wins) instead of the engine deriving it from points. The game itself still owns its keyboard handling. No engine changes needed.
4. In `create(ctx)`, build only inside `ctx.mount`, return idempotent `pause()`, `resume()` and `destroy()`, push state with `ctx.updateHud(...)`, and end the match with `ctx.finish(...)`. The shell handles the results screen, Play Again and teardown. Keep `index.ts` importable in Node (load Phaser inside `create()`).

## Sprites (optional)

Player photos and filenames match character identity; both sprites face right:

- `assets/mario.jpg`: cyan figure, letter **M** -> `public/sprites/mario.png` (460×768, cutout mirrored horizontally so it faces right; the M is drawn unmirrored)
- `assets/luigi.jpg`: orange figure, letter **L** -> `public/sprites/luigi.png` (416×768; the photographed blue power glove is removed from the sprite — the source photo still contains it — and the game draws Luigi's glove)

Gold Mountain cars are cut from toy-car photos in `assets/cars/` (`mario.jpg`, `luigi.jpg`, `peach.jpg`, `daisy.jpg`) -> `public/sprites/cars/{mario,luigi,peach,daisy}.png`, mirrored to face right, no drivers baked in (drivers are drawn in-game). `public/sprites/README.md` and `public/sprites/cars/README.md` document sizes, cutout steps, orientation checks and known minor imperfections. To regenerate and verify the sprites (Python 3 with Pillow and numpy):

```sh
python3 assets/processed/prepare_sprites.py
python3 assets/processed/verify_sprites.py
python3 assets/cars/processed/prepare_cars.py
python3 assets/cars/processed/verify_cars.py
```

## Known limitations

- Local pass-and-play on one keyboard only; there is no online play, accounts, saved scores or gamepad support.
- A full-size desktop keyboard with a numeric keypad is required for P2's action key in Block Bros. Brawl and Little Houses (`Num 0` / `Numpad0`); Gold Mountain needs only the arrow keys and `↑`. Mobile touchscreens are not playable.
- Block Bros. Brawl: Peach's Heart Wand deliberately deals less sustained damage than melee (range is her advantage, and a sleepy Peach stops firing); the Sleepy rule is deliberate; the Bob-omb is rare (it only rolls when a free spawn slot exists, so a full arena can go a long time without one) and its explosion never awards points.
- Little Houses: there is no auto-knock — doors only open for houses a player actually knocked, so a zero-knock round uses up the round with no house cleared and no score change. Shiitake AI is direct chase plus a wall-detour sidestep, not full pathfinding (a hero in a spot reachable only by a long maze-like detour may make a shiitake pause before it turns); Peach's swat is a radial pulse, not a projectile; the red house is rolled once per match (Play Again rolls a fresh one).
- Gold Mountain: cars are drawn 118 px tall and 134–148 px wide, so inside the 104 px tunnels about 13 px of roof is tucked behind the slab above (drivers stay fully visible). Climbing uses the hatch mechanic (a single hop while steering into a hatch); slab ceilings cap normal hops at 60–76 px, so rooms on the same level cannot be jumped across. Three turtle karts are always active and follow waypoint paths plus a short floor pursuit — they never jump and are never harmed (there is no attack key), and a turtle that lands a hit waits 3 s before chasing again. The last round adds ~3.2 s of round-over/match-over banners before results. The boot-failure card shares the other games' untested-in-browser pattern.
- Boo Phantoms deliberately fly through platforms. Ground enemies can occasionally hop in place under some platforms (accepted AI edge case); Bob-ombs never hop.
- The page prompts before leaving mid-round, but browser-reserved shortcuts cannot be blocked outright.
- Dev-only debug hooks (`window.__minigameDebug`, `window.__platformerDebug`, `window.__littleHousesDebug`, `window.__goldMountainDebug`) exist only under `npm run dev`; they are not installed in production builds.
- If the Phaser vendor chunk itself fails to load once, a page reload may be needed before starting again; a failed game chunk is retried automatically.
- Sprite edges are slightly soft at 1:1 because they come from phone photos; invisible at in-game size. Luigi's arm ends at a clean sleeve cut where the photographed glove was removed (the drawn weapon covers that side at rest). Gold Mountain's mirrored cars have mirror-imaged decals (e.g. "HOT", "106"), left as photographed.
