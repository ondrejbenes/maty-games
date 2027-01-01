- search for ghosts using flashlights, chase and catch them
- ghosts speed up when under light
- difficulty -> light beam angle, ghost max speed
- single round, configurable len (1, 2, 4 min)
- no combat

---

# Implementation notes (Ghost Hunt, `src/games/ghost-hunt/`)

## Summary

Ghost Hunt is the fifth registered minigame (`registry` order: `platformer`, `little-houses`,
`gold-mountain`, `mushroom-hunt`, `ghost-hunt`) and the first to declare a custom round-length list
(`roundLengthOptions: [60, 120, 240]` → lobby shows **1 MIN / 2 MIN / 4 MIN**). It is a single-round,
single-screen (1280×720, no camera scroll), near-top-down / 3-4 top-down blocky graveyard at night for two
players on one keyboard. There are **no combat keys**: F and Numpad 0 are unmapped and ignored. Each hero
always holds a blocky **fish net** and a **flashlight**; ghosts hide in the dark, are revealed and speed up
when lit, and are caught by keeping them inside the fish net for **594 ms** (66 % of the original 900 ms).
Netting **never requires light**: ghosts within **80 px** of a hero are also clearly visible, and a netted
ghost stays revealed and is speed-damped while snared. +10 per ghost, no HP loss (5/5 hearts), higher
catches/points at time-up wins (tie = draw).

## Lobby metadata (`index.ts`)

- `id: 'ghost-hunt'`, `title: 'Ghost Hunt'`.
- `tagline`: `Shine your flashlight, hold ghosts in your fish net and catch them for points!`
- `description`: explains the graveyard, flashlight reveal + scared ghosts zooming away, fish-net hold
  for 10 points, no fighting/attacks, 1/2/4 minutes, difficulty = narrower beam + faster ghosts, catches win.
- `usesRoundLength: true`, `roundLengthOptions: [60, 120, 240]`, `usesDifficulty: true`,
  `usesSeason: false` (no seasons; fixed spooky night look), no `trustWinner`.
- `difficultyHints`: EASY `Wide beam · slow ghosts`, NORMAL `Medium beam · quick ghosts`,
  HARD `Narrow beam · fastest ghosts`.
- `sideKeys`: left `{ move: 'W A S D', jump: '', attack: '' }`, right `{ move: '← ↑ ↓ →', jump: '', attack: '' }`.
- `controls`: all six heroes `{ move: 'Move', jump: '', attack: '' }` → lobby shows one `Move` row per side.
- Results kicker built by the engine: `ROUND COMPLETE · <DURATION> · <DIFFICULTY>` with no season, e.g.
  `ROUND COMPLETE · 4 MIN · HARD`, `ROUND COMPLETE · 1 MIN · EASY`, `ROUND COMPLETE · 2 MIN · NORMAL`.
- Engine (E6) handles the dynamic duration radios (1/2/4 MIN, no 5 MIN for Ghost Hunt), falls back to
  2 MIN when switching from a game with 5 MIN selected, restores the previous game's duration when
  switching back, and hides SEASON for Ghost Hunt. Ghost Hunt's own `resolveGhostDuration()` mirror
  falls back to 120 s for anything outside 60/120/240.

## Constants & difficulty table (`rules.ts`)

| Difficulty | Flashlight beam (full angle) | Ghost top speed (lit) | Unlit drift | Player speed | Beam range |
| --- | --- | --- | --- | --- | --- |
| EASY | **90°** (half 45°) | **105 px/s** | 40 px/s | 220 px/s | 360 px |
| NORMAL | **66°** (half 33°) | **130 px/s** | 40 px/s | 220 px/s | 360 px |
| HARD | **44°** (half 22°) | **160 px/s** | 40 px/s | 220 px/s | 360 px |

- Difficulty changes **only** the beam angle (`BEAM_ANGLE_DEG`) and the lit ghost top speed
  (`GHOST_MAX_SPEED`); `GHOST_SLOW_SPEED = 40`, `BEAM_RANGE = 360`, `PLAYER_SPEED = 220`,
  `GHOST_ACCEL_MS = 220` and `GHOST_SPEED_RATE = (160 − 40) / 0.22 ≈ 545.45 px/s²` are shared.
  Because the rate is shared, a lit ghost reaches EASY max in ~0.12 s, NORMAL in ~0.17 s, HARD in 0.22 s;
  leaving the light decays speed back to 40 px/s at the same rate.

  | Difficulty | Beam-lit, un-netted | Beam-lit + netted (× `NETTED_SPEED_FACTOR` 0.6) | Unlit (hidden / close-revealed / netted) |
  | --- | --- | --- | --- |
  | EASY | 105 px/s | **63 px/s** | 40 px/s |
  | NORMAL | 130 px/s | **78 px/s** | 40 px/s |
  | HARD | 160 px/s | **96 px/s** | 40 px/s |

  `ghostSpeedTarget(difficulty, { beamLit, netted })` implements this table: unlit is always
  `GHOST_SLOW_SPEED` (40 — close proximity is **not** "under light"), beam-lit un-netted is
  `GHOST_MAX_SPEED[difficulty]`, beam-lit + netted is top speed × 0.6 (`GHOST_NETTED_SPEED`).
- Arena: `VIEW_W = 1280`, `VIEW_H = 720`, `SKY_H = 96` (sky strip + haunted-house facade),
  `PLAY_BOUNDS = { x: 24, y: 118, w: 1232, h: 578 }` (graveyard / prop region), `GHOST_BOUNDS = { x: 28, y: 122, w: 1224, h: 570 }`.
  **Player collision uses `PLAYER_BOUNDS`**: same x/width/bottom as `PLAY_BOUNDS` but a lower top edge
  `PLAYER_MIN_Y = 188` (feet clamp; bounds top = `PLAYER_MIN_Y − PLAYER_RADIUS = 170`), so at the top edge the
  90 px hero (top y = 98), nameplate (top y = 75) and an upward fish net (tip ≈ y 55) all stay fully below the
  in-canvas top chips (`TOP_HUD_BAND_BOTTOM = 44`; chips are centred at y = 26). `validateArena()` checks this
  clearance, the shared sides/bottom and that both spawns sit inside `PLAYER_BOUNDS`.
  7 solid props (`OBSTACLES`: 5 RIP tombstones + 2 dead trees near the edges, leaving the centre open);
  ghosts are spooky and drift straight through props. `validateArena()` returns `[]`.
- Players: `PLAYER_RADIUS = 18`, 4-direction movement with normalized diagonals (`moveVector`), 8-direction
  aim from the held keys (`aimFromInput`), 4-direction separated `moveWithCollision` sliding + bounds clamp.
  Spawns (feet): P1 `(430, 430)` aiming `right`, P2 `(850, 430)` aiming `left`. Facing flips on horizontal
  aims and is kept on vertical aims (`facingForAim`).
- Ghosts: `GHOST_COUNT = 5`, `GHOST_RADIUS = 16`, `GHOST_COLORS = ['white', 'cyan', 'lilac']` (same behaviour
  and +10 points each), `RESPAWN_MS = 1400`, `SPAWN_MIN_PLAYER_DIST = 180`, `SPAWN_MIN_GHOST_DIST = 96`.
- Catching: **`NET_RADIUS = 46` px** (hero feet ↔ ghost ground point, centre to centre; inclusive) and
  **`NET_HOLD_MS = 594` ms** of continuous contact (66 % of the original 900 ms); `GHOST_POINTS = 10`;
  `MAX_HP = 5` (no damage ever).
- Close-range reveal & snare: **`CLOSE_REVEAL_RADIUS = 80` px** (an unlit ghost within 80 px of any hero is
  clearly visible without fleeing/speeding up), **`NETTED_SPEED_FACTOR = 0.6`** (`GHOST_NETTED_SPEED` =
  63 / 78 / 96 px/s while beam-lit and tied to a net). A ghost is *netted* while any hero is in net contact
  or any net-hold timer is above 0; netted ghosts stay revealed regardless of beam/close distance.
- Phases/timings: `INTRO_MS = 1500`, hunt = `durationSec × 1000` (60 / 120 / 240 s), `TIME_UP_MS = 800`,
  `FINISH_REASON = "Time's up"`. `DARK_ALPHA = 0.82`, `HIDDEN_ALPHA = 0.12`.

