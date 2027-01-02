# Block Bros. Minigames

A local two-player browser minigame collection for playing together on one keyboard. Pick any two of six heroes — Mario, Luigi, Peach, Daisy, Bowser and Waluigi — and choose one of six games in the lobby:

- **Block Bros. Brawl** (default): a side-view arena brawler vs turtles, shiitake mushrooms, flying **Boo Phantoms** and the rare **Bob-omb**, across four seasons and five random arenas. Don't stand still too long or you'll get **sleepy**!
- **Little Houses**: a near-top-down blocky town of 19 numbered houses. Knock on doors, swat shiitake, and find the hidden red mushroom — keep it safe for a huge bonus, but never squish it!
- **Gold Mountain**: a side-view car race out of a mine-tunnel maze under a mountain. Everyone has a car — even the chasing turtles! Escape through a warp pipe, grab shiitake, and win the best-of-three match.
- **Mushroom Hunt**: a cozy blocky neighbourhood of 8 numbered houses. Knock on a door, wait a second beside each mushroom to collect it (green +10, red +20) — swinging at empty air is a harmless whiff, but hitting a mushroom with your action key drops your whole score to 0!
- **Ghost Hunt**: a dark blocky graveyard at night. Shine your flashlight to reveal hidden ghosts (they zoom away when lit!), get close to spot ghosts outside the beam, and hold them in your fish net for about 0.6 seconds to catch them for 10 points each — netting works even in the dark, and a ghost in your net stays visible and slowed while snared! No fighting, no attacks!
- **Fishing Rods**: a sunny blocky pier over a lake. Both anglers pick from 8 numbered rods within 15 seconds, then cast for good fish (+1 point) — but 2 rods hide an evil spiky fish that leaps out and hurls the unlucky angler across the pier into the lake! Stay dry to win; no fighting, no attacks!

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

1. Pick a game, a difficulty and a season (**RANDOM**, Spring, Summer, Autumn or Winter). Round lengths depend on the game: **Block Bros. Brawl** offers 1, 2 or 5 minutes; **Ghost Hunt** offers 1, 2 or 4 minutes; **Little Houses**, **Mushroom Hunt** and **Fishing Rods** have their own fixed round structures (ROUND LENGTH hidden); **Gold Mountain** has best-of-three rounds with a difficulty-based escape time (ROUND LENGTH and SEASON both hidden; difficulty hints show `100s to escape` / `80s to escape` / `60s to escape`). Ghost Hunt hides SEASON only (its difficulty hints are `Wide beam · slow ghosts` / `Medium beam · quick ghosts` / `Narrow beam · fastest ghosts`); Mushroom Hunt hides DIFFICULTY (SEASON stays visible); **Fishing Rods hides ROUND LENGTH, DIFFICULTY and SEASON and has no HUD timer** (the HUD clock is hidden and Pause/Quit stay centered). The lobby remembers each game's chosen round length for the current page session (it survives Play Again, Quit and Change Settings, and resets on a page reload). If the new game does not accept the current length (e.g. 5 MIN for Ghost Hunt, or 4 MIN for Brawl), it falls back to 2 MIN **without overwriting that game's remembered choice** — Brawl 5 MIN → Ghost Hunt shows 2 MIN, and going back to Brawl restores 5 MIN; Ghost Hunt 4 MIN and Brawl keep their own choices when you switch back and forth. Games with ROUND LENGTH hidden do not disturb these saved choices.
2. Pick a hero for **P1 · LEFT KEYS** and a hero for **P2 · RIGHT KEYS** from all six heroes (Mario, Luigi, Peach, Daisy, Bowser, Waluigi). Any two different heroes work; picking one already used by the other side auto-swaps that side to your previous hero. Defaults: Mario left, Luigi right.
3. Hit **Start Game**. Defaults are Normal difficulty, Random season, 2 minutes.
4. From the results screen, choose **Play Again** (same settings and heroes; Random re-rolls the season and Brawl rolls a fresh arena, Gold Mountain/Mushroom Hunt/Ghost Hunt/Fishing Rods start fresh) or **Change Settings** (back to the lobby). In Block Bros. Brawl, Little Houses, Mushroom Hunt and Ghost Hunt the higher score wins and equal scores are a draw — only the two active heroes can win. Gold Mountain is decided by best-of-three round wins (then total shiitake points), and Fishing Rods ends when an angler hooks an evil fish (the other angler wins even with fewer points, both evil is a draw, all-good exhaustion uses points) — both can therefore have a winner with fewer total points (see below). Results kickers show only the settings each game uses (e.g. Mushroom Hunt shows `ROUND COMPLETE · SPRING`; Gold Mountain `ROUND COMPLETE · NORMAL`; Ghost Hunt `ROUND COMPLETE · 4 MIN · HARD`; Fishing Rods shows bare `ROUND COMPLETE`).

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

