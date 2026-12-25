// 牆、地板、天花板、門窗、窗簾與家具
import * as THREE from 'three';
import { T, H, CUT, WALLS, ROOMS, FURNITURE, CURTAINS, BOUNDS, MID, SIZE, wallPieces } from './plan.js';
import { Builder, cut, glass } from './kit.js';

const WALL = '#fbf0dc', BASE = '#7a5142', FRAME = '#f6f3ea', DOOR = '#eef0ea';

export function buildHouse(scene) {
  const walls = new Builder(), trim = new Builder(), caps = new Builder(), sills = new Builder(), moving = [], doors = {}, reg = { doors, moving };
  for (const w of WALLS) {
    const alongX = w.axis === 'x', put = (b, len, h, t, color, mid, y, o) => (alongX ? b.box(len, h, t, color, mid, y, w.at, o) : b.box(t, h, len, color, w.at, y, mid, o));
    for (const s of wallPieces(w)) {
      const len = s.b - s.a, mid = (s.a + s.b) / 2;
      put(walls, len, s.y1 - s.y0, T, WALL, mid, s.y0, { r: 0 });
      if (s.y0 === 0) { put(trim, len, 0.09, T + 0.03, BASE, mid, 0, { r: 0 }); if (s.y1 > CUT) put(caps, len + 0.02, 0.03, T + 0.035, '#fffaf0', mid, 0, { r: 0 }); }
    }
    for (const o of w.open) {
      const len = o.to - o.from, mid = (o.from + o.to) / 2, h = o.y1 - o.y0;
      for (const at of [o.from + 0.02, o.to - 0.02]) put(sills, 0.06, h, T + 0.05, FRAME, at, o.y0, { r: 0.01 });
      put(sills, len + 0.04, 0.06, T + 0.05, FRAME, mid, o.y1 - 0.05, { r: 0.01 });
      if (o.kind === 'window') {
        put(sills, len + 0.12, 0.045, T + 0.1, FRAME, mid, o.y0 - 0.04, { r: 0.01 }); if (len > 0.6) put(sills, 0.04, h, T, FRAME, mid, o.y0, { r: 0.01 });
        const pane = new THREE.Mesh(new THREE.PlaneGeometry(len, h), glass()); pane.position.set(alongX ? mid : w.at, (o.y0 + o.y1) / 2, alongX ? w.at : mid); if (!alongX) pane.rotation.y = Math.PI / 2; scene.add(pane);
      } else if (o.name) {
        // 門扇以鉸鍊為原點，沿 +x 伸出，轉 rotation.y 就是開關
        const g = new THREE.Group(), leaf = new Builder().box(len - 0.06, 1.98, 0.04, DOOR, len / 2 - 0.03, 0.01, 0, { r: 0.01 });
        for (const z of [-1, 1]) leaf.box(len - 0.3, 0.7, 0.012, '#dfe3df', len / 2 - 0.03, 0.18, z * 0.022).box(len - 0.3, 0.78, 0.012, '#dfe3df', len / 2 - 0.03, 1.05, z * 0.022).ball(0.032, '#c9a35a', len - 0.13, 0.96, z * 0.055);
        g.add(leaf.build({ cut: true })); g.position.set(alongX ? o.from + 0.03 : w.at, 0, alongX ? w.at : o.from + 0.03); const closed = alongX ? 0 : -Math.PI / 2; g.rotation.y = closed;
        g.userData.door = { name: o.name, closed, open: closed - 1.45 }; g.traverse((c) => (c.userData.click = g)); doors[o.name] = g; moving.push(g); scene.add(g);
      }
    }
  }
  scene.add(walls.build({ cut: true }), trim.build({ cut: true, line: false }), sills.build({ cut: true }));
  // 牆被切開後是空心的，用一片蓋子蓋住切口；蓋子每一格都要跟著切的高度走
  reg.cap = caps.build({ cast: false }); moving.push(reg.cap); scene.add(reg.cap);

  const flat = ([x0, z0, x1, z1], y, mat, down) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), mat); m.rotation.x = down ? Math.PI / 2 : -Math.PI / 2; m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); m.receiveShadow = !down; return m; };
  reg.ceiling = new THREE.Group(); reg.ceilMat = new THREE.MeshBasicMaterial({ color: '#fdf6e8' });
  const slab = new Builder();
  for (const r of ROOMS) for (const q of r.rects) {
    scene.add(flat(q, 0, new THREE.MeshLambertMaterial({ color: r.floor }))); reg.ceiling.add(flat(q, H - 0.005, reg.ceilMat, true));
    slab.box(q[2] - q[0] + 0.3, 0.16, q[3] - q[1] + 0.3, '#e9d5ae', (q[0] + q[2]) / 2, -0.19, (q[1] + q[3]) / 2, { r: 0.05 });
  }
  slab.cyl(9.5 * SIZE, 8.6 * SIZE, 0.7, '#a9d58f', MID[0], -0.9, MID[1], { seg: 64 }).cyl(8.7 * SIZE, 5.5 * SIZE, 1.8, '#c99f72', MID[0], -2.7, MID[1], { seg: 64 }); // 屋外的小島
  for (const [x, z, k] of [[BOUNDS.x1 + 1.6, BOUNDS.z0 + 0.3, 1.1], [BOUNDS.x0 - 1.8, BOUNDS.z0 + 1.1, 1.2], [BOUNDS.x1 + 1.8, BOUNDS.z1 - 0.6, 0.95], [BOUNDS.x0 - 1.6, BOUNDS.z1 + 0.6, 1]]) slab.cyl(0.1 * k, 0.15 * k, k, '#a87850', x, -0.2, z).ball(0.7 * k, '#84c07a', x, 1.2 * k, z).ball(0.48 * k, '#9ccf80', x + 0.42 * k, k, z + 0.2 * k).ball(0.46 * k, '#b5dd95', x - 0.2 * k, 1.6 * k, z + 0.1 * k);
  scene.add(slab.build(), reg.ceiling); moving.push(reg.ceiling);

  // 窗簾：兩片布往兩邊收，位置在 plan.js 的 CURTAINS。開合程度由 life.curtainOpen 決定
  reg.curtains = {};
  for (const c of CURTAINS) {
    const cloth = new THREE.MeshToonMaterial({ color: c.color, side: THREE.DoubleSide, clippingPlanes: [cut] }), pair = new THREE.Group();
    const halves = [-1, 1].map((s) => { const g = new THREE.PlaneGeometry(1, c.h, 40, 1), a = g.attributes.position; g.translate(-s * 0.5, 0, 0); for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin(a.getX(i) * 34) * 0.03); g.computeVertexNormals(); const m = new THREE.Mesh(g, cloth); m.position.x = (s * c.w) / 2; m.castShadow = true; pair.add(m); return m; });
    pair.position.set(c.x, c.y, c.z); pair.rotation.y = (c.ry * Math.PI) / 180; scene.add(pair); moving.push(pair);
    const room = (reg.curtains[c.room] ??= { k: 0, list: [], slide: (k) => room.list.forEach(([h, w]) => h.forEach((m) => (m.scale.x = (w / 2) * (1 - 0.78 * k)))) }); room.list.push([halves, c.w]); room.slide(0);
  }

  for (const f of FURNITURE) { const m = MAKE[f.kind](new Builder(), f).build({ cast: f.kind !== 'rug', line: f.kind !== 'rug' }); m.position.set(f.x, 0, f.z); m.rotation.y = (f.ry * Math.PI) / 180; scene.add(m); }
  return reg;
}

