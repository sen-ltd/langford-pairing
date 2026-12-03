// Fast counters used by the census tools. Pairs only, order n <= 16 (2n <= 32 positions
// fit one 32-bit mask). Numbers are placed largest first, each in every free slot pair.

/**
 * Count the ordered solutions (both orientations) that put n, n-1, …, n-d+1 at the
 * given first positions (prefix = [pos of n, pos of n-1, …]). An empty prefix counts all.
 */
export function countPairs(n: number, skolem: boolean, prefix: number[] = []): number {
  const L = 2 * n;
  if (L > 32) throw new Error('2n must be <= 32');
  const g = new Int32Array(n + 1);
  for (let k = 1; k <= n; k++) g[k] = skolem ? k : k + 1;
  // masks[k] = list of masks of pair k at every position
  const masks: Int32Array[] = [];
  for (let k = 0; k <= n; k++) {
    const arr: number[] = [];
    for (let i = 0; k > 0 && i + g[k] < L; i++) arr.push((1 << i) | (1 << (i + g[k])));
    masks.push(Int32Array.from(arr));
  }
  let count = 0;
  const rec = (k: number, occ: number): void => {
    if (k === 0) {
      count++;
      return;
    }
    const mk = masks[k];
    for (let t = 0; t < mk.length; t++) {
      const m = mk[t];
      if ((occ & m) === 0) rec(k - 1, occ | m);
    }
  };
  let occ = 0;
  for (let d = 0; d < prefix.length; d++) {
    const m = masks[n - d][prefix[d]];
    if (m === undefined || occ & m) return 0;
    occ |= m;
  }
  rec(n - prefix.length, occ);
  return count;
}

/** the position of the first copy of k in the mirror image (pairs) */
export function mirrorPos(n: number, skolem: boolean, k: number, i: number): number {
  const g = skolem ? k : k + 1;
  return 2 * n - 1 - (i + g);
}

/**
 * Jobs for counting up to reversal: prefixes of depth d (positions of n, n-1, …) with
 * n in the left half. weight 2 for prefixes strictly left (their mirrors are not
 * enumerated), 1 for n exactly in the middle (both orientations are enumerated).
 * Unordered count = Σ weight · count / 2.
 */
export function pairJobs(n: number, skolem: boolean, depth: number): Array<{ prefix: number[]; weight: number }> {
  const L = 2 * n;
  const gap = (k: number) => (skolem ? k : k + 1);
  const out: Array<{ prefix: number[]; weight: number }> = [];
  const rec = (d: number, occ: number, prefix: number[]) => {
    if (d === depth || d === n) {
      const i = prefix[0];
      const mi = mirrorPos(n, skolem, n, i);
      out.push({ prefix: prefix.slice(), weight: i === mi ? 1 : 2 });
      return;
    }
    const k = n - d;
    for (let i = 0; i + gap(k) < L; i++) {
      if (d === 0 && i > mirrorPos(n, skolem, n, i)) continue;
      const m = (1 << i) | (1 << (i + gap(k)));
      if (occ & m) continue;
      prefix.push(i);
      rec(d + 1, occ | m, prefix);
      prefix.pop();
    }
  };
  rec(0, 0, []);
  return out;
}
