import './style.css';
import { LANGFORD, SKOLEM, allSolutions, gap, isValid, planarSides, search, type Kind } from './langford.ts';
import PJ from '../runs/page.json';

const $ = (id: string) => document.getElementById(id)!;
const fmt = (x: number | string | bigint) => {
  const s = String(x);
  return s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
};

// ---- worker plumbing --------------------------------------------------------
const worker = new Worker(new URL('./solver.worker.ts', import.meta.url), { type: 'module' });
let nextId = 1;
const pending = new Map<number, { resolve: (v: any) => void; progress?: (p: number) => void }>();
worker.onmessage = (e: MessageEvent<any>) => {
  const d = e.data;
  const p = pending.get(d.id);
  if (!p) return;
  if ('progress' in d) {
    p.progress?.(d.progress);
    return;
  }
  pending.delete(d.id);
  p.resolve(d);
};
function ask<T>(msg: object, progress?: (p: number) => void): Promise<T> {
  const id = nextId++;
  return new Promise<T>((resolve) => {
    pending.set(id, { resolve, progress });
    worker.postMessage({ id, ...msg });
  });
}

// ---- shared drawing ---------------------------------------------------------
const HUES = [0, 210, 28, 160, 330, 48, 260, 190, 12, 120, 290, 75, 230, 350, 100, 175];
const color = (k: number) => `hsl(${HUES[(k - 1) % HUES.length]} 70% ${k > 16 ? 50 : 62}%)`;
const glyph = (k: number) => (k < 10 ? String(k) : String.fromCharCode(55 + k)); // 10 → A

interface Opt {
  key: string;
  n: number;
  kind: Kind;
  label: string;
}
const OPTS: Opt[] = [
  ...[3, 4, 7, 8, 11, 12].map((n) => ({ key: `L${n}`, n, kind: LANGFORD, label: `Langford n = ${n}` })),
  ...[4, 5, 8, 9].map((n) => ({ key: `S${n}`, n, kind: SKOLEM, label: `Skolem n = ${n} (k apart)` })),
];
const optOf = (key: string) => OPTS.find((o) => o.key === key)!;
function fillSelect(sel: HTMLSelectElement, keys: string[], value: string) {
  sel.innerHTML = keys.map((k) => `<option value="${k}">${optOf(k).label}</option>`).join('');
  sel.value = value;
}

