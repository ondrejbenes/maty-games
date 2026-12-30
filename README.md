# Block Bros. Minigames

A local two-player browser minigame collection for playing together on one keyboard. Pick any two of six heroes — Mario, Luigi, Peach, Daisy, Bowser and Waluigi — and choose one of four games in the lobby:

- **Block Bros. Brawl** (default): a side-view arena brawler vs turtles, shiitake mushrooms, flying **Boo Phantoms** and the rare **Bob-omb**, across four seasons and five random arenas. Don't stand still too long or you'll get **sleepy**!
- **Little Houses**: a near-top-down blocky town of 19 numbered houses. Knock on doors, swat shiitake, and find the hidden red mushroom — keep it safe for a huge bonus, but never squish it!
- **Gold Mountain**: a side-view car race out of a mine-tunnel maze under a mountain. Everyone has a car — even the chasing turtles! Escape through a warp pipe, grab shiitake, and win the best-of-three match.
- **Mushroom Hunt**: a cozy blocky neighbourhood of 8 numbered houses. Knock on a door, wait a second beside each mushroom to collect it (green +10, red +20) — swinging at empty air is a harmless whiff, but hitting a mushroom with your action key drops your whole score to 0!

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

1. Pick a game, a difficulty and a season (**RANDOM**, Spring, Summer, Autumn or Winter). For Block Bros. Brawl also pick a round length (1, 2 or 5 minutes). Little Houses and Mushroom Hunt have their own fixed round structures (ROUND LENGTH hidden); Gold Mountain has best-of-three rounds with a difficulty-based escape time (ROUND LENGTH and SEASON both hidden; difficulty hints show `100s to escape` / `80s to escape` / `60s to escape`); Mushroom Hunt also hides DIFFICULTY (SEASON stays visible), so only SEASON and the hero rows show for it.
2. Pick a hero for **P1 · LEFT KEYS** and a hero for **P2 · RIGHT KEYS** from all six heroes (Mario, Luigi, Peach, Daisy, Bowser, Waluigi). Any two different heroes work; picking one already used by the other side auto-swaps that side to your previous hero. Defaults: Mario left, Luigi right.
3. Hit **Start Game**. Defaults are Normal difficulty, Random season, 2 minutes (Brawl).
4. From the results screen, choose **Play Again** (same settings and heroes; Random re-rolls the season and Brawl rolls a fresh arena, Gold Mountain/Mushroom Hunt start a fresh match) or **Change Settings** (back to the lobby). In Block Bros. Brawl, Little Houses and Mushroom Hunt the higher score wins and equal scores are a draw — only the two active heroes can win. Gold Mountain is decided by best-of-three round wins (then total shiitake points); its winner can therefore have fewer total points (see below). Results kickers show only the settings each game uses (e.g. Mushroom Hunt shows `ROUND COMPLETE · SPRING`; Gold Mountain `ROUND COMPLETE · NORMAL`).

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
| Bowser | Fire Flower | Ranged | 650 ms | 2 | Heavy fireball at 520 px/s for ~338 px (32×28 hitbox), knockback 380; slower and shorter than Peach's heart but hits hard |
| Waluigi | Racket | Fast melee | 340 ms | 1 | 122 px reach — the longest melee poke — light knockback |

- Attacks hit only enemies in front of the hero (Peach's heart and Bowser's fireball fly straight ahead, hit the first enemy they touch and disappear; no friendly fire). Hold attack to repeat on cooldown. Knockback pushes enemies away, so walk forward while swinging — or hang back as Peach or Bowser.
- Every living hero always visibly holds their weapon (idle, walking, jumping, sleepy or attacking) and a hero-coloured ground chevron near their feet shows facing. Attacks animate the held weapon itself; arcs, shockwaves, fireballs and Peach's flying heart are extra effects. A sleepy hero's swings and projectiles fizzle.
- Mario and Luigi are photo-cutout sprites (Mario's cutout is mirrored to face right; Luigi's photographed glove is removed and his blue power glove is drawn in-game). Peach, Daisy, Bowser and Waluigi are procedural Minecraft-style voxel sprites (Bowser's fire-spitting Fire Flower and Waluigi's purple/yellow racket are procedural too). All six face right canonically and flip when moving left.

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
| Bowser | Fire Burst | 2 | 680 ms | 86 px |
| Waluigi | Racket Whirl | 1 | 340 ms | 96 px |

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

A side-view cross-section of a mountain: sky and summit road at the top, an **8×6 grid of mine tunnels** (48 cells) below. Two heroes drive **toy cars** in four directions while three **evil turtle karts** chase them. It is a **best-of-three**: first to win 2 rounds takes the match.