## Controls & aim

- P1 (left keys): `KeyW/KeyA/KeyS/KeyD`; P2 (right keys): `ArrowUp/ArrowLeft/ArrowDown/ArrowRight`. Only
  these 8 physical `event.code`s are mapped (`GAMEPLAY_KEY_CODES`, captured in the capture phase on `window`
  with `preventDefault`, modifier chords ignored, same pattern as Mushroom Hunt). **`KeyF`, `Numpad0`,
  `KeyP` and `Escape` are never mapped or prevented by the game** (`P`/`Esc` stay with the engine pause;
  F / Numpad 0 do nothing at all — no penalty, no animation, no queue). Held keys clear on pause/blur/shutdown.
- Movement and aim come from the same held direction keys: holding a direction moves (diagonals normalized
  to 220 px/s) and points the flashlight + fish net along the 8-direction aim; releasing all keys keeps the
  last aim. Body sprite flips for left/right aims (`facing`), keeps last horizontal facing for up/down.
- No jump, no attack, no action key.

## Flashlight beam & lighting

- Beam origin: `beamOrigin(x, y, dir)` = feet + aim × 18 px forward, lifted 34 px (chest/torch height).
  Beams aim at a ghost's body centre `ghostAimPoint(x, y) = (x, y − 22)`.
- Pure `isPointInBeam(px, py, ox, oy, aimAngleRad, beamAngleDeg, range = 360)` = distance ≤ range
  (inclusive) AND angular difference to the aim ≤ beamAngle/2 (inclusive; `angleDiff` handles the ±π seam;
  the origin point itself is inside; invalid/zero-angle input returns false). `isGhostInBeam(gx, gy,
  player, beamAngleDeg)` composes the two. A ghost is `lit` when **any** active hero's beam covers it;
  `litBy` lists every covering hero (`PlayerId[]`). No wall occlusion.
- Rendering (`scene.ts` + `art.ts`):
  - 1280×720 procedural night backdrop (`gh-bg`): indigo→violet sky gradient, stars, glowing moon with
    blocky craters, crooked haunted-house facade with warm glowing windows/door and cobwebs, distant
    silhouettes, dark teal blocky grass, cobblestone cross avenue + central rune plaza, boundary iron
    fences with stone pillars on the left/right/bottom and a low stone wall with gate posts along the top,
    non-solid gravestones/crosses, leaf drifts, corner/porch jack-o'-lanterns, baked sky bats.
  - 7 y-sorted solid prop sprites: 3 RIP tombstone variants (outline, highlights, shade, moss, pixel RIP,
    cracks) and a gnarled dead tree with a carved glowing face; each casts a y-sorted footprint so heroes
    can walk behind/in front.
  - Night darkness: a `RenderTexture` filled with `0x05040f` at alpha **0.82** each frame, then **erased**
    with soft radial stamps at the ambient moon/window/pumpkin glows, a warm aura hole around each hero
    (`PLAYER_AURA_RADIUS = 118`), the soft-edged flashlight cone stamps (one per difficulty, drawn
    pixel-by-pixel: 90°/66°/44° with a ~4.5° soft penumbra and radial falloff) rotated to the aim, and a
    glow hole around each lit ghost. Additive warm cone glow, hero-coloured auras, ghost glows, fireflies,
    light front mist and drifting leaves are layered above the darkness so beams visibly cut through it.
  - Heroes (shared Brawl art, 90 px tall, origin bottom-centre, shadows, walk bob, flip): Mario/Luigi load
    `/sprites/mario.png` + `/sprites/luigi.png`; Peach/Daisy/Bowser/Waluigi use `platformer/hero-art.ts`
    `drawHeroArt` (`gh-hero-<id>`). `P1/P2` + hero-name plates ride above the hero. Each hero also draws a
    warm additive aura, a ground aim chevron (`gh-chevron`) at the aim side, a blocky handheld flashlight
    (`gh-flashlight`) at the beam origin rotated to the aim, a beam light cone, and the fish net.
  - **Fish net** (`gh-net`, 108×76, origin `(0.08, 0.5)`): wooden handle with hero-neutral red/yellow grip
    wraps, blocky octagonal hoop (dark outline + pale steel highlight), clipped pale mesh grid with knot
    dots. It is always visible on the aim side (rotated to aim 8-dir, so it points right/left/up/down and
    diagonally), flips with rotation for left aims, gently sways while walking/idle, scoops toward the
    netted ghost (longer lunge + wobble with progress, tinted with the side colour), and swings/flashes
    bright on a completed catch (`NET_SWING_MS = 300`, `NET_FLASH_MS = 280`).
  - Ghosts are drawn **above** the darkness in three visual reveal states (all variants white / cyan / lilac):
    - **Beam-lit** (`beamLit`): the scared texture (wide white eyes, raised brows, open 'O' mouth, tiny
      fangs, raised arms, sweat drop), full alpha 1, additive ghost-coloured glow, scared wiggle/bob, +10 %
      stronger glow while netted. Entering visibility from any source plays the reveal sfx and a `!` floater
      (warm yellow for a beam, cyan for a close/net reveal).
    - **Close-revealed or snared outside the beam** (`visible && !beamLit`, state `'close'`): the normal
      cute look at full alpha 1 (not scared, does not flee), soft pulsing cyan glow (gold when snared),
      plus a **dotted cyan/gold "spotted" ring** (8 alternating squares orbiting at radius 36 around the
      body centre) and a gentle bob/wiggle. Netting adds the progress ring/cue on top. This keeps a ghost
      that slips just outside the beam clearly visible while the hold continues.
    - **Hidden** (outside beam, outside 80 px close radius, not netted): alpha `0.12 ± 0.02` soft blue-white
      shimmer, normal face, faint shadow, periodic additive eye-sparkle glint every 2.6–5.8 s (`gh-spark`,
      520 ms). Normal face; netting adds a wobble/struggle wiggle.
  - Ambient (all delta-driven, frozen on pause): 6 low mist puffs under the darkness, 5 light front mist
    puffs, 18 drifting/pulsing additive fireflies, 10 drifting/spinning autumn leaves, 3 flapping sky bats.
  - Net progress UI: blocky ring around the netted ghost (dark backing disc + 8 px outline + side-coloured
    arc for `netHoldFraction`, white marker at the arc head, pulsing white outer pulse past 82 %), plus a
    side-coloured stroked cue `P1 NETTING…` / `P1 0.4s` (or `P2 …`, `netCueText`: `NETTING…` until 45 %,
    then tenths of a second left) that lifts above a nearby nameplate and drops below the ring near the top
    chips.
  - Top in-canvas chips: left `EASY · WIDE BEAM` / `NORMAL · MEDIUM BEAM` / `HARD · NARROW BEAM`; right
    `5 GHOSTS · +10 EACH`.
  - Catch FX: ghost poof (7 pale puff sprites) + 8 additive sparks + hero-coloured `+10` floater; reveal
    `!` floater; sfx catch + poof.

## Ghost AI (light, close reveal, flee, net hold)

Per-frame order in `update()`: clamp delta to 100 ms → ambient → FX → phase clock → (hunt only) players →
ghosts → visuals → HUD push. Pause/blur/boot-pause runs no update at all; every timer, ambient particle,
AI step, net hold and FX is delta-driven.

For each alive ghost, `updateGhosts` runs in this order:
1. **Beam detection**: each active hero is tested with `isGhostInBeam(g.x, g.y, player, BEAM_ANGLE_DEG[difficulty])`.
   Any hit → `beamLit = true`, `litBy` = beam-covering hero ids. Both heroes can light the same ghost;
   the ghost flees from the nearest lit-by hero.
