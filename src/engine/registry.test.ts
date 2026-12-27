import { describe, expect, it } from 'vitest';
import { registry, MinigameRegistry } from './registry';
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
  it('registers the platformer stub exactly once', () => {
    const list = registry.list();
    expect(list.map((game) => game.id)).toEqual([...new Set(list.map((game) => game.id))]);
    const game = registry.get('platformer');
    expect(game).toBeDefined();
    expect(game?.title.length).toBeGreaterThan(0);
    expect(game?.tagline.length).toBeGreaterThan(0);
    expect(game?.description.length).toBeGreaterThan(0);
  });

  it('gives every hero the shared Move/Jump labels and a unique attack verb', () => {
    const game = registry.get('platformer');
    expect(game).toBeDefined();
    if (!game) return;
    const controls = game.controls;
    const heroes: PlayerId[] = ['mario', 'luigi', 'peach', 'daisy'];
    expect(Object.keys(controls).sort()).toEqual([...heroes].sort());
    for (const hero of heroes) {
      const row = controls[hero];
      expect(row.move).toBe('Move');
      expect(row.jump).toBe('Jump');
      expect(row.attack.length).toBeGreaterThan(0);
    }
    const attacks = heroes.map((hero) => controls[hero].attack);
    expect(new Set(attacks).size).toBe(4);
  });

  it('exposes per-hero action labels for all four heroes', () => {
    const controls = registry.get('platformer')?.controls;
    expect(controls).toEqual({
      mario: { move: 'Move', jump: 'Jump', attack: 'Sword' },
      luigi: { move: 'Move', jump: 'Jump', attack: 'Power Glove' },
      peach: { move: 'Move', jump: 'Jump', attack: 'Heart Wand' },
      daisy: { move: 'Move', jump: 'Jump', attack: 'Flower Hammer' },
    });
  });
});
