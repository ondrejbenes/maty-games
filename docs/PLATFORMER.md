# Block Bros. Brawl — Platformer

Two players share one keyboard in a fixed 1280×720 (16:9) blocky arena. Pick any two different heroes —
Mario (Sword), Luigi (Power Glove), Peach (Heart Wand), Daisy (Flower Hammer), Bowser (Fire Flower) or
Waluigi (Racket) — and bonk waves of turtles,
shiitake mushrooms and flying **Boo Phantoms** — plus the **rare Bob-omb**: a blocky wind-up bomb with an
auto-lit 5-second fuse and a 170 px blast — until the round clock hits `00:00`. Highest kill score wins;
equal scores are a draw. **Don't stand still too long:** without movement/jump input for 2.5 s a living hero
gets sleepy (`Zzz`) and their attacks fizzle until they move or jump.

Every round also rolls a **season** (spring, summer, autumn or winter — or `RANDOM`, re-rolled every round) and a
fresh **arena layout** out of five handcrafted ones. Seasons are purely cosmetic/ambient (backdrop, platforms,
weather particles, intro copy); they never change physics, enemy HP, points, contact damage or spawn cadence.
The layout is rolled independently of the season and changes platform geometry only (all layouts are
reachability-tested with the same jump).

Code lives in `src/games/platformer/` and owns everything inside the 16:9 mount. The engine shell owns the
lobby, HUD, pause overlay and results screen.

## Heroes, lobby roster & controls

`PlayerId = 'mario' | 'luigi' | 'peach' | 'daisy' | 'bowser' | 'waluigi'`. The lobby has two hero selector rows:
**`P1 · LEFT KEYS`** (`config.leftHero`) and **`P2 · RIGHT KEYS`** (`config.rightHero`), each offering all six
heroes (Mario/Sword, Luigi/Power Glove, Peach/Heart Wand, Daisy/Flower Hammer, Bowser/Fire Flower,
Waluigi/Racket). The roster invariant is `leftHero !== rightHero`: picking a hero that is already on the other
side **auto-swaps** that other side to the picker's previous hero (`pickHero` in `src/engine/config.ts`), so
there are always two distinct active heroes (30 ordered rosters). Defaults: P1 Mario (left), P2 Luigi (right).
The selected roster persists across Play Again and Change Settings.

The keyboard is split into two fixed physical sides. **Keys and start/respawn positions follow the keyboard
side, never the character:** the left-side hero (P1) starts/respawns at x = 220 and is driven by A/D, W, F; the
right-side hero (P2) starts/respawns at x = 1060 and is driven by ←/→, ↑, Numpad 0. Characters, weapons, HP,
scores, HUD panels and nameplates stay with the hero.

| Side | Keys (physical `event.code`) | Actions |
| --- | --- | --- |
| Left side = **P1** | `KeyA` / `KeyD` | Move left / right |
| | `KeyW` | Jump (hold to keep hopping) |
| | `KeyF` | Attack (hold to repeat on cooldown) |
| Right side = **P2** | `ArrowLeft` / `ArrowRight` | Move left / right |
| | `ArrowUp` | Jump (hold to keep hopping) |
| | `Numpad0` (numpad `0`) | Attack (hold to repeat on cooldown) |
| Both | `P` or `Esc` | Pause / resume (engine-owned) |

The attack key always fires the key-side hero's own weapon. Lobby controls cards render two side cards using
`platformerGame.controls[hero]` + `SIDE_KEYS` for the active roster:

| Hero | Weapon | Type | Cooldown | Damage | Reach / speed | Knockback / stagger |
| --- | --- | --- | --- | --- | --- | --- |
| **Mario** | Sword | Melee | 300 ms | 1 | reach 110 px | light: 260 / −210, stagger 170 ms |
| **Luigi** | Power Glove | Melee | 600 ms | 2 | reach 95 px | heavy: 430 / −290, stagger 340 ms |
| **Peach** | Heart Wand | **Ranged projectile** | 420 ms | 1 | heart 620 px/s, ~682 px range (1100 ms life) | light: 230 / −190, stagger 160 ms |
| **Daisy** | Flower Hammer | Heavy melee smash | 650 ms | 2 | reach 108 px | strongest: 480 / −320, stagger 400 ms |
| **Bowser** | Fire Flower | **Ranged heavy fireball** | 650 ms | 2 | fireball 520 px/s, ~338 px range (650 ms life), 32×28 hitbox | heavy: 380 / −260, stagger 300 ms |
| **Waluigi** | Racket | Fast long melee poke | 340 ms | 1 | reach 122 px (**longest melee**) | light: 300 / −220, stagger 200 ms |

- `platformerGame.controls` (action labels only; keys come from `SIDE_KEYS`):
  `mario: { move: 'Move', jump: 'Jump', attack: 'Sword' }`, `luigi: { …, attack: 'Power Glove' }`,
  `peach: { …, attack: 'Heart Wand' }`, `daisy: { …, attack: 'Flower Hammer' }`,
  `bowser: { …, attack: 'Fire Flower' }`, `waluigi: { …, attack: 'Racket' }`.
- The lobby card shows the right-side attack as `Num 0`; the physical key is `Numpad0` (the `0` key on the
  numeric keypad). A full-size keyboard with a numpad is required for P2's attack.
- `Slash` (`/`) and `Ctrl` (`ControlLeft`/`ControlRight`) are **not bound** to anything.
- Keys are read from physical key codes, so they are layout-independent (`KeyA`, `KeyD`, `KeyW`, `KeyF`,
  `ArrowLeft`, `ArrowRight`, `ArrowUp`, `Numpad0`). `Numpad0` is a physical code, so it works with NumLock on
  or off.
- The scene keeps a set of physically held codes and derives both active heroes' actions every frame
  (`heroInput(held, { leftHero, rightHero })` in `rules.ts`); inactive heroes always receive
  `{ left: false, right: false, jump: false, attack: false }`. Each side's keys are independent, so P2 can hold
  `Numpad0` while moving/jumping with the arrows, and P1 can move, jump and swing while P2 attacks.
- While the scene is running, its capture-phase `keydown` listener ignores chords carrying `Ctrl`, `Meta` or
  `Alt` (so browser shortcuts such as `Ctrl+P`, `Ctrl+F`, `Ctrl+W` and `Alt+F` are left to the browser), and
  calls `preventDefault()` on the eight mapped gameplay codes (`KeyA`, `KeyD`, `KeyW`, `KeyF`, `ArrowLeft`,
  `ArrowRight`, `ArrowUp`, `Numpad0`). This stops page scrolling, quick-find and menu activation while playing;
  `Numpad0` is prevented whether NumLock is on or off. Native text inputs are unaffected because the game only
  intercepts these eight codes while playing, and nothing in the play screen takes text input.
- **Ctrl is not gameplay:** no Ctrl chord is intercepted, including `Ctrl+P`, so `Ctrl+P` behaves like a normal
  browser shortcut (print dialog) instead of pausing or doing anything in the game. Plain `P` (no modifier) is
  never prevented or handled by the scene — it stays entirely with the engine's pause toggle, as does `Esc`. The
  engine ignores modified keydowns too, so `Ctrl+P` never pauses; plain `P` / `Esc` or the HUD **PAUSE** button
  pause and resume normally.
- **Leave-page prompt:** the engine keeps a generic `beforeunload` guard while a round is playing or paused, so
  closing or reloading mid-round shows the browser's "Leave site?" confirmation. It is a general accidental-leave
  safety net (unrelated to any gameplay key) and only prompts; it cannot block browser shortcuts.
- On window blur, scene pause, or destroy the held-key set is cleared, so a held key can never stick across a
  pause or auto-pause; after resume keys must be pressed again (a held attack key does not re-fire until a fresh
  keydown). Pausing also freezes the idle/sleepy timer together with all gameplay and the round clock.
- Nothing is prevented while paused (the scene ignores keydowns when inactive), so the pause overlay keeps
  normal keyboard use. `P` and `Escape` are never mapped or intercepted by the scene.
- In-world nameplates show the hero name (coloured per hero: `MARIO` red, `LUIGI` green, `PEACH` pink,
  `DAISY` amber, `BOWSER` orange, `WALUIGI` purple) plus a `P1` (gold) or `P2` (blue) badge derived from the
  roster side, so they stay truthful for any of the 30 rosters.
- The engine HUD shows exactly the two active heroes: left panel = `leftHero` (P1), right panel =
  `rightHero` (P2), with hero name, per-hero colour class/data attribute, accessible `"<Name> HP: hp of maxHp"`
  hearts, score and side tag. Inactive heroes are never shown. Results render only the two active heroes in
  side order with side tags, names, per-hero colours, hearts/scores and a `★ WINNER` badge only on the winner's
  card (none on a draw); title `WINNER: PEACH` / `DRAW!`, sub copy uses the hero name, kicker shows round
  length / difficulty / configured season.

### Weapons & projectiles (all six heroes)

`WEAPONS` in `rules.ts` is a `Record<PlayerId, WeaponSpec>` with `kind: 'melee' | 'projectile'`; the scene
animates each hero's always-held weapon by hero (see Always-held weapons & facing cues below) while damage,
cooldown, reach, knockback and stagger all come from the data.

- **Mario — Sword** (unchanged): fast melee, 300 ms cooldown, 140 ms active hitbox, 110 px reach, 1 damage,
  light knockback/stagger (170 ms). The held sword swings across the front + cyan slash arc and whoosh streak.
- **Luigi — Power Glove** (unchanged): heavy melee, 600 ms cooldown, 180 ms active hitbox, 95 px reach,
  2 damage, heavy knockback/stagger (340 ms). The worn drawn blue star gauntlet thrusts forward + blue shockwave
  and streak.
- **Daisy — Flower Hammer**: the held golden mallet (white daisy head on a green stem) swings overhead from
  shoulder to front + petal shockwave and ground dust.
  650 ms cooldown, 190 ms active hitbox, 108 px reach, 2 damage, strongest knockback (480 / −320) and longest
  stagger (400 ms). Like every melee weapon the hitbox is one-sided in front of Daisy and each swing can hit
  each enemy at most once (`hitIds` per swing). Slightly lower DPS than sword/glove (≈3.08 vs ≈3.33 HP/s) is
  paid back by longer reach, bigger knockback and Boo stagger.
- **Bowser — Fire Flower (ranged heavy)**: raises/pulses his always-held blocky flame flower (`TEX.flower`, 48×64)
  and spits a blocky orange/yellow fireball (`TEX.fireball`, 36×32; spawned from `spawnOffsetX = 34`,
  `spawnOffsetY = 64` in front of body centre). **520 px/s**, no gravity, lifetime **650 ms** (≈338 px range),
  cooldown **650 ms**, **2 damage**, 32×28 hitbox (`FIREBALL_PROJECTILE`), knockback 380 / −260, stagger 300 ms.
  Shorter range and double damage/slower than Peach's heart — a medium-range heavy fireball. Same pure
  spawn/advance/rect helpers and same rules: hits the first active enemy once (ground enemies, Boo, Bob-omb),
  despawns on hit or expiry, no friendly fire, kill credit to Bowser, Sleepy fizzles (no projectile spawns).
  Visuals: `TEX.fireball` projectile at depth 25, orange/yellow ember trail emitter at depth 24, orange flash +
  ember burst at the held flower (`spawnFlowerCast`), impact poof ring + orange/yellow/white pixel burst.
  Like every melee knockback, a stationary Bowser pushes a target out of range, so walk forward while firing
  to chain kills; `spawnHeroProjectile` is shared with Peach (one held flower image, never a duplicate).