2. **Fish-net hold first** (`stepNetHold`, pure; distance-only, **never needs beam light**):
   - A hero is in net contact when its feet are within `NET_RADIUS = 46` px of the ghost's ground point.
   - Each side has its own timer in `ghost.netProgress = { left, right }`: `advanceNetHold` adds `dt`
     (clamped at `NET_HOLD_MS = 594`) while that side is in contact, and **resets to 0 immediately** when
     contact breaks (leaving the radius, no partial credit, no decay). First touch never catches, and a
     ghost needs 594 ms of continuous contact whether it is beam-lit, close-revealed, snared or hidden far
     outside both radii.
   - `netted = isGhostNetted(netContact, netProgress)` = any contact or any hold timer > 0. It is true while
     a hold is in progress even if the ghost has left the flashlight beam; it clears the moment contact
     breaks (progress resets to 0) or the ghost is caught.
   - `nettingBy = nettingSide(progress)` = the side with more progress (ties → left/P1) or null; drives the
     ring, cue, net scoop animation, ghost wiggle and player `nettingId`/`netHoldMs`.
   - Both heroes may net the same ghost at once; each builds their own timer. The first to reach 594 ms
     catches. If both reach 594 ms in the same frame, the hero closer to the ghost wins; equal distance →
     left/P1. After a catch the other side's progress is cleared.
3. **Reveal state** (`ghostVisibility(g.x, g.y, players, beamLit, netted)`):
   - `beamLit` → state `'lit'`, visible (scared look, flees).
   - else `closeRevealed = isGhostCloseRevealed(...)` (within `CLOSE_REVEAL_RADIUS = 80` px inclusive of any
     hero) or `netted` → state `'close'`, visible (normal look, spotted ring/glow; does **not** flee).
   - else → state `'hidden'`, faint alpha 0.12 + glints.
   - A false→true `visible` transition fires the reveal sfx/`!` floater (yellow for a beam, cyan otherwise).
4. **Movement & speed**:
   - Beam-lit: `fleeDirection(g.x, g.y, chaserPositions)` = unit vector away from the nearest chaser plus
     a small push from any other chaser; near an arena edge (`FLEE_WALL_MARGIN = 78`), any outward component
     is dropped so the ghost slides along the fence (picking a deterministic side when needed) instead of
     burying itself in a corner.
   - Not beam-lit (hidden, close-revealed, or netted in the dark): slow wander at `GHOST_SLOW_SPEED = 40`;
     heading turns by a random ±~137° every 0.9–2.3 s. Close proximity alone is not light and never speeds
     a ghost up.
   - Target speed: `ghostSpeedTarget(difficulty, { beamLit, netted })` — unlit 40; beam-lit un-netted
     `GHOST_MAX_SPEED[difficulty]` (105 / 130 / 160); beam-lit + netted top speed × 0.6 (63 / 78 / 96).
     `approachSpeed(current, target, dtMs)` moves the scalar speed toward the target at `GHOST_SPEED_RATE`
     (clamped, never overshoots), so a lit ghost reaches full speed in ≤ 0.22 s, a netted lit ghost settles
     at the damped target, and leaving the light / breaking contact resumes the normal target at the same
     rate. `ghost.speedTarget` records the current target for snapshots.
   - Position: `stepGhostPosition` integrates `v * dt` inside `GHOST_BOUNDS`, reflecting off the fences
     (always clamped inside). Frozen ghost (`setGhostFrozen(true)`) skips only the position integration;
     lighting, visibility, speed changes, aim and net holds keep running.
   - Ghosts never damage or penalise heroes; there is no combat.
   - **Why the catch is robust:** while a ghost is in net contact it is inside 46 px < 80 px of the netter,
     so it is always close-revealed (and `netted`), never fades even if the beam rotates away; while it is
     also beam-lit its flee speed is damped to 60 % of max (63 / 78 / 96 vs player 220 px/s), so it cannot
     instantly zip out of the net. If contact does break the hold resets to 0 as specified, but the ghost
     usually stays visible at 46–80 px (slow 40 px/s) so the player can re-net it.
4. **Catch** (`completeCatch`): sets `alive = false`, `respawnMs = RESPAWN_MS (1400)`, clears lit/net state
   and hides the ghost; awards **+10** to the catching hero (`applyCatch`), increments `catchCounts[hero]`,
   records `lastCatch = { ghostId, hero, side, points, color, x, y, atMs }`, plays catch + poof sfx, poof /
   spark bursts, `+10` floater, net swing/flash. After 1.4 s (`tickRespawn`) the slot respawns as a fresh
   hidden ghost at a new `spawnGhostSpot` (≥ 180 px from both heroes, ≥ 96 px from living ghosts, random
   variant), keeping its slot id 1..5. Five slots exist from hunt start; there is no spawn cap bug (each
   `!alive` slot ticks independently and respawns once).
   - `spawnGhostSpot` samples 80 uniform points inside `GHOST_BOUNDS` (inset by ghost radius + 4); returns
     the first meeting both spacing rules, else the roomiest candidate seen (still inside bounds).

## Phases, timer, HUD, results

- Single round: `intro (1500 ms)` → `hunt (durationSec × 1000)` → `timeUp (800 ms)` → `finish` once.
  - Intro: banner `GHOST HUNT!` with difficulty/duration line, `SHINE YOUR LIGHT — GHOSTS ZOOM AWAY — NET
    THEM!`, `HOLD GHOSTS IN YOUR NET!`, `KEEP THEM IN YOUR NET FOR A MOMENT TO CATCH!`, `GHOST OUTSIDE THE
    LIGHT? GET CLOSE AND NET IT ANYWAY!`, `P1 W A S D HUNT!`, `P2 ARROW KEYS HUNT!` (arrow keys spelled out,
    no thin arrow glyphs). Heroes can look around with static beams; movement, ghost AI and timer for hunt
    do not run. HUD shows the full hunt clock. The lobby description also states that ghosts near a hero
    stay visible and a ghost in the net stays snared and slowed.
  - Hunt starts: 5 hidden ghosts spawn, clock runs down from the full duration; last 5 s tick sfx (higher on
    the last second); engine HUD turns red in the last 10 s. Ghosts catch and respawn throughout.
  - Hunt clock reaches 0 → `timeUp`: `TIME'S UP!` banner with `P1 <NAME> <score> · P2 <NAME> <score>`,
    HUD `00:00`, players/ghosts/net holds frozen, ambient keeps animating, time-up sfx. On entering
    `timeUp` every ghost's `netProgress` is reset to `{0,0}`, `nettingBy` to `null` **and `netContact` to
    `[]`**, and both players' `nettingId`/`netHoldMs` are cleared (ring/cues hidden) — no stale contact and
    no catch/score can occur at or after time-up. `finishMatch` repeats the same cleanup before calling
    `hooks.finish(makeResult(score, hp, maxHp, roster, "Time's up"))` exactly once (800 ms after time-up).
- HUD (`buildHud`): six-key maps; active heroes carry their points and 5/5 hearts; inactive heroes 0/0.
  `hudTimeForPhase`: intro = full duration (01:00 / 02:00 / 04:00), hunt = countdown, timeUp = 0.
  Pushed synchronously at `create()` (`initialHud`) and every frame.
- Results (engine): higher score wins, tie = `DRAW!`, cards show points and 5/5 hearts, reason `Time's up`,
  kicker `ROUND COMPLETE · <DURATION> · <DIFFICULTY>` with no season. Play Again → fresh single round with
  same settings (0 points, new 5 ghosts, full clock); Change Settings → lobby with settings intact.

## Audio (`sfx.ts`)

Optional WebAudio synth, every call try/catch-guarded and fail-silent, `close()` on destroy. Sounds: start
bell (hunt begins), reveal (rising whoosh + boo blip when a ghost first enters light, throttled 90 ms),
netStart (soft net swoosh when a hold begins), catch (sparkling four-note ding), poof (noise burst), tick
(last 5 s), timeUp (three-note rising). No audio files.

## Dev debug hook (`window.__ghostHuntDebug`, DEV only)

Installed in `create()` only when `import.meta.env.DEV`, deleted in `teardown()` if still ours; absent from
production builds (verified by grep and in the prod preview). All methods reject invalid state/ids/phases
with `false`/`null` and drive real code paths.

```ts
interface GhostHuntDebugApi {
  snapshot(): GhostHuntDebugSnapshot;
  placePlayer(hero: PlayerId, x: number, y: number, aimDir?: AimDir): boolean;
  placeGhost(id: number, x: number, y: number): boolean;
  setPlayerAim(hero: PlayerId, dir: AimDir): boolean;
  catchGhost(id: number, hero?: PlayerId): boolean;
  setGhostFrozen(frozen: boolean): boolean;
  setGhostVelocity(id: number, vx: number, vy: number): boolean;
  setPhaseTimeLeft(ms: number): boolean;
  setNetProgress(id: number, ms: number, hero?: PlayerId): boolean;
}
```

