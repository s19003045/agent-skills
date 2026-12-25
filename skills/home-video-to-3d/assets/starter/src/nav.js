// 走路的路徑：把地面切成小格，避開牆與家具，再把折線拉直
export function makeNav(solids, { x0, x1, z0, z1 }, { r = 0.15, cell = 0.08 } = {}) {
  const W = Math.ceil((x1 - x0) / cell), D = Math.ceil((z1 - z0) / cell), cost = new Float32Array(W * D);
  const px = (i) => x0 + ((i % W) + 0.5) * cell, pz = (i) => z0 + (Math.floor(i / W) + 0.5) * cell;
  const clamp = (v, n) => Math.max(0, Math.min(n - 1, v));
  const cellOf = (x, z) => clamp(Math.floor((x - x0) / cell), W) + clamp(Math.floor((z - z0) / cell), D) * W;
  // 離最近的牆或家具多遠
  const dist = (x, z) => {
    let d = 9;
    for (const s of solids) d = Math.min(d, Math.hypot(x - Math.max(s.x0, Math.min(x, s.x1)), z - Math.max(s.z0, Math.min(z, s.z1))));
    return d;
  };
  // 0 是不能走；貼著家具走比較貴，路線才會自然地走在中間
  for (let i = 0; i < W * D; i++) { const d = dist(px(i), pz(i)); cost[i] = d < r ? 0 : d < 0.3 ? 1 + (0.3 - d) * 6 : 1; }

  // 目標剛好在家具邊緣時，找旁邊最近的空格
  function free(x, z) {
    const c = cellOf(x, z); if (cost[c]) return c;
    let best = -1, near = Infinity;
    for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
      const cx = (c % W) + dx, cz = Math.floor(c / W) + dz; if (cx < 0 || cz < 0 || cx >= W || cz >= D) continue;
      const i = cx + cz * W, d = dx * dx + dz * dz; if (cost[i] && d < near) { near = d; best = i; }
    }
    return best;
  }
  const clear = (a, b) => {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell * 0.5)));
    for (let k = 0; k <= n; k++) { const c = cost[cellOf(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n)]; if (!c || c > 1.55) return false; }
    return true;
  };

  function find(ax, az, bx, bz) {
    const start = free(ax, az), goal = free(bx, bz); if (start < 0 || goal < 0) return null;
    const best = new Float32Array(W * D).fill(Infinity), from = new Int32Array(W * D).fill(-1), done = new Uint8Array(W * D), heap = [];
    const guess = (i) => Math.hypot((i % W) - (goal % W), Math.floor(i / W) - Math.floor(goal / W));
    const push = (f, i) => { let k = heap.push([f, i]) - 1; while (k) { const q = (k - 1) >> 1; if (heap[q][0] <= heap[k][0]) break; [heap[q], heap[k]] = [heap[k], heap[q]]; k = q; } };
    const pop = () => {
      const top = heap[0], last = heap.pop(); if (!heap.length) return top[1];
      heap[0] = last;
      for (let k = 0; ;) { let m = k; for (const c of [2 * k + 1, 2 * k + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; }
      return top[1];
    };
    best[start] = 0; push(guess(start), start);
    while (heap.length) {
      const c = pop(); if (c === goal) break; if (done[c]) continue; done[c] = 1;
      const cx = c % W, cz = Math.floor(c / W);
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        if ((!dx && !dz) || cx + dx < 0 || cz + dz < 0 || cx + dx >= W || cz + dz >= D) continue;
        const n = c + dx + dz * W; if (!cost[n] || (dx && dz && (!cost[c + dx] || !cost[c + dz * W]))) continue; // 不能斜切牆角
        const v = best[c] + (dx && dz ? Math.SQRT2 : 1) * cost[n]; if (v < best[n]) { best[n] = v; from[n] = c; push(v + guess(n), n); }
      }
    }
    if (goal !== start && from[goal] < 0) return null;
    const cells = []; for (let i = goal; i >= 0; i = from[i]) cells.push([px(i), pz(i)]); cells.reverse();
    const out = []; let i = 0;
    while (i < cells.length - 1) { let j = cells.length - 1; while (j > i + 1 && !clear(cells[i], cells[j])) j--; out.push(cells[j]); i = j; }
    return [[ax, az], ...out, [bx, bz]];
  }
  const memo = new Map();
  return {
    r, dist,
    path(...a) { const k = a.map((v) => v.toFixed(2)).join(); if (!memo.has(k)) memo.set(k, find(...a)); return memo.get(k)?.map((p) => [...p]) ?? null; },
  };
}
