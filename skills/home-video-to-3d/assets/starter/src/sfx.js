// 生活音效：照每個人正在做的事發聲，離鏡頭越近越清楚
import { RATE, rnd, white, paint, bump, low, high, osc, loop } from './synth.js';

// 持續的聲音與一下一下的聲音：[產生方式, 音量]
export const LOOP = {
  shower: [() => { const l = low(5200), h = high(700); return loop(3, () => h(l(white()))); }, 0.16],
  tap: [() => { const l = low(3200), h = high(500); return loop(3, () => h(l(white())) * 0.7); }, 0.13],
  sizzle: [() => { const h = high(2600), l = low(7500); let c = 0; return loop(3, () => { if (rnd() < 0.0022) c = rnd(0.5, 1.6); c *= 0.994; return h(l(white())) * (0.32 + c); }); }, 0.12],
};
export const HIT = {
  page: [() => { const l = low(4200), h = high(900); return paint(0.42, (t, d) => h(l(white())) * (bump(t, 0, 0.2, 0.09) * 0.6 + bump(t, 0.17, d, 0.1))); }, 0.17],
  pen: [() => { const h = high(2200), l = low(6000); return paint(0.16, (t, d) => h(l(white())) * Math.sin((Math.PI * t) / d)); }, 0.14],
  key: [() => { const h = high(1500), a = osc(); return paint(0.035, (t) => (h(white()) * 0.7 + a(420) * 0.35) * Math.exp(-t * 150) * Math.min(1, t / 0.001)); }, 0.13],
  clink: [() => { const a = osc(), b = osc(); return paint(0.3, (t) => (a(2150) + b(3480) * 0.6) * 0.5 * Math.exp(-t * 26) * Math.min(1, t / 0.001)); }, 0.13],
  step: [() => { const a = osc(), l = low(900); return paint(0.12, (t) => (a(95 - 200 * t) * 0.8 + l(white()) * 0.8) * Math.exp(-t * 42) * Math.min(1, t / 0.004)); }, 0.17],
  // 布料要悶、要慢：濾掉尖的高頻、慢慢淡入。高頻多又起音快的雜訊，聽的人只會覺得是不知名的「刷刷」
  cloth: [() => { const l = low(850), l2 = low(1000), h = high(170), body = low(210); return paint(0.75, (t) => { const x = white(); return h(l2(l(x))) * (bump(t, 0, 0.42, 0.18) + bump(t, 0.3, 0.75, 0.2) * 0.7) * 2 + body(x) * bump(t, 0.1, 0.5, 0.16) * 0.9; }); }, 0.17],
  door: [() => { const a = osc(), l = low(700); return paint(0.3, (t) => (a(118) * 0.9 + l(white()) * 0.9) * Math.exp(-t * 26) * Math.min(1, t / 0.002)); }, 0.24],
  tok: [() => { const a = osc(), b = osc(); return paint(0.09, (t) => (a(860) * 0.8 + b(1390) * 0.3) * Math.exp(-t * 70) * Math.min(1, t / 0.001)); }, 0.11],
};
// 姿勢 → 聲音。beat = [聲音, 最短間隔, 最長間隔]（秒）
export const SOUND = {
  wash: { loop: 'tap' }, cook: { loop: 'sizzle', beat: ['clink', 1.2, 3] }, eat: { beat: ['clink', 0.9, 2.8] }, read: { beat: ['page', 7, 15] },
  write: { beat: ['pen', 0.3, 0.9] }, type: { beat: ['key', 0.09, 0.3] }, reach: { beat: ['cloth', 1.8, 3] },
};

// 幾個人同時做一樣的事時輪流發聲：人越多，每個人隔越久，加起來和一個人差不多。
// 沒有這一層，三個人一起摺衣服就會變成分不出是什麼的一片雜音
export function makeTurns(random = rnd) {
  const wait = new Map(), held = new Map();
  return (id, kind, crowd, [min, max], now) => {
    const key = `${id}|${kind}`; if (!wait.has(key)) wait.set(key, now + random(0.2, 0.8));
    if (now < wait.get(key)) return false;
    const h = held.get(kind); if (h && h.id !== id && now < h.until) { wait.set(key, h.until + random(0, 0.4)); return false; }
    wait.set(key, now + random(min, max) * crowd); held.set(kind, { id, until: now + min }); return true;
  };
}

export function effects(ctx, out, life) {
  const store = new Map(), loops = new Map(), was = new Map(); let turns = makeTurns(), hear = () => [0, 0], busy = 0;
  const buffer = (name, make) => { if (!store.has(name)) { const d = make(), b = ctx.createBuffer(1, d.length, RATE); b.copyToChannel(d, 0); store.set(name, b); } return store.get(name); };
  const chain = (buf, g, pan) => { const s = ctx.createBufferSource(), a = ctx.createGain(), p = ctx.createStereoPanner(); s.buffer = buf; a.gain.value = g; p.pan.value = pan; s.connect(a); a.connect(p); p.connect(out); return { s, a, p }; };
  function play(name, g = 1, pan = 0, rate = 1) { const [make, level] = HIT[name]; if (g * level < 0.002 || busy > 14) return; const { s, p } = chain(buffer(name, make), g * level, pan); s.playbackRate.value = rate; busy++; s.onended = () => { busy--; p.disconnect(); }; s.start(); }
  const at = (name, x, z, k = 1) => { const [g, pan] = hear(x, z); play(name, g * k, pan, rnd(0.94, 1.06)); };
  const changed = (key, v) => { const old = was.get(key); was.set(key, v); return old !== undefined && old !== v; };
  return {
    play,
    // listen(x, z) → [多大聲 0..1, 偏左右 -1..1]；jumped：剛跳時間，這時的變化不是真的發生，不要出聲
    update(listen, jumped) {
      hear = listen; const now = ctx.currentTime, want = new Map(), crowd = {};
      const add = (k, x, z) => { const [g, pan] = hear(x, z); if (!want.has(k) || want.get(k)[0] < g) want.set(k, [g, pan]); };
      const still = life.people.filter((w) => !w.away && !w.walking && w.here > 0.4);
      for (const w of still) { const k = SOUND[w.def.pose]?.beat?.[0]; if (k) crowd[k] = (crowd[k] ?? 0) + 1; }
      for (const w of still) { const s = SOUND[w.def.pose]; if (w.def.hidden) add('shower', w.x, w.z); if (s?.loop) add(s.loop, w.x, w.z); if (s?.beat && turns(w.id, s.beat[0], crowd[s.beat[0]], s.beat.slice(1), now)) at(s.beat[0], w.x, w.z); }
      for (const w of life.people) if (changed(`s${w.id}`, Math.floor(w.stride / Math.PI)) && w.walking && !jumped) at('step', w.x, w.z, 0.42); // 腳步各走各的，不用輪流
      for (const d of Object.values(life.doors)) if (changed(d.name, d.open) && !jumped) at('door', d.x, d.z, 0.7);
      for (const [k, [g, pan]] of want) { let l = loops.get(k); if (!l) { l = chain(buffer(k, LOOP[k][0]), 0, pan); l.s.loop = true; l.s.start(); loops.set(k, l); } l.idle = 0; l.a.gain.setTargetAtTime(g * LOOP[k][1], now, 0.18); l.p.pan.setTargetAtTime(pan, now, 0.15); }
      for (const [k, l] of loops) if (!want.has(k)) { if (!l.idle) { l.idle = now; l.a.gain.setTargetAtTime(0, now, 0.18); } else if (now - l.idle > 1.5) { l.s.stop(); l.p.disconnect(); loops.delete(k); } }
    },
  };
}