- `snapshot()`: booting/destroyed → `{ phase, paused, ended, durationSec, difficulty, leftHero, rightHero,
  sides, roster, heroControls }`; live → `{ phase, timeLeftMs, durationSec, difficulty, beamAngleDeg,
  ghostMaxSpeed, beamRange, leftHero, rightHero, sides, heroControls, scores, hp, maxHp, players, ghosts,
  constants, lastCatch, catchCounts, input, ghostFrozen, paused, ended }`.
  - `players`: active two in side order `[{ id, side, tag, x, y, aimDir, aimAngle (radians), facing, speed,
    nettingId }]`.
  - `ghosts`: 5 slots `[{ id (1..5), x, y, vx, vy, state: 'hidden' | 'close' | 'lit', litBy: PlayerId[],
    color, points, speed, speedTarget, beamLit, closeRevealed, visible, netted, alive, respawnMs,
    netProgressMs (max of both sides), netProgress: { left, right }, nettingBy: 'left' | 'right' | null,
    netContact: ControlSide[] }]`. `state` is `'lit'` when beam-lit, `'close'` when revealed without a
    beam (close range or snared), `'hidden'` otherwise; `litBy` lists only beam-covering heroes. A caught
    slot stays listed with `alive: false`, `respawnMs` counting down, then refills (`alive: true`, new
    hidden ghost). At time-up every ghost has `netContact []`, `netProgress {0,0}`, `nettingBy null`,
    `netted false`; `closeRevealed`/`visible`/`state`/`speedTarget` are refreshed for the frozen positions
    (a ghost still standing within 80 px of a hero stays `close`/visible but un-netted).
  - `constants`: `BEAM_RANGE`, `BEAM_ANGLE_DEG`, `GHOST_MAX_SPEED`, `GHOST_NETTED_SPEED` (63/78/96),
    `NETTED_SPEED_FACTOR` (0.6), `CLOSE_REVEAL_RADIUS` (80), `GHOST_SLOW_SPEED`, `GHOST_ACCEL_MS`,
    `GHOST_SPEED_RATE`, `GHOST_COUNT`, `GHOST_POINTS`, `NET_RADIUS` (46), `NET_HOLD_MS` (594), `RESPAWN_MS`,
    `PLAYER_SPEED`, `PLAYER_RADIUS`, `INTRO_MS`, `TIME_UP_MS`, `DARK_ALPHA`, `HIDDEN_ALPHA`.
  - `lastCatch`: `{ ghostId, hero, side, points, color, x, y, atMs } | null`; `catchCounts`: six-key map of
    catches (count, not points).
- `placePlayer(hero, x, y, aimDir?)`: active hero → `nudgeToWalkable` (radius 18, obstacles +
  `PLAYER_BOUNDS`), so a point above the top boundary (e.g. `(1120, 136)`) snaps to feet `y = 188`; optional
  valid `aimDir` also updates aim and facing. Works in any non-ended phase.
- `placeGhost(id, x, y)`: alive ghost slot → clamped inside `GHOST_BOUNDS`, velocity zeroed (AI recomputes
  it next frame; speed scalar unchanged). Only works once ghosts exist (hunt phase onward).
- `setPlayerAim(hero, dir)`: valid `AimDir` → sets aim + facing.
- `catchGhost(id, hero?)`: **respects contact** — requires hunt phase, alive ghost, and the hero (given, else
  current netter / nearest in-contact hero) currently within `NET_RADIUS`; otherwise `false`. Sets that
  hero's hold timer to `NET_HOLD_MS` and runs `stepNetHold` + the real `completeCatch` path (+10, poof,
  floater, respawn timer, `lastCatch`, `catchCounts`). QA: `placePlayer(hero, gx + 20, gy)` first.
- `setNetProgress(id, ms, hero?)`: sets one side's hold timer (clamped 0..594; hero defaults to current
  netter else nearest hero). Real per-frame rules still apply: stay in contact and the next frame(s)
  advance / complete the catch; leave and it resets to 0. 584 ms on an adjacent hero catches next frame.
- `setGhostFrozen(bool)`: freezes/unfreezes ghost **position** integration only (light detection, target
  speed, net holds, respawn countdown keep running). Ideal for measuring speed-up and timed holds.
- `setGhostVelocity(id, vx, vy)`: sets a ghost's `vx/vy` and scalar `speed = |v|`; with ghosts frozen,
  the next frames show `approachSpeed` moving `speed` toward the lit/unlit target.
- `setPhaseTimeLeft(ms)`: clamp 0..`phaseLengthMs(phase, durationSec)`; takes effect next frame.
- After results the engine destroys the instance, so the hook is `undefined` until Play Again.

## Files

| File | Role |
| --- | --- |
| `src/games/ghost-hunt/rules.ts` | Pure constants/helpers: duration options/resolve, difficulty tables, arena rects/obstacles/spawns, `validateArena`, collision (`moveWithCollision`, `nudgeToWalkable`, `positionFree`), 8-dir aim/move/facing helpers, angle wrap, `beamOrigin`/`ghostAimPoint`/`isPointInBeam`/`isGhostInBeam`, `CLOSE_REVEAL_RADIUS`/`isGhostCloseRevealed`, `NETTED_SPEED_FACTOR`/`GHOST_NETTED_SPEED`/`isGhostNetted`/`ghostVisibility`, `ghostSpeedTarget`/`ghostTargetSpeed`/`approachSpeed`/`fleeDirection`/`wanderDirection`/`stepGhostPosition`, net contact (`NET_RADIUS`/`NET_HOLD_MS = 594`, `netContactSides`, `advanceNetHold`, `netHoldFraction`, `nettingSide`, `closestPlayerInRange`, `stepNetHold`), scoring/winner, `tickRespawn`, `spawnGhostSpot`, phases/timers/HUD/copy, input key tables |
| `src/games/ghost-hunt/art.ts` | Procedural textures: backdrop, soft glow, per-angle per-pixel flashlight cones (90/66/44), fog, shared Brawl hero art (`HERO_TEX`, `drawHeroArt` voxel canvases), 3 ghost variants × normal/scared, fish net, flashlight, aim chevron, shadow, firefly, leaf, bat, puff, spark, 3 RIP tombstones, dead tree; `AMBIENT_GLOWS`, `propSprites()`, `buildTextures()` |
| `src/games/ghost-hunt/scene.ts` | `GhostHuntScene` (Phaser): preloads `/sprites/{mario,luigi}.png`; ambient/weather; y-sorted props; players with shared hero art + net/torch/chevron/aura/cone; darkness RenderTexture erase lighting; ghost AI + net-hold catching + respawn; progress ring/cues; intro/time-up banners; FX; chips; HUD push; debug methods |
| `src/games/ghost-hunt/sfx.ts` | WebAudio synth SFX (start, reveal, netStart, catch, poof, tick, timeUp) |
| `src/games/ghost-hunt/index.ts` | `ghostHuntGame` definition, Node-safe `create()` (lazy Phaser + scene import, initial HUD, resolve duration, pause/resume/destroy, visibility-listener cleanup, boot-failure card + cache-busted chunk retry, dev hook) |
| `src/games/ghost-hunt/rules.test.ts` | 58 pure tests |

Engine integration: `src/engine/registry.ts` registers `ghostHuntGame` fifth; `src/engine/registry.test.ts`
updated for 5 games and Ghost Hunt metadata (order, duration options [60, 120, 240] and 5 MIN fallback to
2 MIN, difficulty hints, hidden season, single `Move` row per side ×6 heroes, kickers incl.
`ROUND COMPLETE · 4 MIN · HARD`).

## Tests

`npx vitest run src/games/ghost-hunt` → **58 tests** in `rules.test.ts`; `registry.test.ts` → **24 tests**
(19 previous + 5 Ghost Hunt); full suite **420 tests** green (`npm test`), `npm run typecheck` clean,
`npm run build` clean (only the known Phaser chunk-size warning).

