import { describe, expect, it } from 'vitest';
import { registry, MinigameRegistry } from './registry';
import {
  PLAYER_IDS,
  SIDE_KEYS,
  SIDE_OPTIONS,
  buildControlsHint,
  buildDifficultyOptions,
  buildResultsKicker,
  gameUsesDifficulty,
  getControlRows,
  getGameSideKeys,
  gameUsesRoundLength,
  gameUsesSeason,
} from './config';
import type { HeroControls, MinigameDefinition, PlayerId } from './types';

const fakeControls: Record<PlayerId, HeroControls> = {
  mario: { move: 'Move', jump: 'Jump', attack: 'Attack' },
  luigi: { move: 'Move', jump: 'Jump', attack: 'Attack' },
  peach: { move: 'Move', jump: 'Jump', attack: 'Attack' },
  daisy: { move: 'Move', jump: 'Jump', attack: 'Attack' },
  bowser: { move: 'Move', jump: 'Jump', attack: 'Attack' },
  waluigi: { move: 'Move', jump: 'Jump', attack: 'Attack' },
};

const fakeGame = (id: string): MinigameDefinition => ({
  id,
  title: `Game ${id}`,
  tagline: 'tagline',
  description: 'description',
  controls: fakeControls,
  create: () => ({ pause() {}, resume() {}, destroy() {} }),
});

const HEROES: PlayerId[] = ['mario', 'luigi', 'peach', 'daisy', 'bowser', 'waluigi'];

describe('MinigameRegistry', () => {
  it('registers, lists in order and looks up by id', () => {
    const reg = new MinigameRegistry();
    expect(reg.list()).toEqual([]);
    expect(reg.get('a')).toBeUndefined();

    reg.register(fakeGame('a')).register(fakeGame('b'));
    expect(reg.list().map((game) => game.id)).toEqual(['a', 'b']);
    expect(reg.has('a')).toBe(true);
    expect(reg.has('c')).toBe(false);
    expect(reg.get('b')?.title).toBe('Game b');
  });

  it('rejects duplicate ids', () => {
    const reg = new MinigameRegistry().register(fakeGame('dupe'));
    expect(() => reg.register(fakeGame('dupe'))).toThrow(/already registered/);
    expect(reg.list()).toHaveLength(1);
  });

  it('rejects empty ids', () => {
    const reg = new MinigameRegistry();
    expect(() => reg.register(fakeGame(''))).toThrow(/non-empty/);
    expect(() => reg.register(fakeGame('   '))).toThrow(/non-empty/);
    expect(reg.list()).toEqual([]);
  });
});

describe('six-hero roster', () => {
  it('offers all six heroes (Mario, Luigi, Peach, Daisy, Bowser, Waluigi) in the lobby', () => {
    expect(PLAYER_IDS).toEqual(['mario', 'luigi', 'peach', 'daisy', 'bowser', 'waluigi']);
    expect(SIDE_OPTIONS.map((o) => o.value)).toEqual(['mario', 'luigi', 'peach', 'daisy', 'bowser', 'waluigi']);
    expect(SIDE_OPTIONS.map((o) => o.label)).toEqual(['MARIO', 'LUIGI', 'PEACH', 'DAISY', 'BOWSER', 'WALUIGI']);
  });

  it('gives every registered game controls for all six heroes', () => {
    for (const game of registry.list()) {
      expect(Object.keys(game.controls).sort()).toEqual([...HEROES].sort());
      for (const hero of HEROES) {
        expect(typeof game.controls[hero].move).toBe('string');
        expect(typeof game.controls[hero].jump).toBe('string');
        expect(typeof game.controls[hero].attack).toBe('string');
      }
    }
  });
});