- **Peach — Heart Wand (ranged)**: raises/waves her held heart-topped pink/gold wand and fires a blocky pink
  Heart projectile straight horizontally forward from chest height (`spawnOffsetY = 62`, `spawnOffsetX = 30` in
  front of body centre, i.e. right at the held wand's heart end).
  - Speed **620 px/s**, no gravity, lifetime **1100 ms** (≈682 px range), cooldown **420 ms**, 1 damage, light
    knockback/stagger (160 ms). Holding attack repeats on cooldown; waking up while the attack key is still
    held fires on the next frame if the cooldown is ready.
  - Pure helpers in `rules.ts`: `HEART_PROJECTILE` spec, `spawnProjectile(body, facing, spec)`,
    `advanceProjectile(state, dtMs, spec)` (returns `{ x, y, vx, vy, ageMs, expired }`, expires at lifetime or
    when its centre leaves the 1280×720 arena), `projectileRect(x, y, spec)` (32×30 hitbox).
  - Scene visual/FX mapping lives in `projectileLook(owner)`; the scene's generic `spawnHeroProjectile(p, spec)`
    spawns both Peach's heart (`TEX.heart`, pink sparkle trail) and Bowser's fireball (`TEX.fireball`, flipped
    along facing, orange/yellow ember trail), with a per-hero `projectileImpactFx(owner, x, y, hit)` poof.
  - The heart despawns on the **first active enemy hit** or when it expires/leaves the arena. It hits ground
    enemies at body/ground height and a Boo hovering at its torso aim height (terrain permitting Peach can
    jump or reposition to line up shots); kill credit goes to Peach (`score[peach]`, `+points` float in her
    colour). There is **no friendly fire** — the projectile only tests active enemies, never the other hero —
    and because it is removed on hit it cannot double-hit alongside melee logic.
  - Visuals: `TEX.heart` blocky pink heart sprite (depth 25), pink/white sparkle trail emitter (depth 24),
    impact poof ring + pink/white/yellow pixel burst, and a pink flash + sparkle off the held wand while the
    held wand itself raises/waves (no second wand image spawns).
- **Waluigi — Racket**: the always-held long purple/yellow blocky tennis racket (`TEX.racket`, 56×84) is carried
  upright/forward and whips through a long sweeping swing (`spawnRacketSwing`: `TEX.racketArc` 160×160 purple/
  yellow/white arc + streak + spin burst, `sfx.racket()`). **340 ms** cooldown, 150 ms active hitbox, **122 px**
  reach (longest melee in the game), **1 damage**, knockback 300 / −220, stagger 200 ms. Like every melee weapon
  the hitbox is one-sided in front of Waluigi and each swing can hit each enemy at most once (`hitIds` per
  swing); it hits ground enemies, Boo and Bob-omb. DPS ≈ 2.94 HP/s (slower than sword/glove ≈ 3.33 and lower
  per-hit than every heavy) — fast, safe poking without a 2-hit exploit.
- All weapons hit enemies only **in front** of the attacker (melee `attackBox`, one-sided), each melee swing
  hits an enemy at most once, and there is no friendly fire. Melee weapons hit ground enemies and Boo; Peach's
  heart and Bowser's fireball hit whatever active enemy their hitbox reaches (ground enemies, Boo, Bob-omb).
- Knockback pushes enemies away from a stationary attacker, so walk forward while swinging/firing to keep a
  turtle in sword/hammer/racket reach or fireball range; Peach can hold position and fire from range, but a
  sleepy hero stops attacking/firing.
- Balance: sword and glove both deal ≈3.33 HP/s, hammer and Bowser's Fire Flower ≈3.08 HP/s, Waluigi's Racket
  ≈2.94 HP/s, Heart Wand ≈2.38 HP/s at range. Every enemy (Boo included) dies in under 3 s of focused melee
  hits and under 3.5 s of ranged hits on every difficulty (`rules.test.ts`).

### Always-held weapons & facing cues

Every **living** hero visibly holds their weapon at all times — idle, walking, jumping, sleepy and before/after
attacks — not only during attack FX. Each player has exactly one held-weapon image (the same `TEX.sword`,
`TEX.glove`, `TEX.wand`, `TEX.hammer`, `TEX.flower` or `TEX.racket` texture the attacks use), drawn **above the
body at depth 21**
(above players 20; below Boo 22, enemy HP pips 23, attack FX / projectiles 24–26, nameplates 44 and telegraphs
60). Attacks animate that held image in place (swing / thrust / cast / smash) instead of spawning a second
weapon from empty air; the arc, shockwave, flash, petal burst, dust and Peach's heart projectile remain as
additional FX. Hitboxes, damage, cooldown, reach, knockback and projectile state come from `WEAPONS` unchanged.

- **Pure mount/pose data (`rules.ts`):** `HELD_WEAPONS: Record<PlayerId, HeldWeaponSpec>` holds each weapon's
  grip offset from its texture centre, rest grip position/angle/scale relative to the player's feet, attack
  animation duration, sleepy droop, walk sway and idle phase. `heldWeaponPose(hero, dir, input)` (input
  `{ attackPhase, timeMs, speed, grounded, vy, sleepy }`) returns `{ x, y, angleDeg, flipX, scale }` for the
  weapon centre relative to the player's feet, and `FACING_CUE = { offsetX: 38, offsetY: -8 }` places the ground
  chevron. Left-facing poses are the exact horizontal mirror of right-facing ones (`flipX: true`, negated angle
  around the flipped texture centre, `x` negated), so the weapon always sits on the facing side.
- **Rest poses (facing right; mirrored when facing left):**
  - **Mario sword:** grip in the front hand, blade angled up/forward (`restAngleDeg −38`, scale 0.88, 80×20
    texture) with pommel/guard/blade readable; bobs while walking, sways with steps and tilts with jump/fall
    velocity; attack raises the blade overhead (windup −88°) then swings it down-forward to +28° (strike) and
    recovers to rest.
  - **Luigi power glove:** the drawn blue star-gauntlet (`TEX.glove`, 76×72) is already worn on the front hand
    at rest (scale 0.64, slight forward tilt +8°), bulky and clearly blue; attack pulls the fist back then
    thrusts it forward (grip 44 → 82 px) and grows it to scale 1.0 (strike −8°) + shockwave/streak.
  - **Peach heart wand:** pink/gold heart-topped wand (`TEX.wand`, 36×44, scale 0.95) held upright/forward
    (+10° tilt) beside the body with the heart tip clear of the face; idle gentle bob/sway; attack raises the
    wand back (windup −20°) then waves it forward (strike +26°, scale 1.06) with a pink flash; the Heart
    projectile spawns from the wand's side at chest height (unchanged `spawnProjectile` state).
  - **Daisy flower hammer:** golden mallet with white daisy head and green stem (`TEX.hammer`, 96×80, scale
    0.68) held at the side/front tilted forward (+26°) with handle and flower head visible; attack hoists it
    back overhead (windup −96°, scale 0.82) then smashes it down-forward (strike +96°, scale 0.92) + flower
    shockwave/burst/dust.
  - **Bowser fire flower:** blocky green-stemmed torch with orange/yellow/red flame petals (`TEX.flower`,
    48×64, grip at the stem bottom, scale 0.86) held upright/forward (+8°) beside his shell with the flame head
    clear of his face; idle bob/sway; attack raises it back (windup −16°, scale 0.92) then pulses it forward
    (strike +14°, scale 1.0) with an orange flash/ember burst at the flower; the fireball spawns in front at
    chest height (no second flower image).
  - **Waluigi racket:** long purple/yellow stringed tennis racket (`TEX.racket`, 56×84, grip at the handle
    bottom, scale 0.78) carried upright/forward (+16°) in the front hand, readable grip/strings/head; attack
    pulls it back/up (windup −62°, scale 0.8) then whips it far forward (strike +72°, scale 0.95) with the
    long purple/yellow/white racket arc (`TEX.racketArc`) + streak + spin burst.
- **Attack pose timeline:** the attack animation runs for `HELD_WEAPONS[id].attackAnimMs` (Mario 255, Luigi
  327, Peach 273, Daisy 345, Bowser 345, Waluigi 273 ms = `WEAPONS[id].activeMs / 0.55`, so the strike keyframe at **55 %** coincides with
  the end of the hitbox window): rest (0 %) → windup (18 %, ease-in-out) → strike (55 %, ease-out) → recovery
  to rest (100 %, ease-in-out). During the hitbox-active window (`attackActiveMs > 0`) the held weapon is locked
  to `attackDir` and the body cannot flip; after the hitbox ends the pose follows `facing`, so the body flip and
  weapon side stay in sync during recovery and the weapon returns to the rest side. `attackPhase` is clamped to
  `[0, 1]` (non-finite → rest); phase 0 and phase 1 are both the rest pose, so after an attack the weapon is back
  at rest by the time the swing ends.
- **Facing orientation:** all six heroes' base sprites are **canonically right-facing** — `mario.png` (cyan M)
  faces right, `luigi.png` (orange L, no photographed glove) faces right, and the procedural Peach/Daisy/
  Bowser/Waluigi figures face right — so `p.sprite.setFlipX(p.facing < 0)` is the only body flip in the scene and is correct uniformly
  (no per-hero flip hacks). Facing changes follow net movement input (not while hurt-locked or while a melee
  hitbox / cast is active), before any same-frame attack starts; `attackDir` is captured from `facing` at attack
  start. Idle keeps the last facing.
- **Facing cue:** a blocky, hero-coloured (`MARIO` red, `LUIGI` green, `PEACH` pink, `DAISY` amber, `BOWSER`
  orange, `WALUIGI` purple) ground chevron (`TEX.cue`, 18×15 px right-pointing `>`) sits just ahead of the feet (`x ± 38 px`, 8 px above the
  feet/ground top, `setFlipX(facing < 0)`), always visible while alive, hidden while dead/respawning. It draws
  at **depth 14** — above platforms (5) and weather front particles (12), below ground enemies (15) and players
  (20) — so it never hides enemies, weapons, nameplates or telegraphs and stays readable on spring/summer/
  autumn/winter ground (dark ink outline + bright fill).
- **States:** while dead (`!alive`) the held weapon, cue, nameplate and `Zzz` bubble are hidden; respawn restores
  them at the side spawn. During invulnerability blinking the held weapon's alpha is synced every frame to the
  body sprite (`0.35` / `1`). Threat/wake/sleepy tints apply to both body and held weapon. While sleepy the
  weapon droops forward (Mario +50°, Luigi +28°, Peach +46°, Daisy +24°, Bowser +40°, Waluigi +34°) and lowers 5 px but stays visible; the
  fizzle puff + `"MOVE TO WAKE!"` hint use the held weapon's position and no attack animation starts. Taking
  contact/blast damage cancels the attack animation back to rest; pausing freezes the held pose and cue with the
  rest of the scene; Play Again creates fresh held/ cue images and `destroy()` removes them.

### Sleepy anti-camping rule (`SLEEPY_IDLE_MS = 2500`, `INTRO_BANNER_MS = 1500`)

Standing still and holding attack must not farm enemies forever, so every living player has an idle timer:

- **Intro grace (`INTRO_BANNER_MS = 1500`):** the idle timer does not accumulate while the round intro
  season/layout banner is on screen (`elapsedMs < 1500` since scene create). `idleMs` stays 0 during the grace
  period even for a player who never touches a key; the banner fades out at 1250–1500 ms and the `GO!` pop
  timing is unchanged. A player who never gives movement/jump input falls asleep at
  `INTRO_BANNER_MS + SLEEPY_IDLE_MS` ≈ **4000 ms** after the scene starts (1500 ms grace + 2500 ms idle).
  Movement/jump during the banner still moves/jumps normally. Pause freezes both the grace clock (`elapsedMs`)
  and the idle timer; respawn resets `idleMs` to 0 (after the grace period a respawned player sleeps 2500 ms
  after respawning if they never move).
- **Active input = net horizontal movement or jump (`hasActiveInput`):** a side counts as active only when
  exactly one of left/right is held (net direction `move = right − left !== 0`) or the jump input is held
  (`A`/`D` or `←`/`→` single direction, `W`/`↑` jump). Holding **both** opposite directions (`A`+`D`, `←`+`→`)
  cancels to net movement 0 and is **not** activity — a stationary player holding both directions + attack
  still accumulates idle time and falls asleep. Holding both directions plus jump *is* active (jumping counts).
  Walking back and forth (alternating directions) or holding one direction is active; holding jump counts as
  active; attacking (holding/tapping F / `Num 0`) **never** resets the timer. Being pressed against the arena
  wall while holding one direction still counts as active (single held direction, accepted edge — a player
  facing a wall can only camp there with no enemy in reach). Idle time only accumulates while alive and not
  respawning; death clears it and **respawn resets it to 0**.
- Pure helpers in `rules.ts`: `hasActiveInput({ left, right, jump })` returns
  `(left !== right) || jump` (attack ignored; opposite directions cancel), and
  `advanceIdle(idleMs, activeInput, dtMs, limitMs = SLEEPY_IDLE_MS)` — active input returns 0; otherwise the
  timer grows by `dtMs` (invalid/negative dt ignored) and caps at `limitMs`, never negative.
  `isSleepy(idleMs, limitMs)` is true at `>= 2500`. In the scene the grace check is
  `elapsedMs < INTRO_BANNER_MS`, which holds `idleMs` at 0 before normal advancement. `SLEEPY_HINT_MS = 900`
  throttles the fizzle feedback.
- Once `idleMs >= 2500` the player is **sleepy (`Zzz`)**:
  - Attack attempts **fizzle**: no new melee swing starts (no hitbox, no damage, no points) and Peach/Bowser
    fire **no new projectile**. Existing in-flight swings/projectiles already launched may finish normally.
    Holding attack while sleepy produces only a throttled grey puff + fizzle sound + floating
    `"MOVE TO WAKE!"` hint every 900 ms (no damage, no score, no auto-fire while asleep).
  - Real active input (net horizontal direction or jump) instantly wakes them (`idleMs = 0`,
    `sleepy = false`): a yellow wake flash burst plays and the fizzle-hint throttle clears. Waking does not
    touch the attack cooldown — after 2500 ms of standing it is already 0, so if the attack key is still held
    the next frame fires (if a cooldown were somehow still running it simply finishes normally) —
    walking/jumping while attacking works fully.
  - Enemies and contact damage still hurt a sleepy player normally (windup, damage, knockback, knockout,
    respawn all unchanged).
- Feedback: a blocky grey-blue **`Zzz` bubble** floats above the nameplate band (depth 45, above nameplates 44,
  below floating text 46 and telegraphs 60; positioned at `body.top − 130`, clamped on screen, bob + pulse),
  drifting blocky `z` particles rise from it every ~680 ms, the sprite gets a cool grey-blue tint and a slight
  sleepy forward droop on top of the normal run/air tilt, the held weapon droops forward but stays visible
  (see Always-held weapons & facing cues), and attack fizzles show a grey puff at the held weapon + the
  `"MOVE TO WAKE!"` floating hint. While sleepy a player can still move, jump, be knocked back, take contact
  damage and respawn normally.
- HUD/nameplate layout stays readable: the `Zzz` bubble sits above the nameplate (which may glide up 30 px on
  the right side when both nameplates overlap), the telegraph stays at depth 60 above everything, and death
  hides the bubble until respawn (which resets the timer).

### Engine contract note

The engine's `keydown` listener calls `preventDefault()` on arrow keys / Space at `document` level. Phaser's
keyboard plugin (listening on `window`) silently ignores any event that is already `defaultPrevented`, so
`↑ ← →` never reach Phaser keys. Instead of editing the engine, `BrawlScene` tracks its eight gameplay keys with
capture-phase `window` listeners (`buildInput()`), which run before the engine's scroll guard, and calls
`preventDefault()` on those mapped keys while the scene is running. This is self-contained in
`src/games/platformer/` and removed on scene shutdown/destroy.

## How to play

- Kill enemies to score points. Hits give no points; only the killing blow does.
  Turtle = **30**, shiitake = **20**, Boo = **40**, rare Bob-omb = **50** (defuse it before its fuse ends;
  a Bob-omb that explodes, and any enemy killed by that blast, pays **0**).
- **Bob-omb:** touching it does nothing. It waddles slowly toward the nearest hero while its fuse burns for
  5 s; smack it to 0 HP first and it is defused for **+50** to the killer with no explosion. If the fuse
  reaches 0 it explodes once in a **170 px** circle: **2 hearts** to every vulnerable hero inside (i-frames
  or spawn invulnerability skip it, sleeping heroes are still hit) plus knockback away from the bomb, and
  **4 HP** to every other active enemy inside (kills pay nobody). A blinking red ring at the true blast
  radius and a `!` bubble warn you during the last 1.5 s — back away!
- Every enemy that touches you starts a **contact windup**. A yellow `!` bubble, a filling blocky bar and an
  enemy wiggle/flash warn you for 650 ms. Stay in contact until the bar fills and you lose hearts; step out
  (or hit the enemy away / kill it / become invulnerable) and the windup resets to zero.
- After taking a hit you get 1300 ms of blinking invulnerability and a knockback away from the enemy.
- At 0 hearts you burst, sit out ~1.2 s, then respawn at your keyboard side's spawn point — the left-side hero
  (P1) at x = 220, the right-side hero (P2) at x = 1060 (`SIDE_SPAWNS` / `playerSpawn(leftHero, hero)`), for
  any roster (e.g. Peach left + Daisy right: Peach respawns at 220, Daisy at 1060; swapped: Daisy 220,
  Peach 1060) — with 5 hearts, 1500 ms of spawn invulnerability and a fresh idle timer (not sleepy).
  **Score is kept.** The round never ends on a knockout — only the clock ends it.
- Don't camp: the idle timer waits out the ~1.5 s intro banner, then after 2.5 s without real movement/jump
  input (single direction or jump; holding both opposite directions cancels out) you get sleepy and your
  attacks fizzle until you move or jump (see the Sleepy rule above).
- The round clock starts at the lobby duration (`60`, `120` or `300` s) and counts down inside the scene, so
  pause and focus-loss freeze it. At `00:00` the game calls
  `ctx.finish(makeResult(score, hp, maxHp, { leftHero, rightHero }, 'Time up'))` exactly once; the engine
  recomputes the winner from the two active heroes' scores only (inactive heroes are zeroed/ignored). The last
  10 seconds tick audibly.

## Seasons & weather

`config.season` is `'random' | 'spring' | 'summer' | 'autumn' | 'winter'`. `resolveSeason(setting, rand)` in
`rules.ts` returns a fixed season unchanged, and for `'random'` picks one of the four uniformly
(`rand()` clamped to `[0, 1)`, so NaN/out-of-range values are safe). It is resolved once when a round instance
is created, so **Play Again with RANDOM re-rolls** while a fixed season always stays.

| Season | Intro weather line | Weather particles (ambient only, no collision) | Look |
| --- | --- | --- | --- |
| **SPRING** | `SPRING · BLOSSOM SHOWERS` | 26 drifting pink/white petals behind gameplay (depth 3) + 16 pale-pink shower streaks as a subtle low-alpha foreground accent (depth 12, alpha 0.26–0.38) | Bright fresh blue sky, warm sun, pink-tinged clouds, pink blossom hills, fresh green near hills, blossom trees/bushes, flowers in the turf, pink/white flowers on platforms |
| **SUMMER** | `SUMMER · SUNNY SPARKLES` | 30 additive golden pollen/sun sparkles rising behind gameplay (depth 3) + 8 larger additive sparkles in front of platforms at low alpha (depth 12, 0.36–0.5) + 3 fluttering butterflies (depth 12) | Vivid azure sky, big bright sun with long rays and halos, fluffy clouds, lush green hills, palm trees, tropical flowers, hot rim highlights, fruit/flowers on platforms |
| **AUTUMN** | `AUTUMN · FALLING LEAVES` | 26 orange/red/yellow leaves swirling in the wind behind gameplay (depth 3, rotate + lateral sway) + 6 larger low-alpha leaves in front of platforms (depth 12, 0.4–0.52) | Warm golden/amber sky, low amber sun, cream clouds, orange/rust hills, golden grass with fallen leaf confetti, maple trees, rust pipes, amber/rust platform tops |
| **WINTER** | `WINTER · SNOWFALL` | 58 snowflakes at varied sizes/speeds behind gameplay (depth 3) + 14 bigger, faster flakes at low alpha in front of platforms (depth 12, 0.46–0.58) | Icy pale-blue sky, pale cool sun, snow-white hills, snowy ground with frozen dirt and grass peeking through, pines with snow caps, snow on pipes/bushes/castle roofs, snow caps + icicles on every platform, icy blue `?` blocks |

- Weather is spawned once per round across the whole arena, sways while falling (petals/leaves/snow) or drifts
  up (summer), wraps around the screen edges, and is advanced by the scene's clamped frame delta inside
  `update()`. It therefore **freezes on pause, focus-loss auto-pause and engine pause** together with gameplay
  and the round clock, and resumes without a jump. Sleepy timers, projectiles and Zzz tweens freeze with pause
  too (all driven by scene update / Phaser tweens).
- Depth layering keeps readability strong in every theme: backdrop 0, weather back 2–3, platforms 5, blast
  scorch decal 6, weather front 12, facing cue 14, ground enemies (turtle, shiitake, Bob-omb) 15, HP pips 16,
  Bob-omb key glow 16 / red-white body pulse 16 / key 17 / fuse spark 23, Boo's trail 19, players 20, held
  weapons 21, Boo 22, Boo HP pips 23, attack effects and projectiles 24–26, burst particles 30, season chip 40,
  nameplates 44, `Zzz` bubble/particles 45, floating text 46, telegraphs 60 (contact windups + Bob-omb fuse bar /
  danger ring / `!` bubble), explosion flash/ring/boom 63–65, intro banner 75. Front-layer particles stay below ~0.6 alpha
  and never sit over HUD, characters, attack effects or telegraphs (the HUD is outside the canvas anyway).
  Bob-omb fuse UI shares the depth-60 layer with contact telegraphs, but a Bob-omb never has a contact
  telegraph, so the two never clash; its danger ring (170 px radius) and warning bubble sit above players,
  nameplates and the `Zzz` bubble so the "back away!" cue can never be hidden.
- **Boo visibility:** Boo's sprite is drawn at depth 22 — in front of both player sprites (20) and their held
  weapons (21) so its face, hit flash and shy "hands-over-face" pose (and its pink blush/fangs) stay clearly
  visible while it is latched onto a player and while it backs away — but still below attack effects and
  projectiles (24–26), the season chip
  (40), nameplates (44), the `Zzz` bubble (45), floating text (46) and the telegraph (60). A latched Boo
  overlaps only the player's head band (body centre ≈ 502, body spans y 475..529): the player's torso, legs and
  chest emblem stay visible, the player's nameplate stays on top of Boo, and Boo's telegraph bubble/bar are
  lifted to y ≈ 325/371, clear above the nameplate band. When Boo is not touching a player it hovers around
  torso/aim height and only passes in front of a player while crossing them. Ground enemies keep their
  original depth 15 (HP pips 16), below players.
- All sprites keep dark ink outlines and bright fills; Boo has a dark navy outline, blue-grey shading and dark
  eyes; Bob-omb is a dark navy/charcoal voxel cube with a lighter top bevel, bright white eyes, orange-yellow
  feet and a glowing cyan key so it stays readable over snow, autumn leaves, petals and summer sparkles (the
  danger ring uses a dark ink backing under each red/yellow dash for the same reason); telegraphs use opaque
  `!` bubbles / bars at depth 60, so they stay readable over snow, leaves and petals.

### Round intro & stage chip

- The banner is also the Sleepy intro grace: its fade finishes at `INTRO_BANNER_MS = 1500 ms` and the idle
  timer only starts counting after that (see the Sleepy rule).
- At round start a blocky banner (depth 75) pops in at centre stage for ~1.25 s showing the weather line
  (e.g. `AUTUMN · FALLING LEAVES`) above the layout name (e.g. `TWIN TOWERS`), followed by a `GO!` pop at
  ~1.36 s that fades by ~2.44 s (all timings are scene tweens, so they freeze with pause).
- During play a small semi-transparent plate at top-centre (depth 40) shows the resolved season and layout,
  e.g. `WINTER · TWIN TOWERS`, coloured with the season's accent. It sits above the playfield in the sky band
  and never overlaps characters, nameplates or telegraphs.
- Top-centre sky band (y ≤ 42) is reserved for that chip.

## Arena & layouts

| Thing | Value |
| --- | --- |
| View | 1280×720, `pixelArt: true`, `roundPixels: true`, no scrolling |
| Ground top | y = 620 (solid, full width) |
| Playfield horizontal clamp | body edges stay inside x = 24..1256 (Arcade world bounds) |
| Player spawns / respawns | By keyboard side for any roster: left-side hero (P1) at x = 220, right-side hero (P2) at x = 1060, feet on the ground (`SIDE_SPAWNS`, `playerSpawn(leftHero, hero)`). Default Mario-left/Luigi-right: Mario 220, Luigi 1060; Peach-left/Daisy-right: Peach 220, Daisy 1060; swapped Daisy-left/Peach-right: Daisy 220, Peach 1060. Initial facing points inward (P1 faces right, P2 faces left) |
| Platform thickness | 36 px, one-way (jump up through, land on top) |
| Layout limits | vertical rise per hop ≤ 245 px (`MAX_JUMP_RISE`), horizontal gap per hop ≤ 140 px (`MAX_JUMP_GAP`) |

`LAYOUTS` in `rules.ts` holds five handcrafted layouts. `pickLayout(rand)` chooses one uniformly at random for
every round (independent of the season; a fixed season still randomizes the layout). The scene, spawn surfaces,
`surfaceYAt`, air spawn points, platform textures, decorations and background all use the chosen layout.

| Layout id | Name | Platforms `(x, y, w, kind)` | How it plays |
| --- | --- | --- | --- |
| `twin-towers` | **TWIN TOWERS** | stone `(90,480,310)`, stone `(880,480,310)`, brick `(480,380,320)` | Classic three-platform arena: two low side towers, one high centre brick platform (ground → side 140 px, ground → centre 240 px, side → centre 100 px) |
| `stairway` | **STAIRWAY** | stone `(70,480,220)`, brick `(330,400,210)`, stone `(590,325,210)`, brick `(850,258,280)` | Four ascending steps left → right (rises 140/80/75/67, gaps 40/50/50); highest platform in the game at y = 258 |
| `floating-isles` | **FLOATING ISLES** | stone `(80,470,230)`, brick `(360,365,200)`, brick `(720,365,200)`, stone `(970,470,230)` | Four separate islands: low outer pair (rise 150) and high inner pair (rise 105 from the outer islands, 50 px gaps); 160 px gap between the two inner islands |
| `bridge-ledge` | **BRIDGE LEDGE** | stone `(70,360,230)`, brick `(380,490,520)`, stone `(980,360,230)` | Wide low bridge across the middle (rise 130) with two high side ledges (130 px above the bridge, 80 px gaps); ledges are not reachable from the ground directly (260 px) |
| `sky-garden` | **SKY GARDEN** | stone `(50,430,240)`, brick `(330,320,240)`, brick `(710,320,240)`, stone `(990,430,240)` | Two outer terraces (rise 190) leading to two high inner towers (rise 110, 40 px gaps, 140 px between the towers) |

Geometry rules verified by `rules.test.ts` for every layout: 3–4 platforms, all inside x = 30..1250 and
y = 240..523 (platform bottom < 524, clear of a standing spawn body whose top is 528), no platform overlaps
another or a standing player at either spawn, horizontal gaps and rises used by the reachability graph stay
inside `MAX_JUMP_GAP`/`MAX_JUMP_RISE` (both well under the physical jump: apex ≈ 283 px, and at a 245 px rise a
full jump still travels ≈ 195 px at 275 px/s), and `reachablePlatformIndices(layout)` (BFS from the ground)
reaches every platform.

**Procedural art (`art.ts` + `hero-art.ts`)** — everything except the two Mario/Luigi photo figures is
generated at runtime on canvases, one backdrop per `(season, layout)` pair and one texture per platform:

- Backdrop: season sky gradient with retro bands, seasonal sun/halos/rays, blocky clouds, far and near stepped
  hills, a distant castle (snow-capped in winter), season trees (blossom, palm, maple, pine), layout-specific
  floating `?`/brick blocks and background pipes, seasonal bushes, and seasonal ground (turf with studs and
  flowers, golden autumn turf with fallen leaves, or winter snow over frozen dirt blocks).
- Platforms: stone (grey-blue blocks with LEGO studs) or brick (warm brick courses) with seasonal dressing —
  spring turf + tiny blossoms, summer hot highlights + sprouts/flowers, autumn golden strip + leaf confetti,
  winter snow cap with lumps and icicles.
- Enemies, weapons and FX: turtle, shiitake, Boo + shy Boo, **Bob-omb** (`TEX.bobomb` 120×110 voxel cube with
  fuse rope, plus separate `TEX.bobombKey` cyan wind-up key, additive `TEX.bombGlow` pulse mask, `TEX.boom`
  blocky explosion burst, `TEX.boomRing` dashed ring at exactly 170 px radius, `TEX.scorch` floor decal), sword
  (`TEX.sword` 80×20, held + swung), slash arc, blue star-emblemed power glove (`TEX.glove` 76×72, worn at rest
  and thrust on attack), shockwave, **heart wand (`TEX.wand` 36×44) + blocky pink heart projectile**,
  **golden flower hammer (`TEX.hammer` 96×80, white daisy on a green stem) + petal/flower shockwave**,
  **Bowser's blocky Fire Flower torch (`TEX.flower` 48×64) + orange/yellow fireball projectile (`TEX.fireball`
  36×32)**, **Waluigi's purple/yellow stringed racket (`TEX.racket` 56×84) + whipping racket swing arc
  (`TEX.racketArc` 160×160)**, the hero-facing ground chevron (`TEX.cue` 18×15, tinted per hero), grey
  fizzle/Zzz bits, pixel particle, soft glow, and the seven weather sprites.
