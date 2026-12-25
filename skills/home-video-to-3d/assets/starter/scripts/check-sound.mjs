#!/usr/bin/env node
// agent 聽不到聲音，只能量。這支把每個音效算出來，列出音量、亮度（能量重心，Hz）與起音（從無到最大聲，毫秒），
// 再模擬幾個人同時做一樣的事，確認有輪流發聲。數字正常不等於好聽，最後一定要請人聽。
import { RATE } from '../src/synth.js';
import { LOOP, HIT, SOUND, makeTurns } from '../src/sfx.js';
import { SONG } from '../src/music.js';

const db = (x) => 20 * Math.log10(Math.max(x, 1e-6));
export function measure(d) {
  let peak = 0, sum = 0, broken = false; for (const x of d) { peak = Math.max(peak, Math.abs(x)); sum += x * x; broken ||= !Number.isFinite(x); }
  // 亮度：越低聽起來越悶、越柔
  const N = 1024, pow = new Float64Array(N / 2); for (let s = 0; s + N <= d.length || s === 0; s += Math.max(N, Math.floor(d.length / 24))) for (let k = 1; k < N / 2; k += 2) { let a = 0, b = 0; for (let i = 0; i < N; i++) { const w = (d[s + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)), q = (2 * Math.PI * k * i) / N; a += w * Math.cos(q); b += w * Math.sin(q); } pow[k] += a * a + b * b; }
  let e = 0, m = 0; pow.forEach((x, k) => { e += x; m += x * k; });
  const W = 160, env = []; for (let i = 0; i < d.length; i += W) { let q = 0; for (let j = i; j < Math.min(d.length, i + W); j++) q += d[j] ** 2; env.push(q); }
  return { broken, peak, rms: Math.sqrt(sum / d.length), bright: Math.round(((m / e) * RATE) / N), attack: Math.round((env.indexOf(Math.max(...env)) * W * 1000) / RATE) };
}
// 幾個人同時做同一件事 60 秒：總共響幾次、最短隔多久
export function crowded(people, range, seconds = 60) {
  const due = makeTurns(), hits = []; for (let t = 0; t < seconds; t += 1 / 60) for (let i = 0; i < people; i++) if (due(`p${i}`, 'x', people, range, t)) hits.push(t);
  return { hits: hits.length, gap: Math.min(...hits.slice(1).map((t, i) => t - hits[i])) };
}

const bad = [], rows = [];
for (const [set, long] of [[LOOP, true], [HIT, false]]) for (const [name, [make, level]] of Object.entries(set)) {
  const r = measure(make()), out = db(r.peak * level); if (r.broken) bad.push(`${name} 算出壞掉的數值`); if (out > 0) bad.push(`${name} 會破音（${out.toFixed(1)} dBFS）`); if (out < -45) bad.push(`${name} 幾乎聽不到（${out.toFixed(1)} dBFS）`);
  rows.push({ 聲音: name, 種類: long ? '持續' : '單次', 峰值dBFS: +out.toFixed(1), 亮度Hz: r.bright, 起音ms: long ? '' : r.attack });
}
for (const [pose, s] of Object.entries(SOUND)) { if (s.loop && !LOOP[s.loop]) bad.push(`${pose} 用了不存在的聲音 ${s.loop}`); if (s.beat && !HIT[s.beat[0]]) bad.push(`${pose} 用了不存在的聲音 ${s.beat[0]}`); }
SONG.forEach(([, tune], i) => { const beats = tune.split(' ').reduce((s, p) => s + +p.split(':')[1], 0); if (Math.abs(beats - 4) > 1e-6) bad.push(`配樂第 ${i + 1} 小節是 ${beats} 拍，不是 4 拍`); });
const one = crowded(1, [2, 3.5]), three = crowded(3, [2, 3.5]);
if (three.hits > one.hits * 1.4 || three.gap < 1.9) bad.push(`三個人同時做同一件事時沒有輪流發聲：一個人 ${one.hits} 次、三個人 ${three.hits} 次，最短間隔 ${three.gap.toFixed(2)} 秒`);
if (process.argv.includes('--table') || bad.length) console.table(rows);
if (bad.length) { console.error(bad.map((m) => `✗ ${m}`).join('\n')); process.exit(1); }
console.log(`✓ 聲音檢查通過：${rows.length} 種音效；三個人同時做同一件事，60 秒響 ${three.hits} 次（一個人 ${one.hits} 次），最短隔 ${three.gap.toFixed(1)} 秒。加 --table 看每個聲音的數字`);