/** an SVG arc diagram: arcs above (side 0) or below (side 1) the row of cells */
function arcSvg(seq: ArrayLike<number>, cell: number, opts: { height?: number; numbers?: boolean } = {}): string {
  const L = seq.length;
  const n = L / 2;
  const sides = planarSides(seq);
  const W = L * cell;
  const pos0: number[][] = Array.from({ length: n + 1 }, () => []);
  for (let i = 0; i < L; i++) if (seq[i]) pos0[seq[i]].push(i);
  let spanUp = 0;
  let spanDown = 0;
  for (let k = 1; k <= n; k++) {
    if (pos0[k].length !== 2) continue;
    const r = ((pos0[k][1] - pos0[k][0]) * cell) / 2;
    if (sides && sides[k] === 1) spanDown = Math.max(spanDown, r);
    else spanUp = Math.max(spanUp, r);
  }
  const cap = opts.height ?? Infinity;
  const up = Math.max(6, Math.min(cap, spanUp + 3));
  const down = spanDown > 0 ? Math.min(cap, spanDown + 3) : 0;
  const mid = up + 4;
  const H = up + down + 8 + (opts.numbers ? 0 : 0);
  const pos: number[][] = Array.from({ length: n + 1 }, () => []);
  for (let i = 0; i < L; i++) if (seq[i]) pos[seq[i]].push(i);
  let paths = '';
  for (let k = 1; k <= n; k++) {
    const p = pos[k];
    if (p.length !== 2) continue;
    const x1 = (p[0] + 0.5) * cell;
    const x2 = (p[1] + 0.5) * cell;
    const r = (x2 - x1) / 2;
    const below = sides ? sides[k] === 1 : false;
    const ry = Math.min(r, (below ? down : up) - 2) || r;
    paths += `<path d="M${x1} ${mid} A${r} ${ry} 0 0 ${below ? 0 : 1} ${x2} ${mid}" fill="none" stroke="${color(k)}" stroke-width="${cell > 20 ? 2.4 : 1.6}"${sides ? '' : ' stroke-opacity="0.85"'}/>`;
  }
  let dots = '';
  for (let i = 0; i < L; i++) {
    if (!seq[i]) continue;
    dots += `<circle cx="${(i + 0.5) * cell}" cy="${mid}" r="${cell > 20 ? 3 : 2}" fill="${color(seq[i])}"/>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" preserveAspectRatio="xMidYMid meet"><line x1="0" y1="${mid}" x2="${W}" y2="${mid}" stroke="#34373e"/>${paths}${dots}</svg>`;
}

// ---- play -------------------------------------------------------------------
const selPlay = $('selPlay') as HTMLSelectElement;
fillSelect(selPlay, OPTS.map((o) => o.key), 'L7');
let cur = optOf('L7');
let board: number[] = [];
let history: number[][] = [];
let picked = 0;
let countToken = 0;

function newGame(key: string) {
  cur = optOf(key);
  board = new Array(2 * cur.n).fill(0);
  history = [];
  picked = cur.n;
  render();
}

function placedValues(): Set<number> {
  return new Set(board.filter((v) => v > 0));
}

function render() {
  const { n, kind } = cur;
  const used = placedValues();
  if (used.has(picked)) {
    picked = 0;
    for (let k = n; k >= 1; k--) if (!used.has(k)) {
      picked = k;
      break;
    }
  }
  $('palette').innerHTML = Array.from({ length: n }, (_, i) => n - i)
    .map((k) => `<button data-k="${k}" class="${used.has(k) ? 'used' : ''} ${k === picked ? 'on' : ''}" style="color:${color(k)}">${k}</button>`)
    .join('');
  const b = $('board');
  b.style.gridTemplateColumns = `repeat(${2 * n}, 1fr)`;
  b.innerHTML = board
    .map((v, i) => {
      if (v) return `<div class="cell" data-i="${i}" style="background:${color(v)}">${v}</div>`;
      const fits = picked > 0 && i + gap(picked, kind) < 2 * n && !board[i + gap(picked, kind)];
      return `<div class="cell empty ${fits ? 'target' : ''}" data-i="${i}">${i + 1}</div>`;
    })
    .join('');
  const width = b.clientWidth || 640;
  const cell = width / (2 * n);
  $('arcs').outerHTML = `<div id="arcs">${arcSvg(board, cell)}</div>`;
  updateStatus();
}

async function updateStatus() {
  const { n, kind } = cur;
  const placed = placedValues().size;
  const st = $('playStatus');
  if (placed === n) {
    const ok = isValid(board, kind);
    const sides = planarSides(board);
    st.innerHTML = ok
      ? `<span class="ok">Solved.</span> ${board.join(' ')} — ${sides ? 'planar: the arcs can be drawn with none crossing (above and below the line)' : 'not planar: some arcs must cross'}.`
      : `<span class="ng">Not a valid sequence.</span>`;
    return;
  }
  const token = ++countToken;
  st.innerHTML = `${placed} of ${n} pairs placed · counting completions…`;
  let r: { count: number; ms: number };
  if (n <= 8) {
    // small orders on the main thread: a few milliseconds
    const t0 = performance.now();
    r = { count: search(n, kind, { start: board }).count, ms: 0 };
    r.ms = performance.now() - t0;
  } else r = await ask<{ count: number; ms: number }>({ op: 'count', n, kind, start: board });
  if (token !== countToken) return;
  const c = r.count;
  st.innerHTML =
    `${placed} of ${n} pairs placed · ` +
    (c === 0
      ? `<span class="ng">dead end</span>: no arrangement completes this position`
      : `<b>${fmt(c)}</b> ${c === 1 ? 'completion' : 'completions'} left` + (placed === 0 ? ' (every solution and its mirror image)' : '')) +
    ` <span class="dim">(${r.ms.toFixed(0)} ms)</span>`;
}

function place(k: number, i: number): boolean {
  const g = gap(k, cur.kind);
  if (i + g >= board.length || board[i] || board[i + g]) return false;
  history.push(board.slice());
  board[i] = k;
  board[i + g] = k;
  return true;
}

$('palette').addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest('button');
  if (!t) return;
  const k = Number(t.dataset.k);
  if (placedValues().has(k)) return;
  picked = k;
  render();
});
$('board').addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest('.cell') as HTMLElement | null;
  if (!t) return;
  const i = Number(t.dataset.i);
  const v = board[i];
  if (v) {
    history.push(board.slice());
    board = board.map((x) => (x === v ? 0 : x));
    picked = v;
    render();
    return;
  }
  if (!picked) return;
  if (!place(picked, i)) {
    t.classList.remove('bad');
    void t.offsetWidth;
    t.classList.add('bad');
    $('playStatus').innerHTML = `<span class="ng">${picked} does not fit there</span>: its second copy would go to slot ${i + 1 + gap(picked, cur.kind)}.`;
    return;
  }
  render();
});
selPlay.addEventListener('change', () => newGame(selPlay.value));
$('btnClear').addEventListener('click', () => newGame(cur.key));
$('btnUndo').addEventListener('click', () => {
  const h = history.pop();
  if (h) {
    board = h;
    render();
  }
});
$('btnSolve').addEventListener('click', async () => {
  const r = await ask<{ seq: number[] | null }>({ op: 'solve', n: cur.n, kind: cur.kind, start: board });
  if (!r.seq) {
    $('playStatus').innerHTML = `<span class="ng">No solution extends this position.</span> Undo or remove a pair.`;
    return;
  }
  history.push(board.slice());
  board = r.seq;
  render();
});
$('btnHint').addEventListener('click', async () => {
  const r = await ask<{ seq: number[] | null }>({ op: 'solve', n: cur.n, kind: cur.kind, start: board });
  if (!r.seq) {
    $('playStatus').innerHTML = `<span class="ng">Dead end:</span> no solution extends this position. Remove a pair.`;
    return;
  }
  const i = board.findIndex((v) => v === 0);
  if (i < 0) return;
  place(r.seq[i], i);
  render();
});
$('btnRandom').addEventListener('click', async () => {
  const r = await ask<{ solutions: number[][]; total: number }>({ op: 'list', n: cur.n, kind: cur.kind, planar: false, max: 200000 });
  if (!r.total) {
    $('playStatus').innerHTML = `<span class="ng">No solutions</span> for ${cur.label}: n ≡ ${cur.n % 4} (mod 4).`;
    return;
  }
  history.push(board.slice());
  const s = r.solutions[Math.floor(Math.random() * r.solutions.length)];
  board = Math.random() < 0.5 ? s : s.slice().reverse();
  render();
});
window.addEventListener('resize', () => render());