describe('app registry', () => {
  it('registers platformer first (default), little-houses second, gold-mountain third and mushroom-hunt fourth, with unique ids', () => {
    const list = registry.list();
    expect(list.map((game) => game.id)).toEqual(['platformer', 'little-houses', 'gold-mountain', 'mushroom-hunt']);
    expect(new Set(list.map((game) => game.id)).size).toBe(list.length);
    for (const id of ['platformer', 'little-houses', 'gold-mountain', 'mushroom-hunt']) expect(registry.has(id)).toBe(true);
    for (const game of list) {
      expect(game.title.length).toBeGreaterThan(0);
      expect(game.tagline.length).toBeGreaterThan(0);
      expect(game.description.length).toBeGreaterThan(0);
      expect(typeof game.create).toBe('function');
    }
  });

  it('leaves the platformer metadata untouched: round length + season + difficulty on, default side keys, Jump + six unique attack verbs', () => {
    const game = registry.get('platformer');
    expect(game).toBeDefined();
    if (!game) return;
    expect(game.title).toBe('Block Bros. Brawl');
    expect(game.usesRoundLength).toBeUndefined();
    expect(gameUsesRoundLength(game)).toBe(true);
    expect(game.usesSeason).toBeUndefined();
    expect(gameUsesSeason(game)).toBe(true);
    expect(game.usesDifficulty).toBeUndefined();
    expect(gameUsesDifficulty(game)).toBe(true);
    expect(game.sideKeys).toBeUndefined();
    expect(getGameSideKeys(game.sideKeys)).toEqual(SIDE_KEYS);
    const controls = game.controls;
    expect(Object.keys(controls).sort()).toEqual([...HEROES].sort());
    for (const hero of HEROES) {
      expect(controls[hero].move).toBe('Move');
      expect(controls[hero].jump).toBe('Jump');
      expect(controls[hero].attack.length).toBeGreaterThan(0);
    }
    expect(new Set(HEROES.map((hero) => controls[hero].attack)).size).toBe(6);
  });

  it('exposes platformer per-hero action labels for all six heroes', () => {
    expect(registry.get('platformer')?.controls).toEqual({
      mario: { move: 'Move', jump: 'Jump', attack: 'Sword' },
      luigi: { move: 'Move', jump: 'Jump', attack: 'Power Glove' },
      peach: { move: 'Move', jump: 'Jump', attack: 'Heart Wand' },
      daisy: { move: 'Move', jump: 'Jump', attack: 'Flower Hammer' },
      bowser: { move: 'Move', jump: 'Jump', attack: 'Fire Flower' },
      waluigi: { move: 'Move', jump: 'Jump', attack: 'Racket' },
    });
  });

  it('registers Little Houses with kid-friendly metadata and opts out of the round length only', () => {
    const game = registry.get('little-houses');
    expect(game).toBeDefined();
    if (!game) return;
    expect(game.title).toBe('Little Houses');
    expect(game.usesRoundLength).toBe(false);
    expect(gameUsesRoundLength(game)).toBe(false);
    expect(gameUsesRoundLength(registry.get('platformer'))).toBe(true);
    expect(game.usesSeason).toBeUndefined();
    expect(gameUsesSeason(game)).toBe(true);
    expect(game.usesDifficulty).toBeUndefined();
    expect(gameUsesDifficulty(game)).toBe(true);
    expect(game.trustWinner).toBeUndefined();
    expect(game.tagline.toLowerCase()).toContain('red mushroom');
    expect(game.tagline.toLowerCase()).toContain('shiitake');
    for (const word of ['houses', 'shiitake', 'red mushroom', 'points']) {
      expect(game.description.toLowerCase()).toContain(word);
    }
  });

  it('gives Little Houses 4-way side keys with no jump row and Knock / Swat for all six heroes', () => {
    const game = registry.get('little-houses');
    expect(game).toBeDefined();
    if (!game) return;
    expect(game.sideKeys).toEqual({
      left: { move: 'W A S D', jump: '', attack: 'F' },
      right: { move: '← ↑ ↓ →', jump: '', attack: 'Num 0' },
    });
    expect(Object.keys(game.controls).sort()).toEqual([...HEROES].sort());
    for (const hero of HEROES) {
      expect(game.controls[hero]).toEqual({ move: 'Move', jump: '', attack: 'Knock / Swat' });
    }
    const keys = getGameSideKeys(game.sideKeys);
    expect(keys.left).toEqual({ move: 'W A S D', jump: '', attack: 'F' });
    expect(keys.right).toEqual({ move: '← ↑ ↓ →', jump: '', attack: 'Num 0' });
    // SIDE_KEYS is never mutated by the override merge.
    expect(SIDE_KEYS).toEqual({
      left: { move: 'A / D', jump: 'W', attack: 'F' },
      right: { move: '← / →', jump: '↑', attack: 'Num 0' },
    });
  });

  it('renders two lobby rows per active Little Houses hero (Move + Knock / Swat, no Jump)', () => {
    const game = registry.get('little-houses')!;
    const keys = getGameSideKeys(game.sideKeys);
    expect(getControlRows(keys.left, game.controls.mario)).toEqual([
      { slot: 'move', keys: 'W A S D', action: 'Move' },
      { slot: 'attack', keys: 'F', action: 'Knock / Swat' },
    ]);
    expect(getControlRows(keys.right, game.controls.daisy)).toEqual([
      { slot: 'move', keys: '← ↑ ↓ →', action: 'Move' },
      { slot: 'attack', keys: 'Num 0', action: 'Knock / Swat' },
    ]);
    expect(getControlRows(keys.left, game.controls.bowser)).toEqual([
      { slot: 'move', keys: 'W A S D', action: 'Move' },
      { slot: 'attack', keys: 'F', action: 'Knock / Swat' },
    ]);
    expect(getControlRows(keys.right, game.controls.waluigi)).toEqual([
      { slot: 'move', keys: '← ↑ ↓ →', action: 'Move' },
      { slot: 'attack', keys: 'Num 0', action: 'Knock / Swat' },
    ]);
    expect(getControlRows(SIDE_KEYS.left, game.controls.peach)).toEqual([
      { slot: 'move', keys: 'A / D', action: 'Move' },
      { slot: 'attack', keys: 'F', action: 'Knock / Swat' },
    ]);
    expect(buildControlsHint(keys, game.controls.peach, game.controls.luigi)).toBe(
      'P1 left keys: W A S D + F · P2 right keys: ← ↑ ↓ → + Num 0 · P2 gets the other hero.',
    );
  });

  it('registers Gold Mountain with kid-friendly metadata, no round length, no season and a trusted winner', () => {
    const game = registry.get('gold-mountain');
    expect(game).toBeDefined();
    if (!game) return;
    expect(game.title).toBe('Gold Mountain');
    expect(game.usesRoundLength).toBe(false);
    expect(gameUsesRoundLength(game)).toBe(false);
    expect(game.usesSeason).toBe(false);
    expect(gameUsesSeason(game)).toBe(false);
    expect(gameUsesSeason(registry.get('platformer'))).toBe(true);
    expect(game.usesDifficulty).toBeUndefined();
    expect(gameUsesDifficulty(game)).toBe(true);
    expect(game.trustWinner).toBe(true);
    expect(game.tagline.toLowerCase()).toContain('maze');
    expect(game.tagline.toLowerCase()).toContain('best of three');
    for (const word of ['car', 'turtles', 'shiitake', 'exit pipe', 'hearts', 'rounds']) {
      expect(game.description.toLowerCase()).toContain(word);
    }
  });

  it('gives Gold Mountain 4-way drive side keys with no jump/attack rows and Drive for all six heroes', () => {
    const game = registry.get('gold-mountain');
    expect(game).toBeDefined();
    if (!game) return;
    expect(game.sideKeys).toEqual({
      left: { move: 'W A S D', jump: '', attack: '' },
      right: { move: '← ↑ ↓ →', jump: '', attack: '' },
    });
    expect(Object.keys(game.controls).sort()).toEqual([...HEROES].sort());
    for (const hero of HEROES) {
      expect(game.controls[hero]).toEqual({ move: 'Drive', jump: '', attack: '' });
    }
    const keys = getGameSideKeys(game.sideKeys);
    expect(keys.left).toEqual({ move: 'W A S D', jump: '', attack: '' });
    expect(keys.right).toEqual({ move: '← ↑ ↓ →', jump: '', attack: '' });
    // SIDE_KEYS is never mutated by the override merge.
    expect(SIDE_KEYS.left).toEqual({ move: 'A / D', jump: 'W', attack: 'F' });
    expect(SIDE_KEYS.right).toEqual({ move: '← / →', jump: '↑', attack: 'Num 0' });
  });

  it('renders one lobby row per active Gold Mountain hero (4-way Drive only)', () => {
    const game = registry.get('gold-mountain')!;
    const keys = getGameSideKeys(game.sideKeys);
    expect(getControlRows(keys.left, game.controls.mario)).toEqual([{ slot: 'move', keys: 'W A S D', action: 'Drive' }]);
    expect(getControlRows(keys.right, game.controls.peach)).toEqual([{ slot: 'move', keys: '← ↑ ↓ →', action: 'Drive' }]);
    expect(getControlRows(keys.left, game.controls.waluigi)).toEqual([{ slot: 'move', keys: 'W A S D', action: 'Drive' }]);
    expect(getControlRows(keys.right, game.controls.bowser)).toEqual([{ slot: 'move', keys: '← ↑ ↓ →', action: 'Drive' }]);
    expect(getControlRows(SIDE_KEYS.left, game.controls.mario)).toEqual([{ slot: 'move', keys: 'A / D', action: 'Drive' }]);
    expect(buildControlsHint(keys, game.controls.peach, game.controls.daisy)).toBe(
      'P1 left keys: W A S D · P2 right keys: ← ↑ ↓ → · P2 gets the other hero.',
    );
  });

  it('maps Gold Mountain difficulty hints to the exact escape time limits (100s / 80s / 60s)', () => {
    const game = registry.get('gold-mountain')!;
    expect(game.difficultyHints).toEqual({ easy: '100s to escape', normal: '80s to escape', hard: '60s to escape' });
    expect(buildDifficultyOptions(game)).toEqual([
      { value: 'easy', label: 'EASY', hint: '100s to escape' },
      { value: 'normal', label: 'NORMAL', hint: '80s to escape' },
      { value: 'hard', label: 'HARD', hint: '60s to escape' },
    ]);
    // other games keep the default hints
    expect(buildDifficultyOptions(registry.get('platformer')).map((o) => o.hint)).toEqual([
      'Lighter enemy HP',
      'Standard enemy HP',
      'Tougher enemy HP',
    ]);
    // round length + season off -> kicker keeps only the difficulty
    expect(buildResultsKicker(120, 'hard', 'spring', false, false)).toBe('ROUND COMPLETE · HARD');
    expect(buildResultsKicker(60, 'easy', 'random', false, false)).toBe('ROUND COMPLETE · EASY');
  });

  it('registers Mushroom Hunt with kid-friendly metadata: no round length, no difficulty, seasons on, score winner', () => {
    const game = registry.get('mushroom-hunt');
    expect(game).toBeDefined();
    if (!game) return;
    expect(game.title).toBe('Mushroom Hunt');
    expect(game.usesRoundLength).toBe(false);
    expect(gameUsesRoundLength(game)).toBe(false);
    expect(game.usesDifficulty).toBe(false);
    expect(gameUsesDifficulty(game)).toBe(false);
    expect(game.usesSeason).toBe(true);
    expect(gameUsesSeason(game)).toBe(true);
    expect(game.trustWinner).toBeUndefined();
    expect(game.difficultyHints).toBeUndefined();
    const tagline = game.tagline.toLowerCase();
    expect(tagline).toContain('knock');
    expect(tagline).toContain('attack');
    expect(tagline).toContain('0');
    const description = game.description.toLowerCase();
    for (const word of ['8 numbered houses', '4 rounds', 'green', 'red', '20 points', '10', 'attack', '0', 'wait 1 second']) {
      expect(description).toContain(word);
    }
    const keywords = description + ' ' + tagline;
    for (const word of ['knock', 'mushroom', 'green', 'red', 'points', 'attack', 'rounds', 'spring', 'summer', 'autumn', 'winter']) {
      expect(keywords).toContain(word);
    }
  });

  it('gives Mushroom Hunt 4-way move side keys + Knock action and Move / Knock for all six heroes', () => {
    const game = registry.get('mushroom-hunt');
    expect(game).toBeDefined();
    if (!game) return;
    expect(game.sideKeys).toEqual({
      left: { move: 'W A S D', jump: '', attack: 'F' },
      right: { move: '← ↑ ↓ →', jump: '', attack: 'Num 0' },
    });
    expect(Object.keys(game.controls).sort()).toEqual([...HEROES].sort());
    for (const hero of HEROES) {
      expect(game.controls[hero]).toEqual({ move: 'Move', jump: '', attack: 'Knock' });
    }
    const keys = getGameSideKeys(game.sideKeys);
    expect(keys.left).toEqual({ move: 'W A S D', jump: '', attack: 'F' });
    expect(keys.right).toEqual({ move: '← ↑ ↓ →', jump: '', attack: 'Num 0' });
    // SIDE_KEYS is never mutated by the override merge.
    expect(SIDE_KEYS).toEqual({
      left: { move: 'A / D', jump: 'W', attack: 'F' },
      right: { move: '← / →', jump: '↑', attack: 'Num 0' },
    });
  });

  it('renders two lobby rows per active Mushroom Hunt hero (Move + Knock, no Jump) with a hint', () => {
    const game = registry.get('mushroom-hunt')!;
    const keys = getGameSideKeys(game.sideKeys);
    for (const hero of HEROES) {
      expect(getControlRows(keys.left, game.controls[hero])).toEqual([
        { slot: 'move', keys: 'W A S D', action: 'Move' },
        { slot: 'attack', keys: 'F', action: 'Knock' },
      ]);
      expect(getControlRows(keys.right, game.controls[hero])).toEqual([
        { slot: 'move', keys: '← ↑ ↓ →', action: 'Move' },
        { slot: 'attack', keys: 'Num 0', action: 'Knock' },
      ]);
    }
    expect(getControlRows(SIDE_KEYS.left, game.controls.bowser)).toEqual([
      { slot: 'move', keys: 'A / D', action: 'Move' },
      { slot: 'attack', keys: 'F', action: 'Knock' },
    ]);
    expect(buildControlsHint(keys, game.controls.bowser, game.controls.waluigi)).toBe(
      'P1 left keys: W A S D + F · P2 right keys: ← ↑ ↓ → + Num 0 · P2 gets the other hero.',
    );
  });

  it('builds Mushroom Hunt results kickers without duration or difficulty (season only) and hides only the right lobby fields', () => {
    const game = registry.get('mushroom-hunt')!;
    expect(buildResultsKicker(120, 'hard', 'spring', gameUsesRoundLength(game), gameUsesSeason(game), gameUsesDifficulty(game))).toBe(
      'ROUND COMPLETE · SPRING',
    );
    expect(buildResultsKicker(300, 'easy', 'winter', false, true, false)).toBe('ROUND COMPLETE · WINTER');
    expect(buildResultsKicker(120, 'normal', 'random', false, true, false)).toBe('ROUND COMPLETE · RANDOM SEASON');
    // Gold Mountain keeps difficulty in the kicker (its difficulty sets the round time limit).
    const gm = registry.get('gold-mountain')!;
    expect(buildResultsKicker(120, 'hard', 'spring', gameUsesRoundLength(gm), gameUsesSeason(gm), gameUsesDifficulty(gm))).toBe(
      'ROUND COMPLETE · HARD',
    );
    // Little Houses keeps difficulty + season.
    const lh = registry.get('little-houses')!;
    expect(buildResultsKicker(120, 'normal', 'spring', gameUsesRoundLength(lh), gameUsesSeason(lh), gameUsesDifficulty(lh))).toBe(
      'ROUND COMPLETE · NORMAL · SPRING',
    );
  });
});