### How to play

- **Goal:** drive through the lane grid to touch one of the **3 classic green warp-pipe exits** — all on the top underground row (left, middle and right, each at a dead end). Touching a pipe instantly wins that round and pops your car out onto the summit. There is no jumping and no attack: just driving, collecting and dodging. P1 starts bottom-centre facing right, P2 beside them facing left.
- **Pickups:** **22 stationary shiitake** are scattered through the tunnels. Each is **+10 points** to the collector and resets every round. Escaping scores no extra points; points are the tiebreaker, not the main win condition.
- **Driving:** cars stay in the tunnels and drive centre-to-centre through the maze. At an open junction press a new direction to turn: a fresh tap is buffered (even if you let go of it while still holding forward) and takes priority over held keys until it turns or expires; once the turn executes, held keys steer again. Press the opposite direction mid-lane to reverse; letting go of the keys lets the car roll straight to the next wall. Pausing, losing window focus and round resets clear any pending tap. Cars move at 190 px/s, turtles at 156 px/s.
- **Turtles:** three turtle karts chase the nearest car through the maze passages. If a turtle stays right on your car for **1.2 seconds** continuously (a `!` bubble and red bar fill as a warning), you lose **1 heart**, recoil visually and get 0.9 s of blinking invulnerability. Drive away before the bar fills to reset it. After landing a hit, that turtle **WAITs for 3 seconds** (dizzy stars) and cannot chase or hurt anyone, then resumes its hunt; each turtle has its own timer.
- **Hearts:** each hero has **5 hearts per round**. At 0 you are **OUT OF THE RACE** for that round (wrecked car with smoke and flames, cannot move, collect or exit) until the next round resets hearts to 5. A round does not end just because one car is out.
- **Best of three:** each round ends the moment someone escapes. If the round timer reaches 0 with no escape (or both cars are wrecked), the hero with more shiitake points **that round** wins the round; a points tie is a drawn round (it still banks the points). Round wins are shown on an overlay after each round, then cars, hearts, all 22 pickups and turtles reset. The match ends at 2 round wins (so it can finish 2–0 after two rounds) or after round 3.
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
| Left side (P1) | `W` `A` `S` `D` | Drive (up / left / down / right) |
| Right side (P2) | `←` `↑` `↓` `→` | Drive (left / up / down / right) |

There is no jump or attack key, so no numpad is needed for Gold Mountain. The intro banner reminds players: `P1 W A S D DRIVE` / `P2 ARROW KEYS DRIVE`.

All six heroes have their own three-view car, including Bowser's green spiked-shell **Shell Crusher** and Waluigi's long purple-and-gold **Purple Racket** roadster; drivers are baked into every view.

## Mushroom Hunt

A cozy blocky neighbourhood of **8 numbered houses** in a 4×2 grid around a central boulevard and plaza, shown from a near-top-down 3/4 view on one screen. **There is no combat** — knock on doors, collect mushrooms, and don't swing at the mushrooms!

### How to play

