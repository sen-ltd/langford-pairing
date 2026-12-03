// Langford and Skolem sequences: search, planarity, and Godfrey's formula.
//
// A Langford pairing of order n arranges 1,1,2,2,…,n,n so that the two k's have
// exactly k numbers between them (positions i and i + k + 1). A Skolem sequence
// puts the two k's k apart (positions i and i + k). With `copies: 3` every number
// appears three times, equally spaced (Langford triples).

export interface Kind {
  copies: 2 | 3;
  /** true: the copies of k are k apart (Skolem). false: k + 1 apart (Langford). */
  skolem: boolean;
}

export const LANGFORD: Kind = { copies: 2, skolem: false };
export const SKOLEM: Kind = { copies: 2, skolem: true };
export const TRIPLES: Kind = { copies: 3, skolem: false };

/** distance between consecutive copies of k */
export function gap(k: number, kind: Kind): number {
  return kind.skolem ? k : k + 1;
}

/** length of a sequence of order n */
export function seqLength(n: number, kind: Kind): number {
  return kind.copies * n;
}

/**
 * The classical necessary conditions. For pairs they are also sufficient
 * (Davies 1959 for Langford, Skolem 1957 for Skolem). For triples n ≡ −1, 0, 1 (mod 9)
 * is necessary but not sufficient (n = 8 has none).
 */
export function parityAllows(n: number, kind: Kind): boolean {
  if (kind.copies === 2) {
    const r = n % 4;
    return kind.skolem ? r === 0 || r === 1 : r === 0 || r === 3;
  }
  const r = n % 9;
  return kind.skolem ? r === 0 || r === 1 : r === 0 || r === 1 || r === 8;
}

/** check that seq (values 1..n) is a valid sequence of the given kind */
export function isValid(seq: ArrayLike<number>, kind: Kind): boolean {
  const L = seq.length;
  if (L % kind.copies !== 0) return false;
  const n = L / kind.copies;
  const pos: number[][] = Array.from({ length: n + 1 }, () => []);
  for (let i = 0; i < L; i++) {
    const v = seq[i];
    if (!Number.isInteger(v) || v < 1 || v > n) return false;
    pos[v].push(i);
  }
  for (let k = 1; k <= n; k++) {
    const p = pos[k];
    if (p.length !== kind.copies) return false;
    for (let c = 1; c < p.length; c++) if (p[c] - p[c - 1] !== gap(k, kind)) return false;
  }
  return true;
}

/** the arcs (first, second position) of a pairing, indexed by value */
export function arcs(seq: ArrayLike<number>): Array<[number, number]> {
  const n = seq.length / 2;
  const out: Array<[number, number]> = Array.from({ length: n + 1 }, () => [-1, -1]);
  for (let i = 0; i < seq.length; i++) {
    if (!seq[i] || seq[i] > n) continue;
    const a = out[seq[i]];
    if (a[0] < 0) a[0] = i;
    else a[1] = i;
  }
  return out;
}

/**
 * Two-colour the arcs of a pairing so that arcs of the same colour never cross
 * (draw colour 0 above the line, colour 1 below). Returns null if impossible,
 * i.e. the pairing is not planar. Colour per value (index 0 unused).
 */
export function planarSides(seq: ArrayLike<number>): number[] | null {
  // works on partial sequences too (0 = empty; values with one copy placed are ignored)
  const a = arcs(seq);
  const n = Math.max(a.length - 1, 0);
  const side = new Array<number>(n + 1).fill(-1);
  const ok = (u: number) => u >= 1 && a[u] && a[u][0] >= 0 && a[u][1] >= 0;
  const cross = (u: number, v: number) => {
    const [a1, b1] = a[u];
    const [a2, b2] = a[v];
    return (a1 < a2 && a2 < b1 && b1 < b2) || (a2 < a1 && a1 < b2 && b2 < b1);
  };
  for (let s = 1; s <= n; s++) {
    if (side[s] >= 0 || !ok(s)) continue;
    side[s] = 0;
    const stack = [s];
    while (stack.length) {
      const u = stack.pop()!;
      for (let v = 1; v <= n; v++) {
        if (v === u || !ok(v) || !cross(u, v)) continue;
        if (side[v] < 0) {
          side[v] = 1 - side[u];
          stack.push(v);
        } else if (side[v] === side[u]) return null;
      }
    }
  }
  return side;
}

export function isPlanar(seq: ArrayLike<number>): boolean {
  return planarSides(seq) !== null;
}

