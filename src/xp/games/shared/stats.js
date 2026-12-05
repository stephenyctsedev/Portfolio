/**
 * Read JSON from the shell storage. Missing data, bad JSON, a thrown error, or the wrong shape
 * (an array or primitive where `fallback` is a plain object) all give `fallback`.
 */
export function loadJson(storage, key, fallback) {
  try {
    const raw = storage.get(key);
    if (raw == null) return fallback;
    const value = JSON.parse(raw);
    const wantsObject = fallback !== null && typeof fallback === 'object' && !Array.isArray(fallback);
    if (wantsObject) return value !== null && typeof value === 'object' && !Array.isArray(value) ? value : fallback;
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

const EMPTY = Object.freeze({ played: 0, won: 0, streak: 0, bestStreak: 0, high: 0 });

/** Played / won / win streak / high score, persisted as one JSON object under `key`. */
export function createStats(storage, key) {
  function get() {
    const raw = loadJson(storage, key, {});
    const out = { ...EMPTY };
    for (const k of Object.keys(EMPTY)) {
      const n = Number(raw[k]);
      if (Number.isFinite(n) && n >= 0) out[k] = n;
    }
    return out;
  }
  const save = (s) => { storage.set(key, JSON.stringify(s)); return s; };
  return {
    get,
    recordWin({ score } = {}) {
      const s = get();
      s.played++;
      s.won++;
      s.streak++;
      s.bestStreak = Math.max(s.bestStreak, s.streak);
      if (Number.isFinite(score)) s.high = Math.max(s.high, score);
      return save(s);
    },
    recordLoss({ score } = {}) {
      const s = get();
      s.played++;
      s.streak = 0;
      if (Number.isFinite(score)) s.high = Math.max(s.high, score);
      return save(s);
    },
    reset: () => save({ ...EMPTY }),
  };
}

/** "Won 3 of 5 (60%)" style lines for a Statistics dialog. */
export function statsText(s, { high = false } = {}) {
  const pct = s.played ? Math.round((s.won / s.played) * 100) : 0;
  const lines = [
    `Games played: ${s.played}`,
    `Games won: ${s.won} (${pct}%)`,
    `Current winning streak: ${s.streak}`,
    `Longest winning streak: ${s.bestStreak}`,
  ];
  if (high) lines.push(`High score: ${s.high}`);
  return lines.join('\n');
}