Breakdown of the 58 rules tests:
- duration/phases/HUD (5): options + fallback to 120, single-round transitions + timings, HUD clock per
  phase, six-key HUD with 5/5 hearts, initial HUD.
- difficulty table (4): exact angles 90/66/44 strictly decreasing, exact speeds 105/130/160 strictly
  increasing and below player speed, labels, positive speed rate.
- arena/collision (5): `validateArena()` empty, spawns/centre walkable, sliding collision + bounds clamp +
  NaN safety, `nudgeToWalkable`, and the **top-boundary HUD clearance** test (PLAYER_BOUNDS shares
  sides/bottom, feet clamp to `PLAYER_MIN_Y = 188`, hero top / nameplate top / upward-net tip all clear
  `TOP_HUD_BAND_BOTTOM = 44`, walking up clamps at 188, debug placement at `(1120, 136)` snaps to
  `(1120, 188)`, spawns stay inside player bounds, bottom edge unchanged).
- aim & movement (5): 8 directions unit vectors/angles, `aimFromInput` 8-way + cancel + null, normalized
  diagonals + speed + cancel, facing flips/keeps, angle wrap across ±π.
- beam geometry (6): centre/range boundary inclusive/beyond/behind/origin, exact half-angle edges inside +
  just-outside for all 3 angles, narrowing off-axis counts, wrap-around at PI + invalid input, beam
  origin/ghost body lift, `isGhostInBeam` ahead/behind/too-far/up/diagonal/dual beams.
- ghost speed & flee AI (5): target speed per difficulty lit/unlit, `approachSpeed` build-up/no overshoot/
  decay/invalid input, flee direction from nearest chaser + unit + deterministic, wall-slide behaviour at
  edges + unit vector, `stepGhostPosition` integration/reflection/huge-dt/NaN + `wanderDirection`.
- net contact hold & catching (9): pinned radius/hold (`NET_HOLD_MS = 594`, 66 % of 900) + inclusive
  boundary, `advanceNetHold` build/pause/clamp/reset on break/invalid, fraction + leading side ties→left,
  no catch on short contact (37 frames × 16 ms = 592 ms still free, next 16 ms catches), complete reset on
  leaving the radius (550 ms → leave → 0; 550 ms on return still short; +44 ms catches), exact 594 ms
  threshold (593 + 0 not caught, +1 ms caught; single-step 593 vs 594), independent dual tracking with
  first-to-fill winner and other's progress cleared, same-frame tie-break closest then left/P1, custom
  radius/hold + zero hold + closest helper.
- **close-range reveal, net snare & speed targets (9)**: constants (`CLOSE_REVEAL_RADIUS = 80 > NET_RADIUS`,
  `NETTED_SPEED_FACTOR = 0.6`, damped 63/78/96); `isGhostCloseRevealed` inclusive boundary at 80 / 80.01 /
  diagonal / only-nearby-hero-removed / second hero / custom radius / NaN; `ghostVisibility` state table
  (beam `lit`, within 80 `close` visible, outside both `hidden` invisible, netted overrides far away,
  precedence lit > close); `isGhostNetted` contact/progress/clear/invalid; `ghostSpeedTarget` table (unlit
  40 for hidden/close/netted-in-dark, lit un-netted 105/130/160, lit+netted 63/78/96, damped > 40 and <
  full, legacy helper); unlit hidden ghost nets & catches purely by contact (10 ms ticks → first catch at
  600 ms, i.e. the first tick ≥ 594); beam-away mid-hold keeps progress climbing (250 → 410 → 594 caught,
  visibility `lit` → `close` + netted, speeds 96 damped lit vs 40 unlit); hold breaks only on leaving
  NET_RADIUS even at 60 px close-revealed (400 → 0, still visible `close`, not netted, re-approach 300 +
  294 catches); close-revealed ghost leaving 80 px fades hidden (70 px visible/40 px/s, 80.5 px hidden,
  re-revealed by the other hero, dark approach 60 px no contact → 46 px contact 300 + 294 catches).
- scoring/winner/respawn/constants (4): +10 cumulative immutable/NaN, winner + draw + inactive ignored,
  respawn window 1.4 s countdown, GHOST_COUNT/colors/darkness/hidden alpha/spawn distance pins.
- ghost spawn placement (2): 60 seeds × 5 ghosts inside bounds, ≥ 180 px from players, ≥ 96 px apart, no
  duplicates; determinism + crowded fallback.
- input/copy (3): 8 mapped codes unique, F/Numpad0/P/Escape absent, side inputs; side resolution + aims;
  intro/help copy (no arrow glyphs in pixel font), chip, net cue, time-up sub.

## Browser QA summary

> Historical note: the QA logs in this and the next section were recorded with the original 900 ms net
> hold; the current hold is `NET_HOLD_MS = 594` and the current close-reveal/snare rules/QA are in the
> final follow-up section at the bottom of this file.

Dev server on own port `:5241` (`vite --host 127.0.0.1 --port 5241`), production preview on `:4242`
(`vite preview`), headless Chromium `--enable-gpu --use-angle=gl`. Scripts `/tmp/opencode/gh/*.py`
(`first`, `play1`–`play5`, `play4`, `smoke`, `prod`), screenshots `/tmp/opencode/gh/*.png`.

- **Lobby (dev, 1280×720):** 5-game list with Ghost Hunt fifth; selected card shows the new fish-net tagline,
  description, `ROUND LENGTH` = 1 MIN / 2 MIN / 4 MIN (no 5 MIN), difficulty hints `Wide beam · slow ghosts`
  / `Medium beam · quick ghosts` / `Narrow beam · fastest ghosts`, SEASON hidden, controls cards
  `W A S D Move` + `← ↑ ↓ → Move` with hint `P1 left keys: W A S D · P2 right keys: ← ↑ ↓ → · P2 gets the
  other hero.`, six hero radios per side incl. Bowser left / Waluigi right. Layout fits: document height 720
  = viewport, no horizontal scroll, panel bottoms 423/554/474, START bottom 426.
- **Round-length cross-game behaviour:** select Brawl → 5 MIN, switch to Ghost Hunt → 2 MIN selected and
  only [1, 2, 4] shown; switch back to Brawl → 5 MIN restored/selected and [1, 2, 5] shown.
- **Start/HUD:** 1 MIN → `01:00`, 2 MIN → `02:00`, 4 MIN → `04:00`; normal countdown observed (1 s → −1 s);
  hearts 5/5; scores update (`PEACH 10 / BOWSER 20` observed in HUD); results kickers measured:
  `ROUND COMPLETE · 1 MIN · EASY`, `… · 1 MIN · NORMAL`, `… · 1 MIN · HARD`, `… · 2 MIN · NORMAL`,
  `… · 4 MIN · HARD`.
- **Three difficulties (fresh page each, identical setup, screenshots `40-hunt-{easy,normal,hard}.png`):**
  beam cones visibly wide / medium / narrow; lit-ghost speed held frozen after 480 ms = 105 / 130 / 160;
  ping-pong off-axis ghost sweep (r = 200):
  EASY lit at 15°…45°, dark at 46°/50°; NORMAL lit at 15°…33°, dark at 34°+; HARD lit at 15°…22°, dark at
  22.5°+ (matches half-angles 45°/33°/22° inclusive).
- **Real keys (dev, `play2`/`play5`):** holding D moved P1 from x 520 → 662.9 at 220 px/s aiming right;
  W → y −66 aiming up; A + P2 ArrowDown → P1 left aiming left, P2 down at 220; P2 ArrowUp / ArrowLeft
  updated aim/facing. Holding F + Numpad0 for 300 ms changed nothing (positions, scores, held, aim all
  unchanged). Aim rotated net/flashlight/beam to up, left, down, diagonals (screenshots `21`, `22`, `72`).
- **Light & ghost speed:** ghost placed on P1's beam axis went `lit` with `litBy: ['mario']`; speed rose
  85.5 at 80 ms → 130 at 480 ms (NORMAL, frozen); unfrozen it fled (x +38.9 px in 300 ms, vx 129.8) while
  unlit ghosts stayed `hidden` at 40 px/s; hidden→lit swap to scared face + glow + `!` visible in `11`.
