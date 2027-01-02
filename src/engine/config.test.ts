import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CONFIG,
  DEFAULT_ROUND_LENGTH_OPTIONS,
  DIFFICULTY_OPTIONS,
  DURATION_OPTIONS,
  PLAYERS,
  PLAYER_IDS,
  SEASON_IDS,
  SEASON_OPTIONS,
  SIDE_KEYS,
  SIDE_OPTIONS,
  buildControlsHint,
  buildDifficultyOptions,
  buildResultsKicker,
  formatTime,
  gameUsesDifficulty,
  gameUsesRoundLength,
  gameUsesSeason,
  gameUsesTimer,
  getActiveHeroes,
  getControlRows,
  getDurationOptions,
  getGameSideKeys,
  getHeroForSide,
  getSeasonLabel,
  getSideForHero,
  getSides,
  isDifficulty,
  isDurationSec,
  isLeftHero,
  isPlayerId,
  isRightHero,
  isSeasonId,
  isSeasonSetting,
  isValidRoster,
  pickHero,
  resolveDurationForGame,
} from './config';
import { getWinner, makeResult, sanitizeResult } from './result';
import type { HeroControls, HpMap, MinigameDefinition, PlayerId, Scores } from './types';

const zeros = (): Scores => ({ mario: 0, luigi: 0, peach: 0, daisy: 0, bowser: 0, waluigi: 0 });
const hps = (value: number): HpMap => ({
  mario: value,
  luigi: value,
  peach: value,
  daisy: value,
  bowser: value,
  waluigi: value,
});

