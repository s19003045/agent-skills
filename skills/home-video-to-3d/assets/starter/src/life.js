// 讓家人照作息過日子：時鐘、走路、就位、開關門。只算數字、不碰 three.js，
// 所以一整週可以在 node 裡幾秒鐘走完（scripts/check.mjs），不必開瀏覽器盯著看
import { ACTS, spotsOf } from './activities.js';
import { solids, BOUNDS, DOORS, FRONT } from './plan.js';
import { makeNav } from './nav.js';

const rad = (deg) => (deg * Math.PI) / 180;
const toward = (a, b, k) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return a + d * k; };

export function makeLife(family, { blocksOf, actAt }) {
  const nav = makeNav(solids(), BOUNDS), clock = { day: 0, min: 420, playing: true, rate: 1 };
  const people = family.map((f) => ({ ...f, x: 0, z: 0, ry: 0, y: 0, act: '', def: null, spot: null, path: [], walking: false, away: false, stride: 0, here: 0, far: 0, stuck: false }));
  const by = Object.fromEntries(people.map((w) => [w.id, w]));
  const doors = Object.fromEntries(DOORS.filter((d) => d.name).map((d) => [d.name, { ...d, open: false }]));

  // 公用的位置先到先用
  function claim(w, def) {
    const list = spotsOf(def, w.id), used = people.filter((o) => o !== w && o.def === def).map((o) => o.spot);
    return list.find((s) => !used.includes(s)) ?? list[0];
  }
  function begin(w, act, snap) {
    if (w.act === act && !snap) return;
    const old = w.spot, wasAway = w.away, def = ACTS[act];
    Object.assign(w, { act, def, spot: claim(w, def), away: false, here: 0 });
    const [x, z, ax, az, deg] = w.spot;
    if (snap || !old) { Object.assign(w, { x, z, y: def.y ?? 0, ry: rad(deg), walking: false, path: [], away: def.kind === 'out', here: 99, stuck: false }); return; } // 跳時間：每一項都要直接就位，漏掉高度的話睡覺的人會有一瞬間陷在床裡
    if (!w.walking && old[0] === x && old[1] === z) return; // 原地換一件事做
    if (wasAway) [w.x, w.z] = FRONT.out;
    // 走到一半改變主意就從現在的位置出發；否則先退回原本那個位置的出入點，才不會穿過桌子
    const start = wasAway ? FRONT.in : w.walking ? [w.x, w.z] : [old[2], old[3]], mid = nav.path(...start, ax, az);
    w.path = [...(mid ?? [start, [ax, az]]), [x, z]]; w.walking = true; w.stuck = !mid;
    w.far = w.path.reduce(([d, px, pz], [qx, qz]) => [d + Math.hypot(qx - px, qz - pz), qx, qz], [0, w.x, w.z])[0];
  }
  const sync = (snap) => { if (snap) for (const w of people) w.def = w.spot = null; for (const w of people) begin(w, actAt(w.id, clock.day, clock.min).act, snap); };
  function seek(day, min) { const jump = day !== clock.day || Math.abs(min - clock.min) > 6; clock.day = day; clock.min = Math.max(0, Math.min(1439.9, min)); sync(jump); }

  // 窗簾這類會留下結果的東西，由「當天到現在為止最近一次的動作」推算，不另外記狀態；
  // 這樣拖時間軸、換星期幾，看到的一定是對的。人還在走過去時先不動，才不會自己先打開
  const draws = [0, 1, 2, 3, 4, 5, 6].map((d) => family.flatMap((f) => blocksOf(f.id, d).filter((b) => ACTS[b.act].curtain).map((b) => ({ ...b, id: f.id, room: ACTS[b.act].curtain[0], open: ACTS[b.act].curtain[1] }))).sort((a, b) => a.from - b.from));
  const coming = (e) => actAt(e.id, clock.day, clock.min).act === e.act && (by[e.id].act !== e.act || by[e.id].walking);
  const curtainOpen = (room) => {
    const today = draws[clock.day].filter((e) => e.room === room);
    if (!today.length) return clock.min >= 420 && clock.min < 1110; // 作息裡沒有人負責的窗簾，白天自己開、傍晚自己關
    return today.reduce((on, e) => (e.from <= clock.min && !coming(e) ? e.open : on), false);
  };

  // 快轉或事情很短時走快一點，否則人永遠在路上；1 倍速最快每秒 1.9 公尺，快轉時 8 公尺
  const hurry = (w) => { const b = actAt(w.id, clock.day, clock.min); return Math.min(clock.rate > 1 ? 8 : 1.9, (w.far * clock.rate) / (0.5 * (b.to - b.from))); };
  function update(dt) {
    if (clock.playing) { clock.min += dt * clock.rate; if (clock.min >= 1440) { clock.min -= 1440; clock.day = (clock.day + 1) % 7; } }
    sync(false);
    const pace = clock.playing ? Math.min(4.2, Math.max(1, clock.rate ** 0.62)) : 1, k = 1 - Math.exp(-dt * 11);
    for (const w of people) {
      if (w.away) continue;
      let face = rad(w.spot[4]);
      if (w.walking) {
        let left = Math.max(1.15 * pace, clock.playing ? hurry(w) : 0) * dt; w.stride += Math.min(left / (0.62 * w.h), dt * 5) * Math.PI;
        while (left > 0 && w.path.length) {
          const [gx, gz] = w.path[0], dx = gx - w.x, dz = gz - w.z, d = Math.hypot(dx, dz);
          if (d > 0.02) face = Math.atan2(dx, dz);
          if (d <= left) { w.x = gx; w.z = gz; left -= d; w.path.shift(); } else { w.x += (dx / d) * left; w.z += (dz / d) * left; left = 0; }
        }
        if (!w.path.length) { w.walking = false; face = rad(w.spot[4]); if (w.def.kind === 'out') { w.away = true; continue; } }
      }
      w.here = w.walking ? 0 : w.here + dt * pace;
      w.ry = toward(w.ry, face, k); w.y += ((w.walking ? 0 : w.def.y ?? 0) - w.y) * k;
    }
    // 有人走近門就開，走遠再關；有人在裡面洗澡時關著
    for (const d of Object.values(doors)) {
      const busy = people.some((w) => !w.away && !w.walking && w.def.shut === d.name);
      d.open = !busy && people.some((w) => !w.away && w.walking && Math.hypot(w.x - d.x, w.z - d.z) < (d.open ? 1.25 : 0.95));
    }
  }
  const textOf = (w) => (w.away ? w.def.text : w.act);
  const seatOf = (w) => w.def.seats?.[w.def.by ? w.id : w.def.spots.indexOf(w.spot)] ?? w.def.seat ?? 0;
  sync(true);
  return { clock, people, by, doors, nav, seek, update, curtainOpen, textOf, seatOf };
}