- **Peach, Daisy, Bowser & Waluigi (`hero-art.ts`)** are procedural Minecraft-style voxel figures on a 20×32
  grid at 4 px cells (80×128 canvas, displayed 124 px tall to match the Mario/Luigi photo figures' height);
  `HERO_ART`/`HeroArtId`/`drawHeroArt` cover exactly these four procedural heroes. Peach: pink blocky
  gown with lighter/darker pink shading, long blonde hair with highlights, gold three-point crown with a blue
  jewel, blue eyes, blush, white gloves, gold/blue chest brooch, pink shoes. Daisy: orange/amber shorter dress
  with a big white daisy (yellow centre, green leaves) on the skirt and white hem, brown bob hair, gold crown
  with white petals + teal jewel, teal eyes, white gloves, skin-tone legs, orange shoes. Bowser: hulking
  blocky orange body filling the frame, red mane/brows and angry eyes, two cream horns, big tan snout with
  nostrils and fanged mouth, dark-green spiked shell with cream rim/spikes at the shoulders, tan segmented
  belly, black spiked cuffs and clawed feet. Waluigi: tall lanky purple cap with yellow inverted-L Γ emblem,
  dark shirt, purple overalls with yellow buttons, white gloves, long pale face, big pink nose, pointy ears,
  jagged black mustache, long thin purple legs and pointy yellow/purple shoes. All four face the camera and are
  canonically right-facing with dark outlines; the scene flips them horizontally (`flipX = facing < 0`) for
  facing and reuses the normal run/air tilt and tint/sleepy effects, while their held weapon is a separate
  image drawn at the front hand.
- The `public/sprites/mario.png` and `public/sprites/luigi.png` photo figures (source identity: cyan M figure =
  Mario, orange L figure = Luigi; both regenerated canonically **right-facing**, and the photographed glove was
  removed from `luigi.png` so Luigi's only blue glove is the drawn held power gauntlet) are loaded once in
  `preload()` from `/sprites/mario.png` and `/sprites/luigi.png` and drawn 124 px tall with blocky in-world
  nameplates (`MARIO` red, `LUIGI` green, `PEACH` pink, `DAISY` amber, `BOWSER` orange, `WALUIGI` purple, plus
  `P1`/`P2` badge) floating above their heads. Photo sprites stay for Mario and Luigi only; Bowser and Waluigi
  have no photo assets.

## Movement & jump physics

| Constant | Value |
| --- | --- |
| Gravity | 2100 px/s² |
| Run speed | 275 px/s (×0.6 while an attack is active) |
| Jump velocity | −1090 px/s → apex ≈ 283 px, ≈ 0.52 s to apex |
| Coyote time | 100 ms after leaving a ledge |
| Jump buffer | 120 ms (holding jump keeps it topped up, so holding `W`/`↑` auto-hops on landing) |
| Player body | 44×92 px, sprite 124 px tall |
| Frame step cap | 100 ms (`MAX_FRAME_MS`); the clock and combat timers never jump on resume or after a hitch |

## Enemies

| Enemy | Look | Body | Movement | Contact damage | Points |
| --- | --- | --- | --- | --- | --- |
| Turtle (Koopa-style) | Green pixel-brick shell with pale cream rim, yellow blocky head/belly/limbs, big tall white square eyes with dark pupils, heavy brow, green shoes; 100×80 px texture | 64×54 | Walks 64 px/s, hops −810 px/s (≈156 px), gravity + platforms | 1 heart | 30 |
| Shiitake (Goomba-style) | Chunky warm-brown cap with dark-brown blocks, cream spots and tan underside, tan blocky stem, angry brows/pupils, two dark feet; 75×80 px texture | 52×56 | Walks 46 px/s, hops −790 px/s (≈153 px), gravity + platforms | 2 hearts | 20 |
| Boo Phantom | Chunky blocky white voxel ghost (18×17 cells, 100×90 px texture): stepped dome, pale blue-grey right/bottom shading, big dark square eyes with icy blue glints, open dark mouth with two white fangs and a pink tongue, pink cheek blush, stubby side arms, three bottom ghost lobes, baked ghostly glow + tail wisp, plus a soft additive trail particle while active. Distinct from the turtle (green shell) and shiitake (brown cap) by silhouette, colour, face and flight. Second "shy" texture: paler/bluer body, both stubby hands slapped over its face with a closed-eye peek below, blush | 54×54 | **Flies**: no gravity, no platform collisions, capped 58 px/s chase (+hover sway), 150 px/s retreat while shy | 1 heart | 40 |
| **Bob-omb** (rare) | Blocky Minecraft-style wind-up bomb (24×22 cells at 4 px, scaled 1.25× to a 120×110 px texture): dark navy/charcoal voxel cube with stepped edges and a lit top bevel, two tall white rectangular eyes with dark pupils, chunky yellow-orange blocky feet, short fuse rope curling out the top with a spark, and a separate cyan/teal blocky wind-up key (`TEX.bobombKey`) on its top-back that spins and glows while lit. No arms; no shy variant | 58×58 | Waddles 52 px/s toward the nearest living hero with gravity + platform collisions, turns at walls, never hops; no contact windup | **0** (touch does nothing; the blast does 2 hearts) | 50 (defused only) |

### Difficulty & stats table

Difficulty changes enemy **HP only**; contact damage and points are the same on every difficulty.

| Difficulty | Turtle HP | Shiitake HP | Boo HP | Bob-omb HP | Contact damage T / S / B / Bomb | Points T / S / B / Bomb |
| --- | --- | --- | --- | --- | --- | --- |
| EASY | 3 | 2 | 2 | 2 | 1 / 2 / 1 / 0 | 30 / 20 / 40 / 50 |
| NORMAL | 5 | 3 | 4 | 3 | 1 / 2 / 1 / 0 | 30 / 20 / 40 / 50 |
| HARD | 8 | 4 | 6 | 4 | 1 / 2 / 1 / 0 | 30 / 20 / 40 / 50 |

Invariants enforced by `rules.test.ts` for every difficulty: turtle HP is strictly greatest (`turtle > boo >=
shiitake` and `turtle > bobomb`), turtle contact damage < shiitake contact damage, Boo contact damage is 1
heart, Bob-omb contact damage is **0**, Boo pays 40 points, Bob-omb pays **50** (strictly more than every
other type), and the blast hits heroes for 2 hearts and other enemies for 4 HP (enough to KO a Bob-omb on
every difficulty). Every type exists and has HP ≥ 2, harder difficulty never lowers HP and strictly raises it
from easy to hard, and the spawn cadence has no difficulty input. Contact damage can never be changed by
anything other than `CONTACT_DAMAGE`.

### Boo Phantom rules

All tuning lives in `BOO` / `ENEMY_MOTION.boo` in `rules.ts`; steering is the pure helper `booStepVelocity()`.

| Rule | Value / behavior |
| --- | --- |
| Flight bounds (body centre) | x = 56..1224, y = 182..560 (`clampBooPosition`); the whole sprite, HP pips, windup bar and `!` bubble stay on screen, and Boo can never reach the ground (bottom ≤ 587 < ground 620) or leave the arena |
| Target | Nearest **living active** player by Euclidean distance to that player's torso/head aim point `booAimPoint(x, feetY) = (x, feetY − 74)` |
| Chase | Steering speed `min(58 px/s, 3 × distance)` toward the aim point, plus hover sway: `vx += cos(t·0.0021)·14`, `vy += sin(t·0.0031)·9` px/s (phase per Boo). Within 5 px of the aim point it just hovers on the sway. No living player → it hovers in place on the sway |
| Bounds handling | Each frame the next position is clamped with `clampBooPosition` and the Arcade velocity is derived from the clamped step, so sums of steering + sway can never carry Boo out of bounds |
| Platform / gravity interaction | Boo is created as a plain physics sprite outside `enemyGroup`, `allowGravity = false`, never collides with the ground or one-way platforms, and has no collider with them — it floats straight through platforms at torso height. It aims at torso/head height so it regularly comes into sword (110 px), hammer (108 px), glove (95 px) and Waluigi's racket (122 px) reach, and is hit by Peach's heart / Bowser's fireball at chest height, but it is harder to pin than ground enemies because it never lands, never hops, and backs off when hit |
| Facing | Toward the current target's x (flips its texture and wisp tail) |
| Contact windup latch | While a contact windup is running on Boo (and it is not shy) its velocity is set to 0, exactly like ground enemies: step out / hit it / kill it to cancel. A standing player's body top is y = 528, so a Boo latched from above stops at body centre y ≈ 502 (its body spans 475..529, overlapping the player's torso and the attack box at y 512..636) |
| Contact damage | 1 heart, same 650 ms windup / telegraph / 1300 ms i-frames / knockback rules (see below) |
| **Shy after a hit** | Any non-lethal hit sets `shyMs = BOO.shyMs = 850 ms`, clears its contact windups, applies a short 160 ms hit-stop (`staggerMs`), switches to the shy "hands over face" texture, and makes it retreat directly away from its target at `BOO.shySpeed = 150 px/s` (sway muted; straight up if stacked on the target). While `shyMs > 0` contact windups are skipped and reset every frame. When the timer ends it swaps back to the normal texture and resumes chasing with a fresh windup |
| Lethal hit | Normal death path: flip-and-fade tween (rises 52 px, spins 200°, fades over 430 ms), pale-blue/white burst, `+40` floating text to the killer, `hp` 0, body disabled, removed after the tween |
| Depth / visibility | Sprite depth 22 (above player sprites at 20), soft trail depth 19, HP pips depth 23; below attack effects/projectiles (24–26), season chip (40), nameplates (44), `Zzz` bubble (45), floating text (46) and telegraph (60). A latched Boo therefore shows its full face over the player's head band while the player's torso, nameplate and Boo's own lifted telegraph all stay readable |
| Telegraph layout | Boo uses the same `!` bubble, filling bar and orange windup flash as ground enemies, but lifted (`bubbleLift = 132`, `barLift = 86`) so the telegraph sits above the touching player's nameplate band instead of on top of it |
| HP pips | Above damaged Boos only, same 8 px blocky pips as other enemies, light-blue fill (`0x9fd8ff`) |
| SFX | `booAppear()` soft rising "ooo" on spawn puff, `booShy()` descending wail when hit non-lethally, `booPop()` ghostly high sparkle layered over `pop()` on death |

### Bob-omb rules (rare, fuse, blast)

All tuning lives in `BOBOMB` / `ENEMY_MOTION.bobomb` / `CONTACT_DAMAGE.bobomb` / `ENEMY_POINTS.bobomb` in
`rules.ts`; the fuse clock, blast distance and feedback curves are pure helpers there.

| Constant | Value | Meaning |
| --- | --- | --- |
| `BOBOMB.fuseMs` | **5000** | Auto-lit fuse once the Bob-omb is active (after the 450 ms spawn puff, during which it is invulnerable and unlit — `fuseLeftMs` reads `null` — while still counting toward the 6-enemy and 1-Bob-omb caps; see Telegraph below) |
| `BOBOMB.blastRadius` | **170** px | True circle centred on the Bob-omb's body centre (`body.x + body.w/2, body.y + body.h/2`); `isInBlastRadius(bx, by, tx, ty)` counts inside and exactly on the edge as hit and ignores platforms |
| `BOBOMB.playerBlastDamage` | **2** hearts | Every vulnerable hero inside the radius (can hit both at once; sleeping heroes included) |
| `BOBOMB.enemyBlastDamage` | **4** HP | Every other active enemy inside the radius (spawning/invulnerable and dying are skipped) |
| `BOBOMB.knockbackX` / `knockbackY` | **520** / **−360** px/s | Hero knockback radially away from the bomb (horizontal sign of victim − bomb, upward pop) + 180 ms input lock + 1300 ms i-frames; surviving enemies get 0.8×/0.75× of it + `staggerMs = 340` |
| `BOBOMB.spawnChance` | **0.12** | Chance per eligible spawn attempt (strictly `< 0.12`, one injectable `rand()` call) |
| `BOBOMB.minElapsedMs` | **7000** ms | Earliest round time (since scene create, frozen by pause) a Bob-omb may roll |
| `BOBOMB.respawnGapMs` | **12000** ms | Minimum gap after the previous Bob-omb left (the moment it is defused or explodes, not when its 430 ms death tween ends) |
| `BOBOMB.maxAlive` | **1** | At most one Bob-omb spawning or active at a time (a dying one no longer blocks) |
| `BOBOMB.dangerMs` | **1500** ms | Final fuse stretch with the danger ring + `!` bubble |
| Feedback curves | `flashPeriodStartMs 420 → flashPeriodEndMs 90`, `spinStartRadPerSec 2.4 → spinEndRadPerSec 20`, `beepStartIntervalMs 620 → beepEndIntervalMs 110` | Blink period, wind-up key spin speed and fuse-beep interval all accelerate with `fuseProgress()` |

- **Rarity picker (`pickSpawnType(live, last, rand, state)`):** on every normal cadence attempt (when the arena
  has < 6 live enemies) the spawner first checks `bobombSpawnEligible({ elapsedMs, bobombAlive, sinceBobombLeftMs })`
  — no Bob-omb alive (`live.bobomb === 0`), `elapsedMs ≥ 7000`, and either none has ever left (`Infinity`) or
  `elapsedMs − lastLeft ≥ 12000`. Only when eligible is `rand()` called (exactly once): a roll `< 0.12` returns
  `'bobomb'`; any other roll (or a non-finite roll) falls through to the unchanged base picker
  `pickEnemyType(live, last)` (`[turtle, mushroom, boo]`, missing-type forcing, Boo cap 2). Ineligible attempts
  never call `rand()` and never return `'bobomb'`. A natural Bob-omb never spawns as part of the opening pair,
  does not update `lastSpawnType` (the base rotation continues from where it was), and fills one of the 6 enemy
  slots while spawning/active. Because the 6-enemy cap check happens before the roll, an arena that is already
  full simply retries 450 ms later (no roll is consumed). Expected sightings: roughly 1–2 in a 60–120 s round
  during active play, never every wave.
- **Movement:** once active it joins `enemyGroup` (gravity + ground/platform colliders + world bounds), waddles
  at **52 px/s** toward the nearest living hero (nearest by horizontal distance, hero-agnostic, sleepy heroes
  included), stops within 10 px, patrols in its facing when nobody is alive, rebounds at arena walls and drops
  off one-way platforms toward its target. It never hops (`hopVelocity = 0`); a small waddle tilt and key bob
  are purely visual. Non-lethal hits knock it back/stagger it like a ground enemy and it keeps burning.
- **Contact = 0:** touching a Bob-omb starts no windup and deals no damage (`updateContacts` skips it; `contact`
  in the snapshot stays 0). It has no contact telegraph at all.
- **Auto fuse:** the fuse lights when the puff telegraph ends (`lightBobombFuse` → `fuseLeftMs = 5000`,
  `fuseClockMs = 0`, `sfx.ignite()`, spark emitter on). Every scene frame `advanceFuse(fuseLeftMs, dt)` subtracts
  the clamped frame delta, floors at 0 and reports `exploded` on the step that reaches 0. Pause, focus-loss
  auto-pause and engine pause freeze the fuse (scene paused, no update), round end stops `update()` before any
  enemy ticks, and destroy removes the Bob-omb with the scene. Fuse beeps (`sfx.fuseBeep(urgency)`) play on an
  accelerating interval (`fuseBeepIntervalMs`), all through the fail-safe WebAudio synth.
- **Fuse visuals:** the body gets an additive red → white-hot blocky pulse (`TEX.bombGlow`, depth 16) whose
  blink period speeds up from 420 ms to 90 ms, plus white-hot `setTintFill` sprite flickers in the last ~22 %
  of the fuse; the cyan wind-up key spins from 2.4 to 20 rad/s with a pulsing additive cyan glow (key depth 17,
  glow 16, above the ground sprite 15 / HP pips 16 and below players 20 / held weapons 21); a blocky fuse-spark emitter (depth 23)
  spits white/yellow/orange pixels from the fuse tip. In the final **1500 ms** (`isFuseDanger`) the WARN layer
  (depth 60 — above players 20, Boo 22, projectiles 24–26, bursts 30, chip 40, nameplates 44, `Zzz` 45 and
  floating text 46, same layer as contact telegraphs which a Bob-omb never uses) draws a pulsing, blinking
  blocky dashed **danger ring at exactly the true 170 px blast radius** around the bomb's physics-body centre
  plus a pulsing `!` warning bubble above the bomb. A small fuse bar (46×8 px, green → yellow → red-orange as
  the remaining fuse shrinks) sits above the bomb the whole time it is lit; damaged Bob-ombs also show the
  standard HP pips (orange fill `0xffb52e`, depth 16).
- **Destroyed before the fuse = DEFUSED (safe + points):** any weapon damage (Mario sword, Luigi glove, Peach
  heart projectile, Daisy hammer, Bowser fireball, Waluigi racket) that reduces HP to 0 first runs the normal
  death path: `cancelBobombFuse()`
  clears the fuse, stops the spark and records `lastBobombLeftMs = elapsedMs`; the Bob-omb dies with the normal
  burst + flip-and-fade (key/glow fade with it), **NO explosion, NO blast damage, NO danger ring** and never
  explodes later. The killer gets `pointsForKill('bobomb', 'weapon') = +50` (`score[killer]`, HUD, name colour)
  with a floating `DEFUSED! +50` label. All six weapons work: Daisy's hammer and Bowser's fireball (2 dmg
  each) one-shot an EASY Bob-omb (HP 2); NORMAL (3) and HARD (4) need more hits; Peach's heart, Waluigi's
  racket (1 dmg) and every melee swing hit it once / per swing and projectiles despawn on hit as usual (no
  double hit / no re-hit of a dying Bob-omb); a sleepy hero's attacks fizzle as usual.
- **Explosion at fuse 0 (`explodeBobomb`):** fires once (guarded by `exploded`, `state === 'active'` and the
  round not ended; round end is checked at the top of `update()` so a clock hitting 0 in the same frame wins
  and nothing explodes after `finish`). The bomb is removed immediately with **0 points to either player**
  (`pointsForKill('bobomb', 'blast') = 0`). Then, using physics-body centres:
  - **Heroes:** for each of the two active heroes, skip if dead, if `invulnMs > 0` or `spawnInvulnMs > 0`
    (hit i-frames / spawn invulnerability spare them), or if outside 170 px. Otherwise `applyBlastDamage`:
    −2 hearts, `invulnMs = 1300`, `hurtLockMs = 180`, active swing cancelled, **all contact windups on that
    hero cleared**, velocity `(±520, −360)` away from the bomb, hurt SFX/shake/burst/`-2` float, and normal
    KO/respawn if HP reaches 0. Both heroes can be hit at once; sleeping heroes are hit too.
  - **Other enemies:** snapshot of all active enemies except the bomb itself (a debug-spawned second Bob-omb
    is a normal victim) inside 170 px loses 4 HP. If HP reaches 0 → `killEnemy(enemy, null, 'blast')`:
    normal death burst/flip-and-fade, **no points to anyone**, no `+points` float, and a blast-killed Bob-omb
    never explodes (its fuse is cancelled/never triggered → no chain reactions). Survivors (e.g. HARD turtle
    8→4, HARD Boo 6→2) flash, float `-4`, get knockback + `staggerMs = 340` (Boo goes shy `shyMs = 850`,
    stagger 160, contact windups cleared, `booShy()` SFX instead of knockback). Spawning and dying enemies
    are skipped. Blast distance ignores platforms (pure circle distance).
  - **Visuals/FX:** `TEX.boomRing` expands to scale 1 where its dashes sit at exactly 170 px, then fades
    (depth 64); a white-hot additive flash + `TEX.boom` blocky pixel burst scales up and fades (depth 63);
    30 fire-coloured chunks + 24 dark blocky smoke chunks burst via delta/tween-driven emitters; a floor scorch
    decal (`TEX.scorch`, depth 6) fades over 800 ms; `BOOM!` floats at depth 46; 200 ms screen shake + short
    flash; `sfx.explode()`. Every effect is a Phaser tween or `delayedCall`, so pause freezes it and
    `shutdownScene()` (killAll tweens + removeAllEvents + removeAllEnemies) removes it on round end, Quit,
    Play Again and destroy — no lingering timers/listeners, no explosion after results/destroy.

### Spawning

- **Opening pair:** after a 900 ms start delay one turtle and one shiitake spawn with a white puff telegraph
  (semi-transparent flicker for 450 ms; they cannot be hit or hurt during the telegraph). `lastSpawnType` is set
  to `'mushroom'`.
- **Cadence:** after that a new enemy arrives every **1700–2300 ms** (`nextSpawnDelay`, same on every
  difficulty) while fewer than **6** enemies are alive (spawning + active). If no valid spot exists the spawn
  retries 450 ms later without changing the cadence rhythm. A full arena also retries every 450 ms.
- **Rotation bag (`pickEnemyType(live, last)`):** the cycle order is `[turtle, mushroom, boo]` starting after
  the last spawned type. Boo is excluded from the allowed list while 2 Boos are alive (`SPAWN.maxBoos = 2`).
  If any allowed type is missing from the arena, the first missing type in that rotation order is forced;
  otherwise the next allowed type in rotation is picked. Because the opening pair sets `last = 'mushroom'` and
  no Boo is alive, **the first cadence pick is always a Boo** (observed naturally at ≈ 2.7–3.2 s after the round
  starts). With a full arena the steady rotation is turtle → mushroom → Boo → turtle → …; once Boos drop below
  2 they are eligible again, and if none is alive Boo is forced back in at the next cadence tick. The rotation
  bag is `ROTATION_TYPES = [turtle, mushroom, boo]`; a `bobomb` count passed in `live` is ignored by
  `pickEnemyType`.
- **Rare Bob-omb roll:** every cadence attempt with a free slot calls `pickSpawnType(counts, lastSpawnType,
  Math.random, { elapsedMs, bobombAlive: counts.bobomb > 0, sinceBobombLeftMs: lastBobombLeftMs === null ?
  Infinity : elapsedMs − lastBobombLeftMs })` first. Eligible + roll < 0.12 → `'bobomb'` (spawned on a
  ground/platform spot like turtle/shiitake with the same 450 ms puff telegraph; fuse unlit until active;
  `lastSpawnType` unchanged); otherwise the base rotation above runs exactly as before. Never in the opening
  pair, never before 7 s, never more than 1 spawning/active at once, never within 12 s of the previous one
  leaving. When the arena is full (`live >= 6`) the attempt just retries 450 ms later (no roll).
- **Ground/platform spots (turtle, shiitake, bobomb):** candidate points every 20 px on the ground (`x = 80..1200`) and
  on every platform top of the chosen layout (`x = p.x+36 .. p.x+p.w−36`). A point is valid only if it is
  ≥ **180 px** horizontally from both active player anchors (a living player's x, or the hero's side spawn x
  for a knocked-out player) and not within 100 px horizontally / 80 px vertically of another living enemy.
- **Air spots (Boo):** `airSpawnCandidates(layout)` is the grid `x = 100..1180` step 40 ×
  `y ∈ {200, 260, 320, 380, 440, 500}` (Boo body centre). A point is kept only if a body-sized box padded by
  `BOO.spawnPad = 20 px` (47 px half-extents) does **not** overlap any platform, and the point stays inside the
  flight bounds with margin (y 200..500 guarantees the telegraph, `!` bubble and HP pips fit on screen).
  `pickAirSpawnPoint` then applies the same ≥ 180 px player-anchor rule and ≥ 100 px / 80 px enemy rule, and
  returns `null` when nothing is valid (the spawner retries 450 ms later). Every layout has ≥ 12 valid air
  points.
- **Telegraph:** Boo spawns in `'spawning'` state: body disabled (not hittable, no contact), sprite flickers
  semi-transparent for 450 ms with a pale-blue puff burst and `booAppear()`, then bursts into `'active'` and
  starts its trail emitter. Spawning Boo counts toward both the 6-enemy cap and the 2-Boo cap.
- **Telegraph (Bob-omb):** same 450 ms puff as turtle/shiitake (white/yellow/cyan burst, `puff()` SFX); body
  disabled (not hittable, no contact), `fuseLeftMs` is `null`, key dim and still, and it already counts toward
  the 6-enemy cap and the 1-Bob-omb cap. On turning active the fuse lights and the key starts spinning.

### Behavior (ground enemies)

- **AI:** walks toward the nearest living active player (nearest by horizontal distance), turns at the arena
  edges, patrols when nobody is alive, takes its first hop after 0.7–2.1 s (random per spawn) and then hops
  every 1.6–2.9 s, hops quickly when its target is on a platform above, and walks off a ledge when its target
  stands directly below. Gravity and world/platform collisions apply; they never leave the arena. Targeting is
  hero-agnostic: whichever active hero is nearest (including while sleepy). **Bob-omb** shares the chase,
  gravity/collisions, edge turning and ledge drops but never hops and never starts a contact windup; its
  auto-fuse ticks in the same loop before stagger/AI, so being knocked back never pauses the countdown.
- **Windup latch:** while a contact windup is running on an enemy it stops walking and hopping and wiggles
  in place, so stepping out of its body cleanly cancels the windup.
- **Feedback:** waddle tilt, facing flip, white fill flash on hit, knockback + stagger, orange multiply tint
  flash during windups, segmented HP pips above damaged enemies, floating damage/point numbers, burst
  particles, flip-and-fade death. Enemies at 0 HP stop dealing/taking damage immediately.

## Contact windup (core rule)

Implemented in `advanceContactWindup()` (`rules.ts`) and driven from `updateContacts()` using Arcade body
rectangles, never collider callbacks. It applies identically to turtle, shiitake and Boo (Bob-omb is excluded:
contact damage 0, no windup, `contact` stays 0):

1. For each active enemy × each of the two active players, overlap counts only when the player is alive, has no
   hit i-frames, no spawn invulnerability, and — for Boo — is not shy (`shyMs === 0`).
2. While overlapping, that pair's windup grows by the frame delta; it triggers once it reaches **650 ms**.
3. Any frame without overlap (player stepped away, enemy died/knocked away or turned shy, player became
   invulnerable, dead or respawning) resets that pair's windup to 0. Partial windups never persist.
4. On trigger: subtract the enemy's contact damage (turtle 1, shiitake 2, Boo 1 heart) from the player, reset
   all windups on that enemy, knock the player away (`±430` px/s x, `-350` px/s y, 180 ms input lock) and
   grant 1300 ms of invulnerability with blinking. At 0 HP the player dies and respawns (see above).
5. After i-frames end, renewed contact starts a brand new 650 ms windup.

Telegraph: the enemy wiggles, flashes orange, and shows a blocky `!` speech bubble plus a 54 px blocky bar
that fills over 650 ms (yellow until 55 %, then red-orange); the touching player also pulses warm tint. The
telegraph layer (bubble + bar, all enemies' graphics) is drawn at depth 60 — above sprites (14–26,
including Boo at 22 and projectiles 24–26) — nameplates (44), `Zzz` bubble (45), floating text (46) and burst
particles (30) — so it is never hidden. The bubble is raised clear of the nameplate band and shifted 30 px
toward the enemy's outer shoulder, away from the player it is winding up on (the progress bar stays centred
over the enemy; for Boo both bubble and bar are lifted further, see the Boo table). Nameplates sit on top of
sprite art; when both active players stand within 84 px of each other the **right-side hero's** plate glides
30 px higher so both names stay readable (regardless of which hero is on the right).

