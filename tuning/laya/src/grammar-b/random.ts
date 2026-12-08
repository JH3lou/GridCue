/** Helpers over the one seeded sequence a rendering draws from. Nothing here reads `Math.random`. */
export interface R {
  below(n: number): number;
  pick<T>(items: readonly T[]): T;
  chance(p: number): boolean;
  weighted<T>(entries: ReadonlyArray<readonly [T, number]>): T;
  shuffled<T>(items: readonly T[]): T[];
}

export const rng = (rand: () => number): R => {
  const below = (n: number) => Math.floor(rand() * n);
  return {
    below,
    pick: <T>(items: readonly T[]): T => items[below(items.length)] as T,
    chance: (p) => rand() < p,
    weighted: <T>(entries: ReadonlyArray<readonly [T, number]>): T => {
      const total = entries.reduce((sum, [, w]) => sum + w, 0);
      let at = rand() * total;
      for (const [item, weight] of entries) {
        at -= weight;
        if (at < 0) return item;
      }
      return (entries[entries.length - 1] as readonly [T, number])[0];
    },
    shuffled: <T>(items: readonly T[]): T[] => {
      const out = [...items];
      for (let i = out.length - 1; i > 0; i--) {
        const j = below(i + 1);
        [out[i], out[j]] = [out[j] as T, out[i] as T];
      }
      return out;
    },
  };
};
