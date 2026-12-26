// Pomocnicze sprawdzenie rozmieszczenia kryjówek: najkrótszy czas dojścia z każdego dostępnego miejsca mapy.
export function reach(s) {
  const w = s.world;
  const S = s.S;
  const N = 116;
  const C = 1;
  const at = (i) => (i - N / 2) * C;
  const ok = new Uint8Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = at(i);
      const z = at(j);
      const h = w.height(x, z);
      if (!S.canSwim && !S.canSnap && w.level - h > S.maxWade) continue;
      if (h > -0.2 && w.slope(x, z) > S.maxSlope * 0.92) continue;
      const y = S.canSwim ? Math.max(h, -0.4) : h;
      const p = { x, z };
      w.resolve(p, S.radius, y, S.bodyHeight);
      if (Math.hypot(p.x - x, p.z - z) > 0.45) continue;
      ok[j * N + i] = 1;
    }
  const speed = (i, j) => (w.height(at(i), at(j)) < -0.12 ? S.speed.water : S.speed.land);
  const run = (src) => {
    const D = new Float32Array(N * N).fill(1e9);
    const q = src.map((k) => ((D[k] = 0), [0, k]));
    // Dijkstra z prostą kolejką kubełkową
    const B = [];
    const push = (d, k) => (B[(d * 4) | 0] ??= []).push([d, k]);
    q.forEach(([d, k]) => push(d, k));
    for (let b = 0; b < B.length; b++)
      for (const [d, k] of B[b] ?? []) {
        if (d > D[k] + 1e-6) continue;
        const i = k % N;
        const j = (k / N) | 0;
        for (let a = -1; a <= 1; a++)
          for (let c = -1; c <= 1; c++) {
            if (!a && !c) continue;
            const ni = i + a;
            const nj = j + c;
            if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
            const n = nj * N + ni;
            if (!ok[n] || (a && c && (!ok[j * N + ni] || !ok[nj * N + i]))) continue;
            const nd = d + (Math.hypot(a, c) * C) / speed(ni, nj);
            if (nd < D[n] - 1e-6) {
              D[n] = nd;
              push(nd, n);
            }
          }
      }
    return D;
  };
  const cell = (x, z) => {
    let best = -1;
    let bd = 1e9;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const d = Math.hypot(at(i) - x, at(j) - z);
        if (ok[j * N + i] && d < bd) {
          bd = d;
          best = j * N + i;
        }
      }
    return bd < 2.2 ? best : -1;
  };
  const doors = w.shelters.map((q) => cell(q.x + Math.sin(q.dir), q.z + Math.cos(q.dir)));
  const from = run([cell(s.map.start.x, s.map.start.z)]);
  const sh = run(doors.filter((k) => k >= 0));
  let worst = 0;
  let pos = null;
  let n = 0;
  let far = 0;
  for (let k = 0; k < N * N; k++) {
    if (from[k] > 1e8) continue;
    n++;
    if (sh[k] > 40) far++;
    if (sh[k] > worst) {
      worst = sh[k];
      pos = [at(k % N), at((k / N) | 0)];
    }
  }
  return {
    cells: n,
    max: from.reduce((m, d, k) => (d < 1e8 ? Math.max(m, Math.abs(at(k % N)), Math.abs(at((k / N) | 0))) : m), 0),
    worst: +worst.toFixed(1),
    pos,
    far,
    unreachable: w.shelters.map((q, i) => (doors[i] < 0 || from[doors[i]] > 1e8 ? [q.name, +q.x.toFixed(1), +q.z.toFixed(1)] : null)).filter(Boolean),
    foodOk: s.food.items.filter((f) => { const k = cell(f.x, f.z); return k >= 0 && from[k] < 1e8; }).length,
    food: s.food.items.length,
  };
}
