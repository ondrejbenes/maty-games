import { describe, expect, it } from 'vitest';
import { registry, MinigameRegistry } from './registry';
import { SIDE_KEYS, buildControlsHint, buildDifficultyOptions, buildResultsKicker, getControlRows, getGameSideKeys, gameUsesRoundLength, gameUsesSeason } from './config';
import type { MinigameDefinition, PlayerId } from './types';

const fakeGame = (id: string): MinigameDefinition => ({
  id,
  title: `Game ${id}`,
  tagline: 'tagline',
  description: 'description',
  controls: {
    mario: { move: 'Move', jump: 'Jump', attack: 'Attack' },
    luigi: { move: 'Move', jump: 'Jump', attack: 'Attack' },
    peach: { move: 'Move', jump: 'Jump', attack: 'Attack' },
    daisy: { move: 'Move', jump: 'Jump', attack: 'Attack' },
  },
  create: () => ({ pause() {}, resume() {}, destroy() {} }),
});

const HEROES: PlayerId[] = ['mario', 'luigi', 'peach', 'daisy'];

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

describe('app registry', () => {
  it('registers platformer first (default), little-houses second and gold-mountain third, with unique ids', () => {
    const list = registry.list();
    expect(list.map((game) => game.id)).toEqual(['platformer', 'little-houses', 'gold-mountain']);
    expect(new Set(list.map((game) => game.id)).size).toBe(list.length);
    expect(registry.has('platformer')).toBe(true);
    expect(registry.has('little-houses')).toBe(true);
    expect(registry.has('gold-mountain')).toBe(true);
    for (const game of list) {
      expect(game.title.length).toBeGreaterThan(0);
      expect(game.tagline.length).toBeGreaterThan(0);
      expect(game.description.length).toBeGreaterThan(0);
      expect(typeof game.create).toBe('function');
    }
  });

  it('leaves the platformer metadata untouched: round length on, default side keys, Jump + unique attack verbs', () => {
    const game = registry.get('platformer');
    expect(game).toBeDefined();
    if (!game) return;
    expect(game.title).toBe('Block Bros. Brawl');
    expect(game.usesRoundLength).toBeUndefined();
    expect(gameUsesRoundLength(game)).toBe(true);
    expect(game.sideKeys).toBeUndefined();
    expect(getGameSideKeys(game.sideKeys)).toEqual(SIDE_KEYS);
    const controls = game.controls;
    expect(Object.keys(controls).sort()).toEqual([...HEROES].sort());
    for (const hero of HEROES) {
      expect(controls[hero].move).toBe('Move');
      expect(controls[hero].jump).toBe('Jump');
      expect(controls[hero].attack.length).toBeGreaterThan(0);
    }
    expect(new Set(HEROES.map((hero) => controls[hero].attack)).size).toBe(4);
  });

  it('exposes platformer per-hero action labels for all four heroes', () => {
    expect(registry.get('platformer')?.controls).toEqual({
      mario: { move: 'Move', jump: 'Jump', attack: 'Sword' },
      luigi: { move: 'Move', jump: 'Jump', attack: 'Power Glove' },
      peach: { move: 'Move', jump: 'Jump', attack: 'Heart Wand' },
      daisy: { move: 'Move', jump: 'Jump', attack: 'Flower Hammer' },
    });
  });

  it('registers Little Houses with kid-friendly metadata and opts out of the round length', () => {
    const game = registry.get('little-houses');
    expect(game).toBeDefined();
    if (!game) return;
    expect(game.title).toBe('Little Houses');
    expect(game.usesRoundLength).toBe(false);
    expect(gameUsesRoundLength(game)).toBe(false);
    expect(gameUsesRoundLength(registry.get('platformer'))).toBe(true);
    expect(game.tagline.toLowerCase()).toContain('red mushroom');
    expect(game.tagline.toLowerCase()).toContain('shiitake');
    for (const word of ['houses', 'shiitake', 'red mushroom', 'points']) {
      expect(game.description.toLowerCase()).toContain(word);
    }
  });

  it('gives Little Houses 4-way side keys with no jump row and Knock / Swat for all four heroes', () => {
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
    expect(gameUsesSeason(registry.get('little-houses'))).toBe(true);
    expect(game.trustWinner).toBe(true);
    expect(game.tagline.toLowerCase()).toContain('maze');
    expect(game.tagline.toLowerCase()).toContain('best of three');
    for (const word of ['car', 'turtles', 'shiitake', 'exit pipe', 'hearts', 'rounds']) {
      expect(game.description.toLowerCase()).toContain(word);
    }
  });

  it('gives Gold Mountain drive/hop side keys with no attack row and Drive/Hop for all four heroes', () => {
    const game = registry.get('gold-mountain');
    expect(game).toBeDefined();
    if (!game) return;
    expect(game.sideKeys).toEqual({
      left: { move: 'A / D', jump: 'W', attack: '' },
      right: { move: '← / →', jump: '↑', attack: '' },
    });
    expect(Object.keys(game.controls).sort()).toEqual([...HEROES].sort());
    for (const hero of HEROES) {
      expect(game.controls[hero]).toEqual({ move: 'Drive', jump: 'Hop', attack: '' });
    }
    const keys = getGameSideKeys(game.sideKeys);
    expect(keys.left).toEqual({ move: 'A / D', jump: 'W', attack: '' });
    expect(keys.right).toEqual({ move: '← / →', jump: '↑', attack: '' });
    // SIDE_KEYS is never mutated by the override merge.
    expect(SIDE_KEYS.left).toEqual({ move: 'A / D', jump: 'W', attack: 'F' });
    expect(SIDE_KEYS.right).toEqual({ move: '← / →', jump: '↑', attack: 'Num 0' });
  });

  it('renders two lobby rows per active Gold Mountain hero (Drive + Hop, no attack)', () => {
    const game = registry.get('gold-mountain')!;
    const keys = getGameSideKeys(game.sideKeys);
    expect(getControlRows(keys.left, game.controls.mario)).toEqual([
      { slot: 'move', keys: 'A / D', action: 'Drive' },
      { slot: 'jump', keys: 'W', action: 'Hop' },
    ]);
    expect(getControlRows(keys.right, game.controls.peach)).toEqual([
      { slot: 'move', keys: '← / →', action: 'Drive' },
      { slot: 'jump', keys: '↑', action: 'Hop' },
    ]);
    expect(buildControlsHint(keys, game.controls.peach, game.controls.daisy)).toBe(
      'P1 left keys: A / D + W · P2 right keys: ← / → + ↑ · P2 gets the other hero.',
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
    // both round length and season off -> kicker keeps only the difficulty
    expect(buildResultsKicker(120, 'hard', 'spring', false, false)).toBe('ROUND COMPLETE · HARD');
    expect(buildResultsKicker(60, 'easy', 'random', false, false)).toBe('ROUND COMPLETE · EASY');
  });
});