// ---- gallery ----------------------------------------------------------------
const selList = $('selList') as HTMLSelectElement;
fillSelect(selList, OPTS.map((o) => o.key), 'L8');
const chkPlanar = $('chkPlanar') as HTMLInputElement;
const MAX_SHOW = 240;

function showList(o: Opt, sols: number[][], total: number, planar: boolean, ms: number) {
  const nPlanar = sols.filter((s) => planarSides(s)).length;
  $('listInfo').textContent =
    `${fmt(total)} ${planar ? 'planar ' : ''}solution${total === 1 ? '' : 's'} up to mirror image` +
    (!planar && total <= MAX_SHOW ? `, ${nPlanar} planar (gold)` : '') +
    (total > MAX_SHOW ? ` · showing the first ${MAX_SHOW}` : '') +
    ` · ${ms.toFixed(0)} ms`;
  $('gallery').innerHTML = sols.length
    ? sols
        .slice(0, MAX_SHOW)
        .map((s, idx) => {
          const pl = planarSides(s) !== null;
          return `<div class="sol ${pl ? 'planar' : ''}" data-idx="${idx}"><div class="dg">${s.map(glyph).join('')}<span>${pl ? 'planar' : ''}</span></div>${arcSvg(s, 12, { height: 40 })}</div>`;
        })
        .join('')
    : `<div class="small dim">No ${planar ? 'planar ' : ''}solutions for ${o.label}.</div>`;
  ($('gallery') as any)._sols = sols;
}

