import {
  DEFAULT_CONFIG,
  PLAYERS,
  SEASON_OPTIONS,
  SIDE_OPTIONS,
  buildControlsHint,
  buildDifficultyOptions,
  buildResultsKicker,
  formatTime,
  gameUsesDifficulty,
  gameUsesRoundLength,
  gameUsesSeason,
  gameUsesTimer,
  getControlRows,
  getDurationOptions,
  getGameSideKeys,
  getHeroForSide,
  isDifficulty,
  isDurationSec,
  isLeftHero,
  isRightHero,
  isSeasonSetting,
  pickHero,
  resolveDurationForGame,
} from './config';
import { sanitizeResult } from './result';
import type { MinigameRegistry } from './registry';
import type {
  ControlSide,
  DurationSec,
  EnginePhase,
  HeroControls,
  HudState,
  MatchConfig,
  MatchResult,
  MinigameContext,
  MinigameInstance,
  PlayerId,
} from './types';

/** Test/debug surface exposed as `window.__minigameDebug` in dev builds only. */
export interface EngineDebugApi {
  getPhase(): EnginePhase;
  getConfig(): MatchConfig;
  /** Force a HUD snapshot into the shell (same path as `ctx.updateHud`). Returns false if no round is active. */
  pushHud(state: HudState): boolean;
  /** Force-finish the current round through the same path as `ctx.finish`. Returns false if no round is active. */
  finish(result: MatchResult): boolean;
}

declare global {
  interface Window {
    __minigameDebug?: EngineDebugApi;
  }
}

const SCROLL_KEYS = new Set([
  ' ',
  'Spacebar',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'PageUp',
  'PageDown',
  'Home',
  'End',
]);

const SIDES: readonly ControlSide[] = ['left', 'right'];
const EMPTY_ACTIONS: HeroControls = { move: '', jump: '', attack: '' };

