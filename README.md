# Langford pairings

Arrange **1, 1, 2, 2, …, n, n** in a row so that the two k's have exactly **k numbers between them**:

```
n = 3   3 1 2 1 3 2          the two 1's have one number between them, the 2's two, the 3's three
n = 4   4 1 3 1 2 4 3 2
```

C. Dudley Langford posed this in 1958 after watching his son stack coloured blocks. There are solutions exactly
when n ≡ 0 or 3 (mod 4) (Priday and Davies, 1959), and nobody knows a formula for how many: the count is known up to n = 28,
from computations that took years of CPU time.

This repo puts the puzzle in the browser and recounts the published tables two different ways:

- **play**: place the pairs yourself. After every move the solver counts how many completions the position still
  has, so you see a dead end the moment you make it. Hint, solve, undo, random solution;
- **every solution** for n ≤ 12 as **arc diagrams**, one per mirror pair, in the order of OEIS A050998. A pairing
  is **planar** if its arcs can be drawn above and below the line with none crossing; those are outlined in gold;
- **Godfrey's formula** in a Web Worker: the count as a signed sum over 2^(2n−1) sign vectors, no search at all;
- **counts** from exhaustive search and from Godfrey's formula on worker threads, rechecked against OEIS
  A014552 (Langford), A059106 (Skolem), A125762 (planar), A059107 (triples).

![screenshot](assets/screenshot.png)

## Two ways to count

### Search: fill the leftmost empty slot

The leftmost empty slot must hold the *first* copy of some unused k, and then the slot k + 1 to the right must be
empty too. So each step has at most n choices and dead ends show up immediately:

```ts
while (p < L && seq[p]) p++;                 // leftmost empty slot
for (let k = n; k >= 1; k--) {
  if (used[k] || p + k + 1 >= L || seq[p + k + 1]) continue;
  seq[p] = seq[p + k + 1] = k; used[k] = 1;
  rec(p + 1);
  seq[p] = seq[p + k + 1] = 0; used[k] = 0;
}
```

This one search does everything on the page: counting completions of a partial position (start from it), Skolem
sequences (gap k instead of k + 1), triples (three copies), and planar pairings (below). For the big counts the
census uses a second, independent counter (`src/fast.ts`) that places n, n − 1, …, 1 into a 32-bit occupancy
mask, with n restricted to the left half so that each mirror pair is counted once.

### Godfrey's formula: no search at all

Give every position a sign x_i ∈ {−1, 1} and let S_k(x) = Σ_i x_i x_{i+k+1}. Then

  Σ_x (Π_i x_i) · Π_{k=1..n} S_k(x) = 2^(2n) · (number of solutions, both orientations).

Expanding the product picks one arc (i, i + k + 1) for every k. The extra factor Π x_i and the sum over all x
cancel every term in which some position is covered twice or not at all; only perfect pairings survive, each
contributing 2^(2n). The summand is unchanged by x → −x, so x_2n = +1 can be fixed: 2^(2n−1) terms.

- a **Gray code** flips one x_j per step, which changes each S_k by at most two terms: O(n) per term;
- the products reach ~10^27 at n = 19, so the sum is kept **modulo two primes below 2^26** (67108859 and 67108837).
  The product is split into two halves that each stay below 2^53 (exact in a float), each half is reduced, and
  the two residues are multiplied (< 2^52, still exact). CRT gives the count, which fits easily below p₁p₂ ≈ 4.5·10^15;
- the 2^(2n−1) vectors are split into 2048 jobs for the worker threads.

A Gray-code step costs about the same for every vector, so the work grows exactly 4× per n, while the search grows with the number of solutions (8–11× per n in CPU time at n = 13..15): Godfrey is already faster from n ≈ 13.

## Results

| sequence | n | count (up to reversal) | exhaustive search | Godfrey's formula |
|---|---:|---:|---:|---:|
| Langford pairs, A014552 | 11 | 17,792 | 0.1 s | 0.4 s |
| | 12 | 108,144 | 0.9 s | 1.2 s |
| | 15 | 39,809,640 | 5.7 min (1,012 CPU s) | 18 s (150 CPU s) |
| | 16 | 326,721,800 | 108 min (19,463 CPU s) | 2.0 min (1,033 CPU s) |
| | 19 | **256,814,891,280** | — | 119 min (64,034 CPU s, 2^37 terms) |
| Skolem sequences, A059106 | 13 | 1,520,280 | 7.5 s | 8.6 s |
| | 16 | 700,078,384 | — | 67 s (588 CPU s) |
| | 17 | 6,124,491,248 | — | 3.9 min (2,083 CPU s) |
| planar Langford pairs, A125762 | 15 | 194 | 12 s | — |
| | 16 | 274 | 31 s | — |
| | 19 | 2,384 | 39 min (4,577 CPU s, 5.3·10^9 nodes) | — |
| Langford triples, A059107 | 17 | 13,440 | 9.5 min (1,453 CPU s) | — |
| | 18 | 54,947 | 61 min (7,188 CPU s, 7.2·10^9 nodes) | — |

Every value for every n computed (zeros included) matches the OEIS b-file. Search: 3 worker threads (planar n = 19 and triples n = 18: 2); Godfrey: 9 threads. The Mac was sharing its CPU with other work, so wall times are rough; CPU seconds compare better.

