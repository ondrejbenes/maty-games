import type { Difficulty, HudState, MatchResult, MinigameContext, MinigameDefinition, MinigameInstance, PlayerId } from '../../engine/types';
import {
  DIFFICULTY_HINTS,
  MAX_HP,
  TIME_LIMITS_MS,
  heroMap,
  initialHud,
  type Phase,
} from './rules';
import type { GoldMountainScene, GoldMountainSnapshot, GoldMountainConfig, GoldMountainHooks } from './scene';
import { Sfx } from './sfx';

export interface GoldMountainLiveSnapshot extends GoldMountainSnapshot {
  paused: boolean;
  ended: boolean;
}

export interface GoldMountainBootSnapshot {
  phase: 'booting' | 'destroyed';
  paused: boolean;
  ended: boolean;
  round: number;
  roundPhase: Phase;
  phaseTimeLeftMs: number;
  timeLeftMs: number;
  timeLimitMs: number;
  difficulty: Difficulty;
  leftHero: PlayerId;
  rightHero: PlayerId;
  sides: { left: PlayerId; right: PlayerId };
  roster: { leftHero: PlayerId; rightHero: PlayerId };
  wins: Record<PlayerId, number>;
  totalPoints: Record<PlayerId, number>;
  roundPoints: Record<PlayerId, number>;
  hp: Record<PlayerId, number>;
  maxHp: Record<PlayerId, number>;
  matchWinner: null;
  lastRoundReason: string;
  roundHistory: [];
}

export type GoldMountainDebugSnapshot = GoldMountainLiveSnapshot | GoldMountainBootSnapshot;

/** Dev-only test surface exposed as `window.__goldMountainDebug` (only when `import.meta.env.DEV`). */
export interface GoldMountainDebugApi {
  /** Current match state, or a booting/destroyed snapshot when no scene is live. */
  snapshot(): GoldMountainDebugSnapshot;
  /** Teleports a living active hero's car to the grid cell nearest (x, y) (lane centre). */
  placePlayer(hero: PlayerId, x: number, y: number): boolean;
  /** Teleports a living active hero's car to a grid cell (col 0..7, row 0..5). */
  setPlayerCell(hero: PlayerId, col: number, row: number): boolean;
  /** Sends an active hero straight through an exit pipe's real escape path (`exitId` optional → nearest pipe). */
  enterExit(hero: PlayerId, exitId?: string): boolean;
  /** Collects a stationary shiitake through the real pickup path (+10 to `hero`, default P1). */
  collectPickup(id: string, hero?: PlayerId): boolean;
  /** Deals damage through the real HP/out path (0 HP → out of the race; both out resolves the round by points). */
  damagePlayer(hero: PlayerId, amount: number): boolean;
  /** Teleports a turtle kart (id 't1'..'t3', name or index) to the grid cell nearest (x, y). */
  placeTurtle(id: string, x: number, y: number): boolean;
  /** Teleports a turtle kart to a grid cell (col 0..7, row 0..5). */
  setTurtleCell(id: string, col: number, row: number): boolean;
  /** Overwrites a turtle's remaining WAIT timer (clamped 0..3000 ms); 0 lets it reattack immediately. */
  setTurtleWait(id: string, ms: number): boolean;
  /** Overwrites the current phase countdown (clamped to the phase length); during race it sets the round clock. */
  setPhaseTimeLeft(ms: number): boolean;
  /** Forces the current race round to end for an active hero (escape path) or as a draw. */
  forceRoundWinner(heroOrDraw: PlayerId | 'draw'): boolean;
  /** Forces the real timeout path right now: zeroes the race clock and resolves through the timeout/points rules (kind `time`, `TIME'S UP!`). Natural both-out rounds with time left resolve as `bothOut` on their own. */
  resolveRoundNow(): boolean;
}

declare global {
  interface Window {
    __goldMountainDebug?: GoldMountainDebugApi;
  }
}

/** URL of a chunk whose dynamic import failed; kept at module scope so a later Start can retry it cache-busted. */
let failedBootChunkUrl: string | null = null;
/** Cache-busted URL that already recovered a failed chunk in this document, used for silent fallbacks. */
let recoveredChunk: { original: string; busted: string } | null = null;

/**
 * Phaser 3.90's VisibilityHandler registers a document `visibilitychange` listener and overwrites
 * `window.onblur` / `window.onfocus` inside `Game.start()`, and removes none of them on `game.destroy(true)`.
 * Same capture/restore cleanup as the other two games; keep while on Phaser 3.90.
 * shortcut: Phaser 3.90 VisibilityHandler listener/global leak; delete once Phaser cleans up on destroy.
 */