## Failure fallback

If Phaser or the scene chunk fails to load (offline, blocked chunk, syntax/init error), `boot()` catches it,
tears down audio/listeners and shows a mount-local blocky error card inside the 16:9 stage: "GAME FAILED TO
START — The blocky brawl could not load. Check your connection, then click QUIT above to return to the menu
and try again." No canvas is created on that path, the card has `role="alert"` and `data-boot-error="true"`,
and it is removed by `destroy()` (QUIT) or Play Again. A `console.error('[platformer] failed to start', …)`
is logged for diagnostics only. The card sits at `z-index: 4`, below the engine's pause overlay
(`z-index: 5`), so pressing `P` while the card is shown still opens the pause menu above it: RESUME returns
to the card and END ROUND exits to the lobby.

Browsers cache a rejected dynamic `import()` for the lifetime of the document, so a plain retry would keep
failing without touching the network again. `loadBootModules()` therefore remembers the failed chunk URL
from the import error message (Chromium/Firefox include it) and, on the next Start, re-imports that chunk
under a cache-busted `?retry=<timestamp>` URL. Once a boot succeeds that remembered URL is cleared and every
later Start tries the plain bundled import first. Because Chromium keeps the rejected URL cached for the life
of the document, that plain attempt can reject without any network request; the loader then falls back
silently (no error card, no console error) to the cache-busted URL of the chunk it already recovered, so the
round still boots. After a page reload (fresh module map) Start requests the plain `scene-*.js` chunk again.
Browsers that do not cache rejected imports load the plain chunk on the next Start. Verified in the
production build: blocking `/assets/scene-*.js` shows the fallback, QUIT returns to the lobby, unblocking
and pressing START boots the game normally without a page reload, and later Starts keep working. Limit: if
the Phaser vendor chunk itself never loaded, the browser keeps that rejection cached — the fallback card
still appears, but a full page reload may be needed before a new Start can boot.

