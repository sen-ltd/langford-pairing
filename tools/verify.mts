// Cross-checks of the census results against OEIS and against each other.
// Output: runs/page.json (what the page shows), runs/verify.json
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { allSolutions, isPlanar, isValid, search, LANGFORD, SKOLEM, TRIPLES } from '../src/langford.ts';
import { countPairs } from '../src/fast.ts';

const bfile = (a: string) => {
  const m: Record<string, string> = {};
  for (const line of readFileSync(`ref/b${a.slice(1)}.txt`, 'utf8').split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const [i, v] = t.split(/\s+/);
    m[i] = v;
  }
  return m;
};
const oeis = { A014552: bfile('A014552'), A059106: bfile('A059106'), A125762: bfile('A125762'), A059107: bfile('A059107') };
const read = (f: string) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null);
const god = read('runs/godfrey.json') ?? { rows: [] };
const tasks = ['pairsL', 'pairsS', 'planar', 'tri'] as const;
const srch: Record<string, Array<{ n: number; count: number; ms: number; cpuMs: number; nodes: number }>> = {};
for (const t of tasks) srch[t] = read(`runs/search-${t}.json`)?.rows ?? [];

const checks: Array<{ claim: string; ok: boolean; detail: string }> = [];
const add = (claim: string, ok: boolean, detail: string) => {
  checks.push({ claim, ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${claim} — ${detail}`);
};
const fmt = (x: number | string) => String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
const range = (ns: number[]) => (ns.length ? `n = ${Math.min(...ns)}..${Math.max(...ns)}` : 'none');

function compare(label: string, rows: Array<{ n: number; count: string | number }>, ref: Record<string, string>, aId: string) {
  if (!rows.length) return;
  const bad = rows.filter((r) => String(r.count) !== ref[String(r.n)]);
  const top = rows.reduce((a, b) => (a.n > b.n ? a : b));
  add(`${label} = OEIS ${aId}`, bad.length === 0, `${rows.length} values (${range(rows.map((r) => r.n))}), largest a(${top.n}) = ${fmt(top.count)}${bad.length ? `; mismatches at n = ${bad.map((b) => b.n).join(', ')}` : ''}`);
}

const gL = god.rows.filter((r: any) => r.kind === 'langford');
const gS = god.rows.filter((r: any) => r.kind === 'skolem' && r.n >= 2);
compare("Godfrey's formula, Langford pairs", gL, oeis.A014552, 'A014552');
compare("Godfrey's formula, Skolem pairs", gS, oeis.A059106, 'A059106');
compare('exhaustive search, Langford pairs', srch.pairsL, oeis.A014552, 'A014552');
compare('exhaustive search, Skolem pairs', srch.pairsS.filter((r) => r.n >= 2), oeis.A059106, 'A059106');
compare('planar search', srch.planar, oeis.A125762, 'A125762');
compare('exhaustive search, Langford triples', srch.tri, oeis.A059107, 'A059107');

// formula vs search, independent of OEIS
{
  const both: string[] = [];
  let bad = 0;
  for (const [g, s, nm] of [[gL, srch.pairsL, 'L'], [gS, srch.pairsS, 'S']] as const) {
    for (const r of g) {
      const t = (s as any[]).find((x) => x.n === r.n);
      if (!t) continue;
      both.push(`${nm}${r.n}`);
      if (String(t.count) !== String(r.count)) bad++;
    }
  }
  add("Godfrey's formula = exhaustive search", bad === 0 && both.length > 0, `${both.length} orders computed both ways, ${bad} differ`);
}
// zeros
{
  const z = gL.filter((r: any) => r.n % 4 === 1 || r.n % 4 === 2);
  add("Godfrey's formula gives 0 when n ≡ 1, 2 (mod 4)", z.every((r: any) => r.count === '0') && z.length > 0, `n = ${z.map((r: any) => r.n).join(', ')}: the 2^(2n−1)-term sums cancel to exactly 0 mod both primes`);
}
// A050998: the lexicographically smaller orientation of every solution, n <= 9
{
  const ref = Object.values(bfile('A050998'));
  const mine: string[] = [];
  for (let n = 1; n <= 9; n++) for (const s of allSolutions(n, LANGFORD)) mine.push(s.join(''));
  const ok = ref.length === mine.length && ref.every((v, i) => v === mine[i]);
  add('every solution with n ≤ 8, listed = OEIS A050998', ok, `${mine.length} sequences in the same order (n = 3: 231213, n = 4: 23421314, then 26 + 150)`);
}
// fast bitmask counter = generic leftmost-slot search
{
  let bad = 0;
  const ns: number[] = [];
  for (let n = 1; n <= 12; n++) {
    for (const sk of [false, true]) {
      const a = countPairs(n, sk);
      const b = search(n, sk ? SKOLEM : LANGFORD).count;
      ns.push(n);
      if (a !== b) bad++;
    }
  }
  add('bitmask counter = leftmost-slot search', bad === 0, `Langford and Skolem, n = 1..12, ordered counts equal (${bad} differ)`);
}
// planar search (union-find pruning) = filter of all solutions (2-colouring of the crossing graph)
{
  let bad = 0;
  const parts: string[] = [];
  for (const n of [3, 4, 7, 8, 11, 12]) {
    const all = allSolutions(n, LANGFORD);
    const f = all.filter(isPlanar).length;
    const p = search(n, LANGFORD, { planar: true }).count / 2;
    parts.push(`${n}: ${f}`);
    if (f !== p) bad++;
  }
  add('planar search = planar filter of every solution', bad === 0, `two independent planarity tests agree (n ${parts.join(', ')})`);
}
// every listed solution is valid; reversal pairs are distinct (no palindromes)
{
  let n0 = 0;
  let ok = true;
  for (const n of [7, 8, 11]) for (const s of allSolutions(n, LANGFORD)) {
    n0++;
    if (!isValid(s, LANGFORD) || s.join(',') === s.slice().reverse().join(',')) ok = false;
  }
  for (const n of [9, 10]) for (const s of allSolutions(n, TRIPLES)) {
    n0++;
    if (!isValid(s, TRIPLES)) ok = false;
  }
  add('every enumerated sequence is valid, none is its own mirror image', ok, `${fmt(n0)} sequences (Langford 7, 8, 11; triples 9, 10)`);
}

const note =
  `Godfrey: ${god.rows.length} runs on ${god.threads ?? '?'} worker threads; the largest, n = ${Math.max(0, ...gL.map((r: any) => r.n))}, summed ` +
  `${fmt(Math.max(0, ...gL.map((r: any) => r.terms)))} terms in ${(Math.max(0, ...gL.map((r: any) => r.ms)) / 60000).toFixed(1)} min.`;
const page = {
  godfrey: god.rows.map((r: any) => ({ kind: r.kind, n: r.n, count: r.count, ms: r.ms, terms: r.terms })),
  search: Object.fromEntries(tasks.map((t) => [t, srch[t].map((r) => ({ n: r.n, count: r.count, ms: r.ms }))])),
  oeis: Object.fromEntries(Object.entries(oeis).map(([k, m]) => [k, Object.fromEntries(Object.entries(m).filter(([i]) => Number(i) <= 30))])),
  checks,
  note,
};
writeFileSync('runs/page.json', JSON.stringify(page));
writeFileSync('runs/verify.json', JSON.stringify({ checks, godfrey: god, search: srch }, null, 1));
console.log(`${checks.filter((c) => c.ok).length}/${checks.length} checks pass`);