- **Rounds:** a match is **4 rounds**. Each round has a **10-second knock phase** followed by a **20-second collect phase**. Every round all 8 houses close and are restocked fresh: each opened house spills out **2–3 mushrooms** into its front garden, and every round is guaranteed at least one green and one red (about 60% green / 40% red).
- **Knock (only once per hero per round):** during the knock phase, stand at a closed house's door (a prompt appears) and press your action key. Your hero knocks, the house opens immediately and its mushrooms pop out. Each hero may safely knock **once** per round; if both heroes knock, the knock phase ends early and the collect phase begins. If nobody knocks before the timer ends, a `NO KNOCKS!` beat plays, no house opens, no mushrooms spawn and the round is used up.
- **Collect:** during the collect phase, stand next to a mushroom and **wait 1 second** (a ring and countdown appear) to collect it: **green = +10 points**, **red = +20 points**. Step away too early and that mushroom resets. A hero collects one mushroom at a time — the nearest free hero is matched first, ties go to P1, and a hero already collecting keeps that mushroom while they stay in range. The collect phase ends when everything is collected or when its 20-second timer runs out (remaining mushrooms vanish for 0 points).
- **Don't swing at mushrooms!** Your action key is a safe **knock** only when pressed during the knock phase, at a closed house's door, by a hero who has not knocked yet that round (a valid knock always wins even if a mushroom is nearby). Any other press is a **swing**: if it hits at least one active mushroom (spawning, ready or collecting) within **60 px** of your hero, it is an **ATTACK** — a `NO ATTACKING!` flash plays, the hit mushroom's wait resets to 0, and the attacker's **entire cumulative score drops to 0** immediately (the other hero's score is untouched, and you can keep collecting afterwards). Hitting several mushrooms in one swing is still one penalty. **Swinging at empty air is a harmless `WHIFF!`** — no penalty, no score change, no banner — and swings never collect mushrooms or earn points. The action key is edge-triggered, so holding it cannot repeat-fire.
- **Hearts:** every hero always shows 5/5 hearts — there is no damage in this game, only the mushroom-hit attack penalty. Both heroes reset to the plaza in the middle each round; scores carry over. After round 4 the higher total score wins, equal is a draw, with the finish reason "4 rounds complete".
- **Seasons:** every match plays in Spring, Summer, Autumn or Winter (Random re-rolls each Play Again); palettes, house dressing and weather particles change, never the rules.
- **Bottom-row houses (5–8)** face south, so their doors are reached by walking around the house along the side strips.

### Controls (Mushroom Hunt)

| Side | Keys | Action |
| --- | --- | --- |
| Left side (P1) | `W` `A` `S` `D` | Move |
| Left side (P1) | `F` | Knock / Attack |
| Right side (P2) | `←` `↑` `↓` `→` | Move |
| Right side (P2) | `Num 0` (numpad `0`) | Knock / Attack |

Movement is 4-directional; there is no jump. A full-size keyboard with a numpad is needed for P2.

## Art and audio

- Mario and Luigi sprites are cut from photographs of real LEGO-style figures: cyan Mario with an **M** (mirrored to face right) and orange Luigi with an **L** (the photographed blue power glove is removed from the sprite; the game draws his blue power glove as his always-held weapon). Peach, Daisy, Bowser and Waluigi are drawn procedurally in a blocky Minecraft-style 3D-voxel look in Brawl and Little Houses (Bowser's Fire Flower/Fire Burst and Waluigi's racket are procedural held weapons); all six hold their weapons/rackets at all times with a hero-coloured facing chevron near their feet. Mushroom Hunt reuses the same Brawl hero art — the photo sprites `/sprites/mario.png` and `/sprites/luigi.png` plus the shared `drawHeroArt` voxel module for Peach, Daisy, Bowser and Waluigi — shown 92 px tall (Brawl shows 124 px).
- Gold Mountain cars are procedural blocky pixel-art sprites with **three views each** — side (80×38, flipped for left), rear (48×46, driving up) and front (48×46, driving down) — with each hero's driver built into every view. All six heroes have cars: Mario blue/red racer, Luigi black wing car, Peach blue Beetle, Daisy grey checker racer, Bowser's green spiked-shell **Shell Crusher** (horns, flame accents) and Waluigi's long purple/gold **Purple Racket** roadster. They are inspired by the toy-car photos in `assets/cars/`; the photo cutouts in `public/sprites/cars/` are kept as reference only and are not loaded during gameplay. Turtle karts also have three views with their drivers.
- Enemies (including Boo, the Bob-omb, shiitake, the red mushroom and turtle karts), the Little Houses and Mushroom Hunt towns, Gold Mountain's mountain/tunnel cross-section, Brawl arenas, seasonal backdrops, weather, weapons and effects are drawn procedurally in a blocky Minecraft/LEGO style; the lobby and HUD share that look.
- Sound effects are synthesized in the browser (Web Audio) for all four games — including wand twinkle, hammer thud, racket swats, sleepy fizzle, Bob-omb fuse beeps/explosion, Little Houses knocks/doors/fanfares/wipes, Gold Mountain engines/turn blips/alarms/warps, Mushroom Hunt knocks/door opens/collect dings/penalty buzzers; there are no audio files. If audio is unavailable, the games still run silently.

## What is in the repo

The engine shell owns the lobby, match settings, HUD, pause handling and results screen. Each minigame plugs into the registry and only draws and runs what happens inside its 16:9 stage.

| Path | What it is |
| --- | --- |
| `index.html`, `src/main.ts` | Page entry point; boots the engine |
| `src/engine/` | Shell, shared types, 6-hero roster/side helpers, per-game controls/kicker/difficulty helpers, result/winner rules, registry (4 games), pure tests |
| `src/ui/style.css` | Blocky lobby, HUD, pause and results styling |
| `src/games/platformer/` | Block Bros. Brawl: rules (incl. 6-hero weapons, `HELD_WEAPONS`/`heldWeaponPose`/`FACING_CUE`), Phaser scene, art (`art.ts`, `hero-art.ts`), SFX, unit tests |
| `src/games/little-houses/` | Little Houses: town/swat/round rules (6 heroes), Phaser scene, procedural art, SFX, unit tests |
| `src/games/gold-mountain/` | Gold Mountain: 8×6 maze/lane-driving/turtle/best-of-three rules, Phaser scene, procedural 6-hero × 3-view car & mountain art, SFX, unit tests |
| `src/games/mushroom-hunt/` | Mushroom Hunt: 4×2 house grid, stashes, collect-wait/hit-penalty/whiff rules, Phaser scene, seasonal procedural town art, shared Brawl hero art, SFX, unit tests |
| `public/sprites/` | Player sprites (`mario.png`, `luigi.png`) + `cars/` (Gold Mountain reference cutouts, not loaded in gameplay) and their READMEs |
| `assets/` | Source photos (`mario.jpg`, `luigi.jpg`, `cars/*.jpg`) and sprite-processing scripts (`processed/`, `cars/processed/`) |
| `docs/ENGINE_CONTRACT.md` | Contract between engine shell and minigames |
| `docs/PLATFORMER.md` | Gameplay internals for Block Bros. Brawl |
| `docs/LITTLE_HOUSES.md` | Spec and implementation notes for Little Houses |
| `docs/GOLD_MOUNTAIN.md` | Spec and implementation notes for Gold Mountain |
| `docs/MUSHROOM_HUNT.md` | Spec and implementation notes for Mushroom Hunt |
| `AGENTS.md` | Operating guide for coding agents |

Tests live next to the code as `*.test.ts` and run in Node with Vitest (no DOM or browser needed): 355 tests (40 config + 19 registry + 98 Brawl rules + 50 Little Houses rules + 91 Gold Mountain rules + 57 Mushroom Hunt rules).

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

1. Create `src/games/<new-id>/index.ts` exporting a `MinigameDefinition` (`id`, `title`, `tagline`, `description`, `controls`, optional `usesRoundLength`/`usesSeason`/`usesDifficulty`/`trustWinner`/`difficultyHints`/`sideKeys`, `create`).
2. Import it in `src/engine/registry.ts` and call `registry.register(yourGame)` once; ids must be unique and registration order is lobby order and the default game (currently `platformer`, `little-houses`, `gold-mountain`, `mushroom-hunt`).
3. Fill in `controls` as action labels for all six heroes (`{ mario: { move, jump, attack }, luigi: {...}, peach: {...}, daisy: {...}, bowser: {...}, waluigi: {...} }`); set a label to `''` to hide that row (e.g. no jump or no attack). Optional `sideKeys` overrides the lobby key labels per side; `usesRoundLength: false` hides ROUND LENGTH and omits the duration from results; `usesSeason: false` hides SEASON and omits the season from the kicker; `usesDifficulty: false` hides DIFFICULTY and omits it from the kicker; `difficultyHints` replaces the short hint under each difficulty for this game; `trustWinner: true` lets `ctx.finish` pass its own active-hero or `'draw'` winner (e.g. best-of-three round wins) instead of the engine deriving it from points. The game itself still owns its keyboard handling. No engine changes needed.
4. In `create(ctx)`, build only inside `ctx.mount`, return idempotent `pause()`, `resume()` and `destroy()`, push state with `ctx.updateHud(...)`, and end the match with `ctx.finish(...)`. The shell handles the results screen, Play Again and teardown. Keep `index.ts` importable in Node (load Phaser inside `create()`).

## Sprites (optional)

Only Mario and Luigi use photo sprites (Peach, Daisy, Bowser and Waluigi are procedural voxel art in every game; Brawl, Little Houses and Mushroom Hunt share the same Mario/Luigi photo sprites and the shared voxel hero-art module); both photos face right and filenames match character identity:

- `assets/mario.jpg`: cyan figure, letter **M** -> `public/sprites/mario.png` (460×768, cutout mirrored horizontally so it faces right; the M is drawn unmirrored)
- `assets/luigi.jpg`: orange figure, letter **L** -> `public/sprites/luigi.png` (416×768; the photographed blue power glove is removed from the sprite — the source photo still contains it — and the game draws Luigi's glove)

Gold Mountain car sprites in `public/sprites/cars/{mario,luigi,peach,daisy}.png` are photo cutouts from `assets/cars/` (`mario.jpg`, `luigi.jpg`, `peach.jpg`, `daisy.jpg`), mirrored to face right with no drivers baked in. Since the v2 redesign they are **reference/inspiration only** — gameplay uses procedural side/rear/front car sprites — but the assets and their pipeline are kept for reference. `public/sprites/README.md` and `public/sprites/cars/README.md` document sizes, cutout steps, orientation checks and known minor imperfections. To regenerate and verify the sprites (Python 3 with Pillow and numpy):

```sh
python3 assets/processed/prepare_sprites.py
python3 assets/processed/verify_sprites.py
python3 assets/cars/processed/prepare_cars.py
python3 assets/cars/processed/verify_cars.py
```

## Known limitations

- Local pass-and-play on one keyboard only; there is no online play, accounts, saved scores or gamepad support.
- A full-size desktop keyboard with a numeric keypad is required for P2's action key in Block Bros. Brawl, Little Houses and Mushroom Hunt (`Num 0` / `Numpad0`); Gold Mountain needs only the arrow keys and `↑`. Mobile touchscreens are not playable.
- Block Bros. Brawl: Peach's Heart Wand deliberately deals less sustained damage than melee (range is her advantage, and a sleepy Peach stops firing); Bowser's Fire Flower is a shorter-range double-damage fireball and Waluigi's Racket is the longest but lightest melee poke; the Sleepy rule is deliberate; the Bob-omb is rare (it only rolls when a free spawn slot exists, so a full arena can go a long time without one) and its explosion never awards points.
- Little Houses: there is no auto-knock — doors only open for houses a player actually knocked, so a zero-knock round uses up the round with no house cleared and no score change. Shiitake AI is direct chase plus a wall-detour sidestep, not full pathfinding (a hero in a spot reachable only by a long maze-like detour may make a shiitake pause before it turns); Peach's swat is a radial pulse, not a projectile; Bowser's Fire Burst is a slow heavy 2-damage pulse and Waluigi's Racket Whirl is a fast 1-damage long-reach swat; the red house is rolled once per match (Play Again rolls a fresh one).
- Gold Mountain: driving is strictly lane-grid (centre-to-centre), with no jump, gravity or free movement — turns use a short fresh-press turn buffer (160 ms) / corner-snap window: a tapped direction takes priority over still-held keys until it executes or expires (even if released while forward is held), then held keys steer toward the next junction; pause, blur and round resets clear pending taps. The opposite direction reverses mid-lane, and releasing the keys lets the car roll straight to the next wall. All 3 exits are on the top underground row (no exit near a start). Three turtle karts are always active and chase cell-by-cell along the maze graph (they cannot be harmed and there is no attack key); a landed hit triggers a 3 s WAIT. Cars are small procedural 3-view sprites (side 80×38, rear/front 48×46) with drivers baked in — the `public/sprites/cars/` photo cutouts are not loaded in gameplay. The side view mirrors when driving left (so Daisy's `106` plate mirrors too). The last round adds ~3.2 s of round-over/match-over banners before results. The boot-failure card shares the other games' untested-in-browser pattern; SFX were not audibly checked in headless QA.
- Mushroom Hunt: bottom-row houses (5–8) have south-facing doors, so reaching them means walking around the house through its side strips (decorative fences/hedges/planters have no collision). Houses close and restock every round; each hero can safely knock only once per round, and a second press or an open house is a swing — harmless whiff unless an active mushroom is within 60 px (collect range is 40 px), in which case it wipes the swinger's whole cumulative score to 0 and resets the hit mushroom's wait. Collection is sticky (the hero who started keeps it while in range; stepping out resets progress to 0). The debug `attack(hero)` helper runs the real swing path (knock / penalty / whiff), not a forced penalty. The action key is edge-triggered so holding it cannot repeat-fire.
- Boo Phantoms deliberately fly through platforms. Ground enemies can occasionally hop in place under some platforms (accepted AI edge case); Bob-ombs never hop.
- The page prompts before leaving mid-round, but browser-reserved shortcuts cannot be blocked outright.
- Dev-only debug hooks (`window.__minigameDebug`, `window.__platformerDebug`, `window.__littleHousesDebug`, `window.__goldMountainDebug`, `window.__mushroomHuntDebug`) exist only under `npm run dev`; they are not installed in production builds.
- If the Phaser vendor chunk itself fails to load once, a page reload may be needed before starting again; a failed game chunk is retried automatically.
- Sprite edges are slightly soft at 1:1 because they come from phone photos; invisible at in-game size. Luigi's arm ends at a clean sleeve cut where the photographed glove was removed (the drawn weapon covers that side at rest). The reference car cutouts have mirror-imaged decals (e.g. "HOT", "106"); Gold Mountain's side-view cars flip horizontally when driving left, mirroring Daisy's `106` plate.
