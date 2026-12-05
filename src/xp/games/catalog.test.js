import { describe, it, expect } from 'vitest';
import { GAMES, gamesByName } from './catalog.js';
import { icons } from '../icons/index.js';

describe('games catalog', () => {
  it('has unique ids and complete metadata with a drawn icon', () => {
    expect(new Set(GAMES.map((g) => g.id)).size).toBe(GAMES.length);
    for (const g of GAMES) {
      expect(g.name).toBeTruthy();
      expect(icons[g.icon], `icon ${g.icon}`).toBeTruthy();
      expect(g.exe).toMatch(/^[a-z]+\.exe$/);
      expect(Array.isArray(g.dir) && g.dir.length > 0).toBe(true);
      expect(typeof g.pinned).toBe('boolean');
    }
  });
  it('sorts by name without reordering the pinned list', () => {
    const before = GAMES.map((g) => g.id);
    const names = gamesByName().map((g) => g.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(GAMES.map((g) => g.id)).toEqual(before);
  });
  it('keeps the three original games pinned in their old order', () => {
    expect(GAMES.filter((g) => g.pinned).map((g) => g.id)).toEqual(['winmine', 'sol', 'pinball']);
  });
});
