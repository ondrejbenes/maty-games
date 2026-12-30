import type { MatchResult, MinigameContext, MinigameDefinition, MinigameInstance, PlayerId, SeasonId } from '../../engine/types';
import { initialHud, resolveSeason, VIEW_H, VIEW_W } from './rules';
import type { MushroomHuntScene, MushroomHuntSnapshot, MushroomHuntSwingResult } from './scene';
import { Sfx } from './sfx';

export interface MushroomHuntLiveSnapshot extends MushroomHuntSnapshot {
  paused: boolean;
  ended: boolean;
}

export interface MushroomHuntBootSnapshot {
  phase: 'booting' | 'destroyed';
  paused: boolean;
  ended: boolean;
  /** Already resolved at match creation, so QA can read the roll before Phaser finishes booting. */
  resolvedSeason: SeasonId;
  leftHero: PlayerId;
  rightHero: PlayerId;
  sides: { left: PlayerId; right: PlayerId };
  roster: { leftHero: PlayerId; rightHero: PlayerId };
}

export type MushroomHuntDebugSnapshot = MushroomHuntLiveSnapshot | MushroomHuntBootSnapshot;

/** Dev-only test surface exposed as `window.__mushroomHuntDebug` (only when `import.meta.env.DEV`). */
export interface MushroomHuntDebugApi {
  /** Current match state, or `{ phase: 'booting' | 'destroyed', ... }` when no scene is live. */
  snapshot(): MushroomHuntDebugSnapshot;
  /** Moves an active hero to the nearest walkable spot to (x, y). */
  placePlayer(hero: PlayerId, x: number, y: number): boolean;
  /**
   * Opens a closed house for `byHero` (default leftHero) through the real knock path; position-independent,
   * knock phase only, house 1..8, hero must not have knocked yet. Returns false when not valid.
   */
  knockHouse(houseNumber: number, byHero?: PlayerId): boolean;
  /**
   * Real action-key swing for an active hero (same path as F / Num 0): `knock` at a valid closed door,
   * `attack` (score wiped to 0) only when an active mushroom is within ATTACK_RADIUS (60 px) of the hero,
   * otherwise a harmless `whiff`. Returns null for an inactive/ended/destroyed hero. Use `placePlayer` to
   * move the hero next to (or away from) a mushroom before calling.
   */
  attack(hero: PlayerId): MushroomHuntSwingResult | null;
  /** Overwrite the current phase countdown (clamped to 0..phase length); takes effect on the next frame. */
  setPhaseTimeLeft(ms: number): boolean;
  /** Collects a spawned mushroom through the real collect path (+10 green / +20 red); hero optional. */
  collectMushroom(id: number, hero?: PlayerId): boolean;
  /** Sets a ready/collecting mushroom's wait progress (0..1000 ms); 1000 completes / collects it. */
  setMushroomProgress(id: number, ms: number): boolean;
  /** Skips ahead: knock with knocks / collect wipes remaining mushrooms for 0 pts; knock with none -> noKnock. */
  forceRoundEnd(): boolean;
}

declare global {
  interface Window {
    __mushroomHuntDebug?: MushroomHuntDebugApi;
  }
}

/**
 * URL of a chunk whose dynamic import failed (recovered from the error message). Kept at module scope so a
 * later Start — which builds a brand-new instance — can retry that chunk under a cache-busted URL.
 */
let failedBootChunkUrl: string | null = null;
/** Cache-busted URL that already recovered a failed chunk in this document, used for silent fallbacks. */
let recoveredChunk: { original: string; busted: string } | null = null;

/**
 * Phaser 3.90's VisibilityHandler registers `document.addEventListener('visibilitychange' | <vendor>, onChange)`
 * and overwrites `window.onblur` / `window.onfocus` inside `Game.start()`, and removes none of them on
 * `game.destroy(true)`. `beginVisibilityCapture()` patches `document.addEventListener` only for that boot
 * window and restores it the moment the listener is captured (or right after Game 'ready', or after a short
 * timeout, or on teardown); `releaseVisibilityCapture()` removes the captured listener and restores the
 * overwritten window handlers.
 * shortcut: Phaser 3.90 VisibilityHandler listener/global leak; delete this capture once Phaser removes its
 * visibilitychange listener and restores window.onblur/onfocus on destroy.
 */
const VISIBILITY_EVENT_TYPES = new Set(['visibilitychange', 'webkitvisibilitychange', 'mozvisibilitychange', 'msvisibilitychange', 'pause']);
const VISIBILITY_CAPTURE_TIMEOUT_MS = 1500;

interface CapturedDocListener {
  type: string;
  listener: EventListenerOrEventListenerObject;
  capture: boolean;
}