// 家具：寬 w 沿 x、深 d 沿 z、正面朝 +z。形狀寧可簡單圓潤，靠配色與幾個特徵讓人認出是哪一件
const BOOKS = ['#e8776a', '#f0a35e', '#f6cf6b', '#8fbf7f', '#5fa8a6', '#6f9fd1', '#9a86c4', '#f7efe0'];
const legs = (b, w, d, h, c) => { for (const x of [-1, 1]) for (const z of [-1, 1]) b.cyl(0.028, 0.022, h, c, x * (w / 2 - 0.07), 0, z * (d / 2 - 0.07)); return b; };
const MAKE = {
  table: (b, { w, d, color }) => legs(b, w, d, 0.7, color).box(w, 0.045, d, color, 0, 0.69, 0, { r: 0.02 }).cyl(0.07, 0.05, 0.13, '#ffffff', 0, 0.735, 0).ball(0.09, '#f7a8b8', 0, 0.94, 0).ball(0.06, '#ffd56b', 0.07, 0.9, 0.04),
  stool: (b, { w, color }) => legs(b, w * 0.9, w * 0.9, 0.4, '#a9744a').cyl(w / 2, w / 2, 0.06, color, 0, 0.4, 0, { seg: 20 }),
  rug: (b, { w, d, color }) => b.box(w, 0.015, d, color, 0, 0.002, 0, { r: 0.006 }).box(w - 0.16, 0.004, d - 0.16, '#fff3d0', 0, 0.016, 0, { r: 0 }),
  shelf: (b, { w, d, color }) => { b.box(w, 1.15, 0.02, color, 0, 0, -d / 2 + 0.01); for (const x of [-1, 1]) b.box(0.03, 1.15, d, color, x * (w / 2 - 0.015)); for (const y of [0.03, 0.4, 0.77, 1.13]) b.box(w, 0.03, d, color, 0, y); for (const [r, y] of [0.06, 0.43, 0.8].entries()) for (let i = 0, x = -w / 2 + 0.06; x < w / 2 - 0.09; i++, x += 0.052) if ((i * 7 + r * 3) % 11) b.box(0.042, 0.2 + ((i * 5 + r) % 4) * 0.02, d * 0.62, BOOKS[(i * 3 + r) % BOOKS.length], x, y, 0, { r: 0 }); return b; },
  sofa: (b, { w, d, color }) => { b.box(w, 0.26, d, color, 0, 0.08, 0, { r: 0.07 }).box(w, 0.5, 0.22, color, 0, 0.26, -d / 2 + 0.11, { r: 0.09 }); for (const s of [-1, 1]) b.box(0.18, 0.42, d, color, s * (w / 2 - 0.09), 0.1, 0, { r: 0.08 }).box(w / 2 - 0.2, 0.13, d - 0.24, '#a5cfc5', s * (w / 4 - 0.09), 0.31, 0.08, { r: 0.05 }); return b; },
  counter: (b, { w, d, color }) => { b.box(w, 0.8, d, color, 0, 0, 0).box(w + 0.02, 0.05, d + 0.03, '#b98a62', 0, 0.8, 0.01); for (let i = 0; i < 4; i++) b.box(w / 4 - 0.05, 0.62, 0.02, '#fffaf0', -w / 2 + (w / 4) * (i + 0.5), 0.1, d / 2 + 0.005).box(0.14, 0.02, 0.025, '#b9835a', -w / 2 + (w / 4) * (i + 0.5), 0.62, d / 2 + 0.02); return b.cyl(0.17, 0.13, 0.07, '#4a4a50', 0, 0.86, 0.03, { seg: 20 }).box(0.62, 0.02, 0.42, '#6d7076', 0, 0.85, 0).box(0.55, 0.02, 0.36, '#cfd8da', 0.95, 0.845, 0).cyl(0.014, 0.014, 0.24, '#b7c0c4', 0.95, 0.85, -0.2); },
  fridge: (b, { w, d, color }) => b.box(w, 1.72, d, color, 0, 0.02, 0, { r: 0.05 }).box(w - 0.02, 0.012, 0.01, '#9fb0b4', 0, 1.12, d / 2).box(0.03, 0.34, 0.035, '#9fb0b4', -w / 2 + 0.08, 1.2, d / 2 + 0.015).box(0.03, 0.4, 0.035, '#9fb0b4', -w / 2 + 0.08, 0.62, d / 2 + 0.015).box(0.1, 0.1, 0.01, '#ffd56b', 0.08, 1.35, d / 2 + 0.004),
  tub: (b, { w, d, color }) => b.box(w, 0.5, d, color, 0, 0, 0, { r: 0.1 }).box(w - 0.18, 0.02, d - 0.18, '#a8dcec', 0, 0.49, 0, { r: 0.01 }).cyl(0.015, 0.015, 0.2, '#b7c0c4', -w / 2 + 0.1, 0.5, 0),
  sink: (b, { w, d, color }) => b.box(w, 0.68, d, '#cfe3d8', 0, 0, 0).box(w + 0.04, 0.12, d + 0.04, color, 0, 0.68, 0, { r: 0.04 }).box(w - 0.14, 0.012, d - 0.16, '#bfe3ea', 0, 0.796, 0.02, { r: 0 }).cyl(0.014, 0.014, 0.17, '#b7c0c4', 0, 0.8, -d / 2 + 0.05).box(0.42, 0.55, 0.02, '#e6f5f7', 0, 1.15, -d / 2 + 0.01),
  bed: (b, { w, d, color }) => { b.box(w, 0.24, d, '#c98f5a', 0, 0.05, 0).box(w, 0.75, 0.06, '#b97f4c', 0, 0, -d / 2 + 0.03, { r: 0.03 }).box(w - 0.06, 0.2, d - 0.1, '#fffaf0', 0, 0.26, 0.03, { r: 0.07 }).box(w, 0.1, d * 0.62, color, 0, 0.4, d * 0.18, { r: 0.045 }); const n = w > 1.3 ? 2 : 1; for (let i = 0; i < n; i++) b.box(0.56, 0.11, 0.34, '#ffffff', n > 1 ? (i - 0.5) * 0.8 : 0, 0.45, -d / 2 + 0.3, { r: 0.05 }); return b; },
  desk: (b, { w, d, color }) => legs(b, w, d, 0.7, color).box(w, 0.04, d, color, 0, 0.7, 0).box(0.5, 0.32, 0.03, '#3d3d43', 0, 0.86, -d / 2 + 0.12).box(0.46, 0.27, 0.005, '#8fd0e8', 0, 0.885, -d / 2 + 0.138, { r: 0 }).box(0.06, 0.12, 0.04, '#3d3d43', 0, 0.74, -d / 2 + 0.11).box(0.36, 0.015, 0.12, '#f4efe2', 0, 0.74, 0.06),
  wardrobe: (b, { w, d, color }) => { b.box(w, 2, d, color, 0, 0, 0); for (const s of [-1, 1]) b.box(w / 2 - 0.05, 1.86, 0.02, '#f3e4c6', s * (w / 4), 0.07, d / 2 + 0.005).ball(0.025, '#b9835a', s * 0.07, 1, d / 2 + 0.03); return b; },
};