- **Net contact hold (dev, `play1`/`play3`/`play5`):** ghost placed at P2 with progress sampled
  133 → 267 → 400 → 767 → 900 ms while `alive: true` and score 0, then caught on the next frame (`alive:
  false`, `respawnMs ≈ 783`, Luigi +10, `lastCatch` point 10, `catchCounts.luigi 1`); `alive` back to 5
  after 1.4 s (new hidden ghost, new random colour/spot). Break test: P1 held ghost 4 for 400 ms
  (`netProgressMs 400`, `netContact ['left']`, score 0) → `placePlayer` away → progress 0, no contact,
  `alive: true`, score 0 → returned and held 1000 ms → caught +10 (Mario). Both heroes on one ghost:
  both timers tracked independently (`contact ['left','right']`, `progress { left ≈ right }`,
  `nettingBy left`), equal-distance tie → P1/Mario caught, 10–0.
- **Real-key catches (dev, `play5`):** P1 held D until x = 606 (within 46 px of ghost 1 at 640), released:
  ghost `lit`, progress 50 ms; standing still → 700 ms, still `alive: true`, score 0; at 900 ms caught →
  Mario 10 (`50-real-key-net-contact.png`, `52`). P2 held ArrowLeft until x = 754 next to ghost 2, released:
  contact right, caught after hold → Luigi 10 (`53-real-key-p2-holding.png`); `catchCounts { mario: 1,
  luigi: 1 }`.
- **Pause / blur (`play3`/`play5`):** `P` paused a state with a lit ghost (speed 130) and P2 netting
  (progress ≈ 749 ms): over 750 ms paused, `timeLeftMs` (119134.22), ghost x (548), speed (130) and net
  progress (749.27) were identical; resume continued and the hold completed (+10). Window `blur` auto-paused
  during a 317→333 ms hold: overlay shown, clock frozen (56300.9 → 56300.9), progress frozen (333.3 →
  333.3); RESUME continued and completed the catch (Mario 20). Net ring/cue and the mid-hold state were
  captured in `13-netting-progress.png`, `36-both-netting.png`, `50`, `53`.
- **Banners/results (`play2`–`play4`):** intro banner screenshot (`03-intro.png`) shows all copy legible;
  hunt clock 0 → `TIME'S UP!` banner with scores (`24-timeup.png`, `33-timeup-scored.png`) → results:
  `WINNER: BOWSER` 20–10 (`34-results-peach.png`), `DRAW!` 0–0 (`25-results.png`), hearts 5/5, reason
  `Time's up`, kicker as above, hook `undefined` on results. Play Again → fresh hunt, same 240 s / hard,
  0–0, 5 ghosts alive. Change Settings → lobby with Ghost Hunt / 2 MIN / NORMAL still selected.
- **Prod preview (`:4242`, `prod.py`):** `__ghostHuntDebug` / `__minigameDebug` / `__mushroomHuntDebug`
  all `undefined` in lobby and play; 5-game lobby; Ghost Hunt 1/2/4 MIN, SEASON hidden, hints, desc;
  started 4 MIN HARD Daisy (P1) / Waluigi (P2): HUD `04:00`, 5/5; real-key D/W/A + arrows moved and
  rotated aims (`71`/`72`), lit ghost seen in real play; only `/sprites/mario.png` + `/sprites/luigi.png`
  requested; 0 console errors/warnings, 0 failed requests / HTTP ≥ 400. `grep` for `__ghostHuntDebug` /
  `__minigameDebug` / `__mushroomHuntDebug` in `dist/assets/*.js` → no matches.
- **Other four games smoke (dev):** platformer, little-houses, gold-mountain, mushroom-hunt each started
  to a live scene (hooks alive, Ghost Hunt hook absent), quit back to lobby; no console errors/failed
  requests; screenshots `60-smoke-*.png`.
- **Typecheck/tests/build:** `npm run typecheck` clean; `npm test` 420/420 (7 files); `npm run build` OK.

## QA-fix follow-up (top boundary + time-up contact cleanup)

Two LOW QA findings fixed in `scene.ts` / `rules.ts` (+ one pure test, docs):

1. **Stale `netContact` at time-up:** `enterTimeUp()` now clears `g.netContact = []` alongside resetting
   `netProgress`/`nettingBy`/player `nettingId` (and `finishMatch()` repeats the cleanup before `finish`).
   Dev QA on own port `:5245`: P1 held in net contact mid-hold (`netProgressMs ≈ 333`, `netContact ['left']`,
   `nettingBy left`) → `setPhaseTimeLeft(90)` → at `phase: 'timeUp'`: `netProgress {0,0}`, `nettingBy null`,
   player `nettingId null`, ghost `netContact []`, scores unchanged (0–0), ghost still `alive` (no catch);
   results `DRAW!`, Play Again fresh hunt 5 ghosts. Screenshot `/tmp/opencode/ghfix-timeup-midnet.png`.
2. **Top boundary hidden under chips:** players now collide with `PLAYER_BOUNDS` (feet y ≥ `PLAYER_MIN_Y = 188`,
   new pure constants `PLAYER_SPRITE_H = 90`, `NAMEPLATE_LIFT = 12`, `NAMEPLATE_HALF_HEIGHT = 11`,
   `TOP_HUD_BAND_BOTTOM = 44`; `art.ts` `HERO_DRAW_H` reads `PLAYER_SPRITE_H`; `placePlayer` uses the same
   bounds). Real keys (hold W + D / arrows) and debug `placePlayer` at `(1120, 136)` / `(90, 136)` both settle
   at feet y = 188: hero top 98, nameplate top 75, upward fish-net tip ≈ 55, all below the chip band bottom 44
   (clearance ≥ 11 px for the net, 31 px for the nameplate). Screenshots `/tmp/opencode/ghfix-top-*.png`.
   The upper-left and upper-right tombstones moved down to rect `y = 262` (base 296, 104 px sprite top 192 ≥
   `PLAYER_MIN_Y`), so a hero at the top boundary is never drawn hidden behind their tall sprites; the
   top-centre tombstone stays at `y = 168` (its collision footprint already blocks standing behind it).
   Regression on `:5245`: hidden→lit speed-up (94.5 → 130 px/s, ghost 1 lit by Mario), P2 net hold +10,
   respawn to 5 alive after 1.4 s, `P` pause froze clock/ghost speed/net progress, P1 real-key D hold catch
   +10 → results `ROUND COMPLETE · 1 MIN · NORMAL` `DRAW!` 10–10 with hook `undefined`; 0 console
   errors/warnings, 0 failed requests. Screenshots `/tmp/opencode/ghfix-*.png` (`top-right`, `top-left`,
   `top-aimup`, `top-realW`, `top-realW-right`, `top-p2-realright`, `top-p2-right`, `top-p1-realleft`,
   `top-aimup-right`, `timeup-midnet`, `reg-catch-p2`, `reg-results`). Measured: real `W`/`ArrowUp` holds
   clamp at feet y = 188 at x = 900 / 70 / 1200; debug `placePlayer(1120,136)` → `(1120,188)`,
   `placePlayer(90,136)` → `(90,188)`. P2 real `ArrowUp` from `(1120, 320)` stops at y = 314 on the moved
   upper-right tombstone (normal prop collision).

## Deviations, shortcuts & limitations

- **Fish-net hold replaces instant touch catching (user clarification):** catching needs
  `NET_HOLD_MS = 594` ms (66 % of the original 900 ms) of continuous contact inside `NET_RADIUS = 46` px;
  first touch never catches and leaving the radius resets that hero's timer to 0. Timers are per hero per
  ghost; the first to complete wins, same-frame ties → closer hero, equal distance → left/P1; after a catch
  the other hero's progress is cleared. A hero walking straight through a ghost at 220 px/s only stays in
  range ~0.42 s, so players must stop or stay on the ghost; a lit + netted ghost flees at only 60 % of max
  (63 / 78 / 96 px/s) so a chasing hero can keep pace.
