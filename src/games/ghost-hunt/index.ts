import type { MatchResult, MinigameContext, MinigameDefinition, MinigameInstance, PlayerId } from '../../engine/types';
import { initialHud, resolveGhostDuration, VIEW_H, VIEW_W } from './rules';
import type { AimDir, GhostDurationSec } from './rules';
import type { GhostHuntScene, GhostHuntSnapshot } from './scene';
import { Sfx } from './sfx';
import type { Difficulty } from '../../engine/types';

export interface GhostHuntLiveSnapshot extends GhostHuntSnapshot {
  paused: boolean;
  ended: boolean;
}

export interface GhostHuntBootSnapshot {
  phase: 'booting' | 'destroyed';
  paused: boolean;
  ended: boolean;
  durationSec: GhostDurationSec;
  difficulty: Difficulty;
  leftHero: PlayerId;
  rightHero: PlayerId;
  sides: { left: PlayerId; right: PlayerId };
  roster: { leftHero: PlayerId; rightHero: PlayerId };
  heroControls: { left: { move: string; jump: string; attack: string }; right: { move: string; jump: string; attack: string } };
}

export type GhostHuntDebugSnapshot = GhostHuntLiveSnapshot | GhostHuntBootSnapshot;

/** Dev-only test surface exposed as `window.__ghostHuntDebug` (only when `import.meta.env.DEV`). */
export interface GhostHuntDebugApi {
  /** Current match state, or `{ phase: 'booting' | 'destroyed', ... }` when no scene is live. */
  snapshot(): GhostHuntDebugSnapshot;
  /** Moves an active hero to the nearest walkable spot to (x, y); optional aim direction. */
  placePlayer(hero: PlayerId, x: number, y: number, aimDir?: AimDir): boolean;
  /** Moves an alive ghost to (x, y) clamped inside the ghost bounds (zeroes its velocity). */
  placeGhost(id: number, x: number, y: number): boolean;
  /** Points an active hero's flashlight (and facing) along one of the 8 directions. */
  setPlayerAim(hero: PlayerId, dir: AimDir): boolean;
  /**
   * Real net-catch completion: needs hunt phase, an alive ghost and the hero (default: current netter or
   * closest hero) within NET_RADIUS. Runs stepNetHold + completeCatch (+10, poof, respawn timer).
   */
  catchGhost(id: number, hero?: PlayerId): boolean;
  /** Freezes/unfreezes ghost movement only (AI speed, light detection and net holds keep running). */
  setGhostFrozen(frozen: boolean): boolean;
  /** Sets a ghost's velocity (and scalar speed) directly; for speed QA with ghosts frozen. */
  setGhostVelocity(id: number, vx: number, vy: number): boolean;
  /** Overwrite the current phase countdown (clamped to 0..phase length); takes effect next frame. */
  setPhaseTimeLeft(ms: number): boolean;
  /** Sets one hero's net-hold timer (0..NET_HOLD_MS); real contact rules advance or reset it next frame. */
  setNetProgress(id: number, ms: number, hero?: PlayerId): boolean;
}

