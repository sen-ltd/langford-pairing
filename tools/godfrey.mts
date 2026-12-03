// Godfrey's formula on worker threads.
//
// For every requested (kind, n) the 2^(2n-1) sign vectors are split into jobs of 2^m;
// each job returns its sum mod two primes, and the main thread recovers the count by CRT.
//
// usage: node tools/godfrey.mts [threads=11] [spec...]
//   spec: L3-17 (Langford n = 3..17), S2-17 (Skolem), L19 ...
// Output: runs/godfrey.json (rewritten after every n)
import { isMainThread, parentPort } from 'node:worker_threads';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { godfreyJob, godfreyCombine, LANGFORD, SKOLEM, type GodfreyJob } from '../src/langford.ts';
import { runPool } from './pool.mts';

if (!isMainThread) {
  parentPort!.on('message', (j: GodfreyJob) => {
    const t0 = performance.now();
    const r = godfreyJob(j);
    parentPort!.postMessage({ r, ms: performance.now() - t0 });
  });
} else {
  const T = Number(process.argv[2] ?? 11);
  const specs = process.argv.slice(3).length ? process.argv.slice(3) : ['L3-16', 'S2-16', 'S17', 'L17', 'L19'];
  mkdirSync('runs', { recursive: true });
  const out = existsSync('runs/godfrey.json') ? JSON.parse(readFileSync('runs/godfrey.json', 'utf8')) : { threads: T, rows: [] };
  const save = () => writeFileSync('runs/godfrey.json', JSON.stringify(out, null, 1));
  for (const spec of specs) {
    const m0 = /^([LS])(\d+)(?:-(\d+))?$/.exec(spec);
    if (!m0) throw new Error(`bad spec ${spec}`);
    const kind = m0[1] === 'L' ? LANGFORD : SKOLEM;
    const a = Number(m0[2]);
    const b = Number(m0[3] ?? m0[2]);
    for (let n = a; n <= b; n++) {
      const free = 2 * n - 1;
      const m = Math.min(free, Math.max(free - 11, 24));
      const nJobs = 2 ** (free - m);
      const jobs: GodfreyJob[] = Array.from({ length: nJobs }, (_, job) => ({ n, kind, m, job }));
      const res: Array<[number, number]> = new Array(nJobs);
      const t0 = Date.now();
      let cpu = 0;
      const idx = new Map(jobs.map((j, i) => [j, i]));
      await runPool<GodfreyJob, { r: [number, number]; ms: number }>(new URL(import.meta.url), T, jobs, (j, r, done) => {
        res[idx.get(j)!] = r.r;
        cpu += r.ms;
        if (nJobs >= 64 && done % Math.floor(nJobs / 16) === 0) {
          const s = (Date.now() - t0) / 1000;
          console.log(`  ${m0[1]}${n}: ${done}/${nJobs} jobs ${s.toFixed(0)}s eta ${((s / done) * (nJobs - done)).toFixed(0)}s`);
        }
      });
      const ms = Date.now() - t0;
      const count = godfreyCombine(n, res);
      const row = { kind: m0[1] === 'L' ? 'langford' : 'skolem', n, terms: 2 ** free, jobs: nJobs, ms, cpuMs: Math.round(cpu), count: count.toString() };
      out.rows = out.rows.filter((r: { kind: string; n: number }) => !(r.kind === row.kind && r.n === n));
      out.rows.push(row);
      out.threads = T;
      save();
      console.log(`${row.kind} n=${n}: ${row.count}  (${(ms / 1000).toFixed(1)}s wall, ${(cpu / 1000).toFixed(0)}s cpu, 2^${free} terms)`);
    }
  }
  console.log('godfrey done');
}