- **Close-range reveal & net snare (user feedback follow-up):** ghost visibility no longer depends on the
  beam alone: within `CLOSE_REVEAL_RADIUS = 80` px of a hero (or while tied to a net) it is drawn clearly
  visible (normal cute look, full alpha, cyan/gold spotted glow + dotted ring) without fleeing; only a
  flashlight beam triggers the scared/fleeing look and speed-up. Netting/catching is pure distance contact
  (never light-gated), and `isGhostNetted` (contact or hold progress > 0) keeps the ghost revealed and
  damps its speed to ×0.6 while beam-lit. Close proximity alone is not light: unlit close-revealed and
  unlit netted ghosts keep wandering at 40 px/s. The 594 ms hold was shortened from 900 ms (×0.66) by a
  later user request; earlier QA numbers in this doc that mention 900 ms / 0.9 s describe runs before that
  change.
- **Net head vs contact radius:** contact is measured hero-feet ↔ ghost-ground-point at 46 px (as specified
  for the catch zone); the net sprite is rotated to the 8-direction aim, scoops toward the netted ghost and
  its hoop visually reaches ~55–65 px from the feet along the aim, so the catch ring (not the hoop pixel
  edge) is the authoritative progress indicator. No contact-direction check: any side within 46 px counts.
- **Ghosts pass through tombstones/dead trees** (spooky); heroes collide with the 7 solid props and the
  play bounds. Hidden ghosts remain faintly visible at alpha 0.12 plus periodic glints even in complete
  darkness (over the darkness layer), so searching matters without being impossible.
- **Wall-aware fleeing** slides along the fence near edges instead of adding a physical wall-slide; on rare
  corner setups the deterministic slide direction can run along the wall toward a chaser, but the ghost
  still moves at full speed and is always catchable by holding the net on it.
- **Respawn slots:** ids 1..5 are fixed slots; a caught ghost's slot is replaced by a new hidden ghost after
  1.4 s (same id) rather than a new id. During that 1.4 s only 4 ghosts are alive (by design).
- **Beam pixels vs math:** the rendered cone has a soft ~4.5° penumbra and radial fade; ghost lighting uses
  the exact geometric cone (range ≤ 360 px, |angle| ≤ beamAngle/2 inclusive), so a ghost right on the edge
  can be lit while the beam looks dim there. The edge boundary is inclusive; points are tested on the ghost
  body centre (ground point lifted 22 px) from the beam origin (feet + 18 px forward, lifted 34 px). No wall
  occlusion.
- **Single round only:** no early ending, no HP loss, scores reset on Play Again; `timeUp` adds 0.8 s before
  results. Difficulty modifies only beam angle and lit ghost top speed (the shared speed-change rate makes
  harder ghosts also take slightly longer to reach their top speed: ~0.12/0.17/0.22 s).
- **Shared hero art** (`/sprites/{mario,luigi}.png` + `platformer/hero-art.ts` `drawHeroArt` for
  Peach/Daisy/Bowser/Waluigi, 90 px tall, origin bottom-centre) — no hero art of its own; changes to the
  platformer art flow into Ghost Hunt. The net/flashlight/chevron are procedural overlays.
- **Art/audio untested paths:** SFX are not audibly checked (all calls try/catch-guarded and ran without
  console errors); the boot-failure card was not force-triggered in a browser (same verified pattern as
  other games). The prod preview is served from a rebuilt `dist/` (rebuilt for the check).
- **Docs scope:** this file only appends Ghost Hunt implementation notes below the original 5 bullets;
  README/AGENTS/ENGINE_CONTRACT/other game docs were left for the docs agent. Engine duration-options
  support (E6) is owned by the parallel engine task and is not documented here beyond the Ghost Hunt
  metadata it consumes.

---

## Close-range reveal, net snare & 594 ms hold (user feedback follow-up)

User feedback: *"if you get close to the ghost, and the ghost moves a bit just outside the beam, the
catching gets interrupted, this kinda breaks gameplay. if very close to the player, the requirement to
have light on the ghost should be removed."* A second message asked to shorten the net hold to **66 % of
the original 900 ms = 594 ms**. Original 5 request bullets at the top of this file are unchanged.

### New constants (`rules.ts`)

| Constant | Value | Meaning |
| --- | --- | --- |
| `NET_HOLD_MS` | **594** ms (was 900; 900 × 0.66) | continuous net contact needed to catch |
| `NET_RADIUS` | 46 px | net contact distance (unchanged) |
| `CLOSE_REVEAL_RADIUS` | **80 px** (> `NET_RADIUS`) | unlit ghost within 80 px of any hero is clearly visible |
| `NETTED_SPEED_FACTOR` | **0.6** | flee-speed multiplier for a beam-lit ghost that is tied to a net |
| `GHOST_NETTED_SPEED` | **{ easy: 63, normal: 78, hard: 96 } px/s** | `GHOST_MAX_SPEED × 0.6` (all > slow 40, all < max 105/130/160) |

### Exact semantics

- **Reveal** (`ghostVisibility(gx, gy, players, beamLit, netted)` → `{ beamLit, closeRevealed, netted,
  visible, state }`):
  - `beamLit` (any hero `isGhostInBeam`) → `state: 'lit'`, `visible: true` (scared look, flees). `litBy`
    lists only beam-covering heroes; `beamLit` is also mirrored to the legacy `lit` runtime flag.
  - else `closeRevealed = isGhostCloseRevealed(gx, gy, players)` (distance from ghost ground point to any
    hero feet ≤ 80 px, inclusive) or `netted` → `state: 'close'`, `visible: true`. Close proximity is
    **not** light: an unlit close-revealed ghost keeps wandering at 40 px/s, normal cute look, no flee.
  - else → `state: 'hidden'`, `visible: false` (faint alpha 0.12 + glints, 40 px/s).
  - `netted = isGhostNetted(netContact, netProgress)` = `netContact` non-empty OR `netProgress.left > 0` OR
    `netProgress.right > 0`; cleared on contact break (progress resets same frame) or catch.
- **Netting/catching never requires light:** `stepNetHold` only sees positions and dt. Whether the ghost is
  beam-lit, close-revealed, hidden far outside both radii, or has just left the beam, 594 ms of continuous
  contact inside 46 px catches it (+10). Leaving all contact (> 46 px) still resets progress to 0 (no extra
  grace; damping + close reveal remove the old "ghost slips just outside the beam" interruption, because
  contact range 46 px is always inside the 80 px close-reveal radius).
- **Speed target** (`ghostSpeedTarget(difficulty, { beamLit, netted })`):

  | State | EASY | NORMAL | HARD |
  | --- | --- | --- | --- |
  | unlit / hidden / close-revealed / netted-in-dark | 40 | 40 | 40 |
  | beam-lit, not netted | 105 | 130 | 160 |
  | beam-lit + netted (snared) | **63** | **78** | **96** |

  `approachSpeed` rate (`GHOST_SPEED_RATE`) is unchanged: a lit ghost reaches full/damped target in ≤ 0.22 s
  and resumes the normal target when contact breaks or the beam leaves. `ghostTargetSpeed(difficulty, lit)`
  remains as a legacy wrapper for un-netted lit/unlit ghosts.
- **Per-frame ghost order** (`scene.updateGhosts`): beam detection → `stepNetHold` (catch may complete and
  return early) → `netted` + nettingBy/player netting fields → `ghostVisibility` (reveal sfx/`!` on a
  false→true visible transition; yellow for beams, cyan for close/net reveals) → movement/speed →
  position/frozen. Catch now happens before movement in the same frame.
- **Time-up / finish cleanup** (`clearAllNetState`): clears every ghost's `netProgress`, `nettingBy`,
  `netContact`, `netted`, `vx/vy` and both players' `nettingId`/`netHoldMs`; alive ghosts get their reveal
  flags (`beamLit`, `closeRevealed`, `visible`, `state`, `speedTarget`) refreshed for the frozen positions
  with `netted = false` (a ghost still within 80 px of a hero stays visible `close`, never `netted` or in
  contact). `finishMatch` repeats the same cleanup before `hooks.finish`.
- **Visuals**: beam-lit = scared texture + scare wiggle; close-revealed/snared outside the beam = normal
  cute texture at alpha 1, soft cyan glow (gold when netted) + dotted cyan/gold "spotted" ring (8 orbiting
  squares at radius 36 around the body centre); hidden = faint 0.12 + periodic glints. Netting adds the
  existing progress ring and `P1 NETTING…` / `P1 0.3s` cue on top (594 ms hold → countdown text now reaches
  `0.0s` at 594; e.g. 300 ms → `0.3s`, 593 ms → `0.1s`; `NETTING…` below 45 % = 267.3 ms).
