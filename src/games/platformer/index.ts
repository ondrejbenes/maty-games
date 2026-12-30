import type { Difficulty, MatchResult, MinigameContext, MinigameDefinition, MinigameInstance, PlayerId, SeasonId } from '../../engine/types';
import { GRAVITY, SEASON_INFO, VIEW_H, VIEW_W, initialHud, pickLayout, resolveSeason, type EnemyType, type LayoutId } from './rules';
import type { BrawlConfig, BrawlHooks, BrawlScene, BrawlSnapshot } from './scene';
import { Sfx } from './sfx';

export interface PlatformerSnapshot extends BrawlSnapshot {
  phase: 'playing' | 'paused' | 'ended';
  paused: boolean;
  ended: boolean;
  difficulty: Difficulty;
  durationSec: number;
  points: Record<EnemyType, number>;
}

export interface PlatformerBootSnapshot {
  phase: 'booting' | 'destroyed';
  paused: boolean;
  ended: boolean;
  /** Already resolved at round creation, so QA can read the roll before Phaser finishes booting. */
  resolvedSeason: SeasonId;
  layoutId: LayoutId;
  layoutName: string;
  leftHero: PlayerId;
  rightHero: PlayerId;
  sides: { left: PlayerId; right: PlayerId };
}

export type PlatformerDebugSnapshot = PlatformerSnapshot | PlatformerBootSnapshot;

/** Dev-only test surface exposed as `window.__platformerDebug` (only when `import.meta.env.DEV`). */
export interface PlatformerDebugApi {
  /** Current round state, or `{ phase: 'booting' | 'destroyed', ... }` when no scene is live. */
  snapshot(): PlatformerDebugSnapshot;
  /**
   * Spawn an enemy immediately (no telegraph). Ground enemies (turtle/mushroom/bobomb) spawn at `x` on the
   * surface under it (or at `surfaceY`, feet). Boo spawns at air position `(x, y)` (body centre; default 640, 280).
   * A debug-spawned Bob-omb starts active with its 5000 ms fuse already lit.
   */
  spawnEnemy(type: EnemyType, x?: number, y?: number): number | null;
  /** Deal damage through the real hit/kill path, so kill points and score are awarded to `byPlayer`. */
  damageEnemy(id: number, amount: number, byPlayer: PlayerId): boolean;
  /** QA only: overwrite an active Bob-omb's remaining fuse (0..5000 ms); 0 explodes on the next frame. */
  setEnemyFuse(id: number, ms: number): boolean;
  /** Move a living player to `x` (on the surface under it, or at `y`) with zero velocity. */
  placePlayer(player: PlayerId, x: number, y?: number): boolean;
  /** Clear a player's hit i-frames and spawn invulnerability (handy to test contact windups). */
  clearInvuln(player: PlayerId): boolean;
  /** Sets a living active player's hearts to the clamped value (0..maxHp) and pushes the HUD; does not KO/respawn. */
  setPlayerHp(player: PlayerId, hp: number): boolean;
  /** Overwrite the round clock (ms); takes effect on the next frame. */
  setTimeLeft(ms: number): boolean;
}