## Pause, resume, teardown

- `pause()` sets a flag and pauses the Phaser scene (`game.scene.pause('brawl')`), freezing updates (so the
  weather, intro tweens, enemy AI, Boo flight, projectiles, sleepy idle timers, Zzz tweens/particles,
  held-weapon poses and ground facing cues, timers and contact windups all stop — and a lit Bob-omb's fuse
  (`fuseLeftMs` / `fuseClockMs`), danger
  ring/blink/bob clocks, key spin, fuse beeps, spark emitter and explosion FX tweens all freeze too), physics,
  tweens and the round clock. Double calls are ignored. The
  wrapper only asks Phaser to pause/resume when the scene is in a valid state (`sys.isActive()` /
  `sys.isPaused()`); if pause arrives before the scene exists or while it is still being created, it is
  applied from `onReady` or the next microtask, after Phaser has marked the scene RUNNING — so no "Cannot
  pause non-running Scene" warning is logged and the clock never ticks before the pause lands.
  `BrawlScene.update()` also returns immediately while the external pause flag is set, as a safety net for
  that boot window. The scene's `PAUSE` event clears the held-key set.
- `resume()` resumes the same scene; the clock and all timers (including sleepy idle timers) continue from the
  paused values (frame delta is clamped, so there is no catch-up jump). Keys do not count as held until
  pressed again after resume.