declare global {
  interface Window {
    __ghostHuntDebug?: GhostHuntDebugApi;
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

function createGhostHuntGame(ctx: MinigameContext): MinigameInstance {
  const durationSec = resolveGhostDuration(ctx.config.durationSec);
  const config: Readonly<{ durationSec: GhostDurationSec; difficulty: Difficulty; leftHero: PlayerId; rightHero: PlayerId }> = Object.freeze({
    durationSec,
    difficulty: ctx.config.difficulty,
    leftHero: ctx.config.leftHero,
    rightHero: ctx.config.rightHero,
  });
  const sfx = new Sfx();

  // Phaser touches `window` at module load, and the engine's Node tests import this definition,
  // so Phaser and the scene are loaded on demand inside create() (browser only).
  let game: import('phaser').Game | null = null;
  let sceneKey = 'ghost-hunt';
  let scene: GhostHuntScene | null = null;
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

  // Push the initial HUD synchronously so the shell never shows a dash for hearts or the clock.
  ctx.updateHud(initialHud(config, durationSec));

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
    onReady: (readyScene: GhostHuntScene) => {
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
    root.className = 'ghost-hunt-boot-error';
    root.dataset.bootError = 'true';
    root.setAttribute('role', 'alert');
    root.style.cssText =
      // z-index 4: above the bare stage background but below the engine's pause overlay (z-index 5).
      'position:absolute;inset:0;z-index:4;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;' +
      'background:linear-gradient(180deg,#241a4a 0%,#0b0a1c 100%);font-family:"Trebuchet MS","Segoe UI",system-ui,sans-serif;color:#f3ecff;';

    const card = document.createElement('div');
    card.style.cssText =
      'max-width:660px;padding:26px 28px 24px;text-align:center;background:#15102a;border:4px solid #0a0718;' +
      'box-shadow:inset 3px 3px 0 rgba(255,255,255,0.12),inset -3px -3px 0 rgba(0,0,0,0.4),0 8px 0 rgba(0,0,0,0.45);';

    const badge = document.createElement('div');
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = '!';
    badge.style.cssText =
      'width:46px;height:46px;line-height:46px;margin:0 auto 16px;background:#ffa63c;border:4px solid #0a0718;' +
      'box-shadow:inset -4px -4px 0 #c96a14,inset 4px 4px 0 #ffd08a;font-family:"Press Start 2P","Courier New",monospace;' +
      'font-size:24px;color:#0a0718;';

    const title = document.createElement('h2');
    title.textContent = 'GAME FAILED TO START';
    title.style.cssText =
      'margin:0 0 14px;font-family:"Press Start 2P","Courier New",monospace;font-size:18px;font-weight:400;line-height:1.5;' +
      'color:#ffd23f;text-shadow:3px 3px 0 #0a0718;';

    const copy = document.createElement('p');
    copy.textContent = 'The ghost hunt could not load. Check your connection, then click QUIT above to return to the menu and try again.';
    copy.style.cssText = 'margin:0;font-size:17px;line-height:1.5;color:#f3ecff;';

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

  const bootSnapshot = (): GhostHuntBootSnapshot => ({
    phase: destroyed ? 'destroyed' : 'booting',
    paused,
    ended,
    durationSec,
    difficulty: config.difficulty,
    leftHero: config.leftHero,
    rightHero: config.rightHero,
    sides: { left: config.leftHero, right: config.rightHero },
    roster: { leftHero: config.leftHero, rightHero: config.rightHero },
    heroControls: {
      left: { move: 'W A S D', jump: '', attack: '' },
      right: { move: '← ↑ ↓ →', jump: '', attack: '' },
    },
  });

  const debugApi: GhostHuntDebugApi = {
    snapshot(): GhostHuntDebugSnapshot {
      if (!scene || !ready) return bootSnapshot();
      return { ...scene.debugSnapshot(), paused, ended };
    },
    placePlayer(hero, x, y, aimDir) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugPlacePlayer(hero, x, y, aimDir);
    },
    placeGhost(id, x, y) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugPlaceGhost(id, x, y);
    },
    setPlayerAim(hero, dir) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetPlayerAim(hero, dir);
    },
    catchGhost(id, hero) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugCatchGhost(id, hero);
    },
    setGhostFrozen(frozen) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetGhostFrozen(frozen);
    },
    setGhostVelocity(id, vx, vy) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetGhostVelocity(id, vx, vy);
    },
    setPhaseTimeLeft(ms) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetPhaseTimeLeft(ms);
    },
    setNetProgress(id, ms, hero) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetNetProgress(id, ms, hero);
    },
  };

  if (import.meta.env.DEV) window.__ghostHuntDebug = debugApi;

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
      const { GhostHuntScene: SceneClass, SCENE_KEY } = sceneModule;
      sceneKey = SCENE_KEY;
      const gh = new SceneClass(config, hooks, sfx);
      beginVisibilityCapture();
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: ctx.mount,
        width: VIEW_W,
        height: VIEW_H,
        backgroundColor: '#080c1a',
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
        scene: [gh],
      });
      // Game emits 'ready' right before start() registers the visibility listener synchronously.
      game.events.once('ready', () => queueMicrotask(() => visCaptureStop?.()));
    } catch (error) {
      teardown();
      if (!destroyed) {
        console.error('[ghost-hunt] failed to start', error);
        showBootError();
      }
    }
  }

  function teardown(): void {
    if (import.meta.env.DEV && window.__ghostHuntDebug === debugApi) delete window.__ghostHuntDebug;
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

export const ghostHuntGame: MinigameDefinition = {
  id: 'ghost-hunt',
  title: 'Ghost Hunt',
  tagline: 'Shine your flashlight, hold ghosts in your fish net and catch them for points!',
  description:
    'A spooky blocky graveyard at night, and you have a flashlight and a fish net! Ghosts hide in the dark: shine your light on them to reveal them — scared ghosts zoom away! Stay close and keep a ghost inside your fish net for a moment to catch it for 10 points. If a ghost slips just outside your light, get close: ghosts near a hero stay visible, and a ghost in your net stays snared and slowed! No fighting and no attacks: just move, aim your light, chase and net! Each round lasts 1, 2 or 4 minutes. Higher difficulty gives you a narrower flashlight beam and faster ghosts. Catch more ghosts than your buddy to win.',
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
  create: createGhostHuntGame,
};