- **Copy**: intro banner gained `GHOST OUTSIDE THE LIGHT? GET CLOSE AND NET IT ANYWAY!` (panel now 8 lines,
  fits 1280×720, verified `gh2-intro.png`); lobby description gained "If a ghost slips just outside your
  light, get close: ghosts near a hero stay visible, and a ghost in your net stays snared and slowed!"
  (lobby still fits: scroll height 720, START bottom 426; `gh2-lobby.png`).

### Debug snapshot additions (existing fields kept)

- Per ghost: `state: 'hidden' | 'close' | 'lit'` (`'lit'` = beam-lit; `'close'` = close/net-revealed without
  a beam), `beamLit`, `closeRevealed`, `visible`, `netted`, `speedTarget` (number) — alongside existing
  `id, x, y, vx, vy, litBy, color, points, speed, alive, respawnMs, netProgressMs, netProgress, nettingBy,
  netContact`. Dead slots report `state 'hidden'`, flags false, `speedTarget 40`.
- `constants`: `NET_HOLD_MS` is now **594**; added `CLOSE_REVEAL_RADIUS` (80), `NETTED_SPEED_FACTOR` (0.6),
  `GHOST_NETTED_SPEED` (`{ easy: 63, normal: 78, hard: 96 }`).
- No new debug methods: `setGhostFrozen`, `setPlayerAim`, `placeGhost`, `placePlayer`, `setNetProgress`
  (now clamps 0..594; 584 ms on an adjacent hero catches next frame), `catchGhost` (contact-respecting),
  `setPhaseTimeLeft` all work as before.

### Tests

`npx vitest run src/games/ghost-hunt` → **58 tests** (was 49; +9 in a new
`close-range reveal, net snare and speed targets` describe, plus all timing tests migrated 900 → 594:
592 ms not caught / next frame catches; 593 + 0 not caught, +1 ms catches; 550 ms break → 0 → 550 ms still
short → +44 ms catches). `registry.test.ts` unchanged at 24; full **`npm test` → 420/420** (7 files);
`npm run typecheck` clean; `npm run build` OK; grep for `__ghostHuntDebug` / `__minigameDebug` /
`__mushroomHuntDebug` in `dist/assets/*.js` → no matches.

### Browser QA (dev `:5247 --bypass-lock`, screenshots `/tmp/opencode/gh2-*.png`)

Scripts `/tmp/opencode/gh2_flow.py`, `gh2_flow2.py`, `gh2_flow3.py`, `gh2_intro.py`; HARD 1 MIN unless noted;
0 console errors/warnings, 0 failed/4xx requests in every run.

- Constants via snapshot: `NET_HOLD_MS 594`, `NET_RADIUS 46`, `CLOSE_REVEAL_RADIUS 80`,
  `NETTED_SPEED_FACTOR 0.6`, `GHOST_NETTED_SPEED { easy: 63, normal: 78, hard: 96 }`.
- **Lit fleeing, full speed:** HARD ghost on P1's beam axis (180 px): at 380 ms `state lit, beamLit true,
  closeRevealed false, visible true, netted false, speed 160, target 160`, moved +47.4 px in 380 ms
  (`gh2-lit-flee.png`).
- **Lit + netted damping:** ghost on-axis 36 px from P1: at 250 ms `state lit, beamLit true, netted true,
  speed 96, target 96, progress 267, netContact ['left'], nettingBy left` (`gh2-lit-netted.png`).
- **Beam rotates away mid-hold (core fix):** `setPlayerAim('mario','left')` while still in contact:
  progress 133 → **250 → 516 → caught at 594 ms**; during the unlit stretch `state 'close', beamLit false,
  closeRevealed true, visible true, netted true, speedTarget 40, speed 96 → 41.5 → 40`, `netContact ['left']`,
  `nettingBy left`, `P1 nettingId 2`, alive & score 0 until the catch, then +10 Mario, `lastCatch` points 10,
  respawn to 5 alive (`gh2-net-beam-away.png`, `gh2-net-beam-away-mid.png`, `gh2-net-beam-away-caught.png`).
- **Close-revealed 70 px outside beam, no contact:** `state 'close', beamLit false, closeRevealed true,
  visible true, netted false, speed 40, target 40, netContact []` (`gh2-close-70.png`). P1 placed 25 px away
  still aiming left (never beam-lit): progress 150 → 517 → caught +10 with `beamLit false, speedTarget 40,
  netted true, visible true` throughout (`gh2-dark-netting.png`, `gh2-dark-caught.png`).
- **Hidden 100 px outside beam, no contact:** `state 'hidden', beamLit false, closeRevealed false,
  visible false, netted false, speed 40, target 40` (`gh2-hidden-100.png`). Moving the same ghost to 70 px
  → `close/visible`; to 86 px → `hidden` again while unlit and un-netted (`gh2-close-70b.png`,
  `gh2-close-leaves.png`).
- **Speed table across all 3 difficulties** (frozen, 500 ms settle; lit un-netted ghost 190 px on axis, lit +
  netted ghost 34 px on axis, close-unlit ghost 65 px behind, hidden ghost far):

  | Difficulty | lit un-netted (speed / target) | lit + netted | close unlit | hidden far |
  | --- | --- | --- | --- | --- |
  | EASY | 105.0 / 105.0 | 63.0 / 63.0 | 40.0 / 40.0 | 40.0 / 40.0 |
  | NORMAL | 130.0 / 130.0 | 78.0 / 78.0 | 40.0 / 40.0 | 40.0 / 40.0 |
  | HARD | 160.0 / 160.0 | 96.0 / 96.0 | 40.0 / 40.0 | 40.0 / 40.0 |

  In each run the netted ghost was still alive at 500 ms and caught (`alive false`, score 10) by the 660 ms
  check (594 ms hold) (`gh2-speed-hard.png`).
- **Contact break resets hold & resumes full speed:** lit+netted progress 250 ms (`speed 96, target 96`);
  ghost moved to 190 px ahead on the same beam (`placeGhost`, now lit but no contact): progress 0,
  `netContact []`, `nettingBy null`, `netted false`, `state lit`, `speedTarget 160`, speed 96 → 132.4
  (+60 ms) → 160 (+420 ms), P1 `nettingId null` (`gh2-break-resume.png`).
- **Both heroes / all six heroes:** `peach/daisy` and `bowser/waluigi` each net unlit ghosts 32 px away while
  aiming up (beam-lit false): mid-hold (~270 ms) both ghosts `state close, visible, netted, progress 300 /
  266, speed 40, target 40, scores 0/0`; after hold both caught +10 each, `catchCounts {peach:1, daisy:1}` /
  `{bowser:1, waluigi:1}` (plus earlier `mario/luigi`), respawn alive 5 (`gh2-roster-peach-daisy.png`,
  `gh2-roster-bowser-waluigi.png`).
- **Pause / blur / time-up cleanup:** unlit hold in progress (progress 216, `nettingId 1`); `P` paused with
  time frozen (59683.8 = 59683.8) and progress frozen (233.0 = 233.0 over 500 ms), ghost alive & score 0;
  resume → 383; window `blur` auto-paused with time frozen (59533.8) and progress frozen (382.9 over 450 ms);
  RESUME → 499. Mid-hold `setPhaseTimeLeft(30)` → `timeUp` snapshot: ghost 1 `alive true, state 'close',
  beamLit false, closeRevealed true, visible true, netted false, netProgressMs 0, netContact [],
  nettingBy null, speedTarget 40`; other ghosts `hidden/visible false/netted false/progress 0/contact []`;
  P1 `nettingId null`; scores 0–0, `lastCatch null` (hold was 499 < 594, no catch); results
  `ROUND COMPLETE · 1 MIN · NORMAL`, `DRAW!`, reason `Time's up`, hook `undefined` (`gh2-timeup.png`,
  `gh2-results.png`).
- **Copy/layout:** intro banner screenshot `gh2-intro.png` (all 8 lines legible, new close-range line fits);
  lobby `gh2-lobby.png` with extended description, scroll height 720, panels bottom 452 / 582 / 474, START
  bottom 426.