describe('match config options', () => {
  it('offers 1, 2, 4 and 5 minute rounds master options with 2 minutes as default', () => {
    expect(DURATION_OPTIONS.map((option) => option.value)).toEqual([60, 120, 240, 300]);
    expect(DURATION_OPTIONS.map((option) => option.label)).toEqual(['1 MIN', '2 MIN', '4 MIN', '5 MIN']);
    expect(DURATION_OPTIONS.map((option) => option.hint)).toEqual([
      'Quick round',
      'Standard round',
      'Longer hunt',
      'Long round',
    ]);
    expect(DEFAULT_ROUND_LENGTH_OPTIONS).toEqual([60, 120, 300]);
    expect(DEFAULT_CONFIG).toEqual({
      durationSec: 120,
      difficulty: 'normal',
      season: 'random',
      leftHero: 'mario',
      rightHero: 'luigi',
    });
    expect(Object.isFrozen(DEFAULT_CONFIG)).toBe(true);
  });

  it('offers all four seasons plus random, with random as default', () => {
    expect(SEASON_IDS).toEqual(['spring', 'summer', 'autumn', 'winter']);
    expect(SEASON_OPTIONS.map((option) => option.value)).toEqual(['random', 'spring', 'summer', 'autumn', 'winter']);
    expect(SEASON_OPTIONS.map((option) => option.label)).toEqual(['RANDOM', 'SPRING', 'SUMMER', 'AUTUMN', 'WINTER']);
    expect(SEASON_OPTIONS.every((option) => option.hint.length > 0)).toBe(true);
  });

  it('fixes keyboard sides and offers all six heroes for both sides', () => {
    expect(SIDE_KEYS).toEqual({
      left: { move: 'A / D', jump: 'W', attack: 'F' },
      right: { move: '← / →', jump: '↑', attack: 'Num 0' },
    });
    expect(SIDE_OPTIONS.map((option) => [option.value, option.label])).toEqual([
      ['mario', 'MARIO'],
      ['luigi', 'LUIGI'],
      ['peach', 'PEACH'],
      ['daisy', 'DAISY'],
      ['bowser', 'BOWSER'],
      ['waluigi', 'WALUIGI'],
    ]);
    expect(SIDE_OPTIONS.map((option) => option.hint)).toEqual([
      'Sword',
      'Power Glove',
      'Heart Wand',
      'Flower Hammer',
      'Fire Flower',
      'Racket',
    ]);
    expect(SIDE_OPTIONS.every((option) => option.hint.length > 0)).toBe(true);
    // right-side attack label stays Num 0
    expect(SIDE_KEYS.right.attack).toBe('Num 0');
  });

  it('validates seasons strictly', () => {
    for (const id of SEASON_IDS) {
      expect(isSeasonId(id)).toBe(true);
      expect(isSeasonSetting(id)).toBe(true);
    }
    expect(isSeasonId('random')).toBe(false);
    expect(isSeasonId('SPRING')).toBe(false);
    expect(isSeasonId('monsoon')).toBe(false);
    expect(isSeasonSetting('random')).toBe(true);
    expect(isSeasonSetting('WINTER')).toBe(false);
    expect(isSeasonSetting(null)).toBe(false);
    expect(isSeasonSetting(undefined)).toBe(false);
  });

  it('validates players and left/right hero picks strictly', () => {
    for (const id of PLAYER_IDS) {
      expect(isPlayerId(id)).toBe(true);
      expect(isLeftHero(id)).toBe(true);
      expect(isRightHero(id)).toBe(true);
    }
    expect(isPlayerId('MARIO')).toBe(false);
    expect(isPlayerId('bowser')).toBe(true);
    expect(isPlayerId('waluigi')).toBe(true);
    expect(isPlayerId('yoshi')).toBe(false);
    expect(isPlayerId('')).toBe(false);
    expect(isLeftHero('')).toBe(false);
    expect(isLeftHero(undefined)).toBe(false);
    expect(isRightHero('peach')).toBe(true);
    expect(isRightHero('Peach')).toBe(false);
  });

  it('validates the two-hero roster as distinct known heroes', () => {
    expect(isValidRoster('mario', 'luigi')).toBe(true);
    expect(isValidRoster('peach', 'daisy')).toBe(true);
    expect(isValidRoster('daisy', 'peach')).toBe(true);
    expect(isValidRoster('luigi', 'peach')).toBe(true);
    expect(isValidRoster('mario', 'bowser')).toBe(true);
    expect(isValidRoster('waluigi', 'bowser')).toBe(true);
    expect(isValidRoster('mario', 'mario')).toBe(false);
    expect(isValidRoster('peach', 'peach')).toBe(false);
    expect(isValidRoster('bowser', 'bowser')).toBe(false);
    expect(isValidRoster('mario', 'yoshi')).toBe(false);
    expect(isValidRoster(null, 'mario')).toBe(false);
  });

  it('offers easy, normal and hard difficulties', () => {
    expect(DIFFICULTY_OPTIONS.map((option) => option.value)).toEqual(['easy', 'normal', 'hard']);
  });

  it('has metadata and readable distinct colours for all six heroes', () => {
    expect(PLAYER_IDS).toEqual(['mario', 'luigi', 'peach', 'daisy', 'bowser', 'waluigi']);
    expect(PLAYERS.mario).toEqual({ name: 'Mario', color: '#e53935' });
    expect(PLAYERS.luigi).toEqual({ name: 'Luigi', color: '#2e9e3e' });
    expect(PLAYERS.peach).toEqual({ name: 'Peach', color: '#ff86c2' });
    expect(PLAYERS.daisy).toEqual({ name: 'Daisy', color: '#ffb52e' });
    expect(PLAYERS.bowser).toEqual({ name: 'Bowser', color: '#e8812c' });
    expect(PLAYERS.waluigi).toEqual({ name: 'Waluigi', color: '#9d6bff' });
    expect(new Set(PLAYER_IDS.map((id) => PLAYERS[id].name)).size).toBe(6);
    expect(new Set(PLAYER_IDS.map((id) => PLAYERS[id].color)).size).toBe(6);
    expect(Object.keys(PLAYERS).sort()).toEqual([...PLAYER_IDS].sort());
  });

  it('validates durations strictly', () => {
    expect(isDurationSec(60)).toBe(true);
    expect(isDurationSec(120)).toBe(true);
    expect(isDurationSec(240)).toBe(true);
    expect(isDurationSec(300)).toBe(true);
    expect(isDurationSec('60')).toBe(false);
    expect(isDurationSec(30)).toBe(false);
    expect(isDurationSec(0)).toBe(false);
    expect(isDurationSec(null)).toBe(false);
    expect(isDurationSec(Number.NaN)).toBe(false);
  });

  it('builds per-game duration options respecting order, de-duping and ignoring invalid entries', () => {
    const defaults = getDurationOptions();
    expect(defaults.map((option) => option.value)).toEqual([60, 120, 300]);
    expect(defaults.map((option) => option.label)).toEqual(['1 MIN', '2 MIN', '5 MIN']);
    expect(getDurationOptions(null).map((option) => option.value)).toEqual([60, 120, 300]);
    expect(getDurationOptions({}).map((option) => option.value)).toEqual([60, 120, 300]);
    const ghostHunt = getDurationOptions({ roundLengthOptions: [60, 120, 240] });
    expect(ghostHunt).toEqual([
      { value: 60, label: '1 MIN', hint: 'Quick round' },
      { value: 120, label: '2 MIN', hint: 'Standard round' },
      { value: 240, label: '4 MIN', hint: 'Longer hunt' },
    ]);
    // Order is preserved, duplicates collapse, invalid values are ignored.
    expect(
      getDurationOptions({ roundLengthOptions: [240, 60, 240, 300, 999 as unknown as 60, 120] }).map((option) => option.value),
    ).toEqual([240, 60, 300, 120]);
    // Invalid-only or empty override falls back to the default 1/2/5 set.
    expect(getDurationOptions({ roundLengthOptions: [] }).map((option) => option.value)).toEqual([60, 120, 300]);
    expect(
      getDurationOptions({ roundLengthOptions: [45 as unknown as 60, -1 as unknown as 60] }).map((option) => option.value),
    ).toEqual([60, 120, 300]);
    // Returned entries are fresh objects; mutating them never affects DURATION_OPTIONS.
    ghostHunt[0].label = 'MUTATED';
    expect(DURATION_OPTIONS[0].label).toBe('1 MIN');
  });

  it('resolves a lobby duration for a game, preferring 120 when the current value is unsupported', () => {
    const ghostHunt = { roundLengthOptions: [60, 120, 240] as const };
    expect(resolveDurationForGame(300, ghostHunt)).toBe(120);
    expect(resolveDurationForGame(240, ghostHunt)).toBe(240);
    expect(resolveDurationForGame(60, ghostHunt)).toBe(60);
    expect(resolveDurationForGame(120, ghostHunt)).toBe(120);
    // Default games keep 1/2/5 and reject 240 back to the 2 minute default.
    expect(resolveDurationForGame(60)).toBe(60);
    expect(resolveDurationForGame(300)).toBe(300);
    expect(resolveDurationForGame(120, null)).toBe(120);
    expect(resolveDurationForGame(240)).toBe(120);
    expect(resolveDurationForGame(240, null)).toBe(120);
    // Invalid current values fall back to 120 if allowed, else the game's first allowed option.
    expect(resolveDurationForGame(999 as unknown as 60, ghostHunt)).toBe(120);
    expect(resolveDurationForGame(240, { roundLengthOptions: [60, 300] })).toBe(60);
    expect(resolveDurationForGame(300, { roundLengthOptions: [240] })).toBe(240);
    expect(resolveDurationForGame(999 as unknown as 60, { roundLengthOptions: [300] })).toBe(300);
  });

  it('validates difficulties strictly', () => {
    expect(isDifficulty('easy')).toBe(true);
    expect(isDifficulty('normal')).toBe(true);
    expect(isDifficulty('hard')).toBe(true);
    expect(isDifficulty('NORMAL')).toBe(false);
    expect(isDifficulty('insane')).toBe(false);
    expect(isDifficulty(undefined)).toBe(false);
  });
});