const TEMPLATE = /* html */ `
<div class="mg-app" data-phase="lobby">
  <section class="mg-screen mg-lobby" data-screen="lobby" aria-labelledby="lobby-title">
    <div class="lobby-inner">
      <header class="lobby-header">
        <div class="lobby-logo" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        <div>
          <h1 id="lobby-title">BLOCK BROS. MINIGAMES</h1>
          <p class="lobby-tagline">Two players · one keyboard · blocky chaos</p>
        </div>
      </header>
      <div class="lobby-grid">
        <div class="lobby-col">
          <section class="panel game-panel" aria-labelledby="game-panel-title">
            <h2 class="panel-title" id="game-panel-title">CHOOSE YOUR GAME</h2>
            <div class="game-list" role="radiogroup" aria-label="Game" data-games></div>
            <div class="game-info">
              <h3 class="game-title" data-game-title></h3>
              <p class="game-desc" data-game-desc></p>
            </div>
          </section>
          <section class="panel controls-panel" aria-labelledby="controls-title">
            <h2 class="panel-title" id="controls-title">CONTROLS</h2>
            <div class="controls-grid" data-controls></div>
            <p class="controls-note"><kbd class="key">P</kbd> or <kbd class="key">Esc</kbd> pauses the round for both players.</p>
          </section>
        </div>
        <div class="lobby-col">
          <section class="panel setup-panel" aria-labelledby="setup-title">
            <h2 class="panel-title" id="setup-title">MATCH SETUP</h2>
            <fieldset class="opt-group" data-duration-group>
              <legend>ROUND LENGTH</legend>
              <div class="opt-row opt-row-3" data-durations></div>
            </fieldset>
            <fieldset class="opt-group" data-difficulty-group>
              <legend>DIFFICULTY</legend>
              <div class="opt-row opt-row-3" data-difficulties></div>
            </fieldset>
            <fieldset class="opt-group" data-season-group>
              <legend>SEASON</legend>
              <div class="opt-row opt-row-5" data-seasons></div>
            </fieldset>
            <fieldset class="opt-group opt-heroes">
              <legend>P1 · LEFT KEYS <span class="legend-keys" data-legend="left"></span></legend>
              <div class="opt-row opt-row-6 opt-hero-row" data-left-heroes></div>
            </fieldset>
            <fieldset class="opt-group opt-heroes">
              <legend>P2 · RIGHT KEYS <span class="legend-keys" data-legend="right"></span></legend>
              <div class="opt-row opt-row-6 opt-hero-row" data-right-heroes></div>
              <p class="opt-note" data-hero-hint></p>
            </fieldset>
            <p class="lobby-error" role="alert" data-lobby-error hidden></p>
            <button type="button" class="btn btn-play btn-start" data-action="start">START GAME</button>
            <p class="how-it-works">Pick a game and settings, then hit Start. Play Again keeps these settings; Change Settings brings you back here.</p>
          </section>
        </div>
      </div>
    </div>
  </section>

  <section class="mg-screen mg-play" data-screen="play" hidden>
    <div class="play-frame">
      <div class="hud" data-hud>
        <div class="hud-player hud-slot-left" data-hud-slot="left">
          <div class="hud-who">
            <span class="hud-id"><span class="hud-name" data-hud-name></span><span class="hud-side" data-hud-side>P1</span></span>
            <span class="hud-score"><span class="hud-score-num" data-score>0</span><span class="hud-score-unit">PTS</span></span>
          </div>
          <div class="hud-hp">
            <div class="hearts" data-hearts role="img" aria-label="HP">—</div>
            <span class="hud-hp-text" data-hp-text></span>
          </div>
        </div>
        <div class="hud-center">
          <div class="hud-time" data-time role="timer" aria-label="Time remaining">02:00</div>
          <div class="hud-actions">
            <button type="button" class="hud-btn" data-action="pause" data-pause-btn>PAUSE</button>
            <button type="button" class="hud-btn hud-btn-quit" data-action="quit">QUIT</button>
          </div>
        </div>
        <div class="hud-player hud-slot-right" data-hud-slot="right">
          <div class="hud-who">
            <span class="hud-id"><span class="hud-name" data-hud-name></span><span class="hud-side" data-hud-side>P2</span></span>
            <span class="hud-score"><span class="hud-score-num" data-score>0</span><span class="hud-score-unit">PTS</span></span>
          </div>
          <div class="hud-hp">
            <div class="hearts" data-hearts role="img" aria-label="HP">—</div>
            <span class="hud-hp-text" data-hp-text></span>
          </div>
        </div>
      </div>
      <div class="stage" data-stage tabindex="-1">
        <div class="stage-mount" data-mount></div>
        <div class="pause-overlay" data-pause-overlay role="dialog" aria-modal="true" aria-labelledby="pause-title" hidden>
          <div class="pause-card">
            <h2 class="pause-title" id="pause-title">PAUSED</h2>
            <p class="pause-copy">The clock and the action are frozen.</p>
            <div class="pause-actions">
              <button type="button" class="btn btn-play" data-action="resume" data-resume-btn>RESUME</button>
              <button type="button" class="btn btn-stone" data-action="end-round">END ROUND</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="mg-screen mg-results" data-screen="results" hidden>
    <div class="results-card" role="status" aria-live="polite" data-results-card>
      <p class="results-kicker" data-results-kicker>ROUND COMPLETE</p>
      <h2 class="results-winner" data-results-title></h2>
      <p class="results-sub" data-results-sub></p>
      <div class="results-players" data-results-players></div>
      <p class="results-reason" data-results-reason hidden></p>
      <div class="results-actions">
        <button type="button" class="btn btn-play" data-action="replay" data-replay-btn>PLAY AGAIN</button>
        <button type="button" class="btn btn-stone" data-action="settings">CHANGE SETTINGS</button>
      </div>
    </div>
  </section>
</div>
`;

function safeCall(label: string, fn: () => void): void {
  try {
    fn();
  } catch (error) {
    console.error(`[engine] ${label} failed`, error);
  }
}

function toCount(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

function setText(node: HTMLElement, value: string): void {
  if (node.textContent !== value) node.textContent = value;
}

function renderHeartIcons(container: HTMLElement, hp: number, maxHp: number, label: string): void {
  container.replaceChildren();
  container.setAttribute('aria-label', label);
  if (maxHp <= 0) {
    container.textContent = '—';
    return;
  }
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < maxHp; i += 1) {
    const heart = document.createElement('span');
    heart.className = i < hp ? 'heart heart-full' : 'heart heart-empty';
    heart.textContent = i < hp ? '♥' : '♡';
    heart.setAttribute('aria-hidden', 'true');
    fragment.append(heart);
  }
  container.append(fragment);
}

interface HudRefs {
  panel: HTMLElement;
  name: HTMLElement;
  side: HTMLElement;
  score: HTMLElement;
  hearts: HTMLElement;
  hpText: HTMLElement;
  hero: PlayerId | null;
}

