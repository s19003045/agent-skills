#!/usr/bin/env node
// 不開瀏覽器就能做的檢查：資料有沒有寫錯、門口通不通、每個位置走不走得到，再把一整週真的走一遍。
// 用法：node scripts/check.mjs          全部
//       node scripts/check.mjs --quick  不走整週，改資料時快速看
//       node scripts/check.mjs --house  只看房子（剛換平面圖、活動位置還沒搬過來時用）
import { existsSync, readFileSync } from 'node:fs';
import { FAMILY, WEEK } from '../src/family.js';
import { DAYS, timetable, toText } from '../src/schedule.js';
import { ACTS, spotsOf } from '../src/activities.js';
import { DOORS, ROOMS, CURTAINS, FURNITURE, FRONT, WALLS, roomAt, solids, BOUNDS } from '../src/plan.js';
import { makeNav } from '../src/nav.js';
import { makeLife } from '../src/life.js';

const table = timetable(WEEK), { blocksOf, actAt } = table, NAME = Object.fromEntries(FAMILY.map((f) => [f.id, f.name]));
const bad = new Set(), need = (ok, msg) => { if (!ok) bad.add(msg); }, CLOSE = 0.4; // 兩個人站得比這個近（公尺）就會疊在一起
const stop = () => { if (bad.size) { console.error([...bad].slice(0, 40).map((m) => `✗ ${m}`).join('\n')); if (bad.size > 40) console.error(`…還有 ${bad.size - 40} 項`); process.exit(1); } };

// ---- 房子：門口要通，每個位置都要能從大門走到 ----
const walls = solids(), nav = makeNav(walls, BOUNDS), front = FRONT.in, houseOnly = process.argv.includes('--house');
for (const d of DOORS) need(nav.dist(d.x, d.z) > nav.r, `${d.name ?? '沒有門扇的開口'}（${d.x.toFixed(2)}, ${d.z.toFixed(2)}）被擋住了`);
for (const r of ROOMS) { need(nav.path(...front, r.eye[0], r.eye[1]), `從大門走不到${r.name}的站位`); need(roomAt(r.eye[0], r.eye[1]) === r.id, `${r.name}的站位不在${r.name}裡`); }
// 畫面的程式要用到 three.js，node 不能直接載入，所以從原始碼讀出有哪些名字。寫錯名字時打包會過，一開網頁才整個壞掉
const names = (file, from, to, line) => { const s = readFileSync(new URL(file, import.meta.url), 'utf8'), i = s.indexOf(from), found = i < 0 ? [] : [...s.slice(i, s.indexOf(to, i)).matchAll(line)].map((m) => m[1]); need(found.length, `${file} 裡讀不到「${from}」的內容，寫法改過了？`); return new Set(found); };
const kinds = names('../src/house.js', 'const MAKE = {', '\n};', /^ {2}(\w+): /gm), poses = names('../src/people.js', 'const POSE = {', '\n  };', /^ {4}(\w+): /gm);
for (const f of FURNITURE) need(kinds.has(f.kind), `家具「${f.kind}」在 house.js 的 MAKE 裡沒有。現有：${[...kinds].join('、')}`);
for (const c of CURTAINS) {
  need(ROOMS.some((r) => r.id === c.room), `窗簾的房間「${c.room}」不存在`);
  const side = Math.abs(c.ry) === 90, [along, across] = side ? [c.z, c.x] : [c.x, c.z];
  need(WALLS.some((w) => (w.axis === 'z') === side && Math.abs(w.at - across) < 0.35 && w.open.some((o) => o.kind === 'window' && along > o.from && along < o.to)), `${c.room} 的窗簾（${c.x}, ${c.z}）旁邊沒有窗戶，換過平面圖後忘了搬？`);
}
if (houseOnly) { stop(); console.log(`✓ 房子檢查通過：${ROOMS.length} 個房間、${DOORS.length} 個門口都走得到。活動位置還沒檢查`); process.exit(0); }
for (const [act, def] of Object.entries(ACTS)) {
  need(poses.has(def.pose), `「${act}」的姿勢「${def.pose}」在 people.js 的 POSE 裡沒有。現有：${[...poses].join('、')}`);
  if (def.curtain) need(CURTAINS.some((c) => c.room === def.curtain[0]), `「${act}」要拉的窗簾（${def.curtain[0]}）在 plan.js 的 CURTAINS 裡沒有`);
  if (def.pose === 'sleep') for (const s of def.by ? Object.values(def.by) : def.spots) { const bed = FURNITURE.find((f) => f.kind === 'bed' && Math.hypot(f.x - s[0], f.z - s[1]) < 0.9); need(!bed || (bed.ry - s[4]) % 360 === 0, `「${act}」（${s[0]}, ${s[1]}）面向 ${s[4]} 度，床是 ${bed?.ry} 度，會頭腳顛倒`); }
}
for (const [act, def] of Object.entries(ACTS)) for (const s of def.by ? Object.values(def.by) : def.spots) {
  if (def.kind === 'out') continue;
  need(nav.dist(s[2], s[3]) > nav.r, `「${act}」的出入點（${s[2]}, ${s[3]}）卡在牆或家具裡`);
  need(nav.path(...front, s[2], s[3]), `從大門走不到「${act}」（${s[2]}, ${s[3]}）`);
}