async function loadList() {
  const o = optOf(selList.value);
  const planar = chkPlanar.checked;
  if (o.n <= 8) {
    // small orders on the main thread (the page opens with these already drawn)
    const t0 = performance.now();
    const all = allSolutions(o.n, o.kind, planar);
    showList(o, all, all.length, planar, performance.now() - t0);
    return;
  }
  $('listInfo').textContent = 'searching…';
  const r = await ask<{ total: number; solutions: number[][]; ms: number }>({ op: 'list', n: o.n, kind: o.kind, planar, max: MAX_SHOW });
  showList(o, r.solutions, r.total, planar, r.ms);
}
selList.addEventListener('change', loadList);
chkPlanar.addEventListener('change', loadList);
$('gallery').addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest('.sol') as HTMLElement | null;
  if (!t) return;
  const sols = ($('gallery') as any)._sols as number[][];
  const s = sols[Number(t.dataset.idx)];
  const o = optOf(selList.value);
  selPlay.value = o.key;
  cur = o;
  history = [];
  board = s.slice();
  render();
  $('board').scrollIntoView({ behavior: 'smooth', block: 'center' });
});

// ---- Godfrey ----------------------------------------------------------------
const selGod = $('selGod') as HTMLSelectElement;
const GOD = [
  ...[7, 8, 9, 10, 11, 12].map((n) => ({ key: `L${n}`, n, kind: LANGFORD, label: `Langford n = ${n}` })),
  ...[8, 9, 10, 11, 12].map((n) => ({ key: `S${n}`, n, kind: SKOLEM, label: `Skolem n = ${n}` })),
];
selGod.innerHTML = GOD.map((g) => `<option value="${g.key}">${g.label} (2^${2 * g.n - 1} terms)</option>`).join('');
selGod.value = 'L11';
const known: Record<string, string> = {};
for (const r of PJ.godfrey) known[`${r.kind === 'langford' ? 'L' : 'S'}${r.n}`] = r.count;
$('btnGod').addEventListener('click', async () => {
  const g = GOD.find((x) => x.key === selGod.value)!;
  ($('btnGod') as HTMLButtonElement).disabled = true;
  $('godInfo').textContent = `summing 2^${2 * g.n - 1} = ${fmt(2 ** (2 * g.n - 1))} terms in a Web Worker…`;
  $('godOut').innerHTML = '';
  const bar = $('godBar');
  bar.style.width = '0';
  const r = await ask<{ count: string; terms: number; ms: number }>({ op: 'godfrey', n: g.n, kind: g.kind }, (p) => {
    bar.style.width = `${(p * 100).toFixed(1)}%`;
  });
  ($('btnGod') as HTMLButtonElement).disabled = false;
  $('godInfo').textContent = `${fmt(r.terms)} terms in ${(r.ms / 1000).toFixed(2)} s`;
  const ref = known[g.key];
  const t0 = performance.now();
  const s = await ask<{ count: number; ms: number }>({ op: 'count', n: g.n, kind: g.kind });
  const searchCount = s.count / 2;
  void t0;
  $('godOut').innerHTML =
    `<div class="big">${fmt(r.count)}</div>` +
    `${g.label}: ${fmt(r.count)} solutions up to mirror image. ` +
    `Exhaustive search in the same worker: ${fmt(searchCount)} (${(s.ms / 1000).toFixed(2)} s) ` +
    (String(searchCount) === r.count ? '<span class="ok">✓ equal</span>' : '<span class="ng">✗ differ</span>') +
    (ref ? ` · OEIS ${g.kind.skolem ? 'A059106' : 'A014552'}: ${fmt(ref)} ${ref === r.count ? '<span class="ok">✓</span>' : '<span class="ng">✗</span>'}` : '');
});

