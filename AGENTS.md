# AGENTS.md — operating guide for coding agents

## Project

Local two-player (one keyboard) browser minigame collection: **Block Bros. Minigames**. Currently one game, **Block Bros. Brawl** (`src/games/platformer/`): pick any two of four heroes (Mario, Luigi, Peach, Daisy) vs turtles, shiitake, flying Boo Phantoms and the rare fused **Bob-omb**, across four seasons and five random arenas. A Sleepy rule stops camping: after a ~1.5 s intro grace, 2.5 s without real movement/jump input fizzles attacks until the player moves or jumps. No backend, no accounts, no saved state.

Stack: Vite 8 + TypeScript 5.9 (strict, `noUnusedLocals`/`noUnusedParameters`) + Phaser 3.90 (ARCADE physics) + Vitest 5 (Node env, no DOM). Node 22+. Bundled pixel font (`@fontsource/press-start-2p`), procedural runtime canvas art, WebAudio-synth SFX. No external network at runtime.

## Commands

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Vite dev server on `0.0.0.0:5173` |
| `npm run build` | `tsc --noEmit && vite build` -> `dist/` (harmless chunk-size warning) |
| `npm run preview` | Serve `dist/` on `0.0.0.0:4173` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | `vitest run` (110 tests, ~0.5 s) |

- Dev-only browser checks: `python3` has Playwright installed. Headless Chromium may need `--enable-gpu --use-angle=gl`; script with `python3 - <<'PY'`. Put scripts/screenshots in `/tmp/opencode`. Stop any dev/preview server you start; don't assume ports 5173/4173 are free (use another `--port` if needed).
- No commits unless asked. Do not touch `dist/`, `node_modules/`.

## Repo map

| Path | Role |
| --- | --- |
| `index.html`, `src/main.ts` | Page entry; bootstraps engine, installs dev `window.__minigameDebug` |
| `src/engine/` | Shell: `engine.ts`, `registry.ts`, `types.ts`, `config.ts`, `result.ts` + pure tests |
| `src/ui/style.css` | Lobby, HUD, pause, results styling (incl. per-hero colours) |
| `src/games/platformer/` | Block Bros. Brawl: `rules.ts` (pure: weapons/projectiles, sleepy, layouts, seasons, enemies incl. Bob-omb fuse/blast/rarity helpers, input sides, side spawns), `hero-art.ts` (Peach/Daisy voxel art), `art.ts`, `scene.ts`, `sfx.ts`, `index.ts`, `rules.test.ts` |
| `public/sprites/` | `mario.png`, `luigi.png` (photo cutouts) + `README.md` |
| `assets/` | Source photos `mario.jpg`, `luigi.jpg`, unused `PXL_*.jpg`; `assets/processed/` has sprite scripts + previews |
| `docs/` | `ENGINE_CONTRACT.md` (shell contract), `PLATFORMER.md` (gameplay rules/constants) |
| `vite.config.ts` | Dev/preview host+ports, Vitest `node` env, `src/**/*.test.ts` |

## Ownership & architecture

