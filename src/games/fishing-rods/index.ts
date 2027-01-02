import type { MatchResult, MinigameContext, MinigameDefinition, MinigameInstance, PlayerId } from '../../engine/types';
import { initialHud, VIEW_H, VIEW_W } from './rules';
import type { FishingRodsScene, FishingRodsSnapshot } from './scene';
import { Sfx } from './sfx';

export interface FishingRodsLiveSnapshot extends FishingRodsSnapshot {
  paused: boolean;
  ended: boolean;
}

export interface FishingRodsBootSnapshot {
  phase: 'booting' | 'destroyed';
  paused: boolean;
  ended: boolean;
  leftHero: PlayerId;
  rightHero: PlayerId;
  sides: { left: PlayerId; right: PlayerId };
  roster: { leftHero: PlayerId; rightHero: PlayerId };
  heroControls: { left: { move: string; jump: string; attack: string }; right: { move: string; jump: string; attack: string } };
}

export type FishingRodsDebugSnapshot = FishingRodsLiveSnapshot | FishingRodsBootSnapshot;

/** Dev-only test surface exposed as `window.__fishingRodsDebug` (only when `import.meta.env.DEV`). */
export interface FishingRodsDebugApi {
  /** Current match state, or `{ phase: 'booting' | 'destroyed', ... }` when no scene is live. */
  snapshot(): FishingRodsDebugSnapshot;
  /** Moves a free active hero to the nearest walkable point on the pier (clamped to the deck). */
  placePlayer(hero: PlayerId, x: number, y: number): boolean;
  /** Claims an unclaimed rod through the real claim path (play phase, free angler); position-independent. */
  pickRod(hero: PlayerId, rodNumber: number): boolean;
  /** Sets a fishing angler's bite countdown (clamped 0..1800 ms); 0 resolves the bite on the next frame. */
  setBiteLeft(hero: PlayerId, ms: number): boolean;
  /** Sets the one shared 15 s pick-window countdown (clamped 0..AUTO_PICK_MS); pick phase only. */
  setPickTimeLeft(ms: number): boolean;
  /** Compatibility alias for the shared pick clock: only while `hero` is still free in the pick phase. */
  setAutoPickLeft(hero: PlayerId, ms: number): boolean;
  /** Overwrites an unclaimed rod's hidden fish content before it is picked (intro/play only). */
  setRodContent(rodNumber: number, content: 'good' | 'evil'): boolean;
}