declare global {
  interface Window {
    __platformerDebug?: PlatformerDebugApi;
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
 * `game.destroy(true)`. `Game.start()` runs asynchronously once Phaser's built-in textures finish decoding, so a
 * `finally` around the constructor would miss it. Instead `beginVisibilityCapture()` patches
 * `document.addEventListener` only for that boot window, restores the original method the moment the listener is
 * captured (or right after Game 'ready', or after a short safety timeout, or on teardown), and `teardown()`
 * removes the captured listener and restores the overwritten window handlers.
 * shortcut: Phaser 3.90 VisibilityHandler listener/global leak; delete this capture once Phaser removes its
 * visibilitychange listener and restores window.onblur/onfocus on destroy.
 */
const VISIBILITY_EVENT_TYPES = new Set([
  'visibilitychange',
  'webkitvisibilitychange',
  'mozvisibilitychange',
  'msvisibilitychange',
  'pause',
]);
const VISIBILITY_CAPTURE_TIMEOUT_MS = 1500;

interface CapturedDocListener {
  type: string;
  listener: EventListenerOrEventListenerObject;
  capture: boolean;
}

type WindowFocusHandler = typeof window.onblur;

function createBrawlGame(ctx: MinigameContext): MinigameInstance {
  // Season and layout are rolled once per round: fixed seasons stay, RANDOM re-rolls on every Play Again;
  // the arena layout is always fresh and independent of the season.
  const season = resolveSeason(ctx.config.season);
  const layout = pickLayout();
  const config: Readonly<BrawlConfig> = Object.freeze({
    durationSec: ctx.config.durationSec,
    difficulty: ctx.config.difficulty,
    season,
    layout,
    leftHero: ctx.config.leftHero,
    rightHero: ctx.config.rightHero,
  });
  const sfx = new Sfx();

  // Phaser touches `window` at module load, and the engine's Node tests import this definition.
  // So the engine class is loaded on demand inside create() (browser only) instead of at module top level.
  let game: import('phaser').Game | null = null;
  let sceneKey = 'brawl';
  let scene: BrawlScene | null = null;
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
        // Teardown already ran before Phaser finished starting: undo the globals immediately.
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
  ctx.updateHud(initialHud(config.durationSec, config));

  const hooks: BrawlHooks = {
    updateHud: (state) => {
      if (destroyed || ended) return;
      ctx.updateHud(state);
    },
    finish: (result: MatchResult) => {
      if (destroyed || ended) return;
      ended = true;
      ctx.finish(result);
    },
    isExternallyPaused: () => paused,
    onReady: (readyScene) => {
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
    root.className = 'platformer-boot-error';
    root.dataset.bootError = 'true';
    root.setAttribute('role', 'alert');
    root.style.cssText =
      // z-index 4: above the bare stage background but below the engine's pause overlay (z-index 5).
      'position:absolute;inset:0;z-index:4;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;' +
      'background:linear-gradient(180deg,#7a4a26 0%,#5a341b 100%);font-family:"Trebuchet MS","Segoe UI",system-ui,sans-serif;color:#fdf1d6;';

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
    copy.textContent =
      'The blocky brawl could not load. Check your connection, then click QUIT above to return to the menu and try again.';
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

  const debugApi: PlatformerDebugApi = {
    snapshot(): PlatformerDebugSnapshot {
      if (!scene || !ready) {
        return {
          phase: destroyed ? 'destroyed' : 'booting',
          paused,
          ended,
          resolvedSeason: season,
          layoutId: layout.id,
          layoutName: layout.name,
          leftHero: config.leftHero,
          rightHero: config.rightHero,
          sides: { left: config.leftHero, right: config.rightHero },
        };
      }
      const phase = ended ? 'ended' : paused ? 'paused' : 'playing';
      return {
        ...scene.debugSnapshot(),
        phase,
        paused,
        ended,
        difficulty: config.difficulty,
        durationSec: config.durationSec,
        points: scene.debugGetConfig().points,
      };
    },
    spawnEnemy(type, x, y) {
      if (destroyed || ended || !scene || !ready) return null;
      return scene.debugSpawnEnemy(type, x, y);
    },
    damageEnemy(id, amount, byPlayer) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugDamageEnemy(id, amount, byPlayer);
    },
    setEnemyFuse(id, ms) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetEnemyFuse(id, ms);
    },
    placePlayer(player, x, y) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugPlacePlayer(player, x, y);
    },
    clearInvuln(player) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugClearInvuln(player);
    },
    setPlayerHp(player, hp) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetPlayerHp(player, hp);
    },
    setTimeLeft(ms) {
      if (destroyed || ended || !scene || !ready) return false;
      return scene.debugSetTimeLeft(ms);
    },
  };

  if (import.meta.env.DEV) window.__platformerDebug = debugApi;

  /**
   * Browsers cache a rejected dynamic import for the lifetime of the document, so a plain retry after a
   * chunk failed to load never hits the network again. Chromium and Firefox put the chunk URL in the
   * import error message: remember it and re-import that chunk under a cache-busted URL on the next Start.
   */
  function rememberFailedChunk(error: unknown): void {
    const text = error instanceof Error ? error.message : String(error);
    const match = /https?:\/\/[^\s'")]+\.(?:m?js|ts)(?:\?[^\s'")]*)?/.exec(text);
    if (match) failedBootChunkUrl = match[0];
  }

  type BootModules = [{ default: typeof import('phaser') }, typeof import('./scene')];

  /** Loads the scene chunk under a fresh cache-busting URL after `failedUrl` could not be fetched. */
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
      // Later Starts try the plain bundled import first. Chromium keeps the previously rejected URL cached
      // for the life of the document, so that plain attempt can fail without touching the network: fall
      // back silently to the cache-busted URL of the chunk already recovered earlier in this session.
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
      failedBootChunkUrl = null; // loaded fine: later Starts use the plain bundled imports again
      if (destroyed) return;
      const Phaser = phaserModule.default;
      const { BrawlScene: SceneClass, SCENE_KEY } = sceneModule;
      sceneKey = SCENE_KEY;
      const brawl = new SceneClass(config, hooks, sfx);
      beginVisibilityCapture();
      game = new Phaser.Game({
        type: Phaser.AUTO,
        parent: ctx.mount,
        width: VIEW_W,
        height: VIEW_H,
        backgroundColor: SEASON_INFO[season].sky,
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
        physics: {
          default: 'arcade',
          arcade: { gravity: { x: 0, y: GRAVITY }, debug: false },
        },
        scene: [brawl],
      });
      // Game emits 'ready' right before start() registers the visibility listener synchronously; restore the
      // patched document method on the next microtask, right after start() returns.
      game.events.once('ready', () => queueMicrotask(() => visCaptureStop?.()));
    } catch (error) {
      teardown();
      if (!destroyed) {
        console.error('[platformer] failed to start', error);
        showBootError();
      }
    }
  }

  function teardown(): void {
    if (import.meta.env.DEV && window.__platformerDebug === debugApi) delete window.__platformerDebug;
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

export const platformerGame: MinigameDefinition = {
  id: 'platformer',
  title: 'Block Bros. Brawl',
  tagline: 'Six heroes vs. turtles, shiitake, shy Boo ghosts and the rare Bob-omb — in all four seasons',
  description:
    "Pick any two different heroes: Mario swings a fast sword, Luigi's power glove bonks hard, Peach fires her Heart Wand from afar, Daisy smashes with her Flower Hammer, Bowser spits heavy fireballs from his Fire Flower and Waluigi pokes from long range with his Racket. Bonk turtles and shiitake, swat flying Boo ghosts (bop one and it turns shy!), and watch for the rare Bob-omb: smack it before its 5-second fuse burns out to defuse it for 50 points, but if it blows, its blast hurts heroes and enemies alike — so back away! Don't stand still too long — after 2.5 s without moving or jumping you get sleepy (Zzz) and your attacks fizzle, so move or jump to wake up! Every round rolls a fresh arena and a season: spring blossoms, summer sun, autumn leaves or winter snow. Score more points than your buddy to win the crown.",
  controls: {
    mario: { move: 'Move', jump: 'Jump', attack: 'Sword' },
    luigi: { move: 'Move', jump: 'Jump', attack: 'Power Glove' },
    peach: { move: 'Move', jump: 'Jump', attack: 'Heart Wand' },
    daisy: { move: 'Move', jump: 'Jump', attack: 'Flower Hammer' },
    bowser: { move: 'Move', jump: 'Jump', attack: 'Fire Flower' },
    waluigi: { move: 'Move', jump: 'Jump', attack: 'Racket' },
  },
  create: createBrawlGame,
};
