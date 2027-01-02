/**
 * Shared contract between the engine shell and every minigame.
 * See docs/ENGINE_CONTRACT.md before changing anything in this file.
 */

export type PlayerId = 'mario' | 'luigi' | 'peach' | 'daisy' | 'bowser' | 'waluigi';

export type Difficulty = 'easy' | 'normal' | 'hard';

/** Round lengths a game may offer in the lobby, in seconds: 1, 2, 4 or 5 minutes. */
export type DurationSec = 60 | 120 | 240 | 300;

export type Winner = PlayerId | 'draw';

export type SeasonId = 'spring' | 'summer' | 'autumn' | 'winter';

/** Lobby season choice: `'random'` resolves to a fresh SeasonId each round. */
export type SeasonSetting = 'random' | SeasonId;

/** Fixed physical keyboard sides. Left keys: A/D, W, F. Right keys: ←/→, ↑, Numpad 0. */
export type ControlSide = 'left' | 'right';

export type ActionSlot = 'move' | 'jump' | 'attack';

/** Literal key labels shown on screen for one keyboard side. */
export interface SideKeys {
  move: string;
  jump: string;
  attack: string;
}

/**
 * Per-hero action labels, e.g. `{ move: 'Move', jump: 'Jump', attack: 'Sword' }`.
 * Keys come from SIDE_KEYS unless `MinigameDefinition.sideKeys` overrides them.
 * An empty action label hides that row in the lobby controls card and hint.
 */
export type HeroControls = Record<ActionSlot, string>;

export type EnginePhase = 'lobby' | 'playing' | 'paused' | 'results';

export interface MatchConfig {
  durationSec: DurationSec;
  difficulty: Difficulty;
  season: SeasonSetting;
  /** Hero played on the left keyboard side (P1, keys A/D/W/F). */
  leftHero: PlayerId;
  /** Hero played on the right keyboard side (P2, arrows + Num 0). Always distinct from `leftHero`. */
  rightHero: PlayerId;
}

export type Scores = Record<PlayerId, number>;
export type HpMap = Record<PlayerId, number>;

/** Snapshot the game pushes through `ctx.updateHud(state)` whenever something changes. */
export interface HudState {
  /** Milliseconds left on the round clock. The game owns the clock; the engine only formats it. */
  timeLeftMs: number;
  score: Scores;
  /** Current hearts, 0..maxHp. */
  hp: HpMap;
  /** Maximum hearts per player. The HUD renders this many heart icons per player. */
  maxHp: HpMap;
}

/** Final round summary passed to `ctx.finish(result)` exactly once. */
export interface MatchResult {
  /**
   * Recomputed by the engine from the two active heroes' scores by default (higher wins, equal scores
   * are a draw). Games with `MinigameDefinition.trustWinner` may pass their own active hero or `'draw'`
   * winner; invalid/inactive values still fall back to the score winner.
   */
  winner: Winner;
  score: Scores;
  hp: HpMap;
  maxHp: HpMap;
  reason?: string;
}

/**
 * What the engine hands to `definition.create(ctx)`.
 * Everything here stays valid until the engine destroys the instance.
 */
export interface MinigameContext {
  /** Empty element sized 16:9. Create your Phaser.Game with `parent: ctx.mount`. */
  mount: HTMLElement;
  /** Frozen copy of the lobby settings for this match. */
  config: Readonly<MatchConfig>;
  /** Push a fresh HUD snapshot. Cheap to call every frame: the engine diffs DOM updates. */
  updateHud(state: HudState): void;
  /** End the round. Safe to call from inside a Phaser update; only the first call per instance counts. */
  finish(result: MatchResult): void;
}

/** Handle returned by `definition.create(ctx)`. All methods must be safe to call more than once. */
export interface MinigameInstance {
  /** Freeze gameplay and the round clock (the engine shows the pause overlay). */
  pause(): void;
  /** Resume after `pause()`. */
  resume(): void;
  /** Release every Phaser resource, DOM node, listener and timer. The engine calls this on quit and replay. */
  destroy(): void;
}

export interface MinigameDefinition {
  /** Unique, URL-safe identifier (registry rejects duplicates and empty ids). */
  id: string;
  title: string;
  tagline: string;
  description: string;
  /** Action labels for every hero; the lobby pairs each active hero with its side's resolved side keys. */
  controls: Record<PlayerId, HeroControls>;
  /** Default true. When false the lobby hides ROUND LENGTH and the results kicker omits the duration. */
  usesRoundLength?: boolean;
  /**
   * Allowed ROUND LENGTH values for this game, in lobby display order. Missing/empty falls back to
   * `[60, 120, 300]`; entries that are not valid `DurationSec` values are ignored and duplicates collapse.
   */
  roundLengthOptions?: readonly DurationSec[];
  /** Default true. When false the lobby hides SEASON and the results kicker omits the season. */
  usesSeason?: boolean;
  /** Default true. When false the lobby hides DIFFICULTY and the results kicker omits the difficulty. */
  usesDifficulty?: boolean;
  /**
   * Default true. When false the game has no clock: the engine hides the HUD timer and ignores
   * `HudState.timeLeftMs` (the game itself decides when the round ends).
   */
  usesTimer?: boolean;
  /**
   * Default false. When true, `finish(result)` keeps `result.winner` if it is an active hero or `'draw'`
   * (e.g. best-of-three round wins); otherwise the score-derived winner is used.
   */
  trustWinner?: boolean;
  /** Optional per-difficulty lobby hint overrides; missing entries fall back to `DIFFICULTY_OPTIONS`. */
  difficultyHints?: Partial<Record<Difficulty, string>>;
  /**
   * Per-game key-label overrides merged over SIDE_KEYS (left/right independently; missing or undefined
   * fields fall back to SIDE_KEYS). An empty key label hides that row in the lobby controls card and hint.
   */
  sideKeys?: { left?: Partial<SideKeys>; right?: Partial<SideKeys> };
  create(ctx: MinigameContext): MinigameInstance;
}