## Ghost Hunt

A dark blocky graveyard at night, shown from a near-top-down 3/4 view on one screen: a haunted house, moon, RIP tombstones, dead trees, glowing pumpkins and cobble paths. Two heroes search for **hidden ghosts with flashlights** and catch them with **fish nets**. There is **no combat and no action key** — F and Num 0 do nothing.

### How to play

- **Single round:** the lobby round length is **1, 2 or 4 minutes** (shown as 01:00 / 02:00 / 04:00 on the HUD). When the clock reaches 0, any in-progress net holds are cleared (no late catch), a short 0.8-second "Time's up!" beat plays and results show; the hero with more catch points wins, equal is a draw.
- **Movement and aiming:** the same direction keys move your hero (4-directional) and aim your flashlight beam and fish net (8 directions — hold a diagonal to aim diagonally). Releasing the keys keeps your last aim.
- **Searching in the dark:** the graveyard is mostly dark. **5 ghosts** hide in it, drifting slowly at 40 px/s and only faintly visible (alpha 0.12 plus glints) when far from everything. **Get close within 80 px** and a ghost becomes clearly visible without fleeing — but close proximity is **not** light, so it keeps its normal look and slow 40 px/s drift. Shine your flashlight on a ghost (360 px reach) to **beam-light** it: it gets scared and **speeds up and flees**! A beam-lit ghost that is tied to your net is **snared** and flees at only 60% speed (see the speed table below). Once the beam leaves and it is neither close to a hero nor netted, it slows down and fades back into hiding. Caught ghosts reappear in a new hiding spot after about 1.4 seconds.
- **Catching with the fish net:** your hero always holds a fish net aimed the way you are aiming. To catch a ghost, keep it inside your **net contact range (46 px)** continuously for **594 ms (about 0.6 seconds)** — a ring fills around the ghost and a `NETTING` cue counts down in 0.1 s steps. Leaving the range resets that hero's progress to 0. **Netting never requires light:** hidden, close-revealed or beam-lit ghosts are all catchable the same way. While a ghost is tied to a net (in contact or with hold progress above 0) it stays clearly visible even outside the beam and close radius, and it is **snared**: a beam-lit snared ghost flees at 60% of its normal speed (63 / 78 / 96 px/s on Easy / Normal / Hard) instead of 105 / 130 / 160. Breaking net contact resets the hold to 0 and un-snares the ghost, so its normal speed resumes (and if it is unlit and outside 80 px it fades back to hidden). Both heroes can net the same ghost at once; the first to finish wins it (same-frame ties go to the closer hero, then P1). The lobby description and intro banner remind players: "Ghost outside the light? get close and net it anyway!" Each catch is **+10 points**; there is no HP loss (everyone always shows 5/5 hearts), no penalty for pressing F or Num 0, and no friendly fire.

### Difficulty (Ghost Hunt)

Difficulty changes **only** your flashlight beam width and the ghost's maximum speed (`GHOST_MAX_SPEED`); points, net radius/hold, range and close-reveal radius stay the same. A beam-lit snared ghost flees at 60% of that maximum (`NETTED_SPEED_FACTOR = 0.6`, `GHOST_NETTED_SPEED`):

| Difficulty | Flashlight beam | Lit ghost speed | Lit + netted (snared) speed | Lobby hint |
| --- | --- | --- | --- | --- |
| Easy | 90° wide | 105 px/s | 63 px/s | `Wide beam · slow ghosts` |
| Normal | 66° | 130 px/s | 78 px/s | `Medium beam · quick ghosts` |
| Hard | 44° narrow | 160 px/s | 96 px/s | `Narrow beam · fastest ghosts` |