- `destroy()` is idempotent: removes the window capture listeners, keyup listener, blur listener and scene
  pause listener, kills tweens/timers (so no pending Bob-omb blast, burst-emitter cleanup or `BOOM!`/scorch
  tween can fire after results/Quit/destroy), removes enemies (and Boo trail emitters, Bob-omb key images,
  glow masks and fuse-spark emitters; a fused Bob-omb is simply removed, never exploded), destroys all in-flight
  projectiles (and their trail emitters), Zzz bubbles, held weapons and ground facing cues, destroys weather sprites, destroys the Phaser game
  with `game.destroy(true)`, removes Phaser's leaked visibility listener and restores the
  `window.onblur`/`window.onfocus` handlers it overwrote (see next bullet), closes the synthesized audio
  context, and deletes `window.__platformerDebug` when it belongs to this instance. Play Again starts a
  brand-new instance in the same mount immediately (fresh season/layout roll, fresh textures keyed by season +
  layout, fresh roster).
- **Phaser 3.90 visibility-listener cleanup:** Phaser's `VisibilityHandler` adds
  `document.addEventListener('visibilitychange', onChange, false)` (vendor-prefixed fallbacks or `'pause'` on
  old browsers) and overwrites `window.onblur`/`window.onfocus` inside `Game.start()`, and removes/restores
  none of them on `game.destroy(true)` — every round would otherwise leak one document listener and keep the
  destroyed game's closure alive through `window.onblur`. `Game.start()` runs asynchronously (after Phaser's
  three built-in textures finish decoding), so `index.ts` wraps `document.addEventListener` for that boot
  window only, right around `new Phaser.Game(...)`:
  - the wrapper records any `visibilitychange` (or vendor/`pause` fallback) listener Phaser registers on
    `document` and immediately restores the original `document.addEventListener`; the native `add` is still
    forwarded, so Phaser works normally;
  - a microtask queued from the wrapper (after `Game.start()` returns) records the `window.onblur` /
    `window.onfocus` handlers Phaser installed;
  - the wrapper is guaranteed to be restored even if nothing is captured: on the game's `ready` event (next
    microtask, right after `start()`), after a 1.5 s safety timeout, in `teardown()` after a failed boot, and
    when the instance is destroyed mid-boot;
  - `teardown()` removes every captured listener with `document.removeEventListener(type, listener, false)`
    (idempotent) and restores the previous `window.onblur`/`window.onfocus` only if they still point at this
    game's handlers.
  Net effect: `document` carries exactly the engine's one `visibilitychange` listener in the lobby and two
  while a round is live (engine + Phaser); Quit/Play Again always returns to one and never grows across
  repeated rounds, and dispatching a synthetic `visibilitychange` after teardown is harmless.