/**
 * Owns every screen (lobby, playing + HUD, pause overlay, results) and the match lifecycle.
 * Games only ever see `MinigameContext`; they never touch the DOM outside `ctx.mount`.
 */
export class MinigameEngine {
  private readonly root: HTMLElement;
  private readonly registry: MinigameRegistry;
  private readonly debugApi: EngineDebugApi;

  private phase: EnginePhase = 'lobby';
  private config: MatchConfig = { ...DEFAULT_CONFIG };
  private selectedGameId: string;
  /** Mirrors `gameUsesTimer` for the game of the current match. */
  private timerActive = true;
  /** Last allowed ROUND LENGTH per game id, so switching games and back restores it. */
  private readonly savedDurations = new Map<string, DurationSec>();

  private matchToken = 0;
  private instance: MinigameInstance | null = null;
  private pendingFinish = false;
  private finalResult: MatchResult | null = null;
  private readonly heartsKey: Record<ControlSide, string> = { left: '', right: '' };

  private readonly app: HTMLElement;
  private readonly screens: Record<'lobby' | 'play' | 'results', HTMLElement>;
  private readonly gameList: HTMLElement;
  private readonly gameTitle: HTMLElement;
  private readonly gameDesc: HTMLElement;
  private readonly controls: HTMLElement;
  private readonly durationGroup: HTMLElement;
  private readonly difficultyGroup: HTMLElement;
  private readonly seasonGroup: HTMLElement;
  private readonly legendKeys: Record<ControlSide, HTMLElement>;
  private readonly heroHint: HTMLElement;
  private readonly lobbyError: HTMLElement;
  private readonly startBtn: HTMLButtonElement;
  private readonly hudRefs: Record<ControlSide, HudRefs>;
  private readonly timeEl: HTMLElement;
  private readonly pauseBtn: HTMLButtonElement;
  private readonly stage: HTMLElement;
  private readonly mount: HTMLElement;
  private readonly pauseOverlay: HTMLElement;
  private readonly resumeBtn: HTMLButtonElement;
  private readonly resultsCard: HTMLElement;
  private readonly resultsKicker: HTMLElement;
  private readonly resultsTitle: HTMLElement;
  private readonly resultsSub: HTMLElement;
  private readonly resultsPlayers: HTMLElement;
  private readonly resultsReason: HTMLElement;
  private readonly replayBtn: HTMLButtonElement;

  constructor(root: HTMLElement, registry: MinigameRegistry) {
    const games = registry.list();
    if (games.length === 0) throw new Error('No minigames registered');
    this.root = root;
    this.registry = registry;
    this.selectedGameId = games[0].id;

    root.innerHTML = TEMPLATE;
    this.app = this.q('.mg-app');
    this.screens = {
      lobby: this.q('[data-screen="lobby"]'),
      play: this.q('[data-screen="play"]'),
      results: this.q('[data-screen="results"]'),
    };
    this.gameList = this.q('[data-games]');
    this.gameTitle = this.q('[data-game-title]');
    this.gameDesc = this.q('[data-game-desc]');
    this.controls = this.q('[data-controls]');
    this.durationGroup = this.q('[data-duration-group]');
    this.difficultyGroup = this.q('[data-difficulty-group]');
    this.seasonGroup = this.q('[data-season-group]');
    this.legendKeys = {
      left: this.q('[data-legend="left"]'),
      right: this.q('[data-legend="right"]'),
    };
    this.heroHint = this.q('[data-hero-hint]');
    this.lobbyError = this.q('[data-lobby-error]');
    this.startBtn = this.q('[data-action="start"]');
    this.timeEl = this.q('[data-time]');
    this.pauseBtn = this.q('[data-pause-btn]');
    this.stage = this.q('[data-stage]');
    this.mount = this.q('[data-mount]');
    this.pauseOverlay = this.q('[data-pause-overlay]');
    this.resumeBtn = this.q('[data-resume-btn]');
    this.resultsCard = this.q('[data-results-card]');
    this.resultsKicker = this.q('[data-results-kicker]');
    this.resultsTitle = this.q('[data-results-title]');
    this.resultsSub = this.q('[data-results-sub]');
    this.resultsPlayers = this.q('[data-results-players]');
    this.resultsReason = this.q('[data-results-reason]');
    this.replayBtn = this.q('[data-replay-btn]');
    this.hudRefs = {
      left: this.hudRef('left'),
      right: this.hudRef('right'),
    };

    this.buildLobbyOptions();
    this.renderSelectedGame();
    this.bindEvents();
    this.setPhase('lobby');

    this.debugApi = {
      getPhase: () => this.phase,
      getConfig: () => ({ ...this.config }),
      pushHud: (state) => {
        if (this.phase !== 'playing' && this.phase !== 'paused') return false;
        if (this.pendingFinish) return false;
        this.onHud(this.matchToken, state);
        return true;
      },
      finish: (result) => this.debugFinish(result),
    };
  }

