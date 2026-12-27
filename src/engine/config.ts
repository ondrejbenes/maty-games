import type {
  ControlSide,
  Difficulty,
  DurationSec,
  MatchConfig,
  PlayerId,
  SeasonId,
  SeasonSetting,
  SideKeys,
} from './types';

export const PLAYER_IDS: readonly PlayerId[] = ['mario', 'luigi', 'peach', 'daisy'];

export const PLAYERS: Record<PlayerId, { name: string; color: string }> = {
  mario: { name: 'Mario', color: '#e53935' },
  luigi: { name: 'Luigi', color: '#2e9e3e' },
  peach: { name: 'Peach', color: '#ff86c2' },
  daisy: { name: 'Daisy', color: '#ffb52e' },
};

export const DURATION_OPTIONS: readonly { value: DurationSec; label: string; hint: string }[] = [
  { value: 60, label: '1 MIN', hint: 'Quick round' },
  { value: 120, label: '2 MIN', hint: 'Standard round' },
  { value: 300, label: '5 MIN', hint: 'Long round' },
];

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

/** Fixed keyboard sides: left = A/D, W, F; right = arrows, Numpad 0. Hero assignment comes from `MatchConfig`. */
export const SIDE_KEYS: Record<ControlSide, SideKeys> = {
  left: { move: 'A / D', jump: 'W', attack: 'F' },
  right: { move: '← / →', jump: '↑', attack: 'Num 0' },
};

/** Hero choices for either keyboard side (P1 left keys or P2 right keys); the lobby auto-swaps duplicates. */
export const SIDE_OPTIONS: readonly { value: PlayerId; label: string; hint: string }[] = [
  { value: 'mario', label: 'MARIO', hint: 'Sword' },
  { value: 'luigi', label: 'LUIGI', hint: 'Power Glove' },
  { value: 'peach', label: 'PEACH', hint: 'Heart Wand' },
  { value: 'daisy', label: 'DAISY', hint: 'Flower Hammer' },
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