## Audio

`sfx.ts` is a tiny WebAudio synth (square/triangle/sine blips + band-passed noise bursts) at low volume:
jump, sword slash, glove whoosh, heart-wand twinkle (`wand()`), flower-hammer thud (`hammer()`), Bowser's
fireball roar (`fire()`), Waluigi's racket swish (`racket()`), sleepy attack fizzle (`fizzle()`), hit, kill pop,
Boo appear / shy wail / Boo pop, Bob-omb fuse ignite hiss
(`ignite()`), accelerating fuse beep (`fuseBeep(urgency)`), Bob-omb explosion boom (`explode()`), hurt, respawn,
spawn puff, last-10-seconds tick and time-up jingle. No audio files and no Phaser sound manager (`audio: { noAudio: true }`).
`AudioContext` is created lazily on the first sound, every call is try/catch guarded, and `close()` runs on
destroy. If audio is blocked the game plays silently.

## Dev-only debug hook

Only in dev builds (`if (import.meta.env.DEV)`) and removed on destroy; never present in `npm run build`
(grep of `dist/assets/*.js` for `__platformerDebug` / `__minigameDebug` finds nothing). `window.__platformerDebug`
drives the real code paths:

| Method | Behavior |
| --- | --- |
| `snapshot()` | While live: `{ phase: 'playing' \| 'paused' \| 'ended', paused, ended, timeLeftMs, elapsedMs, score, hp, maxHp, players, projectiles, enemies, liveEnemies, initialSpawnDone, nextSpawnMs, blastRadius, bobomb: { fuseMs, blastRadius, playerBlastDamage, enemyBlastDamage, spawnChance, minElapsedMs, respawnGapMs, maxAlive, lastLeftElapsedMs }, resolvedSeason, layoutId, layoutName, leftHero, rightHero, activeHeroes, sides: { left, right }, heroControls, difficulty, durationSec, points: { turtle, mushroom, boo, bobomb } }`. `score`/`hp`/`maxHp` always have all six hero keys (inactive heroes are 0). `players` holds only the **two active heroes**, each `{ id, x, y, vx, vy, grounded, alive, hp, maxHp, score, facing, side, tag, depth, respawnMs, invulnMs, spawnInvulnMs, attacking, attackCooldownMs, idleMs, sleepy, weapon, texture, flipX, heldVisible, heldTexture, heldX, heldY, heldDepth, heldFlipX, heldAngle, heldAlpha, facingCueX, facingCueVisible }` (`texture` is the body sprite key, e.g. `brawl-hero-bowser` / `brawl-hero-waluigi`; `heldTexture` is `brawl-fire-flower` for Bowser and `brawl-racket` for Waluigi). Held-weapon QA fields mirror the live Phaser image: `flipX` is the body sprite's `flipX`, `heldVisible`/`heldTexture`/`heldX`/`heldY`/`heldDepth` (21)/`heldFlipX`/`heldAngle`/`heldAlpha` are the always-held weapon image, and `facingCueX`/`facingCueVisible` are the ground facing chevron's world x and visibility (hidden while dead). `projectiles` lists in-flight hero projectiles (Peach's hearts, Bowser's fireballs): `[{ id, owner, texture, x, y, vx, vy, ageMs, dir, depth }]` (`texture` is `brawl-heart` or `brawl-fireball`). `enemies: [{ id, type, hp, maxHp, x, y, state, facing, flying, shyMs, depth, fuseLeftMs, contact: { mario, luigi, peach, daisy, bowser, waluigi } }]`; `fuseLeftMs` is the remaining fuse in ms for an active Bob-omb and `null` for every other enemy, while a Bob-omb is still in its spawn puff, and once it is dying/removed. `blastRadius` mirrors `BOBOMB.blastRadius` (170); `bobomb.lastLeftElapsedMs` is the scene time (frozen by pause) when the previous Bob-omb was defused or exploded (`null` until one has left). `heroControls` has entries for the two active heroes only: `{ side, tag, move, jump, attack }`. `idleMs` stays 0 while `elapsedMs < INTRO_BANNER_MS` (intro grace); `sleepy` is `idleMs >= 2500` (first true ~4000 ms after scene start if never active). `elapsedMs` is scene time (freezes on pause) and can be used to check the grace/onset timing. Before the scene is ready (or after destroy) it returns `{ phase: 'booting' \| 'destroyed', paused, ended, resolvedSeason, layoutId, layoutName, leftHero, rightHero, sides }` — season/layout/roster are already resolved at round creation |
| `spawnEnemy(type, x?, y?)` | Spawns an immediately active enemy (no telegraph, bypasses the caps). For `'turtle'` / `'mushroom'` / `'bobomb'`: `x` defaults to 640, `y` is the surface (feet) or the layout surface under `x`. A debug-spawned `'bobomb'` starts active with its full 5000 ms fuse already lit (`fuseLeftMs = 5000`); it still counts toward the 6-enemy and 1-Bob-omb caps, so the natural spawner will not roll another Bob-omb while it lives. For `'boo'`: `(x, y)` is its flight position (body centre), default `(640, 280)`, clamped with `clampBooPosition` to x 56..1224 / y 182..560. Returns its numeric id. `depth` in the snapshot is the sprite's render depth (players 20, ground enemies 15, Boo 22, projectiles 25) so QA can assert layering. |
| `damageEnemy(id, amount, byPlayer)` | Applies damage through the real hit/kill path (hit flash, Boo shy retreat, knockback, death, kill points to `byPlayer`, HUD). Returns `false` if the enemy is missing/not active or `byPlayer` is not one of the two active heroes. Killing a Bob-omb this way is a real defuse: `+50` to `byPlayer`, no explosion. |
| `setEnemyFuse(id, ms)` | **QA only:** overwrites an active Bob-omb's remaining fuse with `clamp(round(ms), 0, 5000)` and restarts its beep timer (so `0` explodes on the next frame, `1500` jumps straight to the danger ring). Returns `false` for non-Bob-ombs, inactive/dying Bob-ombs, non-finite values, or once the round has ended. |
| `placePlayer(player, x, y?)` | Moves a living active player to `x` on the surface of the chosen layout under it (or at `y`) with zero velocity. Returns `false` for inactive heroes. |
| `clearInvuln(player)` | Zeroes hit i-frames and spawn invulnerability for deterministic contact tests (active heroes only). |
| `setPlayerHp(player, hp)` | Sets a living active player's hearts to the clamped value `0..maxHp` and pushes the HUD. Setting `0` only sets HP to 0 — it does **not** knock out, burst or respawn the player (use enemy contact for real KOs). |
| `setTimeLeft(ms)` | Overwrites the round clock; the next frame continues counting down from there. |

