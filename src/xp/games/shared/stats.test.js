import { describe, it, expect, beforeEach } from 'vitest';
import { loadJson, createStats, statsText } from './stats.js';

const memStorage = () => { const mem = new Map(); return { mem, get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v) }; };

describe('loadJson', () => {
  it('falls back on missing, corrupt, wrongly shaped or throwing storage', () => {
    const s = memStorage();
    expect(loadJson(s, 'x', { a: 1 })).toEqual({ a: 1 });
    s.set('x', '{not json');
    expect(loadJson(s, 'x', { a: 1 })).toEqual({ a: 1 });
    s.set('x', '[1,2]');
    expect(loadJson(s, 'x', { a: 1 })).toEqual({ a: 1 });
    s.set('x', '{"b":2}');
    expect(loadJson(s, 'x', { a: 1 })).toEqual({ b: 2 });
    expect(loadJson({ get: () => { throw new Error('nope'); } }, 'x', 5)).toBe(5);
  });
});

describe('createStats', () => {
  let storage, stats;
  beforeEach(() => { storage = memStorage(); stats = createStats(storage, 'xpcomputer.test.stats'); });
  it('counts wins, losses and streaks', () => {
    stats.recordWin();
    stats.recordWin();
    expect(stats.get()).toMatchObject({ played: 2, won: 2, streak: 2, bestStreak: 2 });
    stats.recordLoss();
    expect(stats.get()).toMatchObject({ played: 3, won: 2, streak: 0, bestStreak: 2 });
    stats.recordWin();
    expect(stats.get()).toMatchObject({ played: 4, won: 3, streak: 1, bestStreak: 2 });
  });
  it('keeps the highest score from wins and losses', () => {
    stats.recordWin({ score: 700 });
    stats.recordLoss({ score: 900 });
    stats.recordWin({ score: 500 });
    expect(stats.get().high).toBe(900);
  });
  it('survives corrupt data and resets', () => {
    storage.set('xpcomputer.test.stats', '{"played":"lots","won":-3}');
    expect(stats.get()).toEqual({ played: 0, won: 0, streak: 0, bestStreak: 0, high: 0 });
    stats.recordWin();
    stats.reset();
    expect(stats.get().played).toBe(0);
  });
  it('formats a statistics summary', () => {
    expect(statsText({ played: 4, won: 3, streak: 1, bestStreak: 2, high: 9 }, { high: true })).toBe(
      'Games played: 4\nGames won: 3 (75%)\nCurrent winning streak: 1\nLongest winning streak: 2\nHigh score: 9',
    );
    expect(statsText({ played: 0, won: 0, streak: 0, bestStreak: 0, high: 0 })).toContain('(0%)');
  });
});
