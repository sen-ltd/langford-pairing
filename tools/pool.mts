// A tiny worker_threads pool: jobs are handed out in order to idle workers.
import { Worker } from 'node:worker_threads';

export async function runPool<J, R>(
  workerUrl: URL,
  threads: number,
  jobs: J[],
  onResult: (job: J, result: R, done: number) => void,
): Promise<void> {
  if (jobs.length === 0) return;
  const T = Math.min(threads, jobs.length);
  const workers = Array.from({ length: T }, () => new Worker(workerUrl));
  let next = 0;
  let done = 0;
  await new Promise<void>((resolve, reject) => {
    for (const w of workers) {
      let current = -1;
      const feed = () => {
        if (next < jobs.length) {
          current = next++;
          w.postMessage(jobs[current]);
        }
      };
      w.on('error', reject);
      w.on('message', (r: R) => {
        done++;
        onResult(jobs[current], r, done);
        if (done === jobs.length) resolve();
        else feed();
      });
      feed();
    }
  });
  for (const w of workers) await w.terminate();
}