type WindowFocusHandler = typeof window.onblur;

function createMushroomHuntGame(ctx: MinigameContext): MinigameInstance {
  // Fixed seasons stay; RANDOM is rolled once per match (fresh on every Play Again / new instance).
  const season = resolveSeason(ctx.config.season);
  const config: Readonly<{ season: SeasonId; leftHero: PlayerId; rightHero: PlayerId }> = Object.freeze({
    season,
    leftHero: ctx.config.leftHero,
    rightHero: ctx.config.rightHero,
  });
  const sfx = new Sfx();

  // Phaser touches `window` at module load, and the engine's Node tests import this definition,
  // so Phaser and the scene are loaded on demand inside create() (browser only).
  let game: import('phaser').Game | null = null;
  let sceneKey = 'mushroom-hunt';
  let scene: MushroomHuntScene | null = null;
  let ready = false;
  let paused = false;
  let ended = false;
  let destroyed = false;
  let pauseSyncQueued = false;
  let bootErrorEl: HTMLElement | null = null;

  // Phaser 3.90 visibility listener / window.onblur|onfocus cleanup (see VISIBILITY_EVENT_TYPES comment).
  let visCaptureStop: (() => void) | null = null;
  let visListeners: CapturedDocListener[] = [];
  let visReleased = false;
  let visPrevBlur: WindowFocusHandler = null;
  let visPrevFocus: WindowFocusHandler = null;
  let visInstalledBlur: WindowFocusHandler = null;
  let visInstalledFocus: WindowFocusHandler = null;

  function beginVisibilityCapture(): void {
    visReleased = false;
    visListeners = [];
    visInstalledBlur = null;
    visInstalledFocus = null;
    visPrevBlur = window.onblur;
    visPrevFocus = window.onfocus;
    const doc = document;
    const originalAdd = doc.addEventListener;
    const hadOwnAdd = Object.prototype.hasOwnProperty.call(doc, 'addEventListener');
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const stop = (): void => {
      if (stopped) return;
      stopped = true;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      if (hadOwnAdd) doc.addEventListener = originalAdd;
      else delete (doc as { addEventListener?: unknown }).addEventListener;
    };
    const settleGlobals = (): void => {
      // VisibilityHandler assigns window.onblur/onfocus right after registering its document listener.
      if (visReleased || destroyed) {
        if (window.onblur !== visPrevBlur) window.onblur = visPrevBlur;
        if (window.onfocus !== visPrevFocus) window.onfocus = visPrevFocus;
        return;
      }
      if (window.onblur !== visPrevBlur) visInstalledBlur = window.onblur;
      if (window.onfocus !== visPrevFocus) visInstalledFocus = window.onfocus;
    };
    const patched = function (
      this: Document,
      type: string,
      listener: EventListenerOrEventListenerObject | null,
      options?: boolean | AddEventListenerOptions,
    ): void {
      if (listener && VISIBILITY_EVENT_TYPES.has(type)) {
        visListeners.push({ type, listener, capture: typeof options === 'boolean' ? options : options?.capture === true });
        queueMicrotask(settleGlobals);
        stop();
      }
      originalAdd.call(doc, type, listener as EventListenerOrEventListenerObject, options);
    };
    doc.addEventListener = patched as typeof doc.addEventListener;
    timer = setTimeout(stop, VISIBILITY_CAPTURE_TIMEOUT_MS);
    visCaptureStop = stop;
  }

  function releaseVisibilityCapture(): void {
    visReleased = true;
    visCaptureStop?.();
    visCaptureStop = null;
    for (const entry of visListeners) {
      try {
        document.removeEventListener(entry.type, entry.listener, entry.capture);
      } catch {
        /* ignore */
      }
    }
    visListeners = [];
    if (visInstalledBlur !== null && window.onblur === visInstalledBlur) window.onblur = visPrevBlur;
    if (visInstalledFocus !== null && window.onfocus === visInstalledFocus) window.onfocus = visPrevFocus;
    visInstalledBlur = null;
    visInstalledFocus = null;
  }

  // Push the initial HUD synchronously so the shell never shows a dash for hearts.
  ctx.updateHud(initialHud(config));

  const hooks = {
    updateHud: (state: ReturnType<typeof initialHud>) => {
      if (destroyed || ended) return;
      ctx.updateHud(state);
    },
    finish: (result: MatchResult) => {
      if (destroyed || ended) return;
      ended = true;
      ctx.finish(result);
    },
    isExternallyPaused: () => paused,
    onReady: (readyScene: MushroomHuntScene) => {
      scene = readyScene;
      ready = true;
      syncScenePause();
    },
  };

  /**
   * Apply the external paused flag to the Phaser scene, but only while the scene is in a state Phaser
   * can pause/resume (RUNNING <-> PAUSED). Pausing during create() is ignored with a console warning, so a
   * pause requested before/during boot is retried on a microtask, once create() has returned.
   */
  function syncScenePause(): void {
    if (destroyed || !ready || !scene || !game) return;
    const sys = scene.sys;
    if (paused) {
      if (sys.isActive()) {
        try {
          game.scene.pause(sceneKey);
        } catch {
          /* ignore */
        }
      } else if (!sys.isPaused() && !pauseSyncQueued) {
        pauseSyncQueued = true;
        queueMicrotask(() => {
          pauseSyncQueued = false;
          syncScenePause();
        });
      }
    } else if (sys.isPaused()) {
      try {
        game.scene.resume(sceneKey);
      } catch {
        /* ignore */
      }
    }
  }

  /** Mount-local, blocky fallback shown when Phaser or its scene chunk cannot be loaded. */
  function showBootError(): void {
    if (destroyed || bootErrorEl) return;
    const root = document.createElement('div');
    root.className = 'mushroom-hunt-boot-error';
    root.dataset.bootError = 'true';
    root.setAttribute('role', 'alert');
    root.style.cssText =
      // z-index 4: above the bare stage background but below the engine's pause overlay (z-index 5).
      'position:absolute;inset:0;z-index:4;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;' +
      'background:linear-gradient(180deg,#7a4a26 0%,#3d2a18 100%);font-family:"Trebuchet MS","Segoe UI",system-ui,sans-serif;color:#fdf1d6;';

    const card = document.createElement('div');
    card.style.cssText =
      'max-width:660px;padding:26px 28px 24px;text-align:center;background:#2a1c12;border:4px solid #1b140d;' +
      'box-shadow:inset 3px 3px 0 rgba(255,255,255,0.12),inset -3px -3px 0 rgba(0,0,0,0.4),0 8px 0 rgba(0,0,0,0.45);';

    const badge = document.createElement('div');
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = '!';
    badge.style.cssText =
      'width:46px;height:46px;line-height:46px;margin:0 auto 16px;background:#ffd23f;border:4px solid #1b140d;' +
      'box-shadow:inset -4px -4px 0 #c98f1a,inset 4px 4px 0 #fff3b0;font-family:"Press Start 2P","Courier New",monospace;' +
      'font-size:24px;color:#1b140d;';

    const title = document.createElement('h2');
    title.textContent = 'GAME FAILED TO START';
    title.style.cssText =
      'margin:0 0 14px;font-family:"Press Start 2P","Courier New",monospace;font-size:18px;font-weight:400;line-height:1.5;' +
      'color:#ffd23f;text-shadow:3px 3px 0 #1b140d;';

    const copy = document.createElement('p');
    copy.textContent = 'The mushroom hunt could not load. Check your connection, then click QUIT above to return to the menu and try again.';
    copy.style.cssText = 'margin:0;font-size:17px;line-height:1.5;color:#fdf1d6;';

    card.append(badge, title, copy);
    root.append(card);
    ctx.mount.append(root);
    bootErrorEl = root;
  }

  function hideBootError(): void {
    if (!bootErrorEl) return;
    bootErrorEl.remove();
    bootErrorEl = null;
  }

  const debugApi: MushroomHuntDebugApi = {
    snapshot(): MushroomHuntDebugSnapshot {
      if (!scene || !ready) {
        return {
          phase: destroyed ? 'destroyed' : 'booting',
          paused,
          ended,
          resolvedSeason: season,
          leftHero: config.leftHero,
          rightHero: config.rightHero,
          sides: { left: config.leftHero, right: config.rightHero },
          roster: { leftHero: config.leftHero, rightHero: config.rightHero },
        };
      }
      return { ...scene.debugSnapshot(), paused, ended };
    },
    placePlayer(hero, x, y) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugPlacePlayer(hero, x, y);
    },
    knockHouse(houseNumber, byHero) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugKnockHouse(houseNumber, byHero);
    },
    attack(hero) {
      if (destroyed || ended || !scene || !ready) return null;
      return scene.debugAttack(hero);
    },
    setPhaseTimeLeft(ms) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetPhaseTimeLeft(ms);
    },
    collectMushroom(id, hero) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugCollectMushroom(id, hero);
    },
    setMushroomProgress(id, ms) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetMushroomProgress(id, ms);
    },
    forceRoundEnd() {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugForceRoundEnd();
    },
  };

  if (import.meta.env.DEV) window.__mushroomHuntDebug = debugApi;

  /** Browsers cache a rejected dynamic import, so a failed scene chunk is retried with a cache-busted URL. */
  function rememberFailedChunk(error: unknown): void {
    const text = error instanceof Error ? error.message : String(error);
    const match = /https?:\/\/[^\s'")]+\.(?:m?js|ts)(?:\?[^\s'")]*)?/.exec(text);
    if (match) failedBootChunkUrl = match[0];
  }

  type BootModules = [{ default: typeof import('phaser') }, typeof import('./scene')];

  async function importBusted(failedUrl: string): Promise<BootModules> {
    const phaserModule = (await import('phaser')) as unknown as { default: typeof import('phaser') };
    const busted = new URL(failedUrl, window.location.href);
    busted.searchParams.set('retry', String(Date.now()));
    const sceneModule = (await import(/* @vite-ignore */ busted.href)) as unknown as typeof import('./scene');
    recoveredChunk = { original: failedUrl, busted: busted.href };
    return [phaserModule, sceneModule];
  }

  async function loadBootModules(): Promise<BootModules> {
    const pendingFailure = failedBootChunkUrl;
    if (pendingFailure) {
      try {
        const modules = await importBusted(pendingFailure);
        failedBootChunkUrl = null;
        return modules;
      } catch (error) {
        rememberFailedChunk(error);
        throw error;
      }
    }
    try {
      const modules = await Promise.all([import('phaser'), import('./scene')]);
      recoveredChunk = null;
      return modules;
    } catch (error) {
      rememberFailedChunk(error);
      const url = failedBootChunkUrl;
      if (url && recoveredChunk && recoveredChunk.original === url) {
        try {
          const modules = await importBusted(url);
          failedBootChunkUrl = null;
          return modules;
        } catch (retryError) {
          rememberFailedChunk(retryError);
        }
      }
      throw error;
    }
  }

  async function boot(): Promise<void> {
    try {
      const [phaserModule, sceneModule] = await loadBootModules();
      failedBootChunkUrl = null;
      if (destroyed) return;
      const Phaser = phaserModule.default;
      const { MushroomHuntScene: SceneClass, SCENE_KEY } = sceneModule;
      sceneKey = SCENE_KEY;
      const mh = new SceneClass(config, hooks, sfx);
      beginVisibilityCapture();
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: ctx.mount,
        width: VIEW_W,
        height: VIEW_H,
        backgroundColor: '#7fd35a',
        pixelArt: true,
        roundPixels: true,
        banner: false,
        audio: { noAudio: true },
        scale: {
          mode: Phaser.Scale.FIT,
          autoCenter: Phaser.Scale.CENTER_BOTH,
          width: VIEW_W,
          height: VIEW_H,
        },
        scene: [mh],
      });
      // Game emits 'ready' right before start() registers the visibility listener synchronously.
      game.events.once('ready', () => queueMicrotask(() => visCaptureStop?.()));
    } catch (error) {
      teardown();
      if (!destroyed) {
        console.error('[mushroom-hunt] failed to start', error);
        showBootError();
      }
    }
  }

  function teardown(): void {
    if (import.meta.env.DEV && window.__mushroomHuntDebug === debugApi) delete window.__mushroomHuntDebug;
    hideBootError();
    pauseSyncQueued = false;
    try {
      scene?.shutdownScene();
    } catch {
      /* ignore */
    }
    scene = null;
    ready = false;
    const running = game;
    game = null;
    try {
      running?.destroy(true);
    } catch {
      /* ignore */
    }
    releaseVisibilityCapture();
    sfx.close();
  }

  void boot();

  return {
    pause() {
      if (destroyed || paused) return;
      paused = true;
      syncScenePause();
    },
    resume() {
      if (destroyed || !paused) return;
      paused = false;
      syncScenePause();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      teardown();
    },
  };
}

export const mushroomHuntGame: MinigameDefinition = {
  id: 'mushroom-hunt',
  title: 'Mushroom Hunt',
  tagline: 'Knock on doors, collect mushrooms — attack a mushroom and your points drop to 0!',
  description:
    'A cozy blocky neighborhood of 8 numbered houses, 4 rounds and no fighting! Each round you get 10 seconds to knock on ONE closed house (stand at its door and press F or Num 0). Out pop 2 or 3 mushrooms into the garden: green mushrooms are worth 10 points and red mushrooms are worth 20 points. Wait 1 second beside a mushroom to collect it during the 20-second collect phase — step away too early and the wait starts over. The big rule: hitting a mushroom with a swing (F or Num 0) is an attack and wipes your whole score to 0 — only knock at closed doors, never swing at mushrooms! Swinging at empty air is a harmless whiff and costs nothing. Score more than your buddy over 4 rounds to win. Every match plays in spring, summer, autumn or winter.',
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
  },
  create: createMushroomHuntGame,
};
