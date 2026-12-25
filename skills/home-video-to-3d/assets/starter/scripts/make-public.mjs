#!/usr/bin/env node
// 產生可以公開的版本，寫到 public-repo/（另一個儲存庫）：換掉名字與作息、掃描有沒有殘留的私人資料。
// 用法：node scripts/make-public.mjs          產生並掃描
//       node scripts/make-public.mjs --scan   只掃描（打包之後再跑一次，連 dist/ 一起掃）
// 換掉什麼寫在 public-edition/rules.mjs。只要有一項不對就以結束碼 1 停下來。
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), OUT = path.join(ROOT, 'public-repo'), load = (f) => import(pathToFileURL(path.join(ROOT, f)).href);
const rules = (await load('public-edition/rules.mjs')).default, mine = await load('src/family.js');
const fail = (lines) => { console.error(lines.map((l) => `✗ ${l}`).join('\n')); process.exit(1); };
const TEXT = /\.(js|mjs|cjs|ts|json|html|css|md|ya?ml|txt|svg)$/, walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (['.git', 'node_modules'].includes(e.name) ? [] : e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const rel = (f) => path.relative(OUT, f).split(path.sep).join('/');

if (!process.argv.includes('--scan')) {
  // public-repo 是另一個儲存庫：清掉舊檔案時要留下它的 .git
  if (existsSync(OUT)) for (const f of readdirSync(OUT)) if (!['.git', 'node_modules'].includes(f)) rmSync(path.join(OUT, f), { recursive: true });
  mkdirSync(OUT, { recursive: true });
  for (const f of rules.files) { const from = path.join(ROOT, f); if (!existsSync(from)) fail([`rules.mjs 的 files 裡有「${f}」，可是找不到`]); cpSync(from, path.join(OUT, f), { recursive: true }); }
  // lockfile 一起帶過去，線上打包才會用同樣的套件版本。只改專案名稱、不套用取代規則：雜湊值裡剛好出現同樣的字母會被改壞
  const lock = path.join(ROOT, 'package-lock.json'), LOCK = 'package-lock.json';
  if (existsSync(lock)) { const j = JSON.parse(readFileSync(lock, 'utf8')); j.name = rules.repo; if (j.packages?.['']) j.packages[''].name = rules.repo; writeFileSync(path.join(OUT, LOCK), `${JSON.stringify(j, null, 2)}\n`); }
  for (const f of walk(OUT)) {
    const name = rel(f); if (!TEXT.test(f) || name === LOCK || rules.swap[name]) continue; let s = readFileSync(f, 'utf8');
    for (const [a, b] of rules.only[name] ?? []) { if (s.split(a).length !== 2) fail([`${name}：「${a.slice(0, 50)}」應該剛好出現一次，現在是 ${s.split(a).length - 1} 次（私人版改過這一句？）`]); s = s.replace(a, () => b); }
    for (const [a, b] of rules.everywhere) s = s.replace(a, b); writeFileSync(f, s);
  }
  for (const [to, from] of Object.entries(rules.swap)) { const f = path.join(OUT, to); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, readFileSync(path.join(ROOT, from), 'utf8').replaceAll('__REPO__', rules.repo)); }
  writeFileSync(path.join(OUT, '.gitignore'), 'node_modules/\ndist/\n');
}
if (!existsSync(OUT)) fail(['還沒有 public-repo/，先不加 --scan 跑一次']);

