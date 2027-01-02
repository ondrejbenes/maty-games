import type {
  ActionSlot,
  ControlSide,
  Difficulty,
  DurationSec,
  HeroControls,
  MatchConfig,
  MinigameDefinition,
  PlayerId,
  SeasonId,
  SeasonSetting,
  SideKeys,
} from './types';

export const PLAYER_IDS: readonly PlayerId[] = ['mario', 'luigi', 'peach', 'daisy', 'bowser', 'waluigi'];

export const PLAYERS: Record<PlayerId, { name: string; color: string }> = {
  mario: { name: 'Mario', color: '#e53935' },
  luigi: { name: 'Luigi', color: '#2e9e3e' },
  peach: { name: 'Peach', color: '#ff86c2' },
  daisy: { name: 'Daisy', color: '#ffb52e' },
  bowser: { name: 'Bowser', color: '#e8812c' },
  waluigi: { name: 'Waluigi', color: '#9d6bff' },
};

export const DURATION_OPTIONS: readonly { value: DurationSec; label: string; hint: string }[] = [
  { value: 60, label: '1 MIN', hint: 'Quick round' },
  { value: 120, label: '2 MIN', hint: 'Standard round' },
  { value: 240, label: '4 MIN', hint: 'Longer hunt' },
  { value: 300, label: '5 MIN', hint: 'Long round' },
];

/** Round lengths offered when a game does not declare `roundLengthOptions`. */
export const DEFAULT_ROUND_LENGTH_OPTIONS: readonly DurationSec[] = [60, 120, 300];

export const DIFFICULTY_OPTIONS: readonly { value: Difficulty; label: string; hint: string }[] = [
  { value: 'easy', label: 'EASY', hint: 'Lighter enemy HP' },
  { value: 'normal', label: 'NORMAL', hint: 'Standard enemy HP' },
  { value: 'hard', label: 'HARD', hint: 'Tougher enemy HP' },
];

export const SEASON_IDS: readonly SeasonId[] = ['spring', 'summer', 'autumn', 'winter'];

export const SEASON_OPTIONS: readonly { value: SeasonSetting; label: string; hint: string }[] = [
  { value: 'random', label: 'RANDOM', hint: 'Surprise season' },
  { value: 'spring', label: 'SPRING', hint: 'Blossom showers' },
  { value: 'summer', label: 'SUMMER', hint: 'Sunny skies' },
  { value: 'autumn', label: 'AUTUMN', hint: 'Falling leaves' },
  { value: 'winter', label: 'WINTER', hint: 'Snowfall' },
];

/** Fixed default keyboard sides: left = A/D, W, F; right = arrows, Numpad 0. Hero assignment comes from `MatchConfig`. */
export const SIDE_KEYS: Record<ControlSide, SideKeys> = {
  left: { move: 'A / D', jump: 'W', attack: 'F' },
  right: { move: '← / →', jump: '↑', attack: 'Num 0' },
};

/** Controls rows are rendered in this fixed order. */
export const ACTION_SLOTS: readonly ActionSlot[] = ['move', 'jump', 'attack'];

/** Default side keys merged with a game's optional `sideKeys`; never mutates SIDE_KEYS. */
export function getGameSideKeys(overrides?: MinigameDefinition['sideKeys']): Record<ControlSide, SideKeys> {
  const merge = (base: SideKeys, extra?: Partial<SideKeys>): SideKeys => ({
    move: extra?.move ?? base.move,
    jump: extra?.jump ?? base.jump,
    attack: extra?.attack ?? base.attack,
  });
  return {
    left: merge(SIDE_KEYS.left, overrides?.left),
    right: merge(SIDE_KEYS.right, overrides?.right),
  };
}

export interface ControlRow {
  slot: ActionSlot;
  keys: string;
  action: string;
}

/** Lobby controls rows for one side; slots with an empty key label or empty action label are skipped. */
export function getControlRows(keys: SideKeys, actions: HeroControls): ControlRow[] {
  const rows: ControlRow[] = [];
  for (const slot of ACTION_SLOTS) {
    const keyLabel = keys[slot] ?? '';
    const action = actions[slot] ?? '';
    if (!keyLabel.trim() || !action.trim()) continue;
    rows.push({ slot, keys: keyLabel, action });
  }
  return rows;
}

