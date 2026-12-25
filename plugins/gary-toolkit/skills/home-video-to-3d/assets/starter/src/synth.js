// 合成聲音的基本工具。只產生數字陣列，不碰 AudioContext，所以 node 也能量（scripts/check-sound.mjs）
export const RATE = 32000, TAU = Math.PI * 2;
let seed = 7;
export const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * (seed / 2147483647); };
export const white = () => rnd() * 2 - 1;
// 逐點畫出一段聲音：fn(第幾秒, 全長) → -1..1
export const paint = (dur, fn) => { const n = Math.floor(dur * RATE), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = fn(i / RATE, dur); return o; };
// 從 a 到 b 之間有聲音，頭尾各用 r 秒淡入淡出
export const bump = (t, a, b, r) => (t < a || t > b ? 0 : Math.min(1, (t - a) / r, (b - t) / r));
export const low = (hz) => { let y = 0; const k = 1 - Math.exp((-TAU * hz) / RATE); return (x) => (y += (x - y) * k); };
export const high = (hz) => { const l = low(hz); return (x) => x - l(x); };
export const osc = () => { let p = 0; return (hz) => Math.sin((p += (TAU * hz) / RATE)); };
// 頭尾交疊的循環音，接起來沒有「喀」一聲
export const loop = (dur, fn) => { const a = paint(dur + 0.3, fn), n = Math.floor(dur * RATE), m = a.length - n; for (let i = 0; i < m; i++) { const k = i / m; a[i] = a[i] * Math.sqrt(k) + a[n + i] * Math.sqrt(1 - k); } return a.slice(0, n); };
// 敲擊與撥弦：幾個會衰減的泛音相加。parts = [頻率倍數, 音量, 衰減速度]
export const strike = (hz, dur, parts) => paint(dur, (t, d) => parts.reduce((s, [k, a, q]) => s + (hz * k < RATE * 0.45 ? a * Math.sin(TAU * hz * k * t) * Math.exp(-q * t) : 0), 0) * Math.min(1, t / 0.002, (d - t) / 0.08));