**Ghost speed summary:** hidden, close-revealed, or netted-in-the-dark ghosts all drift at 40 px/s (close proximity is not light); beam-lit un-netted ghosts flee at 105 / 130 / 160 px/s; beam-lit + netted ghosts flee at 63 / 78 / 96 px/s. Heroes move at 220 px/s and beam range is 360 px on every difficulty. Ghosts pass straight through tombstones and trees (heroes are blocked by them), and ghosts still use the whole graveyard up to its top edge. Heroes stay below the top HUD band (feet stop at y = 188) so their sprite, nameplate and raised net stay readable below the chips; the two upper-side tombstones sit lower for the same reason. No seasons — the graveyard always has a spooky night look.

### Controls (Ghost Hunt)

| Side | Keys | Action |
| --- | --- | --- |
| Left side (P1) | `W` `A` `S` `D` | Move + aim flashlight and net |
| Right side (P2) | `←` `↑` `↓` `→` | Move + aim flashlight and net |

There is no jump or attack key (F and Num 0 are unused), so no numpad is needed for Ghost Hunt.

## Fishing Rods

A sunny blocky **pier over a lake**, viewed from about 45° down: a wooden trapezoid deck over blue water with a rowboat, lily pads, reeds, rocks, sun glints and drifting fish shadows. **8 numbered coloured rods** stand along the rails — **1–4 on the left rail, 5–8 on the right rail** (red, orange, yellow, green, aqua, blue, purple, pink). All six heroes appear at 90 px tall using the shared Brawl hero art (photo Mario/Luigi + voxel Peach/Daisy/Bowser/Waluigi, with P1/P2 tags). There is **no combat and nobody takes damage** — every hero always shows 5/5 hearts.

### How to play

- **Setup:** the lobby hides ROUND LENGTH, DIFFICULTY and SEASON, and there is **no HUD timer** (the clock is a 15-second selection timer drawn inside the game). Results kickers are the bare `ROUND COMPLETE`.
- **Rods and hidden fish:** each match has exactly **2 evil fish and 6 good fish** hidden behind the 8 rods, freshly shuffled with Fisher-Yates on every new game / Play Again (nobody knows which is which until a bite). Each rod can be claimed once, and each hero holds at most one rod. Stand near an available rod (within 56 px) to see a prompt; the nearest stand wins.
- **Shared 15-second pick window:** every selection round gives **both** anglers the same 15-second clock to pick a rod. The first angler to pick casts their line and **waits** (`WAITING FOR P2…` / `WAITING FOR P1…`) — no bite or outcome starts until **both** hold rods. The clock never resets or pauses when the first angler picks. If both reach the same stand at once, the first claim wins and the other angler stays free to pick another rod. At 0 seconds, every still-unpicked angler automatically grabs a random distinct remaining rod (`AUTO PICK!`).
- **Fishing:** once both hold rods, each bite is rolled independently between **900 and 1800 ms** (inclusive). A **good fish** gives **+1 point**, consumes that rod, and that angler waits (`NICE CATCH! WAITING…`) while the other bite finishes. An **evil spiky fish** starts the ending immediately: the other angler wins even if they have fewer points, and any still-pending rod is retired. If a good and an evil fish resolve in the same batch, the good catch's +1 is applied first and then the ending starts; if both anglers hook evil fish together, both are thrown and it is a **draw**. If both catch good fish, the next selection round begins with a fresh 15-second window (rods remaining 8 → 6 → 4 → 2 → 0). If every rod is somehow used with only good fish (debug/all-good exhaustion), higher points wins and equal points is a draw — a real 2-evil/6-good all-good run ends 4–4.
- **Evil fish ending (~2.2 s):** the spiky fish leaps out of the water at that rod, latches onto the angler, and **hurls the hero and their rod in a long tumbling arc across the pier deck into the water on the opposite side** (left-rail angler → right lake, right-rail angler → left lake, 92 px past the far rail, kept in frame). The thrown angler hits the water in a crown splash with ripples and droplets; the banner pops at the splash (~1.34 s) — e.g. `SPLASH! EVIL FISH! MARIO IS ALL WET — LUIGI WINS!` or, if both hooked evil fish, `BOTH ANGLERS ARE ALL WET — DRAW!` — then the fish gloats and sinks. Pausing freezes the flight mid-air. Result reasons look like `Mario hooked an evil spiky fish — Luigi wins!`, `Both anglers hooked evil fish — draw!`, or `All rods used — Mario wins on points 4–3!`; the declared winner is preserved by `trustWinner` even with fewer points.
- **Exhaustion ending:** when all rods are gone with no evil fish, `ALL RODS USED!` appears immediately for the full 2.2 s beat (no throw), then results show points.

### Controls (Fishing Rods)