describe('season, side and hero helpers', () => {
  it('labels seasons from the lobby options', () => {
    expect(getSeasonLabel('random')).toBe('RANDOM');
    expect(getSeasonLabel('spring')).toBe('SPRING');
    expect(getSeasonLabel('summer')).toBe('SUMMER');
    expect(getSeasonLabel('autumn')).toBe('AUTUMN');
    expect(getSeasonLabel('winter')).toBe('WINTER');
  });

  it('maps sides and heroes for every valid roster and returns null for inactive heroes', () => {
    const rosters = PLAYER_IDS.flatMap((left) => PLAYER_IDS.filter((right) => right !== left).map((right) => ({ leftHero: left, rightHero: right })));
    expect(rosters).toHaveLength(30);
    for (const roster of rosters) {
      const sides = getSides(roster);
      expect(sides).toEqual({ left: roster.leftHero, right: roster.rightHero });
      expect(getActiveHeroes(roster)).toEqual([roster.leftHero, roster.rightHero]);
      expect(getHeroForSide(roster, 'left')).toBe(roster.leftHero);
      expect(getHeroForSide(roster, 'right')).toBe(roster.rightHero);
      for (const hero of PLAYER_IDS) {
        const side = getSideForHero(roster, hero);
        if (hero === roster.leftHero) expect(side).toBe('left');
        else if (hero === roster.rightHero) expect(side).toBe('right');
        else expect(side).toBeNull();
      }
      for (const side of ['left', 'right'] as const) {
        expect(getSideForHero(roster, getHeroForSide(roster, side))).toBe(side);
      }
    }
    const peachLeft = { leftHero: 'peach' as const, rightHero: 'daisy' as const };
    expect(getSides(peachLeft)).toEqual({ left: 'peach', right: 'daisy' });
    expect(getSideForHero(peachLeft, 'mario')).toBeNull();
    expect(getSideForHero(peachLeft, 'luigi')).toBeNull();
  });

  it('auto-swaps the other side when a lobby pick is already in use, always keeping two distinct heroes', () => {
    // P1 takes Luigi while P2 has Luigi -> P2 swaps to P1's old hero Mario.
    expect(pickHero({ leftHero: 'mario', rightHero: 'luigi' }, 'left', 'luigi')).toEqual({ leftHero: 'luigi', rightHero: 'mario' });
    // P2 takes Peach while P1 is not Peach -> no swap for P1.
    expect(pickHero({ leftHero: 'luigi', rightHero: 'mario' }, 'right', 'peach')).toEqual({ leftHero: 'luigi', rightHero: 'peach' });
    // P2 takes Peach while P1 is Peach -> P1 swaps to P2's old hero Daisy.
    expect(pickHero({ leftHero: 'peach', rightHero: 'daisy' }, 'right', 'peach')).toEqual({ leftHero: 'daisy', rightHero: 'peach' });
    // Picking the hero already on that side is a no-op.
    expect(pickHero({ leftHero: 'peach', rightHero: 'daisy' }, 'left', 'peach')).toEqual({ leftHero: 'peach', rightHero: 'daisy' });
    // New heroes participate in auto-swap: P1 picks Waluigi while P2 has Waluigi -> P2 gets Bowser.
    expect(pickHero({ leftHero: 'bowser', rightHero: 'waluigi' }, 'left', 'waluigi')).toEqual({ leftHero: 'waluigi', rightHero: 'bowser' });
    expect(pickHero({ leftHero: 'bowser', rightHero: 'waluigi' }, 'right', 'bowser')).toEqual({ leftHero: 'waluigi', rightHero: 'bowser' });
    expect(pickHero({ leftHero: 'mario', rightHero: 'luigi' }, 'right', 'bowser')).toEqual({ leftHero: 'mario', rightHero: 'bowser' });
    // Brute force: every pick from every roster stays valid and distinct.
    for (const left of PLAYER_IDS) {
      for (const right of PLAYER_IDS) {
        if (left === right) continue;
        for (const side of ['left', 'right'] as const) {
          for (const hero of PLAYER_IDS) {
            const next = pickHero({ leftHero: left, rightHero: right }, side, hero);
            expect(isValidRoster(next.leftHero, next.rightHero)).toBe(true);
            expect(getHeroForSide(next, side)).toBe(hero);
          }
        }
      }
    }
  });
});