- Engine owns lobby, settings, HUD, pause overlay, focus-loss auto-pause, results, Play Again, lifecycle/tokens, and the generic `beforeunload` mid-round leave prompt. Games own only what is inside the 16:9 `ctx.mount`.
- Minigame boundary is `MinigameContext`: `mount`, frozen `config`, `updateHud(state)`, `finish(result)`. Return `{ pause, resume, destroy }`.
- `MatchConfig` = `{ durationSec, difficulty, season: 'random' | 'spring' | 'summer' | 'autumn' | 'winter', leftHero: PlayerId, rightHero: PlayerId }` with `PlayerId = 'mario' | 'luigi' | 'peach' | 'daisy'` and the invariant `leftHero !== rightHero` (12 ordered rosters). Defaults: 120 s, `normal`, `random`, `mario` left / `luigi` right. Settings persist across Play Again; **games** resolve `season: 'random'` fresh per round (engine only passes the setting); results kicker shows the configured season (`RANDOM SEASON` when random).
- Roster helpers in `src/engine/config.ts`: `PLAYER_IDS` (`mario, luigi, peach, daisy`), `PLAYERS` colors (`#e53935`, `#2e9e3e`, `#ff86c2`, `#ffb52e`), `SIDE_OPTIONS` (4 heroes), `pickHero(config, side, hero)` (lobby auto-swap: picking the other side's hero swaps that side to your previous hero), `getSides`, `getHeroForSide`, `getSideForHero` (returns `null` for an inactive hero), `getActiveHeroes` (in side order), `isValidRoster`, `isPlayerId`, `isLeftHero`, `isRightHero`. Apply hero picks with `pickHero`, then sync both radio rows and re-render controls cards.
- Sides are fixed keys (`SIDE_KEYS`): left (P1) A/D, W, F; right (P2) ←/→, ↑, **Num 0** (`Numpad0`). Weapons, hearts, scores, HUD panels and nameplates stay with the hero; keys **and start/respawn positions** follow the side (left hero x=220, right hero x=1060; platformer `SIDE_SPAWNS` / `playerSpawn(leftHero, hero)` / `spawnXForHero`).
- HUD panels are bound per match to the two active heroes in side order (left panel = `leftHero` P1, right panel = `rightHero` P2) with per-hero name/colour/aria. Results render only the active pair in side order; winner badge only on the winner (none on a draw). `getWinner(score, leftHero, rightHero)` compares only the active pair; `sanitizeResult(input, roster)` / `makeResult(score, hp, maxHp, roster, reason?)` zero inactive heroes and recompute `winner`, so inactive heroes can never win.
- Contract rules: pause must freeze gameplay **and** the round clock; call `updateHud` from `create()` with initial state and on every HUD change; call `finish` once (engine ignores later calls, recomputes winner from active pair, teardown deferred one microtask); `destroy()` must be idempotent, release listeners/timers/tweens/audio/projectiles, and leave `mount` immediately reusable; never bind `P`/`Escape` to gameplay; never inject engine-level UI. `HudState`/`MatchResult` maps always carry all four hero keys.
- Platformer constants and pure rules live in `src/games/platformer/rules.ts` (weapons/projectiles, sleepy, layouts, seasons, enemy stats incl. Boo and Bob-omb, Bob-omb fuse/blast/rarity helpers, spawn rotation, input sides, side spawns, windup, clock); `scene.ts` imports them. Do not duplicate magic numbers in the scene. Gameplay behavior is documented in `docs/PLATFORMER.md`.
- Authority: `docs/ENGINE_CONTRACT.md` (shell contract) and `docs/PLATFORMER.md` (gameplay). Update the matching doc whenever behavior changes; fix stale doc claims in the same change.

## Adding a minigame

1. Create `src/games/<id>/index.ts` exporting `MinigameDefinition`: `id`, `title`, `tagline`, `description`, `controls: Record<PlayerId, HeroControls>`, `create(ctx)`.
2. `controls` holds action labels for **all four heroes** (`mario`, `luigi`, `peach`, `daisy`), each `{ move, jump, attack }`: platformer uses `Sword`, `Power Glove`, `Heart Wand`, `Flower Hammer`. The lobby pairs the active left/right heroes with fixed `SIDE_KEYS` and renders two side cards (never put key names in `controls`). Inactive heroes simply have no card.
3. Import the definition in `src/engine/registry.ts` and call `registry.register(game)` once; ids unique; registration order = lobby order.
4. Make `index.ts` Node-import-safe: **no top-level `phaser` or `./scene` import** (Phaser touches `window` at module load, and `registry.test.ts` imports game definitions in Node). `create()` loads them with dynamic `import()`.
5. In `create(ctx)`: build only inside `ctx.mount`; resolve `season: 'random'` and any random layout per new instance; use only the two active heroes (`leftHero`/`rightHero`); return idempotent `pause/resume/destroy`; clean up listeners, audio, dev hooks.

## Gotchas (read before editing)

- **Source photo identity — never swap or rename:** `assets/mario.jpg` = cyan figure (letter M) -> `public/sprites/mario.png` with **M**; `assets/luigi.jpg` = orange figure with blue power glove (letter L) -> `luigi.png` with **L**. Regenerate with `python3 assets/processed/prepare_sprites.py` then verify with `python3 assets/processed/verify_sprites.py` (needs Pillow + numpy). Peach and Daisy are **procedural** (`hero-art.ts` 20×32 voxel grid -> textures in `art.ts`), not photos; never replace them with photo cutouts.
- **Engine keyboard vs Phaser (engine unchanged by design):** engine's document-level bubble-phase `keydown` calls `preventDefault()` on Space/Arrow/PageUp/PageDown/Home/End while playing (unless focus is in a button/input/link/editable element). Phaser's keyboard plugin ignores already-`defaultPrevented` events. Platformer therefore reads physical `event.code` via capture-phase `window` listeners in `scene.ts` (`buildInput()`), and preventDefaults its eight mapped codes while the scene is active. Use the same pattern for Phaser games needing arrows/Space, or change the engine scroll guard deliberately and update `docs/ENGINE_CONTRACT.md` + tests.
- **Mapped key codes (physical, layout-independent):** `KeyA`, `KeyD`, `KeyW`, `KeyF`, `ArrowLeft`, `ArrowRight`, `ArrowUp`, `Numpad0`. Right-side attack is numpad zero (`Numpad0`, shown as `Num 0`); it is a physical code so NumLock on/off both work, but P2 needs a full-size keyboard with a numpad. `Slash` and `Ctrl` (`ControlLeft`/`ControlRight`) are not mapped; `Ctrl` is no longer a gameplay key.
- **Keyboard handling:** the platformer's capture-phase handler ignores chords with `ctrlKey`/`metaKey`/`altKey` (so `Ctrl+P`, `Ctrl+F`, `Ctrl+W`, `Alt+F` stay normal browser shortcuts; `Ctrl+P` opens print as usual), then preventDefaults the eight mapped codes while active, and clears held keys on blur/pause/shutdown. Engine also ignores modifier chords, so `Ctrl+P` never pauses; plain `P`/`Esc` pauses/resumes. Engine keeps a generic `beforeunload` prompt while playing/paused (general leave-page guard, not tied to gameplay keys).
- **Roster/side mapping:** never assume two fixed heroes (Mario left / Luigi right) or only `leftHero`. Derive sides and spawns from both `config.leftHero` and `config.rightHero` via the engine helpers; never hard-code a hero to a side. Scene uses pure `heroInput(held, roster)`/`sideInput` helpers from `rules.ts` (inactive heroes get all-false input); HUD/nameplates show hero names with P1/P2 tags.
- **Sleepy rule (anti-camping):** `SLEEPY_IDLE_MS = 2500`, `SLEEPY_HINT_MS = 900`, `INTRO_BANNER_MS = 1500`. Activity is computed by pure `hasActiveInput({ left, right, jump })` = **net horizontal direction (left XOR right) or jump**; holding both directions cancels and does NOT count (both directions + jump counts), and attack never counts. `advanceIdle(idleMs, activeInput, dtMs, limitMs)` caps at `limitMs`; `isSleepy` is `>= 2500`. Intro grace holds `idleMs` at 0 while `elapsedMs < INTRO_BANNER_MS`, so a stationary player falls asleep ≈4000 ms after scene start; pause freezes the timer. While sleepy, no new melee swing and no new Peach heart; in-flight attacks/projectiles finish; enemies (and contact) still hurt; real move/jump wakes instantly into a wake flash and clears the fizzle-hint throttle, but **does not reset attack cooldown** (it is normally already ready after 2.5 s); dead/respawning accumulate none and respawn resets; fizzle hint text is `MOVE TO WAKE!`. Debug snapshot exposes `players[hero].idleMs` and `.sleepy`.
- **Peach projectile:** pure helpers `HEART_PROJECTILE` (620 px/s, 1100 ms, 32×30, no gravity, `spawnOffsetY = 62`), `spawnProjectile`, `advanceProjectile`, `projectileRect` in `rules.ts`. One active hit then despawns, no friendly fire, kill credit to Peach; scene tracks in-flight hearts (visuals `TEX.heart` depth 25, trail 24) and exposes them in debug `snapshot().projectiles`.
- **Weapons table:** `WEAPONS` in `rules.ts` covers all four heroes (`kind: 'melee' | 'projectile'`): Mario 300 ms/1 dmg/110 px; Luigi 600 ms/2 dmg/95 px; Peach 420 ms/1 dmg ranged; Daisy 650 ms/2 dmg/108 px heavy knockback/stagger. Keep balance/DPS constant tests passing if tuning.
- **Bob-omb (rare, fuse, blast):** 4th enemy type (`ENEMY_TYPES` includes `'bobomb'`, but the base rotation bag `ROTATION_TYPES` stays `[turtle, mushroom, boo]`). `BOBOMB` constants + pure helpers in `rules.ts`: `isInBlastRadius`, `advanceFuse`, `fuseProgress`, `isFuseDanger`, `fuseFlashPeriodMs`/`fuseFlashOn`, `fuseSpinRadPerSec`, `fuseBeepIntervalMs`, `pointsForKill(type, cause)` (`cause: 'blast'` → 0), `blastDirectionX`, `bobombSpawnEligible`, `pickSpawnType`. Key rules: auto fuse 5000 ms after active (450 ms spawn puff first, fuse `null` while spawning); max 1 alive; never in the opening pair; eligible at `elapsedMs >= 7000` and `>= 12000 ms` since the last Bob-omb left (defused/exploded), then 12% per spawn attempt **only when a free spawn slot exists** (a full arena consumes no roll); contact damage 0 (no contact windup); HP 2/3/4 on Easy/Normal/Hard; points 50 only when defused by a weapon (blast gives the bomb and blast-killed enemies 0 points); explosion at fuse 0 does 2 hearts to vulnerable active heroes in 170 px (sleeping heroes included, i-frames/spawn invuln skip) with knockback `520/-360` + 1300 ms i-frames and clears contact windups, and 4 HP to other active enemies inside (Boo may go shy; no chain explosions). Fuse freezes while spawning (unlit), paused, after round end and on destroy.
- **Boo/Bob-omb depth & layering:** Boo sprite depth 22 (above players 20; below projectiles/attack FX 24–26, season chip 40, nameplates 44, `Zzz` bubble 45, floating text 46, telegraph 60); ground enemies incl. Bob-omb 15 (Bob-omb key 17, glow/pulse 16, fuse spark 23; fuse UI/danger ring/explosion FX above players at 60/64). Debug `snapshot()` exposes `depth` for players, projectiles and enemies.
- **Seasons/layouts:** pure functions in `rules.ts` (`resolveSeason`, `pickLayout`, `LAYOUTS`, `SEASON_INFO`, reachability helpers). Seasons are cosmetic only (art/weather/intro/chip); layout is rolled fresh every round independent of season. Weather, projectiles, Bob-omb fuse/explosion tweens, Zzz tweens and sleepy timers run on clamped frame delta so pause freezes them.
- **Dev-only debug hooks:** `window.__minigameDebug` (`src/main.ts`) and `window.__platformerDebug` (`platformer/index.ts`) are gated by `import.meta.env.DEV` and stripped from production builds. Platformer live snapshot has `players` for the two active heroes only, `projectiles`, `leftHero`, `rightHero`, `activeHeroes`, `sides`, `heroControls`, `resolvedSeason`, `layoutId`, `layoutName`, `blastRadius`, `bobomb { fuseMs, blastRadius, playerBlastDamage, enemyBlastDamage, spawnChance, minElapsedMs, respawnGapMs, maxAlive, lastLeftElapsedMs }`, `points.bobomb`, per-enemy `flying`/`shyMs`/`depth`/`fuseLeftMs` (`null` unless lit+active) and `players[hero].{side,tag,idleMs,sleepy,weapon}`; booting/destroyed snapshot includes `resolvedSeason`, `layoutId`, `layoutName`, `leftHero`, `rightHero`, `sides`. Dev-only extra method `setEnemyFuse(id, ms)` overwrites an active Bob-omb's remaining fuse (clamped 0..5000, 0 explodes next frame). `setPlayerHp(hero, 0)` only sets HP + pushes HUD — it does **not** KO/respawn. Keep hooks minimal, drive real code paths, guard when not ready/ended/destroyed, and delete on `destroy()` only if still yours.
- **Tests run in Node (no DOM):** **110 tests** today — 22 `config.test.ts` + 6 `registry.test.ts` (engine 28) and 82 `rules.test.ts`. Keep pure rules/helpers Phaser-free in `rules.ts`; any file a test imports must not touch `window`/`document` or `phaser` at top level. Add tests for non-trivial rules.
- **Pause & delta:** scene clamps frame delta to 100 ms (`MAX_FRAME_MS`). Never use wall-clock (`Date.now`/`performance.now`) for round timers or the sleepy timer; use frame delta so pause/focus-loss freeze correctly. Clear held keys on pause/blur.
- **Runtime assets/network:** no external network requests, no CDN. Sprites load from absolute `/sprites/...` (`public/`). Fonts come bundled via `@fontsource`. Phaser build logs a large-chunk warning — harmless. If Phaser or the scene chunk fails to load, `platformer/index.ts` shows a mount-local error card and retries the failed scene chunk with a cache-busted URL on the next Start; a rejected Phaser vendor chunk may require a page reload.
- **Phaser 3.90 leak cleanup (`platformer/index.ts`):** Phaser's `VisibilityHandler` leaves a `document` `visibilitychange` listener and overwrites `window.onblur`/`onfocus` after `destroy()`. `index.ts` wraps `document.addEventListener` during the boot window to capture Phaser's listener and restores the previous `window.onblur`/`onfocus` in `teardown()`. Keep this cleanup (and its `shortcut:` comment) if upgrading Phaser; remove it only once Phaser fixes the leak itself.
- Don't add dependencies casually; no external art/audio files (only photo-derived sprites and synthesized WebAudio SFX). Enemies/arena/seasons/heroes/effects are procedural `art.ts`/`hero-art.ts` textures; SFX in `sfx.ts` are try/catch-guarded and fail silent.
- HUD hearts: use whole hearts; `maxHp`/`hp` are clamped by engine; `ctx.updateHud`/`finish` are token-guarded per instance.

## Conventions

- Strict TS, no `any` creep, follow existing style (small pure helpers exported from `rules.ts`, named constants, no magic numbers in `scene.ts`).
- Comment only non-obvious "why" (one line). Record shortcuts as `shortcut: <limit>, <when to upgrade>`.
- Tests next to code as `*.test.ts`; run `npm run typecheck` and `npm test` before finishing. Run `npm run build` when touching Phaser imports, boot loading or dev-hook gating.
- Keep the docs accurate and cross-links valid; README is user-facing, AGENTS.md is agent-facing.

## Docs index

| Doc | Contents |
| --- | --- |
| `README.md` | Quick start, how to play, characters/weapons, Sleepy rule, controls, enemies/difficulty, seasons/arenas, repo map, scripts, adding a game, sprites, limitations |
| `docs/ENGINE_CONTRACT.md` | Types, 4-hero roster/config/controls metadata, result/winner roster rules, ownership, lifecycle, `create(ctx)` requirements, HUD/results rules, keyboard rules, registry, debug hooks |
| `docs/PLATFORMER.md` | Block Bros. Brawl heroes/weapons/projectiles, Sleepy rule, controls/sides, physics, layouts, seasons/weather, enemies incl. Boo and Bob-omb (fuse/blast/rarity), difficulty table, windup rule, fallback, pause/teardown, audio, dev hook API |
| `public/sprites/README.md` | Sprite specs, cutout pipeline, verification, known imperfections |

## Known limitations (keep in mind)

- Local pass-and-play keyboard only; no touch, gamepad, online, accounts, or persistence.
- Full-size keyboard with a numpad is required for P2's attack (`Num 0` / `Numpad0`). Plain `P`, `Esc` or the HUD PAUSE button pauses; `beforeunload` prompts before leaving mid-round, but browser-reserved shortcuts cannot be blocked.
- Peach's Heart Wand deliberately has lower sustained DPS than melee (range is the payoff); Sleepy prevents long-range camping.
- The rare Bob-omb only rolls when a free spawn slot exists (a full arena from idle play can go a long time without one); defusing pays 50, but an explosion and blast-killed enemies pay 0.
- Engine keyboard scroll guard makes Phaser's keyboard plugin ignore Arrow/Space (see gotcha); games using those keys need capture-phase `window` listeners, as the platformer does.
- Boo Phantoms deliberately pass through platforms (flying, no gravity/platform collisions). Ground enemies can occasionally hop in place under some platforms (accepted AI edge case); Bob-ombs never hop.
- If the Phaser vendor chunk itself fails to load once, its rejection stays cached for the document and a full page reload may be needed before a new Start succeeds.
- Sprite edges slightly soft at 1:1 from phone photos (invisible at in-game size); minor imperfections listed in `public/sprites/README.md`.