/** Lobby hint under the hero rows, built from the visible key labels of both sides. */
export function buildControlsHint(
  sideKeys: Record<ControlSide, SideKeys>,
  leftActions: HeroControls,
  rightActions: HeroControls,
): string {
  const join = (keys: SideKeys, actions: HeroControls): string =>
    getControlRows(keys, actions)
      .map((row) => row.keys)
      .join(' + ') || '—';
  const left = join(sideKeys.left, leftActions);
  const right = join(sideKeys.right, rightActions);
  return `P1 left keys: ${left} · P2 right keys: ${right} · P2 gets the other hero.`;
}

/** Default true; a game opting out of the engine round length gets the lobby field and kicker duration hidden. */
export function gameUsesRoundLength(game?: Pick<MinigameDefinition, 'usesRoundLength'> | null): boolean {
  return game?.usesRoundLength !== false;
}

/** Default true; a game opting out of seasons gets the lobby field and kicker season hidden. */
export function gameUsesSeason(game?: Pick<MinigameDefinition, 'usesSeason'> | null): boolean {
  return game?.usesSeason !== false;
}

/** Default true; a game opting out of difficulty gets the lobby field and kicker difficulty hidden. */
export function gameUsesDifficulty(game?: Pick<MinigameDefinition, 'usesDifficulty'> | null): boolean {
  return game?.usesDifficulty !== false;
}

/** Default true; a game opting out of the HUD timer gets it hidden and its time value ignored. */
export function gameUsesTimer(game?: Pick<MinigameDefinition, 'usesTimer'> | null): boolean {
  return game?.usesTimer !== false;
}

/** Lobby ROUND LENGTH options for the selected game; respects order, de-dupes and ignores invalid values. */
export function getDurationOptions(
  game?: Pick<MinigameDefinition, 'roundLengthOptions'> | null,
): { value: DurationSec; label: string; hint: string }[] {
  const requested = game?.roundLengthOptions ?? DEFAULT_ROUND_LENGTH_OPTIONS;
  const seen = new Set<DurationSec>();
  const picked: { value: DurationSec; label: string; hint: string }[] = [];
  for (const value of requested) {
    if (!isDurationSec(value) || seen.has(value)) continue;
    seen.add(value);
    const option = DURATION_OPTIONS.find((entry) => entry.value === value);
    if (option) picked.push({ value: option.value, label: option.label, hint: option.hint });
  }
  if (picked.length > 0) return picked;
  return DURATION_OPTIONS.filter((option) => DEFAULT_ROUND_LENGTH_OPTIONS.includes(option.value)).map((option) => ({
    value: option.value,
    label: option.label,
    hint: option.hint,
  }));
}

/** Keeps the current duration if the game allows it; else prefers 120, then the game's first option. */
export function resolveDurationForGame(
  current: DurationSec,
  game?: Pick<MinigameDefinition, 'roundLengthOptions'> | null,
): DurationSec {
  const allowed = getDurationOptions(game).map((option) => option.value);
  if (allowed.includes(current)) return current;
  if (allowed.includes(120)) return 120;
  return allowed[0] ?? 120;
}

/** Lobby difficulty options for the selected game, with per-game hint overrides applied over DIFFICULTY_OPTIONS. */
export function buildDifficultyOptions(
  game?: Pick<MinigameDefinition, 'difficultyHints'> | null,
): { value: Difficulty; label: string; hint: string }[] {
  return DIFFICULTY_OPTIONS.map((option) => ({
    value: option.value,
    label: option.label,
    hint: game?.difficultyHints?.[option.value] ?? option.hint,
  }));
}

/** Results kicker: `ROUND COMPLETE · [<duration> · ][<difficulty> · ]<season>` (each part optional). */
export function buildResultsKicker(
  durationSec: DurationSec,
  difficulty: Difficulty,
  season: SeasonSetting,
  usesRoundLength = true,
  usesSeason = true,
  usesDifficulty = true,
): string {
  const parts = ['ROUND COMPLETE'];
  if (usesRoundLength) {
    const durationLabel = DURATION_OPTIONS.find((option) => option.value === durationSec)?.label;
    if (durationLabel) parts.push(durationLabel);
  }
  if (usesDifficulty) {
    const difficultyLabel = DIFFICULTY_OPTIONS.find((option) => option.value === difficulty)?.label;
    if (difficultyLabel) parts.push(difficultyLabel);
  }
  if (usesSeason) {
    const seasonLabel = season === 'random' ? 'RANDOM SEASON' : getSeasonLabel(season);
    if (seasonLabel) parts.push(seasonLabel);
  }
  return parts.join(' · ');
}