describe('per-game side keys, controls rows, hint and kicker', () => {
  const defaultKeys = {
    left: { move: 'A / D', jump: 'W', attack: 'F' },
    right: { move: '← / →', jump: '↑', attack: 'Num 0' },
  };
  const littleHousesSideKeys = {
    left: { move: 'W A S D', jump: '', attack: 'F' },
    right: { move: '← ↑ ↓ →', jump: '', attack: 'Num 0' },
  };
  const littleHousesActions: HeroControls = { move: 'Move', jump: '', attack: 'Knock / Swat' };

  it('returns fresh default side keys when a game has no overrides', () => {
    expect(getGameSideKeys()).toEqual(SIDE_KEYS);
    expect(getGameSideKeys({})).toEqual(SIDE_KEYS);
    const resolved = getGameSideKeys();
    expect(resolved).not.toBe(SIDE_KEYS);
    expect(resolved.left).not.toBe(SIDE_KEYS.left);
    expect(resolved.right).not.toBe(SIDE_KEYS.right);
  });

  it('merges partial left and right overrides independently', () => {
    expect(getGameSideKeys({ left: { move: 'W A S D' } })).toEqual({
      left: { move: 'W A S D', jump: 'W', attack: 'F' },
      right: defaultKeys.right,
    });
    expect(getGameSideKeys({ right: { attack: 'Enter' } })).toEqual({
      left: defaultKeys.left,
      right: { move: '← / →', jump: '↑', attack: 'Enter' },
    });
    expect(getGameSideKeys({ left: { attack: 'X' }, right: { jump: 'I' } })).toEqual({
      left: { move: 'A / D', jump: 'W', attack: 'X' },
      right: { move: '← / →', jump: 'I', attack: 'Num 0' },
    });
  });

  it('supports a full Little Houses style custom key layout, including empty labels', () => {
    expect(getGameSideKeys(littleHousesSideKeys)).toEqual(littleHousesSideKeys);
  });

  it('falls back to SIDE_KEYS for undefined override fields', () => {
    const overrides: MinigameDefinition['sideKeys'] = {
      left: { move: undefined, attack: '' },
      right: { jump: undefined },
    };
    expect(getGameSideKeys(overrides)).toEqual({
      left: { move: 'A / D', jump: 'W', attack: '' },
      right: { move: '← / →', jump: '↑', attack: 'Num 0' },
    });
  });

  it('never mutates SIDE_KEYS', () => {
    const resolved = getGameSideKeys(littleHousesSideKeys);
    resolved.left.move = 'MUTATED';
    resolved.right.attack = 'MUTATED';
    const partial = getGameSideKeys({ left: { attack: 'X' } });
    partial.right.move = 'MUTATED';
    expect(SIDE_KEYS).toEqual(defaultKeys);
  });

  it('skips controls rows whose key label or action label is empty', () => {
    const keys = getGameSideKeys(littleHousesSideKeys);
    expect(getControlRows(keys.left, littleHousesActions)).toEqual([
      { slot: 'move', keys: 'W A S D', action: 'Move' },
      { slot: 'attack', keys: 'F', action: 'Knock / Swat' },
    ]);
    expect(getControlRows(keys.right, littleHousesActions)).toEqual([
      { slot: 'move', keys: '← ↑ ↓ →', action: 'Move' },
      { slot: 'attack', keys: 'Num 0', action: 'Knock / Swat' },
    ]);
    // Empty key label hides the row even when an action label exists.
    expect(getControlRows({ move: 'X', jump: '', attack: 'Y' }, { move: 'Move', jump: 'Jump', attack: 'Attack' })).toEqual([
      { slot: 'move', keys: 'X', action: 'Move' },
      { slot: 'attack', keys: 'Y', action: 'Attack' },
    ]);
    // Empty action label hides the row even when a key label exists.
    expect(getControlRows({ move: 'X', jump: 'J', attack: 'Y' }, { move: 'Move', jump: '', attack: 'Attack' })).toEqual([
      { slot: 'move', keys: 'X', action: 'Move' },
      { slot: 'attack', keys: 'Y', action: 'Attack' },
    ]);
    expect(
      getControlRows(SIDE_KEYS.left, { move: 'Move', jump: 'Jump', attack: 'Sword' }).map((row) => [row.keys, row.action]),
    ).toEqual([
      ['A / D', 'Move'],
      ['W', 'Jump'],
      ['F', 'Sword'],
    ]);
  });

  it('builds the lobby hint from resolved side keys and visible slots', () => {
    const platformerActions: HeroControls = { move: 'Move', jump: 'Jump', attack: 'Sword' };
    expect(buildControlsHint(SIDE_KEYS, platformerActions, platformerActions)).toBe(
      'P1 left keys: A / D + W + F · P2 right keys: ← / → + ↑ + Num 0 · P2 gets the other hero.',
    );
    expect(buildControlsHint(getGameSideKeys(littleHousesSideKeys), littleHousesActions, littleHousesActions)).toBe(
      'P1 left keys: W A S D + F · P2 right keys: ← ↑ ↓ → + Num 0 · P2 gets the other hero.',
    );
  });

  it('builds the results kicker and omits duration only when the game opts out', () => {
    expect(buildResultsKicker(120, 'normal', 'spring', true)).toBe('ROUND COMPLETE · 2 MIN · NORMAL · SPRING');
    expect(buildResultsKicker(120, 'normal', 'random')).toBe('ROUND COMPLETE · 2 MIN · NORMAL · RANDOM SEASON');
    expect(buildResultsKicker(240, 'normal', 'spring', true)).toBe('ROUND COMPLETE · 4 MIN · NORMAL · SPRING');
    expect(buildResultsKicker(240, 'hard', 'winter', true)).toBe('ROUND COMPLETE · 4 MIN · HARD · WINTER');
    expect(buildResultsKicker(240, 'normal', 'random', true, true, true)).toBe('ROUND COMPLETE · 4 MIN · NORMAL · RANDOM SEASON');
    expect(buildResultsKicker(240, 'normal', 'spring', false)).toBe('ROUND COMPLETE · NORMAL · SPRING');
    expect(buildResultsKicker(300, 'hard', 'winter', true)).toBe('ROUND COMPLETE · 5 MIN · HARD · WINTER');
    expect(buildResultsKicker(300, 'hard', 'winter', false)).toBe('ROUND COMPLETE · HARD · WINTER');
    expect(buildResultsKicker(60, 'easy', 'random', false)).toBe('ROUND COMPLETE · EASY · RANDOM SEASON');
  });

  it('treats usesRoundLength as true unless a game sets it to false', () => {
    expect(gameUsesRoundLength(undefined)).toBe(true);
    expect(gameUsesRoundLength(null)).toBe(true);
    expect(gameUsesRoundLength({})).toBe(true);
    expect(gameUsesRoundLength({ usesRoundLength: true })).toBe(true);
    expect(gameUsesRoundLength({ usesRoundLength: false })).toBe(false);
  });

  it('treats usesSeason as true unless a game sets it to false', () => {
    expect(gameUsesSeason(undefined)).toBe(true);
    expect(gameUsesSeason(null)).toBe(true);
    expect(gameUsesSeason({})).toBe(true);
    expect(gameUsesSeason({ usesSeason: true })).toBe(true);
    expect(gameUsesSeason({ usesSeason: false })).toBe(false);
  });

  it('treats usesDifficulty as true unless a game sets it to false', () => {
    expect(gameUsesDifficulty(undefined)).toBe(true);
    expect(gameUsesDifficulty(null)).toBe(true);
    expect(gameUsesDifficulty({})).toBe(true);
    expect(gameUsesDifficulty({ usesDifficulty: true })).toBe(true);
    expect(gameUsesDifficulty({ usesDifficulty: false })).toBe(false);
  });

  it('treats usesTimer as true unless a game sets it to false', () => {
    expect(gameUsesTimer(undefined)).toBe(true);
    expect(gameUsesTimer(null)).toBe(true);
    expect(gameUsesTimer({})).toBe(true);
    expect(gameUsesTimer({ usesTimer: true })).toBe(true);
  });

  it('returns false for gameUsesTimer only when usesTimer is explicitly false', () => {
    expect(gameUsesTimer({ usesTimer: false })).toBe(false);
  });

  it('omits the season from the results kicker only when the game opts out', () => {
    expect(buildResultsKicker(120, 'normal', 'spring', true, true)).toBe('ROUND COMPLETE · 2 MIN · NORMAL · SPRING');
    expect(buildResultsKicker(120, 'normal', 'spring', true, false)).toBe('ROUND COMPLETE · 2 MIN · NORMAL');
    expect(buildResultsKicker(60, 'hard', 'winter', true, false)).toBe('ROUND COMPLETE · 1 MIN · HARD');
    expect(buildResultsKicker(60, 'hard', 'spring', false, false)).toBe('ROUND COMPLETE · HARD');
    expect(buildResultsKicker(60, 'hard', 'random', false, false)).toBe('ROUND COMPLETE · HARD');
    expect(buildResultsKicker(60, 'hard', 'random', false)).toBe('ROUND COMPLETE · HARD · RANDOM SEASON');
    expect(buildResultsKicker(60, 'hard', 'winter', false, true)).toBe('ROUND COMPLETE · HARD · WINTER');
  });

  it('omits the difficulty from the results kicker only when the game opts out, never dangling separators', () => {
    // 6th argument defaults to true: existing 5-arg calls still include difficulty.
    expect(buildResultsKicker(120, 'normal', 'spring', true, true)).toBe('ROUND COMPLETE · 2 MIN · NORMAL · SPRING');
    expect(buildResultsKicker(120, 'normal', 'spring', true, true, true)).toBe('ROUND COMPLETE · 2 MIN · NORMAL · SPRING');
    expect(buildResultsKicker(120, 'normal', 'spring', true, true, false)).toBe('ROUND COMPLETE · 2 MIN · SPRING');
    // Mushroom Hunt shape: usesDifficulty false, no round length, season on.
    expect(buildResultsKicker(120, 'normal', 'spring', false, true, false)).toBe('ROUND COMPLETE · SPRING');
    expect(buildResultsKicker(120, 'normal', 'random', false, true, false)).toBe('ROUND COMPLETE · RANDOM SEASON');
    // Gold Mountain shape: usesDifficulty true, no round length, no season.
    expect(buildResultsKicker(120, 'hard', 'random', false, false, true)).toBe('ROUND COMPLETE · HARD');
    // Everything optional off -> bare kicker.
    expect(buildResultsKicker(120, 'normal', 'random', false, false, false)).toBe('ROUND COMPLETE');
    expect(buildResultsKicker(60, 'easy', 'winter', true, false, false)).toBe('ROUND COMPLETE · 1 MIN');
    // Little Houses shape: duration off, difficulty + season on.
    expect(buildResultsKicker(120, 'normal', 'spring', false, true, true)).toBe('ROUND COMPLETE · NORMAL · SPRING');
    for (const kicker of [
      buildResultsKicker(120, 'normal', 'random', false, false, false),
      buildResultsKicker(120, 'normal', 'spring', true, true, false),
      buildResultsKicker(120, 'normal', 'random', false, true, false),
    ]) {
      expect(kicker).not.toMatch(/·\s*$/);
      expect(kicker).not.toContain('· ·');
    }
  });

  it('applies per-game difficulty hint overrides and falls back to the default hint', () => {
    const snapshot = DIFFICULTY_OPTIONS.map((option) => ({ ...option }));
    expect(buildDifficultyOptions()).toEqual(DIFFICULTY_OPTIONS);
    expect(buildDifficultyOptions(null)).toEqual(DIFFICULTY_OPTIONS);
    expect(buildDifficultyOptions({})).toEqual(DIFFICULTY_OPTIONS);
    expect(
      buildDifficultyOptions({ difficultyHints: { easy: '100s to escape', normal: '80s to escape', hard: '60s to escape' } }),
    ).toEqual([
      { value: 'easy', label: 'EASY', hint: '100s to escape' },
      { value: 'normal', label: 'NORMAL', hint: '80s to escape' },
      { value: 'hard', label: 'HARD', hint: '60s to escape' },
    ]);
    expect(buildDifficultyOptions({ difficultyHints: { hard: '60s to escape' } })).toEqual([
      { value: 'easy', label: 'EASY', hint: 'Lighter enemy HP' },
      { value: 'normal', label: 'NORMAL', hint: 'Standard enemy HP' },
      { value: 'hard', label: 'HARD', hint: '60s to escape' },
    ]);
    expect(DIFFICULTY_OPTIONS).toEqual(snapshot);
  });
});

