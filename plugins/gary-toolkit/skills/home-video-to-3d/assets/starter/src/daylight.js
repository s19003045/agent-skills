// 依時刻決定天空、陽光與室內燈
import * as THREE from 'three';
import { ROOMS, H, MID, SIZE, mainRect } from './plan.js';

const LOOK = {
  day: { sky: '#bfe6f2', top: '#fff7ea', low: '#ecd2ac', hemi: 2.15, sun: '#fff0d2', power: 1.65, lamp: 0 },
  dusk: { sky: '#ffcf9f', top: '#ffdcc0', low: '#c99a92', hemi: 1.5, sun: '#ffa868', power: 1.6, lamp: 0.5 },
  night: { sky: '#3d4a86', top: '#9aa8ea', low: '#6a5f92', hemi: 1.05, sun: '#a9baff', power: 0.6, lamp: 1 },
};
const KEYS = [[0, 'night'], [290, 'night'], [345, 'dusk'], [405, 'day'], [1000, 'day'], [1070, 'dusk'], [1130, 'night'], [1440, 'night']];

export function makeDaylight(scene) {
  const hemi = new THREE.HemisphereLight(), sun = new THREE.DirectionalLight(), a = new THREE.Color(), b = new THREE.Color(), want = new THREE.Vector3(); scene.background = new THREE.Color();
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.025; sun.shadow.bias = -0.0004; Object.assign(sun.shadow.camera, { left: -9 * SIZE, right: 9 * SIZE, top: 9 * SIZE, bottom: -9 * SIZE, near: 1, far: 40 * SIZE }); sun.target.position.set(MID[0], 0, MID[1]); scene.add(hemi, sun, sun.target);
  const lamps = ROOMS.map((r) => { const [x0, z0, x1, z1] = mainRect(r), l = new THREE.PointLight('#ffcf8f', 0, 7, 1.6); l.position.set((x0 + x1) / 2, H - 0.5, (z0 + z1) / 2); l.userData = { room: r.id, k: 0 }; scene.add(l); return l; });
  const mix = (c, p, q, k) => c.copy(a.set(p).lerp(b.set(q), k));
  // lit：有醒著的人的房間；回傳 true 代表太陽移動夠多，影子要重算
  return (min, lit, dt, snap) => {
    let i = KEYS.findIndex(([t]) => t > min); if (i < 1) i = KEYS.length - 1;
    const [t0, n0] = KEYS[i - 1], [t1, n1] = KEYS[i], k = (min - t0) / (t1 - t0), p = LOOK[n0], q = LOOK[n1], L = (x, y) => x + (y - x) * k;
    mix(scene.background, p.sky, q.sky, k); mix(hemi.color, p.top, q.top, k); mix(hemi.groundColor, p.low, q.low, k); mix(sun.color, p.sun, q.sun, k); hemi.intensity = L(p.hemi, q.hemi);
    // 日夜交接時太陽與月亮的位置會對調，交接的中點把光調到 0，影子才不會忽然跳一下
    sun.intensity = L(p.power, q.power) * ((n0 === 'night') !== (n1 === 'night') ? Math.abs(2 * k - 1) : 1);
    for (const l of lamps) { l.userData.k += ((lit.has(l.userData.room) ? 1 : 0) - l.userData.k) * (snap ? 1 : Math.min(1, dt * 4)); l.intensity = 6 * L(p.lamp, q.lamp) * l.userData.k; }
    const th = ((min - 360) / 720) * Math.PI; min < 317 || min > 1100 ? want.set(-6, 12, 7) : want.set(9 * Math.cos(th), 6.5 + 7 * Math.max(0, Math.sin(th)), 9); want.multiplyScalar(SIZE).add(sun.target.position);
    if (sun.position.distanceTo(want) < 0.22) return false; sun.position.copy(want); return true;
  };
}