  /** Exposed on `window.__minigameDebug` in dev builds; see EngineDebugApi. */
  get debug(): EngineDebugApi {
    return this.debugApi;
  }

  /** Remove every engine listener and tear down the running game. */
  destroy(): void {
    this.matchToken += 1;
    this.teardownInstance();
    this.root.removeEventListener('click', this.onRootClick);
    this.root.removeEventListener('change', this.onRootChange);
    document.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('blur', this.onWindowBlur);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    window.removeEventListener('beforeunload', this.onBeforeUnload);
    this.root.replaceChildren();
  }

  private q<T extends Element>(selector: string): T {
    const node = this.root.querySelector<T>(selector);
    if (!node) throw new Error(`Engine template is missing ${selector}`);
    return node;
  }

  private hudRef(side: ControlSide): HudRefs {
    const panel = this.q<HTMLElement>(`[data-hud-slot="${side}"]`);
    return {
      panel,
      name: panel.querySelector<HTMLElement>('[data-hud-name]')!,
      side: panel.querySelector<HTMLElement>('[data-hud-side]')!,
      score: panel.querySelector<HTMLElement>('[data-score]')!,
      hearts: panel.querySelector<HTMLElement>('[data-hearts]')!,
      hpText: panel.querySelector<HTMLElement>('[data-hp-text]')!,
      hero: null,
    };
  }

  /** Binds one HUD panel to an active hero: name, colour class, data-hero and P1/P2 tag. */
  private bindHudPanel(side: ControlSide, hero: PlayerId): void {
    const refs = this.hudRefs[side];
    refs.hero = hero;
    const info = PLAYERS[hero];
    refs.panel.className = `hud-player hud-slot-${side} hud-${hero}`;
    refs.panel.dataset.hero = hero;
    refs.panel.dataset.hudPlayer = hero;
    refs.name.textContent = info.name.toUpperCase();
    refs.side.textContent = side === 'left' ? 'P1' : 'P2';
    refs.side.title = side === 'left' ? 'P1 left keys' : 'P2 right keys';
    refs.hearts.setAttribute('aria-label', `${info.name} HP`);
  }

  // ---------------------------------------------------------------- lobby

  private buildLobbyOptions(): void {
    for (const game of this.registry.list()) {
      const label = document.createElement('label');
      label.className = 'game-option';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'mg-game';
      input.value = game.id;
      input.checked = game.id === this.selectedGameId;
      const body = document.createElement('span');
      body.className = 'game-option-body';
      const title = document.createElement('span');
      title.className = 'game-option-title';
      title.textContent = game.title;
      const tagline = document.createElement('span');
      tagline.className = 'game-option-tagline';
      tagline.textContent = game.tagline;
      body.append(title, tagline);
      label.append(input, body);
      this.gameList.append(label);
    }

    const seasons = this.q('[data-seasons]');
    for (const option of SEASON_OPTIONS) {
      seasons.append(this.buildOption('mg-season', option.value, option.label, option.hint, option.value === this.config.season));
    }

    const leftHeroes = this.q('[data-left-heroes]');
    const rightHeroes = this.q('[data-right-heroes]');
    for (const option of SIDE_OPTIONS) {
      leftHeroes.append(
        this.buildOption('mg-left-hero', option.value, option.label, option.hint, option.value === this.config.leftHero, 'opt-hero'),
      );
      rightHeroes.append(
        this.buildOption('mg-right-hero', option.value, option.label, option.hint, option.value === this.config.rightHero, 'opt-hero'),
      );
    }
  }

  /** Keeps both hero radio rows in sync with `this.config` after any pick/auto-swap. */
  private syncHeroRadios(): void {
    for (const input of this.root.querySelectorAll<HTMLInputElement>('input[name="mg-left-hero"]')) {
      input.checked = input.value === this.config.leftHero;
    }
    for (const input of this.root.querySelectorAll<HTMLInputElement>('input[name="mg-right-hero"]')) {
      input.checked = input.value === this.config.rightHero;
    }
  }