describe('formatTime', () => {
  it('formats mm:ss rounding up to the next whole second', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(-500)).toBe('00:00');
    expect(formatTime(1)).toBe('00:01');
    expect(formatTime(999)).toBe('00:01');
    expect(formatTime(1000)).toBe('00:01');
    expect(formatTime(1001)).toBe('00:02');
    expect(formatTime(59_000)).toBe('00:59');
    expect(formatTime(59_999)).toBe('01:00');
    expect(formatTime(60_000)).toBe('01:00');
    expect(formatTime(120_000)).toBe('02:00');
    expect(formatTime(300_000)).toBe('05:00');
  });

  it('falls back to 00:00 for non-finite input', () => {
    expect(formatTime(Number.NaN)).toBe('00:00');
    expect(formatTime(Number.POSITIVE_INFINITY)).toBe('00:00');
  });
});

describe('winner and result helpers', () => {
  it('compares only the two active heroes and treats ties as a draw', () => {
    expect(getWinner({ ...zeros(), mario: 5, luigi: 3 }, 'mario', 'luigi')).toBe('mario');
    expect(getWinner({ ...zeros(), mario: 2, luigi: 9 }, 'mario', 'luigi')).toBe('luigi');
    expect(getWinner({ ...zeros(), mario: 4, luigi: 4, peach: 99 }, 'mario', 'luigi')).toBe('draw');
    // Inactive heroes with huge scores can never win.
    expect(
      getWinner({ ...zeros(), mario: 3, luigi: 7, peach: 500, daisy: -4, bowser: 999, waluigi: 999 }, 'mario', 'luigi'),
    ).toBe('luigi');
    expect(getWinner({ ...zeros(), peach: 100, daisy: 100 }, 'mario', 'luigi')).toBe('draw');
    expect(getWinner({ ...zeros(), mario: 10, peach: 2, daisy: 6 }, 'peach', 'daisy')).toBe('daisy');
    expect(getWinner({ ...zeros(), mario: 10, peach: 2, daisy: 2 }, 'peach', 'daisy')).toBe('draw');
    expect(getWinner({ ...zeros(), bowser: 7, waluigi: 3 }, 'bowser', 'waluigi')).toBe('bowser');
    expect(getWinner({ ...zeros(), bowser: 3, waluigi: 7, mario: 99 }, 'bowser', 'waluigi')).toBe('waluigi');
    expect(getWinner({ ...zeros(), bowser: 7, waluigi: 7 }, 'bowser', 'waluigi')).toBe('draw');
  });

  it('covers all fifteen unordered active pairs for getWinner', () => {
    const pairs: [PlayerId, PlayerId][] = [];
    for (let i = 0; i < PLAYER_IDS.length; i += 1) {
      for (let j = i + 1; j < PLAYER_IDS.length; j += 1) pairs.push([PLAYER_IDS[i], PLAYER_IDS[j]]);
    }
    expect(pairs).toHaveLength(15);
    for (const [a, b] of pairs) {
      const score = zeros();
      score[a] = 5;
      score[b] = 2;
      score[PLAYER_IDS.find((id) => id !== a && id !== b) ?? 'mario'] = 999;
      expect(getWinner(score, a, b)).toBe(a);
      expect(getWinner(score, b, a)).toBe(a);
      score[b] = 5;
      expect(getWinner(score, a, b)).toBe('draw');
    }
  });

  it('builds a result with the winner derived from the active pair only', () => {
    const score: Scores = { ...zeros(), mario: 3, luigi: 7, peach: 99, daisy: 50 };
    const hp: HpMap = { ...hps(5), mario: 4, luigi: 2 };
    const maxHp: HpMap = hps(5);
    const result = makeResult(score, hp, maxHp, { leftHero: 'mario', rightHero: 'luigi' }, '  Time up  ');
    expect(result).toEqual({
      winner: 'luigi',
      score: { mario: 3, luigi: 7, peach: 0, daisy: 0, bowser: 0, waluigi: 0 },
      hp: { mario: 4, luigi: 2, peach: 0, daisy: 0, bowser: 0, waluigi: 0 },
      maxHp: { mario: 5, luigi: 5, peach: 0, daisy: 0, bowser: 0, waluigi: 0 },
      reason: 'Time up',
    });
    const peachWin = makeResult(
      { ...zeros(), mario: 100, peach: 30, daisy: 10 },
      { ...hps(5), peach: 3 },
      hps(5),
      { leftHero: 'peach', rightHero: 'daisy' },
    );
    expect(peachWin.winner).toBe('peach');
    expect(peachWin.score).toEqual({ ...zeros(), peach: 30, daisy: 10 });
    expect(peachWin.hp).toEqual({ ...zeros(), peach: 3, daisy: 5 });
    const newHeroWin = makeResult(
      { ...zeros(), bowser: 20, waluigi: 40 },
      hps(4),
      hps(5),
      { leftHero: 'bowser', rightHero: 'waluigi' },
    );
    expect(newHeroWin.winner).toBe('waluigi');
    expect(newHeroWin.score).toEqual({ ...zeros(), bowser: 20, waluigi: 40 });
  });

  it('never awards a win to an inactive zero-score hero', () => {
    // Inactive heroes passed with high scores are zeroed; active tie stays a draw.
    const tie = makeResult(
      { ...zeros(), peach: 40, daisy: 30 },
      hps(5),
      hps(5),
      { leftHero: 'mario', rightHero: 'luigi' },
    );
    expect(tie.winner).toBe('draw');
    expect(tie.score).toEqual(zeros());
    // Luigi 0, Peach 2, inactive Daisy 99: active pair Luigi/Peach -> Peach wins.
    const win = sanitizeResult(
      {
        winner: 'daisy',
        score: { ...zeros(), peach: 2, daisy: 99, bowser: 88 },
        hp: { ...hps(5), peach: 1 },
        maxHp: hps(5),
      },
      { leftHero: 'luigi', rightHero: 'peach' },
    );
    expect(win.winner).toBe('peach');
    expect(win.score).toEqual({ ...zeros(), peach: 2 });
    expect(win.hp).toEqual({ mario: 0, luigi: 5, peach: 1, daisy: 0, bowser: 0, waluigi: 0 });
    expect(win.maxHp).toEqual({ mario: 0, luigi: 5, peach: 5, daisy: 0, bowser: 0, waluigi: 0 });
  });

  it('sanitizes counts for all six heroes and always recomputes the winner from score', () => {
    const result = sanitizeResult(
      {
        winner: 'mario', // disagrees with the scoreboard
        score: { mario: 1.9, luigi: -4, peach: 7.8, daisy: Number.NaN, bowser: 3.2, waluigi: -1 },
        hp: { mario: 99, luigi: Number.NaN, peach: 2, daisy: 9, bowser: Number.POSITIVE_INFINITY, waluigi: 1 },
        maxHp: { mario: 5, luigi: 3.7, peach: 4, daisy: 2, bowser: 5, waluigi: 1 },
        reason: '   ',
      },
      { leftHero: 'mario', rightHero: 'peach' },
    );
    expect(result).toEqual({
      winner: 'peach',
      score: { mario: 1, luigi: 0, peach: 7, daisy: 0, bowser: 0, waluigi: 0 },
      hp: { mario: 5, luigi: 0, peach: 2, daisy: 0, bowser: 0, waluigi: 0 },
      maxHp: { mario: 5, luigi: 0, peach: 4, daisy: 0, bowser: 0, waluigi: 0 },
    });
    expect('reason' in result).toBe(false);

    const newHeroes = sanitizeResult(
      {
        winner: 'bowser',
        score: { ...zeros(), bowser: 12, waluigi: 4 },
        hp: { ...zeros(), bowser: 3, waluigi: 5 },
        maxHp: { ...zeros(), bowser: 5, waluigi: 5 },
      },
      { leftHero: 'bowser', rightHero: 'waluigi' },
    );
    expect(newHeroes.winner).toBe('bowser');
    expect(newHeroes.score).toEqual({ ...zeros(), bowser: 12, waluigi: 4 });
    expect(newHeroes.hp).toEqual({ ...zeros(), bowser: 3, waluigi: 5 });
    expect(newHeroes.maxHp).toEqual({ ...zeros(), bowser: 5, waluigi: 5 });

    const corrected = sanitizeResult(
      {
        winner: 'peach',
        score: { ...zeros(), luigi: 2 },
        hp: hps(1),
        maxHp: hps(3),
      },
      { leftHero: 'luigi', rightHero: 'mario' },
    );
    expect(corrected.winner).toBe('luigi');
  });

  it('treats missing, NaN or negative values as zero for the active pair', () => {
    const partial = { winner: 'peach', score: { peach: 3 } } as unknown as Parameters<typeof sanitizeResult>[0];
    const result = sanitizeResult(partial, { leftHero: 'peach', rightHero: 'mario' });
    expect(result.winner).toBe('peach');
    expect(result.score).toEqual({ ...zeros(), peach: 3 });
    expect(result.hp).toEqual(zeros());
    expect(result.maxHp).toEqual(zeros());
    const partialNew = { winner: 'waluigi', score: { waluigi: 5.9 } } as unknown as Parameters<typeof sanitizeResult>[0];
    const newResult = sanitizeResult(partialNew, { leftHero: 'bowser', rightHero: 'waluigi' });
    expect(newResult.winner).toBe('waluigi');
    expect(newResult.score).toEqual({ ...zeros(), waluigi: 5 });
    expect(newResult.hp).toEqual(zeros());
    expect(newResult.maxHp).toEqual(zeros());
    expect(getWinner({ ...zeros(), mario: Number.NaN, luigi: -3 }, 'mario', 'luigi')).toBe('draw');
    expect(getWinner({ ...zeros(), mario: Number.NaN, luigi: 1 }, 'mario', 'luigi')).toBe('luigi');
  });

  it('treats equal sanitized scores as a draw', () => {
    const result = makeResult(
      { ...zeros(), mario: 2.7, luigi: 2.2, peach: 90, daisy: 80, bowser: 70, waluigi: 60 },
      zeros(),
      hps(3),
      { leftHero: 'mario', rightHero: 'luigi' },
    );
    expect(result.score).toEqual({ ...zeros(), mario: 2, luigi: 2 });
    expect(result.winner).toBe('draw');
  });

  it('preserves a valid active or draw winner when trustWinner is true, even against lower points', () => {
    const roster = { leftHero: 'mario' as const, rightHero: 'luigi' as const };
    const score = { ...zeros(), mario: 10, luigi: 90, peach: 500 };
    const hp = { ...hps(5), mario: 2 };
    const lowScoreWinner = sanitizeResult({ winner: 'mario', score, hp, maxHp: hps(5) }, roster, { trustWinner: true });
    expect(lowScoreWinner.winner).toBe('mario');
    expect(lowScoreWinner.score).toEqual({ ...zeros(), mario: 10, luigi: 90 });
    expect(lowScoreWinner.hp).toEqual({ ...zeros(), mario: 2, luigi: 5 });
    expect(lowScoreWinner.maxHp).toEqual({ ...zeros(), mario: 5, luigi: 5 });

    const drawWinner = sanitizeResult({ winner: 'draw', score, hp, maxHp: hps(5) }, roster, { trustWinner: true });
    expect(drawWinner.winner).toBe('draw');
    expect(drawWinner.score).toEqual({ ...zeros(), mario: 10, luigi: 90 });

    const newRoster = { leftHero: 'bowser' as const, rightHero: 'waluigi' as const };
    const trustedNew = sanitizeResult(
      { winner: 'bowser', score: { ...zeros(), bowser: 1, waluigi: 9 }, hp: hps(5), maxHp: hps(5) },
      newRoster,
      { trustWinner: true },
    );
    expect(trustedNew.winner).toBe('bowser');
  });

  it('falls back to the score winner when a trusted winner is inactive or unknown, and still sanitizes', () => {
    const roster = { leftHero: 'mario' as const, rightHero: 'luigi' as const };
    const score = { ...zeros(), mario: 10, luigi: 90, peach: 500 };
    const hp = { ...hps(5), mario: 2 };
    const inactive = sanitizeResult({ winner: 'peach', score, hp, maxHp: hps(5) }, roster, { trustWinner: true });
    expect(inactive.winner).toBe('luigi');
    expect(inactive.score).toEqual({ ...zeros(), mario: 10, luigi: 90 });
    const inactiveNew = sanitizeResult(
      { winner: 'bowser', score: { ...zeros(), mario: 2, luigi: 90, bowser: 500 }, hp, maxHp: hps(5) },
      roster,
      { trustWinner: true },
    );
    expect(inactiveNew.winner).toBe('luigi');
    const unknown = sanitizeResult(
      { winner: 'yoshi', score, hp, maxHp: hps(5) } as unknown as Parameters<typeof sanitizeResult>[0],
      roster,
      { trustWinner: true },
    );
    expect(unknown.winner).toBe('luigi');
    const undefinedWinner = sanitizeResult(
      { score, hp, maxHp: hps(5) } as unknown as Parameters<typeof sanitizeResult>[0],
      roster,
      { trustWinner: true },
    );
    expect(undefinedWinner.winner).toBe('luigi');
    const tied = sanitizeResult(
      { winner: 'peach', score: { mario: 4, luigi: 4, peach: 99, daisy: 0, bowser: 0, waluigi: 0 }, hp, maxHp: hps(5) },
      roster,
      { trustWinner: true },
    );
    expect(tied.winner).toBe('draw');

    const messy = sanitizeResult(
      {
        winner: 'mario',
        score: { mario: 1.9, luigi: -4, peach: 7.8, daisy: Number.NaN, bowser: 3.2, waluigi: -1 },
        hp: { mario: 99, luigi: Number.NaN, peach: 2, daisy: 9, bowser: 3, waluigi: 1 },
        maxHp: { mario: 5, luigi: 3.7, peach: 4, daisy: 2, bowser: 5, waluigi: 1 },
      },
      { leftHero: 'mario', rightHero: 'peach' },
      { trustWinner: true },
    );
    expect(messy.winner).toBe('mario');
    expect(messy.score).toEqual({ mario: 1, luigi: 0, peach: 7, daisy: 0, bowser: 0, waluigi: 0 });
    expect(messy.hp).toEqual({ mario: 5, luigi: 0, peach: 2, daisy: 0, bowser: 0, waluigi: 0 });
    expect(messy.maxHp).toEqual({ mario: 5, luigi: 0, peach: 4, daisy: 0, bowser: 0, waluigi: 0 });
  });

  it('keeps recomputing winner from score when trustWinner is omitted or false', () => {
    const roster = { leftHero: 'mario' as const, rightHero: 'luigi' as const };
    const input = {
      winner: 'mario' as const,
      score: { ...zeros(), mario: 10, luigi: 90 },
      hp: hps(3),
      maxHp: hps(5),
    };
    expect(sanitizeResult(input, roster).winner).toBe('luigi');
    expect(sanitizeResult(input, roster, {}).winner).toBe('luigi');
    expect(sanitizeResult(input, roster, { trustWinner: false }).winner).toBe('luigi');
  });

  it('supports an optional explicit winnerOverride on makeResult with sanity fallback', () => {
    const roster = { leftHero: 'mario' as const, rightHero: 'luigi' as const };
    const score = { ...zeros(), mario: 30, luigi: 90, peach: 99 };
    const won = makeResult(score, hps(3), hps(5), roster, 'Best of three', 'mario');
    expect(won).toEqual({
      winner: 'mario',
      score: { ...zeros(), mario: 30, luigi: 90 },
      hp: { ...zeros(), mario: 3, luigi: 3 },
      maxHp: { ...zeros(), mario: 5, luigi: 5 },
      reason: 'Best of three',
    });
    expect(makeResult(score, hps(3), hps(5), roster, undefined, 'draw').winner).toBe('draw');
    expect(makeResult(score, hps(3), hps(5), roster, undefined, 'peach').winner).toBe('luigi');
    expect(makeResult(score, hps(3), hps(5), roster).winner).toBe('luigi');
    const newRoster = { leftHero: 'bowser' as const, rightHero: 'waluigi' as const };
    const newScore = { ...zeros(), bowser: 50, waluigi: 10 };
    expect(makeResult(newScore, hps(3), hps(5), newRoster, undefined, 'waluigi').winner).toBe('waluigi');
    expect(makeResult(newScore, hps(3), hps(5), newRoster, undefined, 'yoshi' as unknown as PlayerId).winner).toBe('bowser');
  });
});