// ---- 作息：活動名稱、順序、位置夠不夠、有沒有人疊在一起 ----
for (const { id, name } of FAMILY) {
  need(WEEK[id]?.length === 7, `${name}的作息不是 7 天`);
  WEEK[id]?.forEach((day, d) => { need(day[0][0] === '00:00', `週${DAYS[d]} ${name}：第一行不是 00:00`); for (const [t, act] of day) { need(ACTS[act], `週${DAYS[d]} ${t} ${name}：沒有「${act}」這個活動`); if (ACTS[act]) need(spotsOf(ACTS[act], id).length, `週${DAYS[d]} ${t}：「${act}」沒有替${name}設定位置`); } });
}
stop();
for (let d = 0; d < 7; d++) {
  const told = new Set(); // 同一件事一天只報一次，不要每分鐘報一行
  for (const { id, name } of FAMILY) for (const b of blocksOf(id, d)) need(b.to > b.from, `週${DAYS[d]} ${name}「${b.act}」${toText(b.from)} 的時間順序有誤`);
  for (let m = 0; m < 1440; m++) {
    const now = FAMILY.map(({ id }) => ({ id, act: actAt(id, d, m).act })).filter((w) => ACTS[w.act].kind !== 'out'), when = `週${DAYS[d]} ${toText(m)}`;
    for (const w of now) if (ACTS[w.act].spots) { const n = now.filter((o) => ACTS[o.act] === ACTS[w.act]).length; if (n > ACTS[w.act].spots.length && !told.has(w.act)) { told.add(w.act); need(false, `${when} 起：「${w.act}」有 ${n} 個人，只有 ${ACTS[w.act].spots.length} 個位置`); } }
  }
}
stop();

// ---- 使用者特別交代過的習慣（scripts/habits.mjs，不進公開版）----
if (existsSync(new URL('./habits.mjs', import.meta.url))) {
  const start = (id, d, act) => blocksOf(id, d).find((b) => b.act === act)?.from, tool = { start, at: (id, d, min) => actAt(id, d, min).act, weekdays: [0, 1, 2, 3, 4], week: [0, 1, 2, 3, 4, 5, 6] };
  for (const [what, ok] of (await import('./habits.mjs')).default) need(ok(tool), `交代過的習慣不成立了：${what}`);
  stop();
}

// 躺著的人佔的是一整個身長，不是一個點。只量中心的話，坐在別人腿上也會通過
const body = (w) => (w.def.pose === 'sleep' ? [-0.5, -0.25, 0, 0.25, 0.5].map((k) => [w.x + Math.sin((w.spot[4] * Math.PI) / 180) * w.h * k, w.z + Math.cos((w.spot[4] * Math.PI) / 180) * w.h * k]) : [[w.x, w.z]]);
const apart = (a, b) => Math.min(...body(a).flatMap(([x, z]) => body(b).map(([p, q]) => Math.hypot(x - p, z - q))));

// ---- 把一整週走一遍 ----
export function walkDay(day, rate = 1) {
  const life = makeLife(FAMILY, table), c = life.clock, dt = rate > 1 ? 0.02 : 0.1, got = new Set(), out = { stuck: new Set(), late: [], near: new Map(), curtains: {}, longest: 0 }, was = {};
  c.rate = rate; life.seek(day, 0.05);
  while (c.day === day && c.min < 1439.6) {
    life.update(dt);
    for (const w of life.people) {
      const b = actAt(w.id, day, c.min), key = `${toText(b.from)} ${w.name}「${b.act}」`, took = c.min - b.from;
      if (w.walking && w.stuck) out.stuck.add(key);
      if (w.act === b.act && !w.walking && !got.has(key)) { got.add(key); if (b.from) { out.longest = Math.max(out.longest, took); if (took / (b.to - b.from) > 0.8) out.late.push(`${key} 走了 ${took.toFixed(1)} 分，只有 ${b.to - b.from} 分`); } }
    }
    const here = life.people.filter((w) => !w.away && !w.walking);
    here.forEach((a, i) => here.slice(i + 1).forEach((b) => { const m = apart(a, b), k = `${a.name}「${a.act}」和${b.name}「${b.act}」`; if (m < CLOSE && !out.near.has(k)) out.near.set(k, `${toText(c.min)} ${k}只差 ${m.toFixed(2)} 公尺`); }));
    for (const { room } of CURTAINS) { const on = life.curtainOpen(room); if (room in was && on !== was[room]) (out.curtains[room] ??= []).push(`${toText(c.min)} ${on ? '開' : '關'}`); was[room] = on; }
  }
  out.missed = FAMILY.flatMap((f) => blocksOf(f.id, day).map((b) => `${toText(b.from)} ${f.name}「${b.act}」`)).filter((k) => !got.has(k));
  return out;
}
if (!process.argv.includes('--quick')) {
  let longest = 0;
  for (const rate of [1, 4]) for (let d = 0; d < 7; d++) {
    const r = walkDay(d, rate), at = `${rate} 倍速 週${DAYS[d]}`; longest = Math.max(longest, rate === 1 ? r.longest : 0);
    for (const k of r.stuck) need(false, `${at} ${k}：走不到`);
    for (const k of r.missed) need(false, `${at} ${k}：整段時間都沒有走到位置`);
    for (const k of r.late) need(false, `${at} ${k}：來不及做`);
    for (const k of r.near.values()) need(false, `${at} ${k}`);
    // 一天開關各一次；同一刻開了又關，代表交接時的狀態沒有接好
    for (const [room, l] of Object.entries(r.curtains)) need(l.length <= 2, `${at} ${room} 的窗簾開關了 ${l.length} 次：${l.join('、')}`);
  }
  stop();
  console.log(`✓ 一整週走完：1 倍與 4 倍速都沒有人卡住、錯過或疊在一起；走最久的一段 ${longest.toFixed(1)} 分鐘（1 倍速的 1 分鐘＝真實 1 秒）`);
}
console.log(`✓ 資料檢查通過：${FAMILY.length} 人 × 7 天、${ROOMS.length} 個房間、${DOORS.length} 個門口`);