  private buildOption(name: string, value: string, label: string, hint: string, checked: boolean, extraClass = ''): HTMLLabelElement {
    const wrap = document.createElement('label');
    wrap.className = extraClass ? `opt ${extraClass}` : 'opt';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = name;
    input.value = value;
    input.checked = checked;
    const body = document.createElement('span');
    body.className = 'opt-body';
    const main = document.createElement('span');
    main.className = 'opt-label';
    main.textContent = label;
    const sub = document.createElement('span');
    sub.className = 'opt-hint';
    sub.textContent = hint;
    body.append(main, sub);
    wrap.append(input, body);
    return wrap;
  }

  private renderSelectedGame(): void {
    const game = this.registry.get(this.selectedGameId);
    if (!game) return;
    this.gameTitle.textContent = game.title;
    this.gameDesc.textContent = game.description;
    this.durationGroup.hidden = !gameUsesRoundLength(game);
    this.difficultyGroup.hidden = !gameUsesDifficulty(game);
    this.seasonGroup.hidden = !gameUsesSeason(game);
    this.syncTimerVisibility(gameUsesTimer(game));

    const durations = this.q('[data-durations]');
    durations.replaceChildren();
    for (const option of getDurationOptions(game)) {
      durations.append(
        this.buildOption('mg-duration', String(option.value), option.label, option.hint, option.value === this.config.durationSec),
      );
    }

    const difficulties = this.q('[data-difficulties]');
    difficulties.replaceChildren();
    for (const option of buildDifficultyOptions(game)) {
      difficulties.append(
        this.buildOption('mg-difficulty', option.value, option.label, option.hint, option.value === this.config.difficulty),
      );
    }

    const sideKeys = getGameSideKeys(game.sideKeys);
    const actions: Record<ControlSide, HeroControls> = {
      left: game.controls?.[this.config.leftHero] ?? EMPTY_ACTIONS,
      right: game.controls?.[this.config.rightHero] ?? EMPTY_ACTIONS,
    };
    this.controls.replaceChildren();

    for (const side of SIDES) {
      const hero = getHeroForSide(this.config, side);
      const heroControls = game.controls?.[hero];
      if (!heroControls) continue;
      const rows = getControlRows(sideKeys[side], heroControls);
      const card = document.createElement('div');
      card.className = `control-card control-${hero} control-${side}`;
      card.dataset.hero = hero;
      card.dataset.side = side;

      const head = document.createElement('div');
      head.className = 'control-head';
      const name = document.createElement('h3');
      name.className = 'control-name';
      name.textContent = PLAYERS[hero].name;
      name.style.color = PLAYERS[hero].color;
      const tag = document.createElement('span');
      tag.className = `control-side control-side-${side}`;
      tag.textContent = side === 'left' ? 'P1 · LEFT KEYS' : 'P2 · RIGHT KEYS';
      head.append(name, tag);
      card.append(head);

      for (const row of rows) {
        const rowEl = document.createElement('div');
        rowEl.className = 'control-row';
        const kbd = document.createElement('kbd');
        kbd.className = 'key';
        kbd.textContent = row.keys;
        const action = document.createElement('span');
        action.className = 'control-action';
        action.textContent = row.action;
        rowEl.append(kbd, action);
        card.append(rowEl);
      }
      this.controls.append(card);
    }

    this.heroHint.textContent = buildControlsHint(sideKeys, actions.left, actions.right);
    for (const side of SIDES) {
      const legend = this.legendKeys[side];
      legend.replaceChildren();
      for (const row of getControlRows(sideKeys[side], actions[side])) {
        const kbd = document.createElement('kbd');
        kbd.className = 'key';
        // Compact keycaps keep the legend chip width close to the old fixed labels.
        kbd.textContent = row.keys.replace(/\s*\/\s*/g, '/');
        legend.append(kbd);
      }
    }
  }

  private showLobbyError(message: string): void {
    this.lobbyError.textContent = message;
    this.lobbyError.hidden = false;
  }

  private clearLobbyError(): void {
    this.lobbyError.textContent = '';
    this.lobbyError.hidden = true;
  }

  // ---------------------------------------------------------------- events

  private bindEvents(): void {
    this.root.addEventListener('click', this.onRootClick);
    this.root.addEventListener('change', this.onRootChange);
    document.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('blur', this.onWindowBlur);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    window.addEventListener('beforeunload', this.onBeforeUnload);
  }