export interface SearchOptions {
  /** only planar pairings (pairs only): prune as soon as the crossing graph stops being bipartite */
  planar?: boolean;
  /** called with the sequence (reused buffer!) for every solution; return true to stop */
  onSolution?: (seq: Int8Array) => boolean | void;
  /** stop after this many solutions */
  limit?: number;
  /** a partial sequence to complete (0 = empty). Must be consistent. */
  start?: ArrayLike<number>;
  /** stop every branch after this many placements (counting the start) and report it */
  prefixDepth?: number;
  onPrefix?: (seq: Int8Array) => void;
}

export interface SearchResult {
  /** solutions found (both orientations: every unordered solution is counted twice) */
  count: number;
  /** search nodes (placements tried) */
  nodes: number;
  stopped: boolean;
}

/**
 * Depth-first search that always fills the leftmost empty position: that position
 * must hold the first copy of some unused k, so the only choice is k.
 * Counts every solution in both orientations.
 */
export function search(n: number, kind: Kind, opts: SearchOptions = {}): SearchResult {
  const L = seqLength(n, kind);
  const C = kind.copies;
  const seq = new Int8Array(L);
  const used = new Uint8Array(n + 1);
  const first = new Int32Array(n + 1).fill(-1);
  let placed = 0;
  if (opts.start) {
    for (let i = 0; i < L; i++) {
      const v = opts.start[i] | 0;
      if (!v) continue;
      seq[i] = v;
      if (first[v] < 0) first[v] = i;
    }
    for (let k = 1; k <= n; k++) {
      if (first[k] < 0) continue;
      const g = gap(k, kind);
      for (let c = 0; c < C; c++) {
        const q = first[k] + c * g;
        if (q >= L || seq[q] !== k) return { count: 0, nodes: 0, stopped: false };
      }
      used[k] = 1;
      placed++;
    }
    let cells = 0;
    for (let i = 0; i < L; i++) if (seq[i]) cells++;
    if (cells !== placed * C) return { count: 0, nodes: 0, stopped: false };
  }
  const planar = !!opts.planar && C === 2;
  // union–find with parity over values, with an undo log (no path compression)
  const par = new Int32Array(n + 1);
  const rel = new Uint8Array(n + 1); // parity to parent
  const size = new Int32Array(n + 1).fill(1);
  for (let k = 0; k <= n; k++) par[k] = k;
  const log: number[] = [];
  const find = (x: number): number => {
    while (par[x] !== x) x = par[x];
    return x;
  };
  const parity = (x: number): number => {
    let p = 0;
    while (par[x] !== x) {
      p ^= rel[x];
      x = par[x];
    }
    return p;
  };
  // join u and v with "different sides"; returns false on an odd cycle
  const joinDiff = (u: number, v: number): boolean => {
    const ru = find(u);
    const rv = find(v);
    const pu = parity(u);
    const pv = parity(v);
    if (ru === rv) return pu !== pv;
    let a = ru;
    let b = rv;
    if (size[a] < size[b]) {
      a = rv;
      b = ru;
    }
    par[b] = a;
    rel[b] = pu ^ pv ^ 1;
    size[a] += size[b];
    log.push(b);
    return true;
  };
  const undoTo = (mark: number) => {
    while (log.length > mark) {
      const b = log.pop()!;
      const a = par[b];
      size[a] -= size[b];
      par[b] = b;
      rel[b] = 0;
    }
  };
  if (planar && opts.start) {
    // build the crossing graph of the given arcs
    for (let u = 1; u <= n; u++) {
      if (!used[u]) continue;
      for (let v = u + 1; v <= n; v++) {
        if (!used[v]) continue;
        const a1 = first[u], b1 = a1 + gap(u, kind), a2 = first[v], b2 = a2 + gap(v, kind);
        const x = (a1 < a2 && a2 < b1 && b1 < b2) || (a2 < a1 && a1 < b2 && b2 < b1);
        if (x && !joinDiff(u, v)) return { count: 0, nodes: 0, stopped: false };
      }
    }
  }

  let count = 0;
  let nodes = 0;
  let stopped = false;
  const limit = opts.limit ?? Infinity;
  const onSolution = opts.onSolution;

  const prefixDepth = opts.prefixDepth ?? Infinity;
  const onPrefix = opts.onPrefix;
  const rec = (p: number) => {
    while (p < L && seq[p]) p++;
    if (placed >= prefixDepth && p < L) {
      if (onPrefix) onPrefix(seq);
      return;
    }
    if (p === L) {
      count++;
      if (onSolution && onSolution(seq)) stopped = true;
      if (count >= limit) stopped = true;
      return;
    }
    for (let k = n; k >= 1; k--) {
      if (used[k]) continue;
      const g = gap(k, kind);
      const last = p + (C - 1) * g;
      if (last >= L) continue;
      if (seq[p + g]) continue;
      if (C === 3 && seq[p + 2 * g]) continue;
      nodes++;
      const mark = log.length;
      if (planar) {
        let ok = true;
        for (let j = p + 1; j < p + g; j++) {
          const v = seq[j];
          if (v && !joinDiff(k, v)) {
            ok = false;
            break;
          }
        }
        if (!ok) {
          undoTo(mark);
          continue;
        }
      }
      seq[p] = k;
      seq[p + g] = k;
      if (C === 3) seq[p + 2 * g] = k;
      used[k] = 1;
      first[k] = p;
      placed++;
      rec(p + 1);
      placed--;
      used[k] = 0;
      first[k] = -1;
      seq[p] = 0;
      seq[p + g] = 0;
      if (C === 3) seq[p + 2 * g] = 0;
      if (planar) undoTo(mark);
      if (stopped) return;
    }
  };
  rec(0);
  return { count, nodes, stopped };
}