const VISIBILITY_EVENT_TYPES = new Set(['visibilitychange', 'webkitvisibilitychange', 'mozvisibilitychange', 'msvisibilitychange', 'pause']);
const VISIBILITY_CAPTURE_TIMEOUT_MS = 1500;

interface CapturedDocListener {
  type: string;
  listener: EventListenerOrEventListenerObject;
  capture: boolean;
}

type WindowFocusHandler = typeof window.onblur;

function createGoldMountainGame(ctx: MinigameContext): MinigameInstance {
  const roster = { leftHero: ctx.config.leftHero, rightHero: ctx.config.rightHero } as const;
  const config: Readonly<GoldMountainConfig> = Object.freeze({
    difficulty: ctx.config.difficulty,
    leftHero: ctx.config.leftHero,
    rightHero: ctx.config.rightHero,
  });
  const sfx = new Sfx();

  // Phaser touches `window` at module load and registry.test.ts imports this definition in Node,
  // so Phaser and the scene are loaded on demand inside create() (browser only).
  let game: import('phaser').Game | null = null;
  let sceneKey = 'gold-mountain';
  let scene: GoldMountainScene | null = null;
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
  ctx.updateHud(initialHud(roster, config.difficulty));

  const hooks: GoldMountainHooks = {
    updateHud: (state: HudState) => {
      if (destroyed || ended) return;
      ctx.updateHud(state);
    },
    finish: (result: MatchResult) => {
      if (destroyed || ended) return;
      ended = true;
      ctx.finish(result);
    },
    isExternallyPaused: () => paused,
    onReady: (readyScene: GoldMountainScene) => {
      scene = readyScene;
      ready = true;
      syncScenePause();
    },
  };

  /** Applies the external paused flag to the Phaser scene once it is in a state Phaser can pause/resume. */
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
    root.className = 'gold-mountain-boot-error';
    root.dataset.bootError = 'true';
    root.setAttribute('role', 'alert');
    root.style.cssText =
      // z-index 4: above the bare stage background but below the engine's pause overlay (z-index 5).
      'position:absolute;inset:0;z-index:4;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;' +
      'background:linear-gradient(180deg,#3f2a1e 0%,#1b1320 100%);font-family:"Trebuchet MS","Segoe UI",system-ui,sans-serif;color:#fdf1d6;';

    const card = document.createElement('div');
    card.style.cssText =
      'max-width:660px;padding:26px 28px 24px;text-align:center;background:#1d1420;border:4px solid #0f0a14;' +
      'box-shadow:inset 3px 3px 0 rgba(255,255,255,0.12),inset -3px -3px 0 rgba(0,0,0,0.4),0 8px 0 rgba(0,0,0,0.45);';

    const badge = document.createElement('div');
    badge.setAttribute('aria-hidden', 'true');
    badge.textContent = '!';
    badge.style.cssText =
      'width:46px;height:46px;line-height:46px;margin:0 auto 16px;background:#ffd23f;border:4px solid #0f0a14;' +
      'box-shadow:inset -4px -4px 0 #c98f1a,inset 4px 4px 0 #fff3b0;font-family:"Press Start 2P","Courier New",monospace;' +
      'font-size:24px;color:#1b140d;';

    const title = document.createElement('h2');
    title.textContent = 'GAME FAILED TO START';
    title.style.cssText =
      'margin:0 0 14px;font-family:"Press Start 2P","Courier New",monospace;font-size:18px;font-weight:400;line-height:1.5;' +
      'color:#ffd23f;text-shadow:3px 3px 0 #0f0a14;';

    const copy = document.createElement('p');
    copy.textContent = 'Gold Mountain could not load. Check your connection, then click QUIT above to return to the menu and try again.';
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

  function bootSnapshot(phase: 'booting' | 'destroyed'): GoldMountainBootSnapshot {
    const timeLimitMs = TIME_LIMITS_MS[config.difficulty];
    const bootHearts = heroMap(0);
    bootHearts[config.leftHero] = MAX_HP;
    bootHearts[config.rightHero] = MAX_HP;
    return {
      phase,
      paused,
      ended,
      round: 1,
      roundPhase: 'intro',
      phaseTimeLeftMs: 0,
      timeLeftMs: timeLimitMs,
      timeLimitMs,
      difficulty: config.difficulty,
      leftHero: config.leftHero,
      rightHero: config.rightHero,
      sides: { left: config.leftHero, right: config.rightHero },
      roster: { leftHero: config.leftHero, rightHero: config.rightHero },
      wins: heroMap(0),
      totalPoints: heroMap(0),
      roundPoints: heroMap(0),
      hp: bootHearts,
      maxHp: { ...bootHearts },
      matchWinner: null,
      lastRoundReason: '',
      roundHistory: [],
    };
  }

  const debugApi: GoldMountainDebugApi = {
    snapshot(): GoldMountainDebugSnapshot {
      if (!scene || !ready) return bootSnapshot(destroyed ? 'destroyed' : 'booting');
      return scene.debugSnapshot(paused);
    },
    placePlayer(hero, x, y) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugPlacePlayer(hero, x, y);
    },
    setPlayerCell(hero, col, row) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetPlayerCell(hero, col, row);
    },
    enterExit(hero, exitId) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugEnterExit(hero, exitId);
    },
    collectPickup(id, hero) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugCollectPickup(id, hero);
    },
    damagePlayer(hero, amount) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugDamagePlayer(hero, amount);
    },
    placeTurtle(id, x, y) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugPlaceTurtle(id, x, y);
    },
    setTurtleCell(id, col, row) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetTurtleCell(id, col, row);
    },
    setTurtleWait(id, ms) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetTurtleWait(id, ms);
    },
    setPhaseTimeLeft(ms) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetPhaseTimeLeft(ms);
    },
    forceRoundWinner(heroOrDraw) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugForceRoundWinner(heroOrDraw);
    },
    resolveRoundNow() {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugResolveRoundNow();
    },
  };

  if (import.meta.env.DEV) window.__goldMountainDebug = debugApi;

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
      const { GoldMountainScene: SceneClass, SCENE_KEY } = sceneModule;
      sceneKey = SCENE_KEY;
      const gm = new SceneClass(config, hooks, sfx);
      beginVisibilityCapture();
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: ctx.mount,
        width: 1280,
        height: 720,
        backgroundColor: '#1b1420',
        pixelArt: true,
        roundPixels: true,
        banner: false,
        audio: { noAudio: true },
        scale: {
          mode: Phaser.Scale.FIT,
          autoCenter: Phaser.Scale.CENTER_BOTH,
          width: 1280,
          height: 720,
        },
        scene: [gm],
      });
      // Game emits 'ready' right before start() registers the visibility listener synchronously.
      game.events.once('ready', () => queueMicrotask(() => visCaptureStop?.()));
    } catch (error) {
      teardown();
      if (!destroyed) {
        console.error('[gold-mountain] failed to start', error);
        showBootError();
      }
    }
  }

  function teardown(): void {
    if (import.meta.env.DEV && window.__goldMountainDebug === debugApi) delete window.__goldMountainDebug;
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

const HERO_CONTROLS: Record<PlayerId, { move: string; jump: string; attack: string }> = {
  mario: { move: 'Drive', jump: '', attack: '' },
  luigi: { move: 'Drive', jump: '', attack: '' },
  peach: { move: 'Drive', jump: '', attack: '' },
  daisy: { move: 'Drive', jump: '', attack: '' },
  bowser: { move: 'Drive', jump: '', attack: '' },
  waluigi: { move: 'Drive', jump: '', attack: '' },
};

export const goldMountainGame: MinigameDefinition = {
  id: 'gold-mountain',
  title: 'Gold Mountain',
  tagline: 'Six heroes, six cars — drive out of the 8×6 maze under Gold Mountain — best of three!',
  description:
    'Everyone has a car — even the pesky turtles! Six heroes (Mario, Luigi, Peach, Daisy, Bowser and Waluigi) each bring their own ride — from Bowser’s spiked Shell Crusher to Waluigi’s Purple Racket. Grab the wheel and drive in four directions through the 8×6 mine-tunnel maze under Gold Mountain: steer around the rock walls, dodge the chasing turtle karts and reach one of the three green exit pipes on the top row to escape to the summit. Collect shiitake along the way for 10 points each, but watch out: a turtle that stays on your bumper for a moment costs a heart, and five lost hearts put you out of the race. No jumping — just drive, collect and survive; you have 5 hearts and a time limit each round, and first to win 2 rounds takes the match!',
  usesRoundLength: false,
  usesSeason: false,
  trustWinner: true,
  difficultyHints: DIFFICULTY_HINTS,
  sideKeys: {
    left: { move: 'W A S D', jump: '', attack: '' },
    right: { move: '← ↑ ↓ →', jump: '', attack: '' },
  },
  controls: HERO_CONTROLS,
  create: createGoldMountainGame,
};