| Side | Keys | Action |
| --- | --- | --- |
| Left side (P1) | `W` `A` `S` `D` | Move |
| Left side (P1) | `F` | Pick Rod |
| Right side (P2) | `←` `↑` `↓` `→` | Move |
| Right side (P2) | `Num 0` (numpad `0`) | Pick Rod |

Movement is 4-directional on the pier; there is no jump or attack key. Picking is edge-triggered on a fresh keypress at a stand — pressing the key away from a stand, while already holding a rod, or during fishing/ending does nothing. A full-size keyboard with a numpad is needed for P2. The hero holds the chosen rod with a taut line and bobbing bobber while fishing.

## Art and audio

- Mario and Luigi sprites are cut from photographs of real LEGO-style figures: cyan Mario with an **M** (mirrored to face right) and orange Luigi with an **L** (the photographed blue power glove is removed from the sprite; the game draws his blue power glove as his always-held weapon). Peach, Daisy, Bowser and Waluigi are drawn procedurally in a blocky Minecraft-style 3D-voxel look in Brawl and Little Houses (Bowser's Fire Flower/Fire Burst and Waluigi's racket are procedural held weapons); all six hold their weapons/rackets at all times with a hero-coloured facing chevron near their feet. Mushroom Hunt, Ghost Hunt and Fishing Rods reuse the same Brawl hero art — the photo sprites `/sprites/mario.png` and `/sprites/luigi.png` plus the shared `drawHeroArt` voxel module for Peach, Daisy, Bowser and Waluigi — shown 92 px tall in Mushroom Hunt and 90 px tall in Ghost Hunt and Fishing Rods (Brawl shows 124 px).
- Gold Mountain cars are procedural blocky pixel-art sprites with **three views each** — side (80×38, flipped for left), rear (48×46, driving up) and front (48×46, driving down) — with each hero's driver built into every view. All six heroes have cars: Mario blue/red racer, Luigi black wing car, Peach blue Beetle, Daisy grey checker racer, Bowser's green spiked-shell **Shell Crusher** (horns, flame accents) and Waluigi's long purple/gold **Purple Racket** roadster. They are inspired by the toy-car photos in `assets/cars/`; the photo cutouts in `public/sprites/cars/` are kept as reference only and are not loaded during gameplay. Turtle karts also have three views with their drivers.
- Enemies (including Boo, the Bob-omb, shiitake, the red mushroom and turtle karts), the Little Houses, Mushroom Hunt and Ghost Hunt towns/graveyard, Gold Mountain's mountain/tunnel cross-section, Brawl arenas, seasonal backdrops, weather, weapons, flashlights and fish nets, and effects are drawn procedurally in a blocky Minecraft/LEGO style; the lobby and HUD share that look. Ghost Hunt draws a darkness layer with per-hero flashlight cones and auras, 5 ghost slots (three colours, normal and scared faces), three RIP tombstones, dead trees, pumpkins, fog and fireflies; its heroes show shared Brawl hero art plus procedural fish-net and flashlight overlays. Fishing Rods draws a 45°-down pier/lake scene (water shimmer, sparkles, waves, fish shadows, boat, lily pads, trapezoid pier planks, sagging ropes), 8 numbered rod stands with coloured rods, held rods + lines + bobbers, the evil spiky fish, its leap/latch/throw arc effects and the opposite-side splash ripples/droplets, with shared Brawl hero art plus held-rod overlays.
- Sound effects are synthesized in the browser (Web Audio) for all six games — including wand twinkle, hammer thud, racket swats, sleepy fizzle, Bob-omb fuse beeps/explosion, Little Houses knocks/doors/fanfares/wipes, Gold Mountain engines/turn blips/alarms/warps, Mushroom Hunt knocks/door opens/collect dings/penalty buzzers, Ghost Hunt start bell/reveal/net swoosh/catch/poof/ticks, Fishing Rods intro/plop/bite ding/good fanfare/evil sting/leap whoosh/chomp/splash/auto-pick ticks/ending cadence; there are no audio files. If audio is unavailable, the games still run silently.

## What is in the repo

The engine shell owns the lobby, match settings, HUD, pause handling and results screen. Each minigame plugs into the registry and only draws and runs what happens inside its 16:9 stage.

