// 聲音總開關。瀏覽器規定要先有點擊或按鍵才能出聲，所以第一次操作畫面時才開始；選過的設定會記住
import { band } from './music.js';
import { effects } from './sfx.js';

const KEY = 'home-3d-sound', NEXT = { all: 'fx', fx: 'off', off: 'all' };
export function makeAudio(life, onChange) {
  let ctx = null, music, song, fx, master, timer = 0, next = 0, tail = 0, sleep = 0, state = 'off', keep = 'all';
  try { keep = localStorage.getItem(KEY) ?? 'all'; } catch { /* 直接用檔案開啟時，有些瀏覽器不能存 */ } if (!NEXT[keep]) keep = 'all';
  const ramp = (p, v, s) => { const t = ctx.currentTime; p.cancelScheduledValues(t); p.setValueAtTime(p.value, t); p.linearRampToValueAtTime(v, t + s); };
  function build() {
    ctx = new (window.AudioContext ?? window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = 0;
    const lid = ctx.createDynamicsCompressor(); lid.threshold.value = -6; lid.ratio.value = 12; master.connect(lid); lid.connect(ctx.destination); // 很多聲音疊在一起也不會破音
    music = ctx.createGain(); music.gain.value = 0; music.connect(master); song = band(ctx, music);
    const noise = ctx.createGain(); noise.gain.value = 2.4; noise.connect(master); fx = effects(ctx, noise, life); // 從上空看時離每個人都遠，不放大就聽不到
  }
  // 音符先排好接下來一秒，畫面忙的時候音樂才不會斷
  function tick() { if (state !== 'all' || ctx.state !== 'running') return; if (next < ctx.currentTime + 0.02) next = ctx.currentTime + 0.12; while (next < ctx.currentTime + 1) { next += song.bar(next, life.clock.min); tail = next; } }
  async function set(to, save = true) {
    if (save) { keep = to; try { localStorage.setItem(KEY, to); } catch { /* 同上 */ } }
    if (to === 'off') { if (state !== 'off') { clearInterval(timer); ramp(master.gain, 0, 0.3); sleep = setTimeout(() => ctx.suspend(), 380); } state = 'off'; onChange(state); return; }
    if (!ctx) build(); clearTimeout(sleep); const was = state; state = to;
    if (ctx.state !== 'running') await Promise.race([ctx.resume(), new Promise((r) => setTimeout(r, 400))]); if (state !== to) return;
    if (ctx.state !== 'running') { state = 'off'; return; } // 瀏覽器還不准出聲，等下一次點擊
    if (was === 'off') { ramp(master.gain, 0.9, 0.8); clearInterval(timer); timer = setInterval(tick, 200); }
    ramp(music.gain, to === 'all' ? 0.42 : 0, 0.6); next = Math.max(ctx.currentTime + 0.12, tail); tick(); onChange(state);
  }
  const wake = (e) => { if (e.code === 'KeyM' || e.target?.closest?.('#sound')) return; if (state === 'off' && keep !== 'off') set(keep, false); };
  for (const k of ['pointerup', 'click', 'keydown']) addEventListener(k, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (state !== 'off') document.hidden ? ctx.suspend() : ctx.resume(); }); // 切到別的分頁就安靜
  return { next: () => set(state === 'off' && keep !== 'off' ? keep : NEXT[state]), update: (listen, jumped) => { if (state !== 'off' && ctx.state === 'running') fx.update(listen, jumped); }, get state() { return state; }, get asleep() { return state === 'off' && keep !== 'off'; }, get ctx() { return ctx; }, get master() { return master; } };
}
