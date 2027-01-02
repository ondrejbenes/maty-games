import type { MinigameDefinition } from './types';
import { platformerGame } from '../games/platformer';
import { littleHousesGame } from '../games/little-houses';
import { goldMountainGame } from '../games/gold-mountain';
import { mushroomHuntGame } from '../games/mushroom-hunt';
import { ghostHuntGame } from '../games/ghost-hunt';
import { fishingRodsGame } from '../games/fishing-rods';

/**
 * Registry of playable games. Adding a minigame:
 * 1. Create `src/games/<id>/index.ts` exporting a `MinigameDefinition`.
 * 2. Import it here and call `registry.register(...)` once.
 * The lobby lists whatever is registered; ids must be unique.
 */
export class MinigameRegistry {
  private readonly games = new Map<string, MinigameDefinition>();

  register(definition: MinigameDefinition): this {
    const id = definition.id?.trim();
    if (!id) throw new Error('Minigame id must be a non-empty string');
    if (this.games.has(id)) throw new Error(`Minigame "${id}" is already registered`);
    this.games.set(id, definition);
    return this;
  }

  has(id: string): boolean {
    return this.games.has(id);
  }

  get(id: string): MinigameDefinition | undefined {
    return this.games.get(id);
  }

  /** Registration order. */
  list(): MinigameDefinition[] {
    return [...this.games.values()];
  }
}

/** The single app registry. Register new games in this file only. */
export const registry = new MinigameRegistry();
registry.register(platformerGame);
registry.register(littleHousesGame);
registry.register(goldMountainGame);
registry.register(mushroomHuntGame);
registry.register(ghostHuntGame);
registry.register(fishingRodsGame);