/** all solutions up to reversal (the lexicographically smaller orientation is kept), sorted */
export function allSolutions(n: number, kind: Kind, planar = false): number[][] {
  const out: number[][] = [];
  search(n, kind, {
    planar,
    onSolution: (s) => {
      const L = s.length;
      // keep it if s <= reverse(s)
      for (let i = 0; i < L; i++) {
        const a = s[i];
        const b = s[L - 1 - i];
        if (a < b) break;
        if (a > b) return;
      }
      out.push(Array.from(s));
    },
  });
  // lexicographic order, as in OEIS A050998
  out.sort((a, b) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return 0;
  });
  return out;
}

/** the solutions as digit strings like OEIS A050998 (values above 9 are not representable) */
export function toDigits(seq: ArrayLike<number>): string {
  return Array.from(seq).join('');
}

// ---------------------------------------------------------------------------
// Godfrey's formula
//
// With x ∈ {−1, 1}^L (L = 2n) and S_k(x) = Σ_i x_i x_{i+g(k)},
//
//   Σ_x (Π_i x_i) Π_k S_k(x) = 2^L · (number of ordered solutions),
//
// because expanding the product picks one arc per k, and the sum over x kills every
// monomial in which some x_i appears an even number of times (with the extra x_i).
// The summand is even in x, so x_L = +1 can be fixed: the half sum is 2^L · L(n),
// L(n) the count up to reversal. The products are huge, so we sum residues
// modulo two primes below 2^26 and recover L(n) by CRT.

export const PRIMES = [67108859, 67108837] as const; // two primes just below 2^26

function modp(a: number, p: number): number {
  // a is an exact integer in float (|a| < 2^53); returns a mod p in [0, p)
  let r = a - Math.floor(a / p) * p;
  if (r < 0) r += p;
  else if (r >= p) r -= p;
  return r;
}

function mulmod(a: number, b: number, p: number): number {
  // a, b in [0, p), p < 2^26 so a * b < 2^52 is exact
  return modp(a * b, p);
}

export function powmod(b: number, e: number, p: number): number {
  let r = 1;
  b = modp(b, p);
  while (e > 0) {
    if (e & 1) r = mulmod(r, b, p);
    b = mulmod(b, b, p);
    e = Math.floor(e / 2);
  }
  return r;
}

/** split point h such that |Π_{k<=h} S_k| and |Π_{k>h} S_k| both stay below 2^53 */
export function productSplit(n: number, kind: Kind): number {
  const L = 2 * n;
  const bound = (k: number) => L - gap(k, kind); // number of terms in S_k
  let best = -1;
  let bestMax = Infinity;
  for (let h = 0; h <= n; h++) {
    let A = 1;
    let B = 1;
    for (let k = 1; k <= n; k++) {
      if (k <= h) A *= Math.max(1, bound(k));
      else B *= Math.max(1, bound(k));
    }
    const m = Math.max(A, B);
    if (m < bestMax) {
      bestMax = m;
      best = h;
    }
  }
  if (bestMax >= 2 ** 53) throw new Error(`order ${n} is too large for the exact split`);
  return best;
}

export interface GodfreyJob {
  n: number;
  kind: Kind;
  /** number of low variables x_1..x_m walked by Gray code (the rest are fixed by `job`) */
  m: number;
  /** index of the fixed assignment of x_{m+1}..x_{L-1} (x_L = +1 always) */
  job: number;
}

/**
 * Sum of (Π x_i) Π_k S_k over the 2^m assignments of one job, as residues mod PRIMES.
 * Inner loop: a Gray code flips one x_j per step, which changes each S_k by at most
 * two terms.
 */
