// 配樂：整首用 Web Audio 現場合成，沒有音檔、沒有授權問題。旋律是為這個骨架寫的，可以整段換掉。
// 同一首曲子跟著畫面裡的時刻換樂器與速度
import { RATE, rnd, strike } from './synth.js';

const midi = (s) => { const [, n, sharp, o] = s.match(/^([A-G])(#?)(\d)$/); return 12 * (+o + 1) + { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[n] + (sharp ? 1 : 0); };
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const CHORD = { C: [48, 55, 60, 64, 67], Am: [45, 57, 60, 64, 69], F: [41, 57, 60, 65, 69], G: [43, 55, 59, 62, 67] }; // [低音, 由低到高四個音]
// 每小節：[和弦, 旋律]。旋律寫成「音:拍數」，- 是休止，加起來一定是 4 拍
export const SONG = [
  ['C', 'E5:1 G5:.5 E5:.5 D5:1 C5:1'], ['Am', 'A4:.5 C5:.5 D5:1 C5:1 -:1'], ['F', 'A4:1 C5:.5 D5:.5 F5:1 D5:1'], ['G', 'D5:2.5 -:1.5'],
  ['C', 'E5:.5 D5:.5 E5:1 G5:1 A5:1'], ['Am', 'G5:1 E5:.5 D5:.5 C5:1 -:1'], ['F', 'A4:.5 C5:.5 D5:1 E5:.5 D5:.5 C5:1'], ['C', 'C5:3 -:1'],
];
const MOODS = { morning: { bpm: 84, lead: 'bell' }, day: { bpm: 92, lead: 'marimba' }, dusk: { bpm: 78, lead: 'guitar' }, night: { bpm: 64, lead: 'box', up: 12 } };
export const moodAt = (min) => (min < 300 || min >= 1140 ? 'night' : min < 600 ? 'morning' : min < 1020 ? 'day' : 'dusk');
const VOICE = {
  guitar: (f) => strike(f, 1.8, [1, 2, 3, 4, 5, 6].map((n) => [n, 0.8 / n ** 1.3, 1.6 + n * 0.8])),
  marimba: (f) => strike(f, 1.1, [[1, 1, 4.5], [3.93, 0.2, 13], [9.2, 0.04, 32]]),
  box: (f) => strike(f, 2.4, [[1, 1, 1.9], [2, 0.12, 3], [5.4, 0.06, 8]]),
  bell: (f) => strike(f, 1.6, [[1, 1, 2.6], [2, 0.3, 4], [3, 0.08, 7]]),
  bass: (f) => strike(f, 1.6, [[1, 1, 2], [2, 0.3, 3.4]]),
};

// bar(t, 時刻)：排好一小節並回傳它有幾秒。正式播放與離線檢查用同一套
export function band(ctx, out) {
  const store = new Map(), gains = {}; let at = 0;
  for (const [k, g] of Object.entries({ lead: 0.34, chord: 0.13, bass: 0.24 })) { gains[k] = ctx.createGain(); gains[k].gain.value = g; gains[k].connect(out); }
  const note = (voice, m, to, t, g) => {
    const key = voice + m; let b = store.get(key); if (!b) { const d = VOICE[voice](hz(m)); b = ctx.createBuffer(1, d.length, RATE); b.copyToChannel(d, 0); store.set(key, b); }
    const s = ctx.createBufferSource(), a = ctx.createGain(); s.buffer = b; a.gain.value = g; s.connect(a); a.connect(gains[to]); s.start(Math.max(0, t));
  };
  return {
    bar(t, min) {
      const M = MOODS[moodAt(min)], beat = 60 / M.bpm, [chord, tune] = SONG[at++ % SONG.length], c = CHORD[chord];
      const when = (eighth) => t + (eighth + (eighth % 2 === 1 ? 0.12 : 0)) * beat * 0.5 + rnd(-0.006, 0.006); // 反拍晚一點點，聽起來才不像機器
      note('bass', c[0], 'bass', when(0), 1); note('bass', c[0], 'bass', when(4), 0.6);
      [[1, 2], [2, 3], [3, 1], [5, 4], [6, 2], [7, 3]].forEach(([e, k]) => note('guitar', c[k], 'chord', when(e), rnd(0.7, 1)));
      let e = 0; for (const part of tune.split(' ')) { const [n, l] = part.split(':'); if (n !== '-') note(M.lead, midi(n) + (M.up ?? 0), 'lead', when(e), rnd(0.8, 1)); e += l * 2; }
      return 4 * beat;
    },
  };
}