// ---- census -----------------------------------------------------------------
type Row = { n: number; count: string | number; ms?: number };
function table(title: string, aId: string, rows: Array<{ n: number; vals: Array<string | number | undefined>; oeis?: string }>, heads: string[]) {
  const body = rows
    .map((r) => {
      const vals = r.vals.map((v) => `<td class="num">${v === undefined ? '<span class="dim">—</span>' : fmt(v)}</td>`).join('');
      const have = r.vals.filter((v) => v !== undefined).map(String);
      const ok = r.oeis !== undefined && have.length > 0 && have.every((v) => v === r.oeis);
      return `<tr><td class="num">${r.n}</td>${vals}<td>${r.oeis === undefined ? '' : ok ? '<span class="ok">✓</span>' : '<span class="ng">✗</span>'}</td></tr>`;
    })
    .join('');
  return `<h4>${title} <span class="dim small">${aId}</span></h4><table><tr><th>n</th>${heads.map((h) => `<th>${h}</th>`).join('')}<th></th></tr>${body}</table>`;
}
function census() {
  const god = (kind: string) => new Map<number, string>(PJ.godfrey.filter((r: any) => r.kind === kind).map((r: any) => [r.n, String(r.count)]));
  const srch = (task: string) => new Map<number, string>(((PJ.search as any)[task] ?? []).map((r: Row) => [r.n, String(r.count)]));
  const oeis = PJ.oeis as Record<string, Record<string, string>>;
  const gL = god('langford');
  const gS = god('skolem');
  const sL = srch('pairsL');
  const sS = srch('pairsS');
  const sP = srch('planar');
  const sT = srch('tri');
  const nzL = [3, 4, 7, 8, 11, 12, 15, 16, 19, 20].filter((n) => gL.has(n) || sL.has(n));
  const nzS = [4, 5, 8, 9, 12, 13, 16, 17].filter((n) => gS.has(n) || sS.has(n));
  const zerosL = [...gL.keys()].filter((n) => n % 4 === 1 || n % 4 === 2);
  const zerosOk = zerosL.every((n) => gL.get(n) === '0');
  let h = table(
    'Langford pairs',
    'A014552',
    nzL.map((n) => ({ n, vals: [sL.get(n), gL.get(n)], oeis: oeis.A014552[n] })),
    ['search', 'Godfrey'],
  );
  h += `<p class="small dim">Godfrey's formula also gives exactly 0 for every n ≡ 1, 2 (mod 4) it was run on (n = ${zerosL.sort((a, b) => a - b).join(', ')}) ${zerosOk ? '<span class="ok">✓</span>' : '<span class="ng">✗</span>'}.</p>`;
  h += table(
    'Skolem pairs (k apart)',
    'A059106',
    nzS.map((n) => ({ n, vals: [sS.get(n), gS.get(n)], oeis: oeis.A059106[n] })),
    ['search', 'Godfrey'],
  );
  h += table(
    'planar Langford pairings',
    'A125762',
    [...sP.keys()].filter((n) => sP.get(n) !== '0' || n >= 12).filter((n) => n % 4 === 0 || n % 4 === 3).map((n) => ({ n, vals: [sP.get(n)], oeis: oeis.A125762[n] })),
    ['search'],
  );
  h += table(
    'Langford triples',
    'A059107',
    [...sT.keys()].filter((n) => sT.get(n) !== '0').map((n) => ({ n, vals: [sT.get(n)], oeis: oeis.A059107[n] })),
    ['search'],
  );
  h += `<p class="small dim">${PJ.note}</p>`;
  $('census').innerHTML = h;
  $('checks').innerHTML = PJ.checks
    .map((c: any) => `<div class="chk-row">${c.ok ? '<span class="ok">✓</span>' : '<span class="ng">✗</span>'} ${c.claim}<div class="small dim">${c.detail}</div></div>`)
    .join('');
}

// ?seq=1317538642572468 opens a position (0 = empty slot)
const q = new URLSearchParams(location.search).get('seq');
const qs = q ? [...q].map((c) => parseInt(c, 36)) : null;
const qo = qs ? OPTS.find((o) => o.n * 2 === qs.length && o.kind === LANGFORD) : undefined;
if (qs && qo && qs.every((v) => v >= 0 && v <= qo.n)) {
  selPlay.value = qo.key;
  newGame(qo.key);
  board = qs;
  render();
} else newGame('L7');
loadList();
census();