Note: `placePlayer` does not count as movement input, so a hero left standing after debug placement still
falls asleep after 2500 ms unless a movement/jump key is pressed.

Examples:
`__platformerDebug.spawnEnemy('turtle', 300, 620); __platformerDebug.placePlayer('peach', 260, 620)` puts
Peach in contact with a fresh turtle on the ground; `snapshot().enemies[0].contact.peach` climbs from 0 to 650
and `hp.peach` drops from 5 to 4 about 650 ms later.
`__platformerDebug.spawnEnemy('boo', 292, 546)` puts an active Boo at torso height 70 px in front of the left
spawn (e.g. Mario at x = 220): holding `F` drops its HP by 1 per sword hit and sets `shyMs = 850`; killing it
awards `+40`. With Peach (P1) at x = 220 holding `F`, a heart spawns at `(250, 558)` and flies right at
620 px/s; with swapped sides (Peach on right keys), `Numpad0` fires left from x = 1060.
`__platformerDebug.spawnEnemy('bobomb', 480, 620)` with a hero at x = 600 puts a lit Bob-omb (5000 ms fuse) in
range of that hero; `setEnemyFuse(id, 400)` makes it explode in ~0.4 s: the hero inside 170 px of the blast
centre loses 2 hearts, an enemy inside loses 4 HP and pays nobody, and the Bob-omb itself adds 0 points.
Killing the same Bob-omb with weapons before the fuse ends pays the killer `+50` and never explodes.

## Files

| File | Role |
| --- | --- |
| `rules.ts` | Pure constants + helpers (no Phaser): arena, layouts (`LAYOUTS`, `pickLayout`, jump/reachability graph), physics, weapons for all six heroes (`WEAPONS`, `HEART_PROJECTILE`, `FIREBALL_PROJECTILE`, `spawnProjectile`, `advanceProjectile`, `projectileRect`), always-held weapon mount data + pose helper (`HELD_WEAPONS`, `HeldWeaponSpec`, `HeldPoseInput`, `heldWeaponPose`, `FACING_CUE`), sleepy rule (`SLEEPY_IDLE_MS`, `SLEEPY_HINT_MS`, `INTRO_BANNER_MS`, `hasActiveInput`, `advanceIdle`, `isSleepy`), enemy stats/difficulty table (turtle, shiitake, Boo, bobomb; `ENEMY_TYPES`, `ROTATION_TYPES`), Boo tuning + `booStepVelocity`/`booAimPoint`/`clampBooPosition`, Bob-omb tuning `BOBOMB` + `isInBlastRadius`, `advanceFuse`, `fuseProgress`, `isFuseDanger`, `fuseFlashPeriodMs`, `fuseFlashOn`, `fuseSpinRadPerSec`, `fuseBeepIntervalMs`, `pointsForKill`, `blastDirectionX`, `bobombSpawnEligible`, `pickSpawnType`, seasons (`SEASON_INFO`, `resolveSeason`, `roundIntro`, `stageChipLabel`), spawn rules (ground + air candidates, `pickEnemyType` rotation/cap, `pickSpawnType` rare Bob-omb roll), side spawns (`SIDE_SPAWNS`, `spawnXForHero`, `playerSpawn`), input sides (`SIDE_KEY_CODES`, `GAMEPLAY_KEY_CODES`, `sideInput`, `heroInput`, `heroTag`), contact windup, attack hitbox geometry, clock helpers, `heroMap`, `initialHud`. |
| `rules.test.ts` | Vitest unit tests for every pure rule above (98 tests, incl. held-weapon pose/mirroring/facing-cue tests, Bowser fireball + Waluigi racket specs/balance and procedural hero-art grid checks). |
| `hero-art.ts` | Procedural Peach, Daisy, Bowser & Waluigi voxel figures (20×32 grid, palettes, `HERO_ART`, `HeroArtId`, `drawHeroArt`). |
| `art.ts` | Runtime canvas textures: seasonal/layout backdrops, seasonal platform dressing, turtle, shiitake, Boo + shy Boo, Bob-omb + key + glow mask + explosion burst + blast ring + scorch decal, soft glow, sword, slash, glove, shockwave, Peach/Daisy/Bowser/Waluigi hero textures, wand, heart, flower hammer, flower shockwave, Fire Flower torch, fireball, racket, racket swing arc, facing-cue chevron (`TEX.cue`), Zzz particle, weather sprites. |
| `sfx.ts` | WebAudio synth, no files, fail-safe (incl. wand, hammer, fire, racket, fizzle, Boo appear/shy/pop, Bob-omb ignite/fuse beep/explosion). |
| `scene.ts` | `BrawlScene` (Phaser.Scene): chosen layout/season world, backdrop + weather, intro banner + stage chip, input (capture-phase physical codes, modifier-chord guard), active-roster player creation (6 heroes, per-hero sprite/weapon texture maps, name colours, FX), side-based spawns/respawns, always-held weapon + ground facing cue (`HELD_DEPTH = 21`, `CUE_DEPTH = 14`, `applyHeldPose`), per-hero attacks + generic `spawnHeroProjectile`/`projectileLook`/`projectileImpactFx` for Peach heart and Bowser fireball, Waluigi racket arc, sleepy idle/fizzle/feedback, Boo flight/shy/depth, Bob-omb waddle/auto-fuse/fuse UI/defuse/blast, enemies, contact windups, visuals, debug methods. |
| `index.ts` | `platformerGame` definition + `create(ctx)` wiring (resolves season + layout once per round, copies roster), Phaser 3.90 visibility-listener/global capture and cleanup, pause/resume/destroy, boot-failure fallback card, dev hook, lazy Phaser import. |
| `docs/PLATFORMER.md` | This document. |

## Tests

```sh
npm run typecheck   # tsc --noEmit
npm run test        # Vitest: engine config/registry tests + 98 platformer rules tests
npm run build       # tsc --noEmit && vite build (no debug hook in the bundle)
npm run dev         # Vite dev server on :5173
```

`src/engine/registry.test.ts` imports the platformer definition in Node (no DOM), so `index.ts` must not
statically import `phaser` or `./scene`; `create()` loads both with dynamic `import()` inside the browser.
`rules.test.ts` covers: difficulty/HP/damage/points tables and invariants for all four enemy types incl. Boo
and Bob-omb (turtle HP strictly greatest, turtle contact < shiitake, Boo 1 heart / 40 pts, Bob-omb 0 contact /
50 pts highest / 2-3-4 HP, blast 2 hearts / 4 HP), the flying flag and motion tuning (Bob-omb 52 px/s, no
hops), Boo bounds/aim/steering/shy rules, contact windup timing, attack hitbox geometry,
weapon specs and balance for all six heroes (sword, glove, Heart Wand, Flower Hammer, Bowser's Fire Flower,
Waluigi's Racket; melee Boo reach, racket longest reach, fireball 2 dmg/650 ms/520 px/s/650 ms/~338 px and
kill-speed/DPS invariants), procedural hero-art grids (4 procedural heroes, 20×32 Bowser/Waluigi, palette
coverage, colour identity),
always-held weapon pose helper (mounts/attack anim for all 6 heroes, rest weapon in front, exact left/right mirroring
across all attack/sleepy/sway/air poses, strike reaches forward and clears the ground, rest return + phase clamps,
sleepy droop, walk sway + air tilt, facing-cue offset, Bowser/Waluigi attack keyframes and wide racket arc), projectile spawn/advance/expiry/arena-exit/hitbox helpers for hearts and fireballs (hits ground enemies, Bob-omb and Boo at torso height, both
facings), the sleepy helpers (`hasActiveInput` truth table incl. opposite-direction cancel, `advanceIdle`/`isSleepy` cap/resets/bad inputs/custom limit, A+D+attack exploit, `INTRO_BANNER_MS` grace/onset timing), the
Bob-omb fuse helpers (`advanceFuse` countdown/cap/never-negative/explode-at-0/bad inputs, `fuseProgress`,
`isFuseDanger` 1500 ms window, accelerating flash period / spin speed / beep interval monotonicity,
`isInBlastRadius` inside / edge / outside / diagonal / bad inputs, `blastDirectionX`, `pointsForKill` weapon
vs blast = 0), rare-spawn rules (`bobombSpawnEligible` truth table, `pickSpawnType` 0.12 threshold, RNG
called only once when eligible and never when ineligible/alive/in-gap, fallback to base rotation + missing-type
forcing + Boo cap, deterministic seeded 20 000-roll rate ~12 % and 0 % before 7 s, simulated 120 s round with
≥ 12 s gaps), season
resolution (fixed vs random fairness) and copy, layout count/uniqueness/bounds/non-overlap/reachability/jump
limits, `pickLayout` uniformity, ground and air spawn candidates/pickers, the enemy rotation bag (ignoring
Bob-omb counts) and Boo cap,
side-based spawn/respawn mapping for every roster (incl. Bowser/Waluigi and swapped configurations), key-code
tables and 6-hero input mapping (all 30 rosters, `Numpad0` attack, Ctrl not mapped), clock helpers and 6-key
`initialHud` for every roster. Engine tests cover presets, roster validators, `pickHero` auto-swap
(brute-forced over every roster/pick), `getSides`/`getHeroForSide`/`getSideForHero` (null for inactive)/
`getActiveHeroes`, `getWinner`/`sanitizeResult`/`makeResult` active-only winners with inactive heroes zeroed,
`formatTime`, and registry metadata/controls for all six heroes.
