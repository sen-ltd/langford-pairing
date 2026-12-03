// Solver worker: counts, solves and lists sequences, and runs Godfrey's formula.
import { search, allSolutions, godfreyJob, godfreyCombine, type Kind } from './langford.ts';

type Req =
  | { id: number; op: 'count'; n: number; kind: Kind; start?: number[]; planar?: boolean }
  | { id: number; op: 'solve'; n: number; kind: Kind; start?: number[] }
  | { id: number; op: 'list'; n: number; kind: Kind; planar: boolean; max: number }
  | { id: number; op: 'godfrey'; n: number; kind: Kind };

self.onmessage = (e: MessageEvent<Req>) => {
  const r = e.data;
  const t0 = performance.now();
  if (r.op === 'count') {
    const res = search(r.n, r.kind, { start: r.start, planar: r.planar });
    postMessage({ id: r.id, count: res.count, nodes: res.nodes, ms: performance.now() - t0 });
  } else if (r.op === 'solve') {
    let sol: number[] | null = null;
    search(r.n, r.kind, { start: r.start, limit: 1, onSolution: (s) => void (sol = Array.from(s)) });
    postMessage({ id: r.id, seq: sol, ms: performance.now() - t0 });
  } else if (r.op === 'list') {
    const all = allSolutions(r.n, r.kind, r.planar);
    postMessage({ id: r.id, total: all.length, solutions: all.slice(0, r.max), ms: performance.now() - t0 });
  } else {
    const free = 2 * r.n - 1;
    const m = Math.max(0, free - 6);
    const jobs = 2 ** (free - m);
    const res: Array<[number, number]> = [];
    for (let job = 0; job < jobs; job++) {
      res.push(godfreyJob({ n: r.n, kind: r.kind, m, job }));
      postMessage({ id: r.id, progress: (job + 1) / jobs });
    }
    postMessage({ id: r.id, count: godfreyCombine(r.n, res).toString(), terms: 2 ** free, ms: performance.now() - t0 });
  }
};
