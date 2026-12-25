#!/usr/bin/env node
/**
 * 把居家巡視影片拆成「總覽圖」：每張圖是很多格畫面，左上角燒上影片時間。
 * agent 不能播放影片，但看得懂圖片；照著時間往下看，就能知道鏡頭從哪一間走到哪一間。
 *
 *   node video-sheets.mjs media/house.mp4                        整支，每 2 秒一格
 *   node video-sheets.mjs media/house.mp4 --every 1              整支，每 1 秒一格
 *   node video-sheets.mjs media/house.mp4 --from 1:24 --len 6    只看 1:24 起的 6 秒，每秒 3 格（看門口怎麼接）
 *
 * 圖存在影片旁邊的 sheets/<檔名>/（--out 可以改）。要有 ffmpeg 與 ffprobe。
 * 畫面拍得到家人與文件，輸出資料夾跟影片一樣不能進版本控制。
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readSync, readdirSync, rmSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2), opt = (name) => { const i = args.indexOf(`--${name}`); return i < 0 ? undefined : args[i + 1]; };
const die = (msg) => { console.error(`✗ ${msg}`); process.exit(1); };
const secs = (s) => { const n = String(s).split(':').reduce((a, x) => a * 60 + Number(x), 0); if (!Number.isFinite(n) || n < 0) die(`看不懂的時間：${s}（用 84 或 1:24）`); return n; };
const clock = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${(t % 60).toFixed(1).padStart(4, '0')}`;

const file = args[0];
if (!file || file.startsWith('--')) die('用法：node video-sheets.mjs <影片> [--every 秒] [--from 時間 --len 秒 --fps 每秒幾格] [--out 資料夾]');
if (!existsSync(file)) die(`找不到 ${file}`);
// 雲端硬碟沒有登入時，下載回來的是登入頁：HTTP 200、檔名也對，內容卻是網頁
{ const fd = openSync(file, 'r'), head = Buffer.alloc(512); readSync(fd, head, 0, 512, 0); closeSync(fd); if (/<!doctype html|<html/i.test(head.toString('latin1'))) die(`${file} 是網頁，不是影片。多半是下載時沒有登入，存到的是登入頁或「無法掃描病毒」的確認頁。請影片的主人自己下載`); }
for (const t of ['ffmpeg', 'ffprobe']) if (spawnSync(t, ['-version'], { stdio: 'ignore' }).error) die(`這台電腦沒有 ${t}。安裝 ffmpeg 後再跑一次`);

let info; try { info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' })); } catch { die(`${file} 打不開，可能沒有下載完整`); }
const v = info.streams?.[0]; if (!v) die(`${file} 裡沒有影像`);
// 手機直拍的影片存成橫的再加上旋轉標記，光看寬高會以為是橫拍
const turn = Math.abs(Number(v.side_data_list?.find((s) => s.rotation !== undefined)?.rotation ?? v.tags?.rotate ?? 0)) % 180 === 90;
const [W, H] = turn ? [v.height, v.width] : [v.width, v.height], total = Number(info.format.duration ?? v.duration), tall = H > W;

const from = secs(opt('from') ?? 0), dense = opt('len') !== undefined || opt('fps') !== undefined, len = Math.min(opt('len') === undefined ? Infinity : secs(opt('len')), total - from);
if (len <= 0) die(`影片只有 ${clock(total)}，--from 超過了`);
const every = dense ? 1 / Number(opt('fps') ?? 3) : Number(opt('every') ?? 2); if (!(every > 0)) die('--every 與 --fps 要是大於 0 的數字');
// 一張圖長邊不超過 2000 px：再大，讀圖時會被縮小，字和家具反而更不清楚
const [cols, rows, cell] = tall ? [5, 2, 400] : [4, 4, 480], per = cols * rows;

const out = path.join(opt('out') ?? path.join(path.dirname(file), 'sheets'), path.basename(file, path.extname(file))), tag = dense ? `from-${from}s-` : 'all-';
mkdirSync(out, { recursive: true }); for (const f of readdirSync(out)) if (f.startsWith(tag) && f.endsWith('.jpg')) rmSync(path.join(out, f));
// 先挑格子、再寫時間：寫的是那一格在原片裡真正的時間。改用 fps=1/2 濾鏡的話，挑到的畫面會跟標示差半個間隔
const pick = `select='isnan(prev_selected_t)+gt(floor(t/${every}+0.0001),floor(prev_selected_t/${every}+0.0001))'`;
const text = `drawtext=text='%{pts\\:hms\\:${from}}':x=6:y=6:fontsize=${Math.round(cell / 14)}:fontcolor=white:box=1:boxcolor=black@0.65:boxborderw=5`;
// 直通：有幾張就輸出幾張。預設會照每秒格數補張，總覽圖會多出重複的。新版叫 -fps_mode，舊版叫 -vsync
const run = (label, direct) => spawnSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(from), '-t', String(len), '-i', file, '-an', '-vf', [pick, `scale=${cell}:-2`, ...(label ? [text] : []), `tile=${cols}x${rows}:padding=4:color=white`].join(','), ...direct, '-q:v', '3', path.join(out, `${tag}%03d.jpg`)], { encoding: 'utf8' });
let r, labelled; const ways = [true, false].flatMap((label) => [['-fps_mode', 'passthrough'], ['-vsync', '0']].map((direct) => [label, direct])), said = [];
for (const [label, direct] of ways) { r = run(label, direct); labelled = label; if (r.status === 0) break; said.push(r.stderr.trim().split('\n').at(-1)); }
if (r.status !== 0) die(`ffmpeg 失敗：${said[0]}`);

const sheets = readdirSync(out).filter((f) => f.startsWith(tag) && f.endsWith('.jpg')).sort(); if (!sheets.length) die('沒有產生任何圖');
console.log(`${path.basename(file)}：${clock(total)}，${W}×${H}（${tall ? '直拍' : '橫拍'}），每 ${+every.toFixed(2)} 秒一格，一張 ${cols}×${rows} 格，由左到右、由上到下`);
sheets.forEach((f, i) => console.log(`${path.join(out, f)}  ${clock(from + i * per * every)} – ${clock(Math.min(from + len, from + (i + 1) * per * every))}`));
if (!labelled) console.log('（這個 ffmpeg 不能在圖上寫字，所以圖上沒有時間；用上面的範圍加上格子順序推算）');