export function godfreyJob(j: GodfreyJob): [number, number] {
  const { n, kind, m, job } = j;
  const L = 2 * n;
  const x = new Int32Array(L);
  for (let i = 0; i < m; i++) x[i] = 1;
  for (let i = m; i < L - 1; i++) x[i] = (job >> (i - m)) & 1 ? -1 : 1;
  x[L - 1] = 1;
  const g = new Int32Array(n + 1);
  for (let k = 1; k <= n; k++) g[k] = gap(k, kind);
  const S = new Int32Array(n + 1);
  for (let k = 1; k <= n; k++) {
    let s = 0;
    for (let i = 0; i + g[k] < L; i++) s += x[i] * x[i + g[k]];
    S[k] = s;
  }
  let sign = 1;
  for (let i = 0; i < L; i++) sign *= x[i];
  const h = productSplit(n, kind);
  const p1 = PRIMES[0];
  const p2 = PRIMES[1];
  const i1 = 1 / p1;
  const i2 = 1 / p2;
  let acc1 = 0;
  let acc2 = 0;
  const total = 2 ** m;
  for (let t = 0; t < total; t++) {
    if (t > 0) {
      // flip x_j, j = index of the lowest set bit of t (Gray code).
      // Every S_k term containing x_j changes sign: S_k -= 2 x_j (x_{j-g} + x_{j+g}).
      const jb = 31 - Math.clz32(t & -t);
      const old2 = 2 * x[jb];
      for (let k = 1; k <= n; k++) {
        const gk = g[k];
        let nb = 0;
        if (jb >= gk) nb = x[jb - gk];
        if (jb + gk < L) nb += x[jb + gk];
        S[k] -= old2 * nb;
      }
      x[jb] = -x[jb];
      sign = -sign;
    }
    let A = 1;
    let k = 1;
    for (; k <= h; k++) {
      const s = S[k];
      if (s === 0) break;
      A *= s;
    }
    if (k <= h) continue;
    let B = sign;
    for (; k <= n; k++) {
      const s = S[k];
      if (s === 0) break;
      B *= s;
    }
    if (k <= n) continue;
    // residues: a mod p via multiplication by 1/p, then one correction step
    let a = A - Math.floor(A * i1) * p1;
    if (a < 0) a += p1; else if (a >= p1) a -= p1;
    let b = B - Math.floor(B * i1) * p1;
    if (b < 0) b += p1; else if (b >= p1) b -= p1;
    let c = a * b;
    c -= Math.floor(c * i1) * p1;
    if (c < 0) c += p1; else if (c >= p1) c -= p1;
    acc1 += c;
    if (acc1 >= p1) acc1 -= p1;
    a = A - Math.floor(A * i2) * p2;
    if (a < 0) a += p2; else if (a >= p2) a -= p2;
    b = B - Math.floor(B * i2) * p2;
    if (b < 0) b += p2; else if (b >= p2) b -= p2;
    c = a * b;
    c -= Math.floor(c * i2) * p2;
    if (c < 0) c += p2; else if (c >= p2) c -= p2;
    acc2 += c;
    if (acc2 >= p2) acc2 -= p2;
  }
  return [acc1, acc2];
}

/** combine job residues into the count up to reversal (a bigint) */
export function godfreyCombine(n: number, residues: Array<[number, number]>): bigint {
  const L = 2 * n;
  const vals = PRIMES.map((p, idx) => {
    let s = 0;
    for (const r of residues) {
      s += r[idx];
      if (s >= p) s -= p;
    }
    // divide by 2^L
    const inv = powmod(powmod(2, L, p), p - 2, p);
    return mulmod(s, inv, p);
  });
  // CRT
  const [p1, p2] = PRIMES;
  const r1 = BigInt(vals[0]);
  const r2 = BigInt(vals[1]);
  const P1 = BigInt(p1);
  const P2 = BigInt(p2);
  const inv = BigInt(powmod(p1 % p2, p2 - 2, p2)); // p1^-1 mod p2
  let t = ((r2 - r1) % P2 + P2) % P2;
  t = (t * inv) % P2;
  return r1 + P1 * t;
}

/** Godfrey's formula, single-threaded (fine up to n ≈ 13) */
export function godfrey(n: number, kind: Kind = LANGFORD): bigint {
  if (kind.copies !== 2) throw new Error('Godfrey is implemented for pairs');
  const L = 2 * n;
  const free = L - 1;
  const m = Math.min(free, 20);
  const jobs = 2 ** (free - m);
  const res: Array<[number, number]> = [];
  for (let job = 0; job < jobs; job++) res.push(godfreyJob({ n, kind, m, job }));
  return godfreyCombine(n, res);
}