## Planar pairings

Draw each pair as an arc. Two arcs (a, b) and (c, d) cross if a < c < b < d. A pairing is **planar** if the arcs
can be split between the two sides of the line so that arcs on the same side never cross, i.e. the crossing
graph is bipartite. For n = 8 only 4 of the 150 pairings are planar.

The planar search doesn't enumerate all pairings and filter them. It keeps a **union–find with parity** over the
values ("u and v must be on different sides"), adds an edge for every arc the new arc crosses, and backtracks the
moment an odd cycle appears; the union–find has no path compression so that it can be undone on backtrack. The
leftmost-slot order makes the crossing test cheap: every filled slot between the new arc's ends belongs to an arc
that started further left, so it crosses the new one.

Planar pairings are rare and get rarer: 4 of 150 at n = 8, 274 of 326,721,800 at n = 16, and 2,384 of 256,814,891,280 at n = 19, about one in 10^8. The pruning is what makes n = 19 reachable: the planar search visited 5.3·10^9 nodes in 39 minutes, while filtering would first have to generate all 5.1·10^11 ordered solutions. The 17 values for n = 1..19 all match A125762.

## Checks (`tools/verify.mts`)

| | check | detail |
|---|---|---|
| ✓ | Godfrey's formula, Langford pairs = OEIS A014552 | 18 values (n = 1..19), largest a(19) = 256,814,891,280 |
| ✓ | Godfrey's formula, Skolem pairs = OEIS A059106 | 16 values (n = 2..17), largest a(17) = 6,124,491,248 |
| ✓ | exhaustive search, Langford pairs = OEIS A014552 | 16 values (n = 1..16), largest a(16) = 326,721,800 |
| ✓ | exhaustive search, Skolem pairs = OEIS A059106 | 12 values (n = 2..13), largest a(13) = 1,520,280 |
| ✓ | planar search = OEIS A125762 | 17 values (n = 1..19), largest a(19) = 2,384 |
| ✓ | exhaustive search, Langford triples = OEIS A059107 | 18 values (n = 1..18), largest a(18) = 54,947 |
| ✓ | Godfrey's formula = exhaustive search | 28 orders computed both ways, 0 differ |
| ✓ | Godfrey's formula gives 0 when n ≡ 1, 2 (mod 4) | n = 1, 2, 5, 6, 9, 10, 13, 14, 17: the 2^(2n−1)-term sums cancel to exactly 0 mod both primes |
| ✓ | every solution with n ≤ 8, listed = OEIS A050998 | 178 sequences in the same order (n = 3: 231213, n = 4: 23421314, then 26 + 150) |
| ✓ | bitmask counter = leftmost-slot search | Langford and Skolem, n = 1..12, ordered counts equal (0 differ) |
| ✓ | planar search = planar filter of every solution | two independent planarity tests agree (n 3: 1, 4: 0, 7: 0, 8: 4, 11: 16, 12: 40) |
| ✓ | every enumerated sequence is valid, none is its own mirror image | 17,976 sequences (Langford 7, 8, 11; triples 9, 10) |

12/12 pass.

Tests (`npm test`, 12) cover validity and the parity conditions, the search against A014552 / A059106 /
A059107, the listing against A050998, completions of partial positions, prefix jobs covering the search
exactly, the bitmask counter and its mirror-folded jobs against the generic search, the planar search against a
filter of all solutions and A125762, the two-sided drawing, and Godfrey's formula against the OEIS for n ≤ 11.

## Run it

```sh
npm install
npm run dev                                   # the page
npm test                                      # 12 tests
node tools/godfrey.mts 9 L1-16 S2-16 S17 L17 L19   # Godfrey on 9 threads -> runs/godfrey.json
node tools/search.mts pairsL 1-16 3           # bitmask counter on 3 threads -> runs/search-pairsL.json
node tools/search.mts pairsS 2-13 3           # Skolem pairs
node tools/search.mts planar 1-16 3           # planar search (then: planar 19-19 2)
node tools/search.mts tri 1-17 3              # Langford triples (then: tri 18-18 2)
npm run verify                                # -> runs/page.json, runs/verify.json
```

`runs/` holds the results the page shows, so `npm run dev` works without running anything heavy.

## Layout

```
src/langford.ts       validity, leftmost-slot search (completions, planar, triples, Skolem), arc sides, Godfrey
src/fast.ts           32-bit bitmask counter and mirror-folded jobs for the census
src/solver.worker.ts  counting, solving, listing and Godfrey in a Web Worker
src/main.ts           the page
tools/godfrey.mts     Godfrey's formula on worker threads
tools/search.mts      exhaustive searches on worker threads
tools/verify.mts      checks, page.json
ref/                  OEIS b-files
```

## License

MIT. OEIS b-files in `ref/` are from the OEIS (CC BY-SA 4.0).

<!-- sen-publish:links -->
## Links

- 🌐 Demo: https://sen.ltd/portfolio/langford-pairing/
- 📝 記事: https://qiita.com/sen-ltd/items/38141f28267db30102cc
<!-- /sen-publish:links -->
