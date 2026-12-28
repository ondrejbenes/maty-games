# Block Bros. Minigames

A local two-player browser minigame engine for playing together on one keyboard. The first game is **Block Bros. Brawl**: pick any two of four heroes — Mario, Luigi, Peach and Daisy — and team up against blocky turtles, shiitake mushrooms, flying **Boo Phantoms** and the rare **Bob-omb**, across four seasons and five random arenas. Don't stand still too long or you'll get **sleepy**!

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

## How to play

1. In the lobby, pick a game, a round length (1, 2 or 5 minutes), a difficulty, a season (**RANDOM**, Spring, Summer, Autumn or Winter), a hero for **P1 · LEFT KEYS** and a hero for **P2 · RIGHT KEYS**. Any two different heroes work; picking one already used by the other side auto-swaps that side to your previous hero.
2. Hit **Start Game**. Defaults are 2 minutes, Normal, Random season, Mario on the left keys and Luigi on the right keys.
3. Fight until the clock runs out. Higher score wins; equal scores are a draw — only the two active heroes can win. Only the killing blow scores: turtle 30, shiitake 20, Boo 40, and a Bob-omb defused before its fuse ends 50 (an exploding Bob-omb and anything it blows up score nobody).
4. From the results screen, choose **Play Again** (same settings and heroes; Random re-rolls the season and every round gets a fresh arena layout) or **Change Settings** (back to the lobby).

### Characters and weapons

| Hero | Weapon | Type | Cooldown | Damage | Notes |
| --- | --- | --- | --- | --- | --- |
| Mario | Sword | Melee | 300 ms | 1 | 110 px reach, quick and reliable |
| Luigi | Power Glove | Melee | 600 ms | 2 | 95 px reach, heavy knockback |
| Peach | Heart Wand | Ranged | 420 ms | 1 | Fires a straight pink heart at 620 px/s for ~682 px (32×30 hitbox); lower damage per second than melee, paid back by range |
| Daisy | Flower Hammer | Heavy melee | 650 ms | 2 | 108 px reach, strongest knockback and stagger |