  private readonly onRootChange = (event: Event): void => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) return;
    if (target.name === 'mg-game') {
      if (this.registry.has(target.value)) this.selectGame(target.value);
    } else if (target.name === 'mg-duration') {
      const value = Number(target.value);
      if (isDurationSec(value) && this.durationAllowedFor(this.selectedGameId, value)) {
        this.config = { ...this.config, durationSec: value };
        this.savedDurations.set(this.selectedGameId, value);
      }
    } else if (target.name === 'mg-difficulty') {
      if (isDifficulty(target.value)) this.config = { ...this.config, difficulty: target.value };
    } else if (target.name === 'mg-season') {
      if (isSeasonSetting(target.value)) this.config = { ...this.config, season: target.value };
    } else if (target.name === 'mg-left-hero') {
      if (isLeftHero(target.value)) this.applyHeroPick('left', target.value);
    } else if (target.name === 'mg-right-hero') {
      if (isRightHero(target.value)) this.applyHeroPick('right', target.value);
    }
  };

  private durationAllowedFor(gameId: string, duration: DurationSec): boolean {
    return getDurationOptions(this.registry.get(gameId)).some((option) => option.value === duration);
  }

  private selectGame(nextId: string): void {
    if (this.durationAllowedFor(this.selectedGameId, this.config.durationSec)) {
      this.savedDurations.set(this.selectedGameId, this.config.durationSec);
    }
    this.selectedGameId = nextId;
    const saved = this.savedDurations.get(nextId);
    const durationSec =
      saved !== undefined && this.durationAllowedFor(nextId, saved)
        ? saved
        : resolveDurationForGame(this.config.durationSec, this.registry.get(nextId));
    this.config = { ...this.config, durationSec };
    this.renderSelectedGame();
  }

  private applyHeroPick(side: ControlSide, hero: PlayerId): void {
    const next = pickHero(this.config, side, hero);
    this.config = { ...this.config, ...next };
    this.syncHeroRadios();
    this.renderSelectedGame();
  }

  private readonly onRootClick = (event: MouseEvent): void => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-action]') : null;
    if (!target) return;
    // Drop focus so Space/Enter used as gameplay keys cannot re-trigger the last clicked button.
    target.blur();
    switch (target.dataset.action) {
      case 'start':
      case 'replay':
        this.startMatch();
        break;
      case 'pause':
        this.togglePause();
        break;
      case 'resume':
        this.resume(true);
        break;
      case 'quit':
      case 'end-round':
        this.quitToLobby(true);
        break;
      case 'settings':
        this.enterLobby(true);
        break;
    }
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.phase === 'playing' || this.phase === 'paused') {
      if (event.key === 'p' || event.key === 'P' || event.key === 'Escape') {
        if (event.repeat) return;
        event.preventDefault();
        this.togglePause();
        return;
      }
    }
    if (this.phase !== 'playing' || !SCROLL_KEYS.has(event.key)) return;
    const target = event.target;
    if (target instanceof Element && target.closest('button, input, select, textarea, a, [contenteditable="true"]')) return;
    event.preventDefault();
  };

  private readonly onWindowBlur = (): void => {
    if (this.phase === 'playing') this.pause(false);
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden && this.phase === 'playing') this.pause(false);
  };

  /** General accidental-leave guard: prompt before closing/reloading while a round is playing or paused. */
  private readonly onBeforeUnload = (event: BeforeUnloadEvent): void => {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    event.preventDefault();
    event.returnValue = '';
  };

  // ---------------------------------------------------------------- phase control

  private setPhase(phase: EnginePhase): void {
    this.phase = phase;
    this.app.dataset.phase = phase;
    this.screens.lobby.hidden = phase !== 'lobby';
    this.screens.play.hidden = phase !== 'playing' && phase !== 'paused';
    this.screens.results.hidden = phase !== 'results';
  }

  private enterLobby(focusStart: boolean): void {
    this.clearLobbyError();
    this.setPhase('lobby');
    if (focusStart) this.startBtn.focus({ preventScroll: true });
  }

  private startMatch(): void {
    if (this.phase !== 'lobby' && this.phase !== 'results') return;
    this.teardownInstance();
    const token = ++this.matchToken;
    const game = this.registry.get(this.selectedGameId) ?? this.registry.list()[0];
    this.syncTimerVisibility(gameUsesTimer(game));
    this.resetHud();
    this.clearLobbyError();
    this.setPhase('playing');
    const config: Readonly<MatchConfig> = Object.freeze({ ...this.config });
    const ctx: MinigameContext = {
      mount: this.mount,
      config,
      updateHud: (state) => this.onHud(token, state),
      finish: (result) => this.onFinish(token, result),
    };
    try {
      this.instance = game.create(ctx);
    } catch (error) {
      console.error(`[engine] Failed to start "${game.id}"`, error);
      this.matchToken += 1;
      this.teardownInstance();
      this.enterLobby(false);
      this.showLobbyError(`Could not start ${game.title}. Please try again.`);
      return;
    }
    this.stage.focus({ preventScroll: true });
  }

  private teardownInstance(): void {
    const instance = this.instance;
    this.instance = null;
    this.pendingFinish = false;
    this.finalResult = null;
    this.hidePauseOverlay();
    if (instance) safeCall('instance.destroy', () => instance.destroy());
    this.mount.replaceChildren();
  }

  private pause(focusResume: boolean): void {
    if (this.phase !== 'playing') return;
    this.setPhase('paused');
    this.pauseOverlay.hidden = false;
    this.pauseBtn.textContent = 'RESUME';
    safeCall('instance.pause', () => this.instance?.pause());
    if (focusResume) this.resumeBtn.focus({ preventScroll: true });
  }

  private resume(focusStage: boolean): void {
    if (this.phase !== 'paused' || this.pendingFinish) return;
    this.pauseOverlay.hidden = true;
    this.pauseBtn.textContent = 'PAUSE';
    this.setPhase('playing');
    safeCall('instance.resume', () => this.instance?.resume());
    if (focusStage) this.stage.focus({ preventScroll: true });
  }

  private togglePause(): void {
    if (this.phase === 'playing') this.pause(true);
    else if (this.phase === 'paused') this.resume(true);
  }

  private hidePauseOverlay(): void {
    this.pauseOverlay.hidden = true;
    this.pauseBtn.textContent = 'PAUSE';
  }

  private quitToLobby(focusStart: boolean): void {
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    this.matchToken += 1;
    this.teardownInstance();
    this.enterLobby(focusStart);
  }

  // ---------------------------------------------------------------- game callbacks

  private onHud(token: number, state: HudState): void {
    if (token !== this.matchToken || this.pendingFinish) return;
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    this.renderHud(state);
  }

  private onFinish(token: number, result: MatchResult): void {
    if (token !== this.matchToken || this.pendingFinish) return;
    if (this.phase !== 'playing' && this.phase !== 'paused') return;
    let sanitized: MatchResult;
    try {
      const game = this.registry.get(this.selectedGameId) ?? this.registry.list()[0];
      sanitized = sanitizeResult(result, this.config, { trustWinner: game?.trustWinner === true });
    } catch (error) {
      console.error('[engine] Ignoring malformed match result', error);
      return;
    }
    this.pendingFinish = true;
    this.finalResult = sanitized;
    // Defer teardown one microtask so a game can call ctx.finish() from inside its own update loop.
    queueMicrotask(() => this.completeFinish(token));
  }

  private completeFinish(token: number): void {
    if (token !== this.matchToken || !this.pendingFinish || !this.finalResult) return;
    const result = this.finalResult;
    this.teardownInstance();
    this.renderResults(result);
    this.setPhase('results');
    this.replayBtn.focus({ preventScroll: true });
  }

  private debugFinish(result: MatchResult): boolean {
    if (this.phase !== 'playing' && this.phase !== 'paused') return false;
    if (this.pendingFinish) return false;
    this.onFinish(this.matchToken, result);
    return this.pendingFinish;
  }

  // ---------------------------------------------------------------- HUD

  private syncTimerVisibility(active: boolean): void {
    this.timerActive = active;
    this.timeEl.hidden = !active;
    this.timeEl.setAttribute('aria-hidden', active ? 'false' : 'true');
    if (active) {
      this.timeEl.setAttribute('role', 'timer');
      this.timeEl.setAttribute('aria-label', 'Time remaining');
    } else {
      this.timeEl.removeAttribute('role');
      this.timeEl.setAttribute('aria-label', 'No timer');
      this.timeEl.textContent = '';
    }
  }

  private resetHud(): void {
    if (this.timerActive) {
      this.timeEl.textContent = formatTime(this.config.durationSec * 1000);
    }
    this.timeEl.classList.remove('is-urgent');
    for (const side of SIDES) {
      const refs = this.hudRefs[side];
      this.heartsKey[side] = '';
      this.bindHudPanel(side, getHeroForSide(this.config, side));
      refs.score.textContent = '0';
      refs.hearts.textContent = '—';
      refs.hpText.textContent = '';
    }
  }

  private renderHud(state: HudState): void {
    if (this.timerActive) {
      const timeMs = typeof state?.timeLeftMs === 'number' && Number.isFinite(state.timeLeftMs) ? Math.max(0, state.timeLeftMs) : 0;
      setText(this.timeEl, formatTime(timeMs));
      this.timeEl.classList.toggle('is-urgent', timeMs > 0 && timeMs <= 10_000);
    } else {
      this.timeEl.classList.remove('is-urgent');
    }

    for (const side of SIDES) {
      const refs = this.hudRefs[side];
      const hero = getHeroForSide(this.config, side);
      const name = PLAYERS[hero].name;
      const score = toCount(state?.score?.[hero]);
      const maxHp = toCount(state?.maxHp?.[hero]);
      const hp = Math.min(maxHp, toCount(state?.hp?.[hero]));
      setText(refs.score, String(score));
      const key = `${hp}/${maxHp}`;
      if (key !== this.heartsKey[side]) {
        this.heartsKey[side] = key;
        renderHeartIcons(refs.hearts, hp, maxHp, `${name} HP: ${hp} of ${maxHp}`);
        refs.hpText.textContent = maxHp > 0 ? `${hp}/${maxHp}` : '';
      }
    }
  }

  // ---------------------------------------------------------------- results

  private renderResults(result: MatchResult): void {
    const game = this.registry.get(this.selectedGameId) ?? this.registry.list()[0];
    const winnerName = result.winner === 'draw' ? null : PLAYERS[result.winner].name;

    this.resultsKicker.textContent = buildResultsKicker(
      this.config.durationSec,
      this.config.difficulty,
      this.config.season,
      gameUsesRoundLength(game),
      gameUsesSeason(game),
      gameUsesDifficulty(game),
    );
    this.resultsTitle.textContent = winnerName ? `WINNER: ${winnerName.toUpperCase()}` : 'DRAW!';
    this.resultsSub.textContent = winnerName
      ? `${winnerName} takes the round!`
      : 'Dead even — nobody takes the crown!';
    this.resultsCard.dataset.winner = result.winner;

    this.resultsPlayers.replaceChildren();
    for (const side of SIDES) {
      const player = getHeroForSide(this.config, side);
      const name = PLAYERS[player].name;
      const isWinner = result.winner === player;
      const maxHp = result.maxHp[player];
      const hp = result.hp[player];
      const card = document.createElement('div');
      card.className = `result-player result-${player} result-slot-${side}${isWinner ? ' is-winner' : ''}`;
      card.dataset.hero = player;
      card.dataset.side = side;

      const badge = document.createElement('span');
      badge.className = 'result-badge';
      badge.textContent = isWinner ? '★ WINNER' : '\u00a0';

      const sideTag = document.createElement('span');
      sideTag.className = `result-side result-side-${side}`;
      sideTag.textContent = side === 'left' ? 'P1 · LEFT KEYS' : 'P2 · RIGHT KEYS';

      const heading = document.createElement('h3');
      heading.className = 'result-name';
      heading.textContent = name;

      const score = document.createElement('div');
      score.className = 'result-score';
      const scoreNum = document.createElement('span');
      scoreNum.className = 'result-score-num';
      scoreNum.textContent = String(result.score[player]);
      const scoreLabel = document.createElement('span');
      scoreLabel.className = 'result-score-label';
      scoreLabel.textContent = 'POINTS';
      score.append(scoreNum, scoreLabel);

      const hearts = document.createElement('div');
      hearts.className = 'result-hearts hearts';
      renderHeartIcons(hearts, hp, maxHp, `${name} remaining HP: ${hp} of ${maxHp}`);

      const hpText = document.createElement('div');
      hpText.className = 'result-hp-text';
      hpText.textContent = `HP ${hp} / ${maxHp}`;

      card.append(badge, sideTag, heading, score, hearts, hpText);
      this.resultsPlayers.append(card);
    }

    if (result.reason) {
      this.resultsReason.textContent = result.reason;
      this.resultsReason.hidden = false;
    } else {
      this.resultsReason.textContent = '';
      this.resultsReason.hidden = true;
    }
  }
}