| Path | What it is |
| --- | --- |
| `index.html`, `src/main.ts` | Page entry point; boots the engine |
| `src/engine/` | Shell, shared types, 6-hero roster/side helpers, per-game controls/kicker/difficulty/round-length/timer helpers, result/winner rules, registry (6 games), pure tests |
| `src/ui/style.css` | Blocky lobby, HUD, pause and results styling |
| `src/games/platformer/` | Block Bros. Brawl: rules (incl. 6-hero weapons, `HELD_WEAPONS`/`heldWeaponPose`/`FACING_CUE`), Phaser scene, art (`art.ts`, `hero-art.ts`), SFX, unit tests |
| `src/games/little-houses/` | Little Houses: town/swat/round rules (6 heroes), Phaser scene, procedural art, SFX, unit tests |
| `src/games/gold-mountain/` | Gold Mountain: 8×6 maze/lane-driving/turtle/best-of-three rules, Phaser scene, procedural 6-hero × 3-view car & mountain art, SFX, unit tests |
| `src/games/mushroom-hunt/` | Mushroom Hunt: 4×2 house grid, stashes, collect-wait/hit-penalty/whiff rules, Phaser scene, seasonal procedural town art, shared Brawl hero art, SFX, unit tests |
| `src/games/ghost-hunt/` | Ghost Hunt: graveyard arena, flashlight beam/ghost AI, fish-net hold catching, single-round rules, Phaser scene, procedural night art + shared Brawl hero art, SFX, unit tests |
| `src/games/fishing-rods/` | Fishing Rods: 45° pier/lake arena, 8 rods (2 evil/6 good shuffle), shared 15 s pick window, concurrent bites, evil-fish throw ending, pure rules, Phaser scene, procedural pier/water/rod/evil-fish art + shared Brawl hero art, SFX, unit tests |
| `public/sprites/` | Player sprites (`mario.png`, `luigi.png`) + `cars/` (Gold Mountain reference cutouts, not loaded in gameplay) and their READMEs |
| `assets/` | Source photos (`mario.jpg`, `luigi.jpg`, `cars/*.jpg`) and sprite-processing scripts (`processed/`, `cars/processed/`) |
| `docs/ENGINE_CONTRACT.md` | Contract between engine shell and minigames |
| `docs/PLATFORMER.md` | Gameplay internals for Block Bros. Brawl |
| `docs/LITTLE_HOUSES.md` | Spec and implementation notes for Little Houses |
| `docs/GOLD_MOUNTAIN.md` | Spec and implementation notes for Gold Mountain |
| `docs/MUSHROOM_HUNT.md` | Spec and implementation notes for Mushroom Hunt |
| `docs/GHOST_HUNT.md` | Spec and implementation notes for Ghost Hunt |
| `docs/FISHING_RODS.md` | Spec and implementation notes for Fishing Rods |
| `AGENTS.md` | Operating guide for coding agents |

Tests live next to the code as `*.test.ts` and run in Node with Vitest (no DOM or browser needed): 471 tests (44 config + 28 registry + 98 Brawl rules + 50 Little Houses rules + 91 Gold Mountain rules + 57 Mushroom Hunt rules + 58 Ghost Hunt rules + 45 Fishing Rods rules).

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

1. Create `src/games/<new-id>/index.ts` exporting a `MinigameDefinition` (`id`, `title`, `tagline`, `description`, `controls`, optional `usesRoundLength`/`roundLengthOptions`/`usesSeason`/`usesDifficulty`/`usesTimer`/`trustWinner`/`difficultyHints`/`sideKeys`, `create`).
2. Import it in `src/engine/registry.ts` and call `registry.register(yourGame)` once; ids must be unique and registration order is lobby order and the default game (currently `platformer`, `little-houses`, `gold-mountain`, `mushroom-hunt`, `ghost-hunt`, `fishing-rods`).
3. Fill in `controls` as action labels for all six heroes (`{ mario: { move, jump, attack }, luigi: {...}, peach: {...}, daisy: {...}, bowser: {...}, waluigi: {...} }`); set a label to `''` to hide that row (e.g. no jump or no attack; Fishing Rods uses `{ move: 'Move', jump: '', attack: 'Pick Rod' }` with `W A S D`/`F` and arrows/`Num 0`). Optional `sideKeys` overrides the lobby key labels per side; `usesRoundLength: false` hides ROUND LENGTH and omits the duration from results; `roundLengthOptions` picks which round lengths the game offers (`[60, 120, 240]` for Ghost Hunt; default `[60, 120, 300]`); `usesSeason: false` hides SEASON and omits the season from the kicker; `usesDifficulty: false` hides DIFFICULTY and omits it from the kicker; `usesTimer: false` hides the HUD timer and ignores `HudState.timeLeftMs` (Fishing Rods uses it; the game keeps its own in-scene timers); `difficultyHints` replaces the short hint under each difficulty for this game; `trustWinner: true` lets `ctx.finish` pass its own active-hero or `'draw'` winner (e.g. best-of-three round wins or the dry Fishing Rods angler) instead of the engine deriving it from points. The engine's `getDurationOptions`/`resolveDurationForGame` rebuild the lobby round-length radios per game, remember each game's choice for the page session, and fall back to a valid duration (preferring 2 MIN, not saved) when switching games. The game itself still owns its keyboard handling. No engine changes needed.
4. In `create(ctx)`, build only inside `ctx.mount`, return idempotent `pause()`, `resume()` and `destroy()`, push state with `ctx.updateHud(...)`, and end the match with `ctx.finish(...)`. The shell handles the results screen, Play Again and teardown. Keep `index.ts` importable in Node (load Phaser inside `create()`).