/** Hero choices for either keyboard side (P1 left keys or P2 right keys); the lobby auto-swaps duplicates. */
export const SIDE_OPTIONS: readonly { value: PlayerId; label: string; hint: string }[] = [
  { value: 'mario', label: 'MARIO', hint: 'Sword' },
  { value: 'luigi', label: 'LUIGI', hint: 'Power Glove' },
  { value: 'peach', label: 'PEACH', hint: 'Heart Wand' },
  { value: 'daisy', label: 'DAISY', hint: 'Flower Hammer' },
  { value: 'bowser', label: 'BOWSER', hint: 'Fire Flower' },
  { value: 'waluigi', label: 'WALUIGI', hint: 'Racket' },
];

export const DEFAULT_CONFIG: Readonly<MatchConfig> = Object.freeze({
  durationSec: 120,
  difficulty: 'normal',
  season: 'random',
  leftHero: 'mario',
  rightHero: 'luigi',
});

export function isDurationSec(value: unknown): value is DurationSec {
  return DURATION_OPTIONS.some((option) => option.value === value);
}

export function isDifficulty(value: unknown): value is Difficulty {
  return DIFFICULTY_OPTIONS.some((option) => option.value === value);
}

export function isSeasonId(value: unknown): value is SeasonId {
  return SEASON_IDS.some((id) => id === value);
}

export function isSeasonSetting(value: unknown): value is SeasonSetting {
  return value === 'random' || isSeasonId(value);
}

export function isPlayerId(value: unknown): value is PlayerId {
  return PLAYER_IDS.some((id) => id === value);
}

/** Validator for the lobby P1 left-side hero radio (a PlayerId). */
export function isLeftHero(value: unknown): value is PlayerId {
  return isPlayerId(value);
}

/** Validator for the lobby P2 right-side hero radio (a PlayerId). */
export function isRightHero(value: unknown): value is PlayerId {
  return isPlayerId(value);
}

/** The roster invariant: both sides must pick a known hero and they must be different. */
export function isValidRoster(left: unknown, right: unknown): boolean {
  return isPlayerId(left) && isPlayerId(right) && left !== right;
}

export function getSeasonLabel(setting: SeasonSetting): string {
  return SEASON_OPTIONS.find((option) => option.value === setting)?.label ?? '';
}

export type HeroRoster = Pick<MatchConfig, 'leftHero' | 'rightHero'>;

export function getSides(config: HeroRoster): Record<ControlSide, PlayerId> {
  return { left: config.leftHero, right: config.rightHero };
}

export function getHeroForSide(config: HeroRoster, side: ControlSide): PlayerId {
  return side === 'left' ? config.leftHero : config.rightHero;
}

/** Keyboard side of an active hero, or null when the hero is sitting out this match. */
export function getSideForHero(config: HeroRoster, hero: PlayerId): ControlSide | null {
  if (hero === config.leftHero) return 'left';
  if (hero === config.rightHero) return 'right';
  return null;
}

/** The two active heroes in side order: [left (P1), right (P2)]. */
export function getActiveHeroes(config: HeroRoster): [PlayerId, PlayerId] {
  return [config.leftHero, config.rightHero];
}

/**
 * Applies a lobby hero pick for one side. If that hero is already on the other side, the other side
 * auto-swaps to the picker's previous hero, so the roster always holds two distinct heroes.
 */
export function pickHero(config: HeroRoster, side: ControlSide, hero: PlayerId): HeroRoster {
  const sides = getSides(config);
  if (sides[side] === hero) return { leftHero: sides.left, rightHero: sides.right };
  const other: ControlSide = side === 'left' ? 'right' : 'left';
  const next = { ...sides, [side]: hero };
  if (next[other] === hero) next[other] = sides[side];
  return { leftHero: next.left, rightHero: next.right };
}

/** Formats remaining milliseconds as mm:ss, rounding up so "00:01" is shown for the last second. */
export function formatTime(ms: number): string {
  const totalSec = Number.isFinite(ms) ? Math.ceil(Math.max(0, ms) / 1000) : 0;
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}
