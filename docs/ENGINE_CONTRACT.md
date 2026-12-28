# Engine Contract

The shell in `src/engine/` and `src/ui/` owns navigation, the lobby, match settings, the HUD, pause
handling and the results screen. A minigame only owns what happens inside its 16:9 mount, driven
through the `MinigameContext` passed to `create(ctx)`.

**Implementation status (2026-12-27):** implemented. The platformer, **Block Bros. Brawl**, lives in
`src/games/platformer/` (`index.ts`, `rules.ts`, `scene.ts`, `hero-art.ts`, `art.ts`, `sfx.ts`,
`rules.test.ts`) and includes four heroes (Mario, Luigi, Peach, Daisy) with distinct weapons (melee and
Peach's ranged Heart Wand projectile), always-visible held weapons and ground facing cues, the Sleepy
anti-camping rule, seasons/weather, five arena layouts, Boo Phantoms, the rare fused Bob-omb (defuse for
points or flee its blast) and swappable hero/keyboard sides. All four hero sprites are canonically
right-facing (Mario's photo cutout is mirrored before the M is drawn; Luigi's photographed power glove is
removed from the sprite and drawn in-game). Gameplay rules, constants and the game's dev hook are
documented in `docs/PLATFORMER.md`. This document remains the authority for the shell contract and the
boundary between engine and minigames.

## Ownership

| Area | Owner | Rules |
| --- | --- | --- |
| `src/games/<id>/**` | Game | Owns everything inside the 16:9 mount. Keep the game's exported `MinigameDefinition`. Pure rules/constants belong in `rules.ts`, not duplicated in the scene. |
| `src/engine/**`, `src/ui/**`, `src/main.ts`, `index.html` | Engine | Do not edit for gameplay needs. If a real contract gap blocks a game, make the smallest change, update this document, and report it. |
| `public/sprites/mario.png`, `public/sprites/luigi.png` | Sprites | Do not create, overwrite or delete. Load them from Phaser with `/sprites/mario.png` and `/sprites/luigi.png`. Source identity: `assets/mario.jpg` = cyan figure (M) -> `mario.png` 460×768, cutout mirrored to face right, M unmirrored; `assets/luigi.jpg` = orange figure (L) -> `luigi.png` 416×768, photographed blue power glove removed from the sprite (source photo still has it; the game draws Luigi's glove); never swap them or restore the glove. Both face right canonically (`flipX = facing < 0`). Peach and Daisy are procedural right-facing voxel art (`src/games/platformer/hero-art.ts`), not photos. |
| `assets/` | Source photos | Do not modify the source photos. Sprite scripts and previews live in `assets/processed/` (see `public/sprites/README.md`). |

## File map

```
index.html                     #app root, favicon, loads src/main.ts
src/main.ts                    imports bundled pixel font + stylesheet, creates MinigameEngine, installs dev debug hook
src/ui/style.css               blocky Minecraft/LEGO lobby, HUD, pause and results styles
src/engine/types.ts            every shared contract type (source of truth)
src/engine/config.ts           preset metadata, SIDE_KEYS, SIDE_OPTIONS, DEFAULT_CONFIG, validators, roster/side helpers (pickHero, getSides, getSideForHero, getHeroForSide, getActiveHeroes), formatTime
src/engine/result.ts           getWinner(score, leftHero, rightHero), sanitizeResult(input, roster), makeResult(..., roster, reason?)
src/engine/registry.ts         MinigameRegistry class + app singleton `registry` (registers platformerGame)
src/engine/engine.ts           MinigameEngine: screens, lobby auto-swap roster, active-two HUD/results, pause, finish, Play Again, debug API, generic unload guard
src/engine/config.test.ts      pure tests for presets, 4-hero roster/auto-swap/side helpers, validators, formatTime, active-only winner/result (22 tests)
src/engine/registry.test.ts    pure tests for registry rules + platformer 4-hero registration metadata (6 tests)
src/games/platformer/index.ts  platformerGame definition + create(ctx) (resolves season + layout once per round, copies both heroes), pause/resume/destroy, boot-failure fallback, Phaser visibility-listener cleanup, dev hook, lazy Phaser import
src/games/platformer/rules.ts  pure constants + helpers (layouts, seasons, physics, 4-hero weapons + Peach projectile helpers, always-held weapon mounts/poses `HELD_WEAPONS`/`heldWeaponPose`/`FACING_CUE`, Sleepy idle helper, enemies incl. Boo and Bob-omb + fuse/blast/rarity helpers, spawning, input sides, side spawns, windup, clock, HUD)
src/games/platformer/scene.ts  BrawlScene (Phaser.Scene): world, seasonal weather, input (capture-phase codes, modifier-chord guard), active-roster players with always-held weapons + facing cues, projectiles, sleepy state, enemies (incl. Bob-omb waddle/fuse UI/defuse/blast), combat, visuals
src/games/platformer/hero-art.ts procedural right-facing Peach & Daisy voxel figures (20×32 grid, palettes, drawHeroArt)
src/games/platformer/art.ts    procedural canvas textures (backdrops per season/layout, enemies incl. Bob-omb/key/explosion/scorch, hero/weapon textures, `TEX.cue` facing chevron, weather, FX)
src/games/platformer/sfx.ts    WebAudio-synth SFX (incl. Bob-omb ignite/fuse beep/explosion)
src/games/platformer/rules.test.ts pure gameplay rule tests (88 tests)
public/sprites/                mario.png, luigi.png + README.md (cutout pipeline and verification)
assets/                        source photos + assets/processed/ sprite scripts and previews
docs/ENGINE_CONTRACT.md        this file
docs/PLATFORMER.md             Block Bros. Brawl gameplay rules, physics, enemy tables, audio, dev hook API
docs/...                       gameplay docs for future games
README.md                      user-facing overview: quick start, controls, scripts, adding a game
AGENTS.md                      operating guide for coding agents
vite.config.ts                 dev/preview host+ports, Vitest node environment, test include pattern
```

## Types (`src/engine/types.ts`)

```ts
type PlayerId = 'mario' | 'luigi' | 'peach' | 'daisy';
type Difficulty = 'easy' | 'normal' | 'hard';
type DurationSec = 60 | 120 | 300;
type Winner = PlayerId | 'draw';

type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';
/** Lobby choice. `'random'` means the game resolves a fresh SeasonId each round (layout is game-defined too). */
type SeasonSetting = 'random' | SeasonId;

/** Fixed keyboard sides: left = A/D, W, F; right = ←/→, ↑, Numpad 0. */
type ControlSide = 'left' | 'right';
type ActionSlot = 'move' | 'jump' | 'attack';
interface SideKeys { move: string; jump: string; attack: string; }
/** Per-hero action labels, e.g. { move: 'Move', jump: 'Jump', attack: 'Sword' }. Keys come from SIDE_KEYS. */
type HeroControls = Record<ActionSlot, string>;

type EnginePhase = 'lobby' | 'playing' | 'paused' | 'results';

interface MatchConfig {
  durationSec: DurationSec;   // 60 | 120 | 300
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
  winner: Winner;             // engine recomputes this from the two active heroes' scores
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
  /** Action labels for all four heroes; the lobby pairs the two active heroes with SIDE_KEYS. */
  controls: Record<PlayerId, HeroControls>;
  create(ctx: MinigameContext): MinigameInstance;
}
```

Also exported from `src/engine/config.ts`:

- `PLAYER_IDS` (`['mario','luigi','peach','daisy']`), `PLAYERS` (`{ name, color }` per hero: Mario `#e53935`, Luigi `#2e9e3e`, Peach `#ff86c2`, Daisy `#ffb52e`), `DURATION_OPTIONS`, `DIFFICULTY_OPTIONS`.
- `SEASON_IDS` (`['spring','summer','autumn','winter']`), `SEASON_OPTIONS` (`RANDOM`/`SPRING`/`SUMMER`/`AUTUMN`/`WINTER` with short hints), `SIDE_OPTIONS` (all four heroes: `MARIO` Sword, `LUIGI` Power Glove, `PEACH` Heart Wand, `DAISY` Flower Hammer; used for both side selectors).
- `SIDE_KEYS`: `{ left: { move: 'A / D', jump: 'W', attack: 'F' }, right: { move: '← / →', jump: '↑', attack: 'Num 0' } }`. The physical right attack code is `Numpad0`; `Ctrl` and `/` are not mapped.
- `DEFAULT_CONFIG`: frozen `{ durationSec: 120, difficulty: 'normal', season: 'random', leftHero: 'mario', rightHero: 'luigi' }`.
- Validators: `isDurationSec`, `isDifficulty`, `isSeasonId`, `isSeasonSetting`, `isPlayerId`, `isLeftHero`, `isRightHero`, `isValidRoster(left, right)` (both known heroes and `left !== right`).
- Pure helpers: `getSeasonLabel(setting)` (returns option label, e.g. `'WINTER'`, `'RANDOM'`), `pickHero(config, side, hero)` (applies a lobby pick: if `hero` is on the other side, that side auto-swaps to the picker's previous hero, so both sides stay distinct), `getSides(config)` -> `{ left, right }` (needs `leftHero` + `rightHero`), `getHeroForSide(config, side)`, `getSideForHero(config, hero)` -> `'left' | 'right' | null` (null for an inactive hero), `getActiveHeroes(config)` -> `[leftHero, rightHero]` in side order, `HeroRoster = Pick<MatchConfig, 'leftHero' | 'rightHero'>`.
- `formatTime(ms)`.

From `src/engine/result.ts`:

- `getWinner(score, leftHero, rightHero)` — compares only the two active heroes' floored scores; higher wins, tie is `'draw'`; inactive heroes never win.
- `sanitizeResult(input, roster)` — all four hero keys are kept in the returned maps; inactive heroes are zeroed (`score`/`hp`/`maxHp`), active counts are floored/clamped, `hp` clamped to `0..maxHp`, `reason` trimmed, and `winner` is always recomputed from the active pair.
- `makeResult(score, hp, maxHp, roster, reason?)` — convenience wrapper over `sanitizeResult`.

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
- Lobby setup includes two 4-option hero rows: **P1 · LEFT KEYS** (`mg-left-hero` -> `leftHero`) and
  **P2 · RIGHT KEYS** (`mg-right-hero` -> `rightHero`). `isLeftHero`/`isRightHero` validate picks;
  `pickHero` enforces the roster invariant `leftHero !== rightHero` by auto-swapping the other side to
  the picker's previous hero. After each pick the engine syncs both radio rows and re-renders the
  controls cards. There are 12 ordered rosters (six unordered pairs).
- Lobby renders game options, game title/description and the controls cards from the registry, so a
  second game requires only a definition + one `registry.register(...)` call in `src/engine/registry.ts`.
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
  `season: 'random'`, otherwise e.g. `WINTER`); it does not know the resolved season. Only the two
  active heroes are rendered, in side order, with side tags (`P1 · LEFT KEYS` / `P2 · RIGHT KEYS`),
  names, colours, hearts and scores. Title is `WINNER: <NAME>` or `DRAW!`; sub copy uses the winner's
  name; a `★ WINNER` badge appears only on the winner's card (none on a draw). Both the winner and the
  displayed players come from the active roster only.

## What `create(ctx)` must do

1. Build everything inside `ctx.mount`. Do not query or modify the rest of the page, and do not
   inject engine-level UI (HUD, pause overlay, results). The engine owns those.
2. Read `ctx.config` once at start (`durationSec`, `difficulty`, `season`, `leftHero`, `rightHero`).
   It is frozen and always holds two distinct active heroes. Difficulty is gameplay-defined (product
   rule: difficulty changes enemy HP); the engine applies no multipliers. `season === 'random'` must be
   resolved to a concrete `SeasonId` (and a fresh arena layout chosen) by the game on every new
   instance/round. Only the two active heroes (`leftHero`, `rightHero`) play; the other two are
   inactive, receive no input and must stay zeroed. Weapons/abilities stay tied to hero identity
   (platformer: Mario Sword, Luigi Power Glove, Peach Heart Wand ranged projectile, Daisy Flower
   Hammer). In the platformer, keys and start/respawn positions follow the keyboard side (left-side
   hero at x = 220, right-side hero at x = 1060, via `SIDE_SPAWNS` / `playerSpawn(leftHero, hero)` /
   `spawnXForHero` in `rules.ts`), while characters, weapons, HP, scores and HUD panels stay with the
   hero. The fixed side keys are `SIDE_KEYS`: left side P1 = A/D, W, F; right side P2 = ←/→, ↑, Num 0
   (`Numpad0`). Games can import pure constants/helpers from `src/engine/config.ts`; do not import
   engine state.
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
     gets the urgent red style. Negative/NaN values display `00:00`.
   - `score`: non-negative integers keyed by all four `PlayerId`s; the HUD reads only the two active
     heroes, showing `leftHero` on the left P1 panel and `rightHero` on the right P2 panel (bound at
     match start from the roster; inactive keys are ignored).
   - `maxHp` / `hp`: `maxHp[player]` heart icons are drawn, the first `hp[player]` filled (`♥`),
     the rest empty (`♡`). Values are clamped/floored by the engine. The HUD also shows `hp/maxHp`
     text and an accessible `"<Name> HP: <hp> of <maxHp>"` label. Use whole hearts (e.g. 3, 5);
     `hp = 0` with `maxHp > 0` renders all empty hearts. `maxHp = 0` renders a dash.
   - Before the first `updateHud`, the HUD shows the configured round length, score `0` and a dash
     for HP. Call `updateHud` once from `create()` with the initial state.
   - HUD stays visible and last values remain while paused. Updates pushed after `finish()` or from
     a destroyed instance are ignored.

5. Call `ctx.finish(result)` when the round ends (timer reaches 0 or another end condition). You may
   pass any `MatchResult` with all four hero keys; the engine runs `sanitizeResult(result, roster)`:
   - counts are floored to non-negative integers;
   - `hp` is clamped to `0..maxHp`;
   - inactive heroes (anyone other than `leftHero`/`rightHero`) are zeroed in `score`, `hp` and `maxHp`;
   - **`winner` is always recomputed from the two active heroes' scores only**: higher score wins,
     equal scores are a draw; the `winner` field you pass is ignored and an inactive hero can never
     win. `makeResult(score, hp, maxHp, roster, reason?)` does this for you (`roster` = `{ leftHero,
     rightHero }`).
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
     for a new Phaser game immediately (Play Again creates a new instance right after). The platformer
     also compensates for a Phaser 3.90 leak in `destroy()` (removes Phaser's `document`
     `visibilitychange` listener and restores the `window.onblur`/`onfocus` handlers it overwrote; see
     `docs/PLATFORMER.md`).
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
- **Right-side attack is `Numpad0`** (numpad zero; displayed as `Num 0`). `Ctrl`, `/`, `P` and `Esc`
  are not mapped; Ctrl is no longer a gameplay key, so no Ctrl chord handling or `Ctrl+P` suppression
  exists anywhere in the shell or the game.
- **Leave-page guard:** the engine keeps a generic `beforeunload` prompt (bound in `bindEvents`,
  removed in `destroy()`): while phase is `playing` or `paused` it calls `preventDefault()` and sets
  `returnValue = ''`, which triggers the browser's leave-page confirmation. In lobby/results it does
  nothing. This is a general accidental-leave safety net and does not and cannot block browser
  shortcuts (e.g. Ctrl+W/T/N); it only prompts before losing an in-progress round.
- While playing (not paused), the engine calls `preventDefault()` on scroll keys: Space, Arrow keys,
  PageUp, PageDown, Home, End — unless the event target is inside a `button`, `input`, `select`,
  `textarea`, `a` or `[contenteditable="true"]` (so keyboard users can still operate HUD buttons).
  Games must preventDefault every key they map in their own input handling. The platformer's
  capture-phase handler ignores events carrying `ctrlKey`, `metaKey` or `altKey` (so browser shortcuts
  such as `Ctrl+P` behave normally), then preventDefaults its eight mapped codes (`KeyA`, `KeyD`,
  `KeyW`, `KeyF`, `ArrowLeft`, `ArrowRight`, `ArrowUp`, `Numpad0`) while the scene is active. Nothing
  is prevented while paused (overlay keeps normal keys).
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

`MinigameDefinition.controls` is `Record<PlayerId, HeroControls>` with an entry for **all four**
heroes: `{ mario: { move, jump, attack }, luigi: {...}, peach: {...}, daisy: {...} }`. The lobby renders
two side cards for the active roster (`config.leftHero` / `config.rightHero`):

- Card 1 (left keys, P1): header = `leftHero` name colored with `PLAYERS[hero].color` plus tag
  `P1 · LEFT KEYS`; rows pair `SIDE_KEYS.left` with that hero's actions.
- Card 2 (right keys, P2): header = `rightHero` name plus tag `P2 · RIGHT KEYS`; rows pair
  `SIDE_KEYS.right` with that hero's actions.
- Row order is fixed `move`, `jump`, `attack` as `<kbd>{keys}</kbd> {action}`.
- `action` labels: short Title Case verb/noun tied to the hero (`Move`, `Jump`, then `Sword`,
  `Power Glove`, `Heart Wand`, `Flower Hammer`). Keys are never embedded in `controls`; they always
  come from `SIDE_KEYS` (`A / D`, `W`, `F` left; `← / →`, `↑`, `Num 0` right).
- Changing either hero re-renders both cards, so action labels always pair with the keys of that
  hero's side (e.g. Peach on left shows `F` Heart Wand; Daisy on right shows `Num 0` Flower Hammer).
- Header, tagline and description should be kid-friendly and mention what the game is; the engine
  already adds the shared pause hint (`P` or `Esc`).

Current platformer controls metadata (action labels only; keys come from `SIDE_KEYS`):

```ts
controls: {
  mario: { move: 'Move', jump: 'Jump', attack: 'Sword' },
  luigi: { move: 'Move', jump: 'Jump', attack: 'Power Glove' },
  peach: { move: 'Move', jump: 'Jump', attack: 'Heart Wand' },
  daisy: { move: 'Move', jump: 'Jump', attack: 'Flower Hammer' },
}
```

Rendered with the default roster (`leftHero: 'mario'`, `rightHero: 'luigi'`): P1 left Mario (`A / D`
Move, `W` Jump, `F` Sword); P2 right Luigi (`← / →` Move, `↑` Jump, `Num 0` Power Glove). With e.g.
`leftHero: 'peach'`, `rightHero: 'daisy'`: P1 left Peach (`F` Heart Wand), P2 right Daisy (`Num 0`
Flower Hammer).

## Registry

`src/engine/registry.ts` exports `MinigameRegistry` (`register`, `has`, `get`, `list`) and the app
singleton `registry`. `register` throws on empty ids and duplicate ids; `list()` preserves
registration order. `registry` currently registers `platformerGame` from
`src/games/platformer/index.ts`. Adding a game: create
`src/games/<new-id>/index.ts` exporting a `MinigameDefinition` (Node-import-safe; lazy-load Phaser and
the scene inside `create()`), import it in `src/engine/registry.ts` and call
`registry.register(newGame)` once. No engine changes needed; the lobby lists games in registration
order and renders each game's `controls` card automatically.

## Test / debug hooks

- `npm test` runs Vitest in `node` environment over `src/**/*.test.ts` (no DOM): **116 tests** today —
  22 config + 6 registry (engine 28) and 88 platformer rules (`rules.test.ts`). Pure gameplay helpers
  can be tested the same way. Because `registry.test.ts` imports the registered game definitions,
  every game `index.ts` must be Node-import-safe (no top-level `phaser`/DOM access).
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
  (including `leftHero`/`rightHero`); `pushHud`/`finish` take the 4-hero-keyed `HudState`/`MatchResult`.
- The platformer additionally exposes `window.__platformerDebug` in dev builds only (gated by
  `import.meta.env.DEV`, deleted on destroy): `snapshot()`, `spawnEnemy` (turtle/mushroom/boo/bobomb;
  debug Bob-ombs start active with the 5000 ms fuse lit), `damageEnemy`, `setEnemyFuse(id, ms)` (QA
  only, clamps to 0..5000; 0 explodes next frame), `placePlayer`, `clearInvuln`, `setPlayerHp`,
  `setTimeLeft`. `setPlayerHp(hero, 0)` only sets HP and pushes the HUD — it does not knock out, burst
  or respawn. Live snapshots include `leftHero`, `rightHero`, `activeHeroes`, `sides`, `heroControls`
  (active two only), `players` for the two active heroes (with `side`, `tag`, `idleMs`, `sleepy`,
  `weapon`, `depth`, plus held-weapon/facing QA fields `flipX`, `heldVisible`, `heldTexture`, `heldX`,
  `heldY`, `heldDepth`, `heldFlipX`, `heldAngle`, `heldAlpha`, `facingCueX`, `facingCueVisible`;
  `idleMs` stays 0 during the 1500 ms intro grace, so a stationary hero sleeps at ~4000 ms scene
  time), `projectiles` (Peach's in-flight hearts), `enemies` with `flying`/`shyMs`/`depth`/
  `fuseLeftMs` (`null` unless lit and active), `blastRadius`, `bobomb { fuseMs, blastRadius,
  playerBlastDamage, enemyBlastDamage, spawnChance, minElapsedMs, respawnGapMs, maxAlive,
  lastLeftElapsedMs }`, `points { turtle, mushroom, boo, bobomb }`, `resolvedSeason`, `layoutId`,
  `layoutName`, and all four hero keys in `score`/`hp`/`maxHp` (inactive heroes `0`). Depth bands:
  ground facing cue 14, ground enemies including Bob-ombs 15, players 20, always-held weapons 21,
  Boo 22, projectiles/attack FX 24–26, nameplates 44, `Zzz` 45, telegraph 60. Booting/destroyed
  snapshots expose `resolvedSeason`, `layoutId`, `layoutName`, `leftHero`, `rightHero`, `sides`.
  See `docs/PLATFORMER.md` for the full API and snapshot shape.
- Neither debug hook is installed in production builds (`vite build`); keep new hooks dev-only,
  minimal, and cleaned up on destroy. `setEnemyFuse` and the other dev-hook identifiers are absent
  from the production bundle.

## Scripts

- `npm run dev` — Vite on `0.0.0.0:5173` (works via localhost or container address).
- `npm run build` — `tsc --noEmit && vite build` to `dist/`.
- `npm run preview` — serve `dist/` on `0.0.0.0:4173`.
- `npm run typecheck` — `tsc --noEmit`.
- `npm run test` — `vitest run`.
