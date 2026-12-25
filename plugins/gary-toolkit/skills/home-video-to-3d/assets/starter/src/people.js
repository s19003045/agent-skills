// 卡通家人：用幾個關節擺姿勢。長相是自由設計，不照抄影片裡的人；要改髮色與衣服改 family.js
import * as THREE from 'three';
import { Builder, INK } from './kit.js';

const PI = Math.PI, HIP = 0.78, THIGH = 0.37, SHIN = 0.36, UPPER = 0.2, LOWER = 0.2, clamp01 = (x) => Math.max(0, Math.min(1, x));
const joint = (parent, x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };

export function makePerson(f) {
  const root = new THREE.Group(), s = f.h / 1.6, rig = joint(root, 0, 0, 0), J = {}; rig.scale.setScalar(s);
  const put = (g, make, o) => { const b = new Builder(); make(b); g.add(b.build({ cast: false, ...o })); };
  J.hip = joint(rig, 0, HIP, 0); J.body = joint(J.hip, 0, 0, 0); J.head = joint(J.body, 0, 0.455, 0); J.head.scale.setScalar(f.h < 1.45 ? 1.18 : 1); // 小孩的頭比例大一點
  put(J.body, (b) => { b.capsule(0.128, 0.24, f.top, 0, 0.17, 0, { scale: [1.05, 1, 0.8] }).cyl(0.045, 0.05, 0.08, f.skin, 0, 0.38, 0); if (f.long) b.cyl(0.13, 0.18, 0.2, f.top, 0, -0.14, 0, { scale: [1, 1, 0.82] }); });
  put(J.hip, (b) => b.ball(0.135, f.bottom, 0, -0.03, 0, { scale: [1.04, 0.75, 0.8] }));
  put(J.head, (b) => {
    b.ball(0.18, f.skin, 0, 0.185, 0, { scale: [1.02, 0.98, 0.96], seg: 22 }).ball(0.02, f.skin, 0, 0.15, 0.172);
    b.add(new THREE.SphereGeometry(0.205, 24, 12, 0, PI * 2, 0, PI * 0.54), f.hair, 0, 0.198, -0.012, { rx: -0.42 }); for (const x of [-0.09, 0, 0.09]) b.ball(0.06, f.hair, x, 0.3, 0.125, { scale: [0.95, 0.9, 0.5], rz: -x * 3 });
    if (f.long) b.ball(0.085, f.hair, 0, 0.3, -0.225).ball(0.05, f.hair, 0.178, 0.16, 0.04, { scale: [0.45, 1.8, 0.7] }).ball(0.05, f.hair, -0.178, 0.16, 0.04, { scale: [0.45, 1.8, 0.7] });
  });
  const face = (open) => { const g = joint(J.head, 0, 0, 0), b = new Builder(); for (const x of [-1, 1]) { open ? b.ball(0.024, INK, x * 0.07, 0.178, 0.161, { scale: [0.82, 1.38, 0.42] }).ball(0.008, '#ffffff', x * 0.07 + 0.007, 0.191, 0.174) : b.box(0.045, 0.007, 0.006, INK, x * 0.07, 0.176, 0.168, { r: 0 }); b.ball(0.026, '#f7a59a', x * 0.112, 0.128, 0.13, { scale: [1, 0.62, 0.3], ry: x * 0.7 }); } b.box(0.035, 0.008, 0.006, '#a8503f', 0, 0.105, 0.166, { r: 0.003 }); g.add(b.build({ line: false, cast: false })); return g; };
  const awake = face(true), asleep = face(false);
  for (const [k, x] of [['L', 1], ['R', -1]]) {
    const arm = (J[`arm${k}`] = joint(J.body, x * 0.148, 0.36, 0)), elbow = (J[`elbow${k}`] = joint(arm, 0, -UPPER, 0)), leg = (J[`leg${k}`] = joint(J.hip, x * 0.072, -0.02, 0)), knee = (J[`knee${k}`] = joint(leg, 0, -THIGH, 0));
    put(arm, (b) => b.capsule(0.041, UPPER - 0.03, f.skin, 0, -UPPER / 2, 0).capsule(0.055, 0.05, f.top, 0, -0.045, 0)); put(elbow, (b) => b.capsule(0.036, LOWER - 0.09, f.skin, 0, -0.07, 0).ball(0.043, f.skin, 0, -LOWER, 0));
    put(leg, (b) => b.capsule(0.06, THIGH - 0.06, f.bottom, 0, -THIGH / 2, 0)); put(knee, (b) => b.capsule(0.047, SHIN - 0.1, f.skin, 0, -SHIN / 2 + 0.02, 0).ball(0.056, f.skin, 0, -SHIN + 0.005, 0.035, { scale: [0.85, 0.66, 1.4] }));
  }
  const names = Object.keys(J), goal = Object.fromEntries(names.map((n) => [n, [0, 0, 0]]));
  root.traverse((o) => (o.userData.click = root)); root.userData.person = f.id;

  // 旋轉的方向：手腳往下垂時，rx 為負是往前（+z）抬；膝蓋 rx 為正是往後彎
  const set = (n, x = 0, y = 0, z = 0) => { goal[n][0] = x; goal[n][1] = y; goal[n][2] = z; };
  const arms = (up, bend, out = 0.12) => { set('armL', up, 0, out); set('armR', up, 0, -out); set('elbowL', bend); set('elbowR', bend); };
  const legs = (up, bend) => { set('legL', up); set('legR', up); set('kneeL', bend); set('kneeR', bend); };
  const POSE = {
    stand: (t) => { arms(0, -0.12); legs(0, 0); set('body', Math.sin(t * 1.6) * 0.012); },
    walk: (t, w) => { const a = Math.sin(w.stride) * 0.55; arms(0, -0.35); goal.armL[0] = a; goal.armR[0] = -a; set('legL', -a); set('legR', a); set('kneeL', clamp01(a + 0.25) * 0.8); set('kneeR', clamp01(-a + 0.25) * 0.8); },
    wash: (t) => { arms(-0.5, -1.1); set('body', 0.18); goal.armR[0] = -1.05; goal.elbowR[0] = -1.75 + Math.sin(t * 13) * 0.14; },
    cook: (t) => { arms(-0.55, -0.95); set('body', 0.1); goal.armR[0] = -0.75 + Math.sin(t * 5) * 0.12; goal.armR[1] = Math.cos(t * 5) * 0.2; },
    reach: (t, w) => { arms(-2.2, -0.3, 0.2 + 0.7 * clamp01(w.here / 1.6)); }, // 會隨時間變大的動作都要夾住上限，不然人會一直折下去
    sit: () => { legs(-1.45, 1.4); },
    eat: (t) => { POSE.sit(); arms(-0.65, -1); set('body', 0.1); goal.elbowR[0] = -1.35 - Math.max(0, Math.sin(t * 1.7)) * 0.75; },
    read: () => { POSE.sit(); arms(-0.6, -1.25, 0.02); set('head', 0.32); },
    write: (t) => { POSE.sit(); arms(-0.75, -0.75); set('body', 0.16); set('head', 0.25); goal.armR[1] = Math.sin(t * 7) * 0.07; },
    type: (t) => { POSE.sit(); arms(-0.7, -0.9, 0.04); goal.elbowL[0] += Math.sin(t * 15) * 0.07; goal.elbowR[0] += Math.sin(t * 13 + 1) * 0.07; },
    sleep: (t) => { arms(0, -0.15, 0.1); set('body', Math.sin(t * 1.1) * 0.015); },
  };
  let tilt = 0;
  return {
    root, head: J.head,
    // seat：坐多高；snap：跳時間時直接擺好，不要慢慢飄過去
    update(w, t, dt, seat, snap) {
      for (const n of names) set(n); const pose = w.walking ? 'walk' : w.def.pose, lying = pose === 'sleep', sitting = seat > 0 && !w.walking, k = snap ? 1 : 1 - Math.exp(-dt * 11);
      POSE[pose](t, w); awake.visible = !lying; asleep.visible = lying;
      for (const n of names) { const r = J[n].rotation, g = goal[n]; r.set(r.x + (g[0] - r.x) * k, r.y + (g[1] - r.y) * k, r.z + (g[2] - r.z) * k); }
      J.hip.position.y += ((sitting ? (seat + 0.09) / s : HIP) - J.hip.position.y) * k;
      // 躺下是整個人往後倒 90 度，再往前挪半個身長，身體中心才會在床的中間
      tilt += ((lying ? 1 : 0) - tilt) * k; rig.rotation.x = (-PI / 2) * tilt; rig.position.set(0, 0.07 * tilt, (f.h / 2) * tilt);
      root.position.set(w.x, w.y, w.z); root.rotation.y = w.ry;
    },
  };
}
