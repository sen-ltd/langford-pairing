// Exhaustive searches on worker threads.
//
// usage: node tools/search.mts <task> <from-to> [threads=3]
//   task  pairsL  Langford pairs, bitmask counter (src/fast.ts), n <= 16
//         pairsS  Skolem pairs, bitmask counter, n <= 16
//         planar  planar Langford pairings, leftmost-slot search with a bipartite check
//         tri     Langford triples, leftmost-slot search
// Output: runs/search-<task>.json (rewritten after every n)
import { isMainThread, parentPort } from 'node:worker_threads';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { countPairs, pairJobs } from '../src/fast.ts';
import { search, LANGFORD, TRIPLES, type Kind } from '../src/langford.ts';
import { runPool } from './pool.mts';

type Job =
  | { type: 'pairs'; n: number; skolem: boolean; prefix: number[]; weight: number }
  | { type: 'generic'; n: number; kind: Kind; planar: boolean; start: number[] };

if (!isMainThread) {
  parentPort!.on('message', (j: Job) => {
    const t0 = performance.now();
    if (j.type === 'pairs') {
      const c = countPairs(j.n, j.skolem, j.prefix);
      parentPort!.postMessage({ count: c * j.weight, nodes: 0, ms: performance.now() - t0 });
    } else {
      const r = search(j.n, j.kind, { planar: j.planar, start: j.start });
      parentPort!.postMessage({ count: r.count, nodes: r.nodes, ms: performance.now() - t0 });
    }
  });
} else {
  const task = process.argv[2];
  const [a, b] = (process.argv[3] ?? '').split('-').map(Number);
  const T = Number(process.argv[4] ?? 3);
  if (!['pairsL', 'pairsS', 'planar', 'tri'].includes(task) || !a) throw new Error('usage: search.mts <pairsL|pairsS|planar|tri> <from-to> [threads]');
  mkdirSync('runs', { recursive: true });
  const file = `runs/search-${task}.json`;
  const out = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { task, rows: [] };
  for (let n = a; n <= (b || a); n++) {
    let jobs: Job[];
    let early = 0;
    if (task === 'pairsL' || task === 'pairsS') {
      const skolem = task === 'pairsS';
      jobs = pairJobs(n, skolem, Math.min(n, 3)).map((p) => ({ type: 'pairs', n, skolem, ...p }));
    } else {
      const kind = task === 'tri' ? TRIPLES : LANGFORD;
      const planar = task === 'planar';
      const starts: number[][] = [];
      // a solution reached inside the prefix phase (tiny n) is counted directly
      early = search(n, kind, { planar, prefixDepth: 4, onPrefix: (s) => void starts.push(Array.from(s)) }).count;
      jobs = starts.map((start) => ({ type: 'generic', n, kind, planar, start }));
    }
    const t0 = Date.now();
    let total = early;
    let nodes = 0;
    let cpu = 0;
    await runPool<Job, { count: number; nodes: number; ms: number }>(new URL(import.meta.url), T, jobs, (_j, r, done) => {
      total += r.count;
      nodes += r.nodes;
      cpu += r.ms;
      if (jobs.length >= 64 && done % Math.floor(jobs.length / 8) === 0) {
        const s = (Date.now() - t0) / 1000;
        console.log(`  ${task} n=${n}: ${done}/${jobs.length} ${s.toFixed(0)}s eta ${((s / done) * (jobs.length - done)).toFixed(0)}s`);
      }
    });
    const ms = Date.now() - t0;
    // pairs: weights already fold the mirror; generic: every solution is found twice
    const ordered = total;
    if (ordered % 2 !== 0) throw new Error(`odd ordered count ${ordered} for ${task} n=${n}`);
    const row = { n, count: ordered / 2, nodes, jobs: jobs.length, ms, cpuMs: Math.round(cpu) };
    // re-read before writing: other runs of the same task may have added rows meanwhile
    if (existsSync(file)) out.rows = JSON.parse(readFileSync(file, 'utf8')).rows;
    out.rows = out.rows.filter((r: { n: number }) => r.n !== n);
    out.rows.push(row);
    out.rows.sort((x: { n: number }, y: { n: number }) => x.n - y.n);
    writeFileSync(file, JSON.stringify(out, null, 1));
    console.log(`${task} n=${n}: ${row.count}  (${(ms / 1000).toFixed(1)}s wall, ${(cpu / 1000).toFixed(0)}s cpu, ${jobs.length} jobs)`);
  }
  console.log(`search ${task} done`);
}