// ---- 1. 殘留的字：名字自動取自私人版的 family.js，另外加上 rules.forbid ----
const theirs = await load('public-repo/src/family.js'), bad = [], notes = [], safe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const publicWords = new Set(theirs.FAMILY.flatMap((f) => [f.id, f.name]));
// 只有一個中文字的稱呼（我、媽）會連「我們家」一起擋下，不能拿來掃描，要靠人看
const scannable = (w) => w.length > 1, words = mine.FAMILY.flatMap((f) => [f.id, f.name]).filter((w) => !publicWords.has(w) && scannable(w)), forbid = [...rules.forbid, ...words.map((w) => (/^[\w-]+$/.test(w) ? new RegExp(`\\b${safe(w)}\\b`, 'i') : new RegExp(safe(w))))];
for (const f of mine.FAMILY) if (!scannable(f.name)) notes.push(`「${f.name}」只有一個字，沒有掃描，請自己搜尋一次`);
for (const w of mine.FAMILY.flatMap((f) => [f.id, f.name]).filter((x) => publicWords.has(x))) bad.push(`公開版的家人還在用「${w}」，跟私人版一樣`);
for (const f of walk(OUT)) {
  // ---- 2. 影片、照片一律不准：會拍到家人，手機照片還帶著拍攝地點 ----
  if (/\.(mp4|mov|m4v|avi|webm|jpe?g|heic|png|gif|webp|mp3|m4a|wav)$/i.test(f)) { bad.push(`${rel(f)}：公開版裡不該有影片、照片或錄音`); continue; }
  if (!TEXT.test(f) || rel(f) === 'package-lock.json') continue;
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => { for (const r of forbid) { const m = line.match(r); if (m) bad.push(`${rel(f)}:${i + 1}：「${m[0]}」 …${line.slice(Math.max(0, m.index - 20), m.index + m[0].length + 20).trim()}…`); } });
}
// ---- 3. 作息不能跟真的一樣。平日一直有人在家的話，光比「全家都不在」等於沒有比，所以每個人也各自比 ----
const { timetable, DAYS, toText } = await load('src/schedule.js'), { ACTS } = await load('src/activities.js'), theirActs = (await load('public-repo/src/activities.js')).ACTS;
const minutes = [...Array(1440).keys()], gone = ({ WEEK }, acts, id, d) => { const { actAt } = timetable(WEEK); return new Set(minutes.filter((m) => acts[actAt(id, d, m).act]?.kind === 'out')); };
const same = (a, b) => { const both = [...a].filter((x) => b.has(x)).length; return both / Math.max(1, a.size + b.size - both); }, span = (s) => { const l = [...s]; return l.length ? `${toText(l[0])}–${toText(l.at(-1) + 1)}` : '沒有'; };
const pairs = new Set();
for (let d = 0; d < 7; d++) {
  const out = [[mine, ACTS], [theirs, theirActs]].map(([v, acts]) => v.FAMILY.map((f) => ({ f, times: new Set(v.WEEK[f.id][d].map(([t]) => t).filter((t) => t !== '00:00')), gone: gone(v, acts, f.id, d) })));
  const [a, b] = out.map((l) => new Set(l.length ? minutes.filter((m) => l.every((p) => p.gone.has(m))) : []));
  if (a.size && same(a, b) > 0.5) bad.push(`週${DAYS[d]} 家裡沒有人的時段跟真的太像：私人版 ${span(a)}、公開版 ${span(b)}`);
  for (const p of out[0]) for (const q of out[1]) {
    const key = `${p.f.id}|${q.f.id}`; if (pairs.has(key)) continue;
    const hits = [...p.times].filter((t) => q.times.has(t)).length;
    if (hits >= 3 && hits / p.times.size > 0.5) { pairs.add(key); bad.push(`週${DAYS[d]} 公開版「${q.f.name}」有 ${hits} 個時刻跟私人版「${p.f.name}」一模一樣（共 ${p.times.size} 個），看起來是照抄的，請重新編`); }
    else if (p.gone.size >= 30 && same(p.gone, q.gone) > 0.7) { pairs.add(key); bad.push(`週${DAYS[d]} 公開版「${q.f.name}」出門的時間（${span(q.gone)}）跟私人版「${p.f.name}」（${span(p.gone)}）太像，請錯開`); }
  }
}
// ---- 4. 公開版自己的資料要對得起來，例如換過代號之後，activities.js 裡的座位還找得到人 ----
const check = path.join(OUT, 'scripts/check.mjs');
if (existsSync(check)) { const r = spawnSync(process.execPath, [check, '--quick'], { encoding: 'utf8' }); if (r.status !== 0) bad.push(...(r.stderr.trim().split('\n').slice(0, 8).map((l) => `公開版的檢查沒有過：${l.replace(/^✗ /, '')}`))); }

if (bad.length) fail([...bad.slice(0, 40), `共 ${bad.length} 處要處理，公開版還不能推送`]);
console.log(`✓ 公開版沒有殘留的私人資料：${walk(OUT).length} 個檔案${existsSync(path.join(OUT, 'dist')) ? '（含打包後的 dist/）' : ''}，檢查了 ${forbid.length} 種字詞、影音檔、每個人與全家的出門時間`);
// 名稱本身也會透露生活（「去健身房」「回診」），字詞掃描看不出來，所以列出來讓人看一遍
const used = new Set(Object.values(theirs.WEEK).flat(3)), acts = Object.entries(theirActs), { ROOMS } = await load('public-repo/src/plan.js');
console.log(`請看一遍，訪客會看到這些字：\n  房間：${ROOMS.map((r) => r.name).join('、')}\n  活動：${acts.map(([k, v]) => (v.text && v.text !== k ? `${k}（${v.text}）` : k)).join('、')}`);
const spare = acts.map(([k]) => k).filter((k) => !used.has(k)); if (spare.length) notes.push(`活動 ${spare.join('、')} 在公開版沒有人做，卻還寫在程式裡。會透露什麼的話，用 rules.mjs 的 only 拿掉`);
for (const l of notes) console.log(`⚠ ${l}`);
