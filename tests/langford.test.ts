import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  LANGFORD, SKOLEM, TRIPLES, allSolutions, godfrey, isPlanar, isValid, parityAllows, planarSides, productSplit, search,
} from '../src/langford.ts';
import { countPairs, pairJobs } from '../src/fast.ts';

const bfile = (a: string) =>
  new Map(
    readFileSync(new URL(`../ref/b${a}.txt`, import.meta.url), 'utf8')
      .split('\n')
      .filter((l) => l.trim() && !l.startsWith('#'))
      .map((l) => l.trim().split(/\s+/) as [string, string])
      .map(([i, v]) => [Number(i), v]),
  );
const A014552 = bfile('014552');
const A059106 = bfile('059106');
const A125762 = bfile('125762');
const A059107 = bfile('059107');

describe('basics', () => {
  it('validates sequences and knows the parity conditions', () => {
    expect(isValid([3, 1, 2, 1, 3, 2], LANGFORD)).toBe(true);
    expect(isValid([4, 1, 3, 1, 2, 4, 3, 2], LANGFORD)).toBe(true);
    expect(isValid([1, 1, 2, 2], LANGFORD)).toBe(false);
    expect(isValid([1, 1], SKOLEM)).toBe(true);
    expect(isValid([2, 3, 2, 3, 1, 3, 1, 1, 2].slice(0, 9), TRIPLES)).toBe(false);
    expect([1, 2, 3, 4, 5, 6, 7, 8].filter((n) => parityAllows(n, LANGFORD))).toEqual([3, 4, 7, 8]);
    expect([1, 2, 3, 4, 5, 6, 7, 8].filter((n) => parityAllows(n, SKOLEM))).toEqual([1, 4, 5, 8]);
  });
});

describe('search', () => {
  it('counts Langford and Skolem pairs as OEIS A014552 / A059106 (n ≤ 11)', () => {
    for (let n = 2; n <= 11; n++) {
      expect(String(search(n, LANGFORD).count / 2)).toBe(A014552.get(n));
      expect(String(search(n, SKOLEM).count / 2)).toBe(A059106.get(n));
    }
  });

  it('finds no solutions when the parity condition fails, and some when it holds (n ≤ 11)', () => {
    for (let n = 1; n <= 11; n++) expect(search(n, LANGFORD, { limit: 1 }).count > 0).toBe(parityAllows(n, LANGFORD));
  });

  it('lists the solutions for n ≤ 8 exactly as OEIS A050998', () => {
    const ref = [...bfile('050998').values()];
    const mine: string[] = [];
    for (let n = 1; n <= 8; n++) for (const s of allSolutions(n, LANGFORD)) mine.push(s.join(''));
    expect(mine).toEqual(ref);
  });

  it('counts completions of a partial position consistently', () => {
    const n = 8;
    const total = search(n, LANGFORD).count;
    // split on the value in slot 0: the completions of each choice add up to the total
    let sum = 0;
    for (let k = 1; k <= n; k++) {
      const start = new Array(2 * n).fill(0);
      start[0] = k;
      start[k + 1] = k;
      sum += search(n, LANGFORD, { start }).count;
    }
    expect(sum).toBe(total);
    // inconsistent starts have no completions
    expect(search(n, LANGFORD, { start: [1, 1, ...new Array(14).fill(0)] }).count).toBe(0);
  });

  it('prefix jobs cover the search exactly', () => {
    for (const kind of [LANGFORD, TRIPLES]) {
      const n = kind === TRIPLES ? 10 : 11;
      const starts: number[][] = [];
      const early = search(n, kind, { prefixDepth: 3, onPrefix: (s) => void starts.push(Array.from(s)) }).count;
      let sum = early;
      for (const start of starts) sum += search(n, kind, { start }).count;
      expect(sum).toBe(search(n, kind).count);
    }
  });

  it('counts Langford triples as OEIS A059107 (n ≤ 10)', () => {
    for (let n = 1; n <= 10; n++) expect(String(search(n, TRIPLES).count / 2)).toBe(A059107.get(n));
  });
});

describe('fast bitmask counter', () => {
  it('agrees with the generic search and the mirror-folded jobs', () => {
    for (let n = 1; n <= 11; n++) {
      for (const sk of [false, true]) {
        const all = countPairs(n, sk);
        expect(all).toBe(search(n, sk ? SKOLEM : LANGFORD).count);
        if (n >= 3) {
          const half = pairJobs(n, sk, 2).reduce((a, j) => a + j.weight * countPairs(n, sk, j.prefix), 0);
          expect(half).toBe(all);
        }
      }
    }
  });
});

describe('planar pairings', () => {
  it('the pruned planar search equals filtering every solution, and OEIS A125762 (n ≤ 12)', () => {
    for (let n = 3; n <= 12; n++) {
      const p = search(n, LANGFORD, { planar: true }).count / 2;
      expect(String(p)).toBe(A125762.get(n));
      if (n <= 11) expect(allSolutions(n, LANGFORD).filter(isPlanar).length).toBe(p);
    }
  });

  it('two-colours the arcs so that arcs on the same side never cross', () => {
    for (const s of allSolutions(8, LANGFORD, true)) {
      const sides = planarSides(s)!;
      const pos = (k: number) => [s.indexOf(k), s.lastIndexOf(k)];
      for (let u = 1; u <= 8; u++)
        for (let v = u + 1; v <= 8; v++) {
          const [a, b] = pos(u);
          const [c, d] = pos(v);
          const cross = (a < c && c < b && b < d) || (c < a && a < d && d < b);
          if (cross) expect(sides[u]).not.toBe(sides[v]);
        }
    }
    expect(planarSides([4, 1, 3, 1, 2, 4, 3, 2])).toBeNull();
    // partial positions are fine
    expect(planarSides([3, 0, 0, 0, 3, 0])).toEqual([-1, -1, -1, 0]);
  });
});

describe("Godfrey's formula", () => {
  it('equals the search for Langford and Skolem pairs (n ≤ 11)', () => {
    for (let n = 2; n <= 11; n++) {
      expect(godfrey(n, LANGFORD).toString()).toBe(A014552.get(n));
      expect(godfrey(n, SKOLEM).toString()).toBe(A059106.get(n));
    }
  });

  it('keeps both halves of the product below 2^53 up to n = 20 and refuses beyond', () => {
    expect(() => productSplit(20, LANGFORD)).not.toThrow();
    expect(() => productSplit(20, SKOLEM)).not.toThrow();
    expect(() => productSplit(23, LANGFORD)).toThrow();
  });
});