- Attacks hit only enemies in front of the hero (Peach's heart flies straight ahead, hits the first enemy it touches and disappears; it never hurts your partner). Hold attack to repeat on cooldown.
- Knockback pushes enemies away, so walk forward while swinging to keep them in reach — or hang back as Peach and pelt them from range.
- Every living hero always visibly holds their weapon — idle, walking, jumping, sleepy or attacking — and a small hero-coloured ground chevron near their feet points the way they face. Attacks swing, thrust or cast with that held weapon itself; arcs, shockwaves and Peach's flying heart are extra effects.
- Mario and Luigi are the two photo-cutout heroes (Mario's cutout is mirrored so he faces right like everyone else; Luigi's photographed glove is removed and his blue power glove is drawn in-game); Peach and Daisy are procedural Minecraft-style voxel sprites. All four have their own held weapon, attack effects and nameplates.

### Sleepy rule

Standing still and holding attack must not farm enemies forever, so idle heroes doze off:

- The idle timer waits out the ~1.5 second intro banner first (intro grace), then after **2.5 seconds** without real movement or jump input a living hero becomes **sleepy** (`Zzz` bubble, cool tint) — about 4 seconds after the round starts if you never touch a key.
- **Real movement** means holding exactly one direction (or jump). Holding **both** directions at once (`A`+`D` or `←`+`→`) cancels out and does not count as moving; holding both plus jump does count (jumping). Attacking **never** resets the idle timer, so camping with attack held does nothing.
- While sleepy, melee swings fizzle and Peach fires no new hearts (in-flight swings and hearts finish normally). Holding attack while sleepy only shows a grey puff and a "MOVE TO WAKE!" hint every 900 ms.
- Any real movement or jump wakes you instantly — waking does not reset your attack cooldown, which is normally already ready after 2.5 s, so you can move or jump while attacking. Sleepy heroes can still move, jump, take contact damage and respawn; pausing freezes the timer, and respawning resets it.

### Enemies and difficulty

Difficulty changes enemy HP only — contact damage and points stay the same on every difficulty:

| Enemy | Easy HP | Normal HP | Hard HP | Contact damage | Points |
| --- | --- | --- | --- | --- | --- |
| Turtle | 3 | 5 | 8 | 1 heart | 30 |
| Shiitake | 2 | 3 | 4 | 2 hearts | 20 |
| Boo Phantom | 2 | 4 | 6 | 1 heart | 40 |
| Bob-omb (rare) | 2 | 3 | 4 | 0 (touch does nothing) | 50 defused only |

- The turtle is the tankiest but hits softly; the shiitake hurts more. Boo is a flying ghost that drifts through platforms toward a player, at most 2 at a time. Hit a Boo without finishing it and it covers its face and backs off shyly for about a second before chasing again.
- **Bob-omb:** a rare wind-up bomb (at most 1 alive, never in the opening pair, only eligible after 7 s of round time and 12 s after the previous one left, 12% chance per spawn attempt when a spawn slot is free). It waddles slowly toward the nearest hero with a lit **5-second fuse**. Smack it to 0 HP before the fuse ends to **defuse it for +50 points** with no explosion. If the fuse reaches 0 it explodes in a **170 px** circle: **2 hearts** to every vulnerable hero inside (i-frames/spawn invulnerability skip; sleeping heroes are still hit) plus knockback, and **4 HP** to every other active enemy inside — kills from the blast and the explosion itself score **0 points**. A blinking red danger ring at the true blast radius and a `!` bubble warn you during the last 1.5 s — back away!
- Each player has 5 hearts. Lose them all and you are briefly knocked out, then respawn at your keyboard side's spawn point with full hearts; points already earned are kept.
- Touching turtles, shiitake or Boo warns you first with a `!` bubble and a filling bar; step away before it fills or you lose hearts. Bob-ombs never do contact damage — only their blast hurts.

### Seasons and arenas

- Seasons are cosmetic: **Spring** (blossom showers), **Summer** (sunny sparkles), **Autumn** (falling leaves) and **Winter** (snowfall) change the backdrop, platforms and weather particles, never the rules. With **Random**, the season is rolled fresh every round.
- Every round also picks one of five handcrafted arenas at random, independent of the season: **Twin Towers**, **Stairway**, **Floating Isles**, **Bridge Ledge** and **Sky Garden**. All platforms are one-way and every platform can be reached from the ground by a chain of normal jumps (some ledges need more than one hop).
- A short intro banner and a small top-centre chip show the round's season and arena.

### Controls

Both players share one keyboard, split into fixed left and right sides. Each side's keys drive the hero chosen for that side; weapons, hearts, scores, HUD panels and nameplates stay with the hero, while keys and start/respawn points follow the keyboard side (the left-side hero starts and respawns on the left).

| Side | Keys | Action |
| --- | --- | --- |
| Left side (P1) | `A` / `D` | Move |
| Left side (P1) | `W` | Jump |
| Left side (P1) | `F` | Attack (the left hero's weapon) |
| Right side (P2) | `←` / `→` | Move |
| Right side (P2) | `↑` | Jump |
| Right side (P2) | `Num 0` (numpad `0`) | Attack (the right hero's weapon) |
| Both | `P` or `Esc` | Pause / resume |

- P2's attack is the numeric keypad's `0` key (`Num 0`). It is read as a physical key, so it works with NumLock on or off; a full-size keyboard with a numpad is needed for P2 to attack. `Ctrl` and `/` are not gameplay keys.
- The HUD and results screen show only the two active heroes, in side order (`P1` left, `P2` right), with hero names and colours. Hearts show current health; the timer turns red in the final 10 seconds.
- Pause also opens **End Round** (back to lobby) and the HUD has Quit; losing window focus pauses the round automatically.
- The game asks for confirmation before closing or reloading the page while a round is in progress (a general leave-page guard). `Ctrl` shortcuts such as `Ctrl+P` behave normally — only plain `P` or `Esc` (or the HUD **PAUSE** button) pause and resume.

### Art and audio

- Mario and Luigi sprites are cut from photographs of real LEGO-style figures: cyan Mario with an **M** (mirrored to face right) and orange Luigi with an **L** (the photographed blue power glove is removed from the sprite; the game draws his blue power glove as his always-held weapon). Both cutouts face right canonically and flip when moving left. Peach and Daisy are drawn procedurally in a blocky Minecraft-style 3D-voxel look; all four hold their weapons at all times (Mario sword, Luigi blue power glove, Peach heart wand, Daisy flower hammer) with a hero-coloured facing chevron near their feet.
- Enemies (including Boo and the Bob-omb with its spinning wind-up key, fuse spark and blast ring), arenas, seasonal backdrops, weather, weapons and effects are drawn procedurally in a blocky Minecraft/LEGO style; the lobby and HUD share that look.
- Sound effects are synthesized in the browser (Web Audio) — including wand twinkle, hammer thud, sleepy fizzle, and the Bob-omb's ignite hiss, accelerating fuse beeps and explosion; there are no audio files. If audio is unavailable, the game still runs silently.

## What is in the repo

The engine shell owns the lobby, match settings, HUD, pause handling and results screen. A minigame plugs into the registry and only draws and runs what happens inside its 16:9 stage.

| Path | What it is |
| --- | --- |
| `index.html`, `src/main.ts` | Page entry point; boots the engine |
| `src/engine/` | Shell, shared types, config presets and roster/side helpers, results, registry, pure tests |
| `src/ui/style.css` | Blocky lobby, HUD, pause and results styling |
| `src/games/platformer/` | Block Bros. Brawl: rules (incl. `HELD_WEAPONS`/`heldWeaponPose`/`FACING_CUE`), Phaser scene, procedural art (`art.ts`, `hero-art.ts`), synthesized SFX, unit tests |
| `public/sprites/` | Ready-to-use player sprites and their README |
| `assets/` | Source photos and sprite-processing scripts |
| `docs/ENGINE_CONTRACT.md` | Contract between engine shell and minigames |
| `docs/PLATFORMER.md` | Gameplay internals for Block Bros. Brawl |
| `AGENTS.md` | Operating guide for coding agents |

Tests live next to the code as `*.test.ts` and run in Node with Vitest (no DOM or browser needed): 116 tests (22 config + 6 registry + 88 platformer rules).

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

1. Create `src/games/<new-id>/index.ts` exporting a `MinigameDefinition` (`id`, `title`, `tagline`, `description`, `controls`, `create`).
2. Import it in `src/engine/registry.ts` and call `registry.register(yourGame)` once; ids must be unique and list order is lobby order.
3. Fill in `controls` as action labels for all four heroes (`{ mario: { move, jump, attack }, luigi: {...}, peach: {...}, daisy: {...} }`); the lobby pairs the two active heroes with the fixed left/right keys (`SIDE_KEYS`) and renders two side cards for the chosen roster. No engine changes needed.
4. In `create(ctx)`, build only inside `ctx.mount`, return idempotent `pause()`, `resume()` and `destroy()`, push state with `ctx.updateHud(...)`, and end the round with `ctx.finish(...)`. The shell handles the results screen, Play Again and teardown. Keep `index.ts` importable in Node (load Phaser inside `create()`).

## Sprites (optional)

Source photos and filenames match character identity; both game sprites face right:

- `assets/mario.jpg`: cyan figure, letter **M** -> `public/sprites/mario.png` (460×768, cutout mirrored horizontally so it faces right; the M is drawn unmirrored)
- `assets/luigi.jpg`: orange figure, letter **L** -> `public/sprites/luigi.png` (416×768; the photographed blue power glove is removed from the sprite — the source photo still contains it — and the game draws Luigi's glove)

`public/sprites/README.md` documents sizes, cutout steps, glove removal/orientation checks and known minor imperfections. To regenerate and verify the sprites (Python 3 with Pillow and numpy):

```sh
python3 assets/processed/prepare_sprites.py
python3 assets/processed/verify_sprites.py
```

## Known limitations

- Local pass-and-play on one keyboard only; there is no online play, accounts, saved scores or gamepad support.
- A full-size desktop keyboard with a numeric keypad is required for P2's attack (`Num 0` / `Numpad0`); mobile touchscreens are not playable.
- Peach's Heart Wand deliberately deals less sustained damage than melee weapons (range is her advantage, and a sleepy Peach stops firing). Daisy's hammer trades speed for reach and knockback.
- The Sleepy rule is deliberate: after the ~1.5 s intro grace, 2.5 s without real movement/jump input (holding both directions cancels out; attacking never counts) fizzles attacks until you move or jump.
- The Bob-omb is intentionally rare: its roll only happens when a free spawn slot exists, so a full arena from idle play can go a long time without one (active play sees only a few per round). Its explosion never awards points.
- The page prompts before leaving mid-round, but browser-reserved shortcuts cannot be blocked outright.
- Boo Phantoms deliberately fly straight through platforms. Ground enemies can occasionally hop in place under some platforms (accepted AI edge case); Bob-ombs never hop.
- Dev-only debug hooks (`window.__minigameDebug`, `window.__platformerDebug`) exist only under `npm run dev`; they are not installed in production builds.
- If the Phaser vendor chunk itself fails to load once, a page reload may be needed before starting again; a failed game chunk is retried automatically.
- Sprite edges are slightly soft at 1:1 because they come from phone photos; invisible at in-game size. Luigi's arm ends at a clean sleeve cut where the photographed glove was removed (the drawn weapon covers that side at rest).