## Sprites (optional)

Only Mario and Luigi use photo sprites (Peach, Daisy, Bowser and Waluigi are procedural voxel art in every game; Brawl, Little Houses, Mushroom Hunt, Ghost Hunt and Fishing Rods share the same Mario/Luigi photo sprites and the shared voxel hero-art module); both photos face right and filenames match character identity:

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
- A full-size desktop keyboard with a numeric keypad is required for P2's action key in Block Bros. Brawl, Little Houses, Mushroom Hunt and Fishing Rods (`Num 0` / `Numpad0`); Gold Mountain and Ghost Hunt need only movement keys (arrows + WASD), no numpad. Mobile touchscreens are not playable.
- Block Bros. Brawl: Peach's Heart Wand deliberately deals less sustained damage than melee (range is her advantage, and a sleepy Peach stops firing); Bowser's Fire Flower is a shorter-range double-damage fireball and Waluigi's Racket is the longest but lightest melee poke; the Sleepy rule is deliberate; the Bob-omb is rare (it only rolls when a free spawn slot exists, so a full arena can go a long time without one) and its explosion never awards points.
- Little Houses: there is no auto-knock — doors only open for houses a player actually knocked, so a zero-knock round uses up the round with no house cleared and no score change. Shiitake AI is direct chase plus a wall-detour sidestep, not full pathfinding (a hero in a spot reachable only by a long maze-like detour may make a shiitake pause before it turns); Peach's swat is a radial pulse, not a projectile; Bowser's Fire Burst is a slow heavy 2-damage pulse and Waluigi's Racket Whirl is a fast 1-damage long-reach swat; the red house is rolled once per match (Play Again rolls a fresh one).
- Gold Mountain: driving is strictly lane-grid (centre-to-centre), with no jump, gravity or free movement — turns use a short fresh-press turn buffer (160 ms) / corner-snap window: a tapped direction takes priority over still-held keys until it executes or expires (even if released while forward is held), then held keys steer toward the next junction; pause, blur and round resets clear pending taps. The opposite direction reverses mid-lane, and releasing the keys lets the car roll straight to the next wall. All 3 exits are on the top underground row (no exit near a start). Three turtle karts are always active and chase cell-by-cell along the maze graph (they cannot be harmed and there is no attack key); a landed hit triggers a 3 s WAIT. Cars are small procedural 3-view sprites (side 80×38, rear/front 48×46) with drivers baked in — the `public/sprites/cars/` photo cutouts are not loaded in gameplay. The side view mirrors when driving left (so Daisy's `106` plate mirrors too). The last round adds ~3.2 s of round-over/match-over banners before results. The boot-failure card shares the other games' untested-in-browser pattern; SFX were not audibly checked in headless QA.
- Mushroom Hunt: bottom-row houses (5–8) have south-facing doors, so reaching them means walking around the house through its side strips (decorative fences/hedges/planters have no collision). Houses close and restock every round; each hero can safely knock only once per round, and a second press or an open house is a swing — harmless whiff unless an active mushroom is within 60 px (collect range is 40 px), in which case it wipes the swinger's whole cumulative score to 0 and resets the hit mushroom's wait. Collection is sticky (the hero who started keeps it while in range; stepping out resets progress to 0). The debug `attack(hero)` helper runs the real swing path (knock / penalty / whiff), not a forced penalty. The action key is edge-triggered so holding it cannot repeat-fire.
- Ghost Hunt: ghosts pass straight through the graveyard props (tombs/trees); heroes collide with the 7 solid props and `PLAYER_BOUNDS` (feet y ≥ 188), so they cannot walk into the top HUD band, while ghosts still use the full graveyard. The two upper-side tombstones are placed at y = 262 so a hero at the top boundary is never hidden behind their sprites; the hero, nameplate and upward net all stay below the top chips. Visibility has three states: hidden (outside the beam, farther than 80 px from both heroes and not netted) is faint alpha 0.12 + periodic glints; close-revealed (within 80 px of any hero) or netted is clearly visible (normal look, full alpha, cyan/gold spotted ring) without fleeing; beam-lit is scared and flees. Close proximity is not light — close-revealed and netted-in-the-dark ghosts still drift at 40 px/s. Netting is never beam-gated: hidden, close and lit ghosts are all catchable in the 46 px net range for **594 ms** continuously (the ring is authoritative; the drawn net hoop reaches ~55–65 px); leaving resets progress to 0 and un-snares the ghost. A beam-lit ghost tied to a net flees at 60% speed (63/78/96 px/s). Fleeing ghosts slide along edges rather than physically bouncing, and on rare corner setups can slide toward a chaser (still catchable). A caught ghost's slot id 1–5 is reused after its 1.4 s respawn (only 4 ghosts alive during that window). When the clock hits 0, time-up/finish clears all net contact, hold progress, snared/velocity state and net cues so no stale contact or late catch survives; frozen ghosts still within 80 px stay `close`/visible but un-netted. The beam's drawn cone has a soft penumbra while lighting uses the exact cone; there is no wall occlusion. Catching is net-hold only — F/Num 0 are ignored. The last beat adds 0.8 s before results; the boot-failure card and SFX were not exercised/audibly checked in QA.
- Fishing Rods: every match hides exactly 2 evil fish and 6 good fish (fresh Fisher-Yates shuffle per instance); the selection round is one shared 15 s clock that never resets when the first angler picks, and auto-pick at 0 s chooses uniformly random distinct remaining rods for still-free anglers (P1 then P2). Same-stand races go to the first claim; the loser stays free. A pending rod is retired as `caught` (never resolves) if the other angler hooks an evil fish; a good+evil same-batch tie applies the good +1 first then ends on evil. Both evil fish in one batch is a draw; an all-good exhaustion fallback goes to higher points / draw, and a real 2-evil/6-good all-good run necessarily ends 4–4. There is no HUD timer for this game (`usesTimer: false`, timer hidden) and no damage (always 5/5 hearts). The evil-fish ending is ~2.2 s with the banner appearing only at the 1.34 s splash; pause freezes the throw mid-flight. Debug-only snapshot exposes hidden rod contents (`setRodContent` can force an unclaimed rod); the boot-failure card and SFX were not exercised/audibly checked. Heroes reuse shared Brawl art (90 px tall) — changes to `/sprites/{mario,luigi}.png` or `platformer/hero-art.ts` affect Fishing Rods too.
- Boo Phantoms deliberately fly through platforms. Ground enemies can occasionally hop in place under some platforms (accepted AI edge case); Bob-ombs never hop.
- The page prompts before leaving mid-round, but browser-reserved shortcuts cannot be blocked outright.
- Dev-only debug hooks (`window.__minigameDebug`, `window.__platformerDebug`, `window.__littleHousesDebug`, `window.__goldMountainDebug`, `window.__mushroomHuntDebug`, `window.__ghostHuntDebug`, `window.__fishingRodsDebug`) exist only under `npm run dev`; they are not installed in production builds.
- If the Phaser vendor chunk itself fails to load once, a page reload may be needed before starting again; a failed game chunk is retried automatically.
- Sprite edges are slightly soft at 1:1 because they come from phone photos; invisible at in-game size. Luigi's arm ends at a clean sleeve cut where the photographed glove was removed (the drawn weapon covers that side at rest). The reference car cutouts have mirror-imaged decals (e.g. "HOT", "106"); Gold Mountain's side-view cars flip horizontally when driving left, mirroring Daisy's `106` plate. Ghost Hunt's net/flashlight overlays and graveyard props are procedural; Fishing Rods' pier, water, rods, stands, bobbers and evil fish are procedural; both games' hero sprites are the shared Brawl art (Mario/Luigi photos + voxel module).