declare global {
  interface Window {
    __fishingRodsDebug?: FishingRodsDebugApi;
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

function createFishingRodsGame(ctx: MinigameContext): MinigameInstance {
  const config: Readonly<{ leftHero: PlayerId; rightHero: PlayerId }> = Object.freeze({
    leftHero: ctx.config.leftHero,
    rightHero: ctx.config.rightHero,
  });
  const sfx = new Sfx();

  // Phaser touches `window` at module load, and the engine's Node tests import this definition,
  // so Phaser and the scene are loaded on demand inside create() (browser only).
  let game: import('phaser').Game | null = null;
  let sceneKey = 'fishing-rods';
  let scene: FishingRodsScene | null = null;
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

  // Push the initial HUD synchronously (timeLeftMs 0, 5/5 hearts for both active heroes).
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
    onReady: (readyScene: FishingRodsScene) => {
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
    root.className = 'fishing-rods-boot-error';
    root.dataset.bootError = 'true';
    root.setAttribute('role', 'alert');
    root.style.cssText =
      // z-index 4: above the bare stage background but below the engine's pause overlay (z-index 5).
      'position:absolute;inset:0;z-index:4;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;' +
      'background:linear-gradient(180deg,#2f97bd 0%,#12384f 100%);font-family:"Trebuchet MS","Segoe UI",system-ui,sans-serif;color:#fdf6e3;';

    const card = document.createElement('div');
    card.style.cssText =
      'max-width:660px;padding:26px 28px 24px;text-align:center;background:#0f2a3b;border:4px solid #08141f;' +
      'box-shadow:inset 3px 3px 0 rgba(255,255,255,0.12),inset -3px -3px 0 rgba(0,0,0,0.4),0 8px 0 rgba(0,0,0,0.45);';

    const badge = document.createElement('div');
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = '!';
    badge.style.cssText =
      'width:46px;height:46px;line-height:46px;margin:0 auto 16px;background:#ffd23f;border:4px solid #08141f;' +
      'box-shadow:inset -4px -4px 0 #c98f1a,inset 4px 4px 0 #fff3b0;font-family:"Press Start 2P","Courier New",monospace;' +
      'font-size:24px;color:#08141f;';

    const title = document.createElement('h2');
    title.textContent = 'GAME FAILED TO START';
    title.style.cssText =
      'margin:0 0 14px;font-family:"Press Start 2P","Courier New",monospace;font-size:18px;font-weight:400;line-height:1.5;' +
      'color:#ffd23f;text-shadow:3px 3px 0 #08141f;';

    const copy = document.createElement('p');
    copy.textContent = 'The fishing trip could not load. Check your connection, then click QUIT above to return to the menu and try again.';
    copy.style.cssText = 'margin:0;font-size:17px;line-height:1.5;color:#fdf6e3;';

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

  const bootSnapshot = (): FishingRodsBootSnapshot => ({
    phase: destroyed ? 'destroyed' : 'booting',
    paused,
    ended,
    leftHero: config.leftHero,
    rightHero: config.rightHero,
    sides: { left: config.leftHero, right: config.rightHero },
    roster: { leftHero: config.leftHero, rightHero: config.rightHero },
    heroControls: {
      left: { move: 'W A S D', jump: '', attack: 'F' },
      right: { move: '← ↑ ↓ →', jump: '', attack: 'Num 0' },
    },
  });

  const debugApi: FishingRodsDebugApi = {
    snapshot(): FishingRodsDebugSnapshot {
      if (!scene || !ready) return bootSnapshot();
      return { ...scene.debugSnapshot(), paused, ended };
    },
    placePlayer(hero, x, y) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugPlacePlayer(hero, x, y);
    },
    pickRod(hero, rodNumber) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugPickRod(hero, rodNumber);
    },
    setBiteLeft(hero, ms) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetBiteLeft(hero, ms);
    },
    setPickTimeLeft(ms) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetPickTimeLeft(ms);
    },
    setAutoPickLeft(hero, ms) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetAutoPickLeft(hero, ms);
    },
    setRodContent(rodNumber, content) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetRodContent(rodNumber, content);
    },
  };

  if (import.meta.env.DEV) window.__fishingRodsDebug = debugApi;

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
      const { FishingRodsScene: SceneClass, SCENE_KEY } = sceneModule;
      sceneKey = SCENE_KEY;
      const fr = new SceneClass(config, hooks, sfx);
      beginVisibilityCapture();
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: ctx.mount,
        width: VIEW_W,
        height: VIEW_H,
        backgroundColor: '#1d6ea6',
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
        scene: [fr],
      });
      // Game emits 'ready' right before start() registers the visibility listener synchronously.
      game.events.once('ready', () => queueMicrotask(() => visCaptureStop?.()));
    } catch (error) {
      teardown();
      if (!destroyed) {
        console.error('[fishing-rods] failed to start', error);
        showBootError();
      }
    }
  }

  function teardown(): void {
    if (import.meta.env.DEV && window.__fishingRodsDebug === debugApi) delete window.__fishingRodsDebug;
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

const ROD_CONTROLS = { move: 'Move', jump: '', attack: 'Pick Rod' } as const;

export const fishingRodsGame: MinigameDefinition = {
  id: 'fishing-rods',
  title: 'Fishing Rods',
  tagline: 'Both anglers pick a fishing rod in 15 seconds — catch a good fish for +1 point, but an evil spiky fish means SPLASH, game over!',
  description:
    'A sunny day on a wooden pier over a blocky lake! 8 colourful fishing rods stand on their own stands along the rails. Every selection round BOTH anglers pick at the same time: walk to a stand (W A S D or arrow keys) and press F or Num 0 within 15 seconds — if you have not picked by then, your angler grabs a random rod. The first angler to pick just waits at the rail until the other one has a rod too. Then both bobbers sit in the water and the fish start biting! A good fish leaps up and gives you +1 point, but an evil spiky fish bursts out, grabs your angler and throws them into the lake — SPLASH! Game over! 2 rods hide evil fish and 6 hide good fish, and nobody knows which is which until it bites. If both catch good fish, a new 15-second picking round begins. Stay dry and you win — the other angler hooks the evil fish, so you can even win with fewer points! If both anglers hook an evil fish at the same moment, it is a draw.',
  usesRoundLength: false,
  usesDifficulty: false,
  usesSeason: false,
  usesTimer: false,
  trustWinner: true,
  sideKeys: {
    left: { move: 'W A S D', jump: '', attack: 'F' },
    right: { move: '← ↑ ↓ →', jump: '', attack: 'Num 0' },
  },
  controls: {
    mario: { ...ROD_CONTROLS },
    luigi: { ...ROD_CONTROLS },
    peach: { ...ROD_CONTROLS },
    daisy: { ...ROD_CONTROLS },
    bowser: { ...ROD_CONTROLS },
    waluigi: { ...ROD_CONTROLS },
  },
  create: createFishingRodsGame,
};
