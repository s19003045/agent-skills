/**
 * assets/starter 的測試：把它複製出來，照 SKILL.md 的步驟跑檢查、產生公開版、打包。
 * 每一種檢查都放一個故意的錯進去，確認真的抓得到——檢查只會說「通過」的話，跟沒有檢查一樣。
 * 打包要從 npm 下載 three 與 vite：本機沒有網路時略過並說明，CI 上則一定要成功。
 *   node --test scripts/starter.test.mjs
 */
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const STARTER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'starter'), work = mkdtempSync(path.join(tmpdir(), 'home-3d-'));
after(() => rmSync(work, { recursive: true, force: true }));
let n = 0;
// edits：{ 檔案: [原文, 換成] 或 函式 }。原文要剛好出現一次，免得範例改了、故意放的錯卻沒有放進去
function copy(edits = {}) {
  const dir = path.join(work, `t${++n}`); cpSync(STARTER, dir, { recursive: true });
  for (const [f, e] of Object.entries(edits)) { const p = path.join(dir, f), s = readFileSync(p, 'utf8'); if (Array.isArray(e)) assert.equal(s.split(e[0]).length, 2, `${f} 裡「${e[0]}」不是剛好一次`); writeFileSync(p, Array.isArray(e) ? s.replace(e[0], () => e[1]) : e(s)); }
  return dir;
}
const run = (dir, script, ...a) => new Promise((done) => execFile(process.execPath, [path.join(dir, 'scripts', script), ...a], { cwd: dir, encoding: 'utf8', maxBuffer: 1e7 }, (e, stdout, stderr) => done({ status: e ? e.code : 0, stdout, stderr })));
const pass = (r) => assert.equal(r.status, 0, r.stderr || r.stdout), caught = (r, what) => { assert.equal(r.status, 1, `應該要抓到，卻通過了：${r.stdout}`); assert.match(r.stderr, what); };
const all = { concurrency: 4 };

describe('房子與作息的檢查（check.mjs）', all, () => {
  it('範例本身通過，而且真的走完一週', async () => { const r = await run(copy(), 'check.mjs'); pass(r); assert.match(r.stdout, /一整週走完/); });
  it('門口多出一道看不見的牆', async () => caught(await run(copy({ 'src/plan.js': ['if (b - a < 0.005 || y1 - y0 < 0.005) return;', 'if (b - a < 0.005) return;'] }), 'check.mjs', '--quick'), /浴室門.*被擋住了/));
  it('家具擋在大門後面', async () => caught(await run(copy({ 'src/plan.js': ["{ kind: 'shelf', x: -3.78, z: 2.2,", "{ kind: 'shelf', x: -3.05, z: 3.8,"] }), 'check.mjs', '--quick'), /大門.*被擋住了|從大門走不到/));
  it('作息用了不存在的活動', async () => caught(await run(copy({ 'src/family.js': ['17:10 寫作業', '17:10 練鋼琴'] }), 'check.mjs', '--quick'), /小安：沒有「練鋼琴」這個活動/));
  it('活動沒有替這個人設定位置', async () => caught(await run(copy({ 'src/family.js': ['  06:55 看書\n  07:15 吃早餐', '  06:55 寫作業\n  07:15 吃早餐'] }), 'check.mjs', '--quick'), /「寫作業」沒有替爸爸設定位置/));
  it('兩個人搶同一張書桌', async () => caught(await run(copy({ 'src/family.js': ['19:20 看書\n  20:55 洗澡', '19:20 用電腦\n  20:55 洗澡'] }), 'check.mjs', '--quick'), /「用電腦」有 2 個人，只有 1 個位置/));
  it('兩個位置太近，坐下來會疊在一起', async () => caught(await run(copy({ 'src/activities.js': ['kid: [-2.08, 1.2, -2.08, 0.85, S]', 'kid: [-2.42, 1.2, -2.42, 0.85, S]'] }), 'check.mjs'), /只差 0\.30 公尺/));
  it('活動太短，人還沒走到就結束', async () => caught(await run(copy({ 'src/family.js': ['  21:30 洗澡\n  21:50 看書', '  21:30 洗澡\n  21:50 吃晚餐\n  21:51 看書'] }), 'check.mjs'), /「吃晚餐」：(整段時間都沒有走到位置|來不及做)/));
});

describe('換成自己的房子時（check.mjs）', all, () => {
  it('--house 只看房子：活動位置還沒搬也能先確認平面圖', async () => { const r = await run(copy({ 'src/activities.js': (s) => s.replace('[-2.5, -2.58, -2.5, -2.45, N]', '[-3.5, -3.3, -3.5, -3.3, N]') }), 'check.mjs', '--house'); pass(r); assert.match(r.stdout, /房子檢查通過/); });
  it('家具種類寫錯：打包會過，一開網頁就壞', async () => caught(await run(copy({ 'src/plan.js': ["{ kind: 'fridge'", "{ kind: 'freezer'"] }), 'check.mjs', '--house'), /「freezer」在 house\.js 的 MAKE 裡沒有/));
  it('姿勢寫錯', async () => caught(await run(copy({ 'src/activities.js': ["pose: 'cook'", "pose: 'cooking'"] }), 'check.mjs', '--quick'), /「cooking」在 people\.js 的 POSE 裡沒有/));
  it('窗簾忘了跟著窗戶搬', async () => caught(await run(copy({ 'src/plan.js': ['y: 1.5, z: 3.86', 'y: 1.5, z: 2.9'] }), 'check.mjs', '--house'), /窗簾.*旁邊沒有窗戶/));
  it('沒有叫「大門」的門', async () => { const r = await run(copy({ 'src/plan.js': ["'大門'),", "'前門'),"] }), 'check.mjs', '--house'); assert.notEqual(r.status, 0); assert.match(r.stderr, /沒有名叫「大門」的門/); });
  it('睡覺的方向跟床相反', async () => caught(await run(copy({ 'src/activities.js': ['kid: [4.4, -2.45, 3.62, -2, S]', 'kid: [4.4, -2.45, 3.62, -2, N]'] }), 'check.mjs', '--quick'), /頭腳顛倒/));
  it('坐在睡著的人身上：中心點夠遠，身體卻重疊', async () => caught(await run(copy({ 'src/activities.js': ['睡覺: { by: { dad: [4.3, 2.95, 4.3, 1.65, N]', '睡覺: { by: { dad: [1.38, 2.62, 0.9, 2.6, N]'], 'src/family.js': ['  21:30 用電腦\n  22:20 睡覺', '  21:30 用電腦\n  22:20 看書'] }), 'check.mjs'), /爸爸「睡覺」和媽媽「看書」只差/));
  it('改時間時改掉了交代過的習慣', async () => caught(await run(copy({ 'src/family.js': ['  06:40 盥洗\n  06:55 看書', '  06:00 盥洗\n  06:15 看書'] }), 'check.mjs', '--quick'), /交代過的習慣不成立了：平日媽媽比爸爸早起/));
});

describe('聲音的檢查（check-sound.mjs）', all, () => {
  it('範例本身通過', async () => pass(await run(copy(), 'check-sound.mjs')));
  it('拿掉輪流發聲', async () => caught(await run(copy({ 'src/sfx.js': ['if (h && h.id !== id && now < h.until)', 'if (false)'] }), 'check-sound.mjs'), /沒有輪流發聲/));
  it('音效會破音', async () => caught(await run(copy({ 'src/sfx.js': ['* 0.9; }); }, 0.17]', '* 0.9; }); }, 9]'] }), 'check-sound.mjs'), /cloth 會破音/));
  it('配樂少半拍', async () => caught(await run(copy({ 'src/music.js': ['C5:3 -:1', 'C5:2.5 -:1'] }), 'check-sound.mjs'), /第 8 小節是 3\.5 拍/));
});

describe('公開版（make-public.mjs）', all, () => {
  it('產生的公開版乾淨，而且自己的檢查也通過', async () => {
    const dir = copy(), out = path.join(dir, 'public-repo'); pass(await run(dir, 'make-public.mjs')); pass(await run(out, 'check.mjs')); pass(await run(out, 'check-sound.mjs'));
    assert.ok(existsSync(path.join(out, '.github/workflows/pages.yml'))); assert.ok(!existsSync(path.join(out, 'public-edition')), '換名字的規則本身就寫著原本的名字，不能一起公開'); assert.ok(!existsSync(path.join(out, 'scripts/make-public.mjs')));
  });
  it('註解裡留下家人的名字', async () => caught(await run(copy({ 'src/house.js': (s) => `// 小安的床靠東邊\n${s}` }), 'make-public.mjs'), /src\/house\.js:1：「小安」/));
  it('忘了換掉家人與作息', async () => caught(await run(copy({ 'public-edition/rules.mjs': ["'src/family.js': 'public-edition/family.js', ", ''] }), 'make-public.mjs'), /還在用「爸爸」/));
  it('名字換了，家裡沒有人的時段卻跟真的一樣', async () => {
    const dir = copy(), real = readFileSync(path.join(dir, 'src/family.js'), 'utf8').replace(/\bdad\b/g, 'papa').replace(/\bmom\b/g, 'mama').replace(/\bkid\b/g, 'mugi').replace("'爸爸'", "'阿丘'").replace("'媽媽'", "'梅子'").replace("'小安'", "'小麥'");
    writeFileSync(path.join(dir, 'public-edition/family.js'), real); caught(await run(dir, 'make-public.mjs'), /家裡沒有人的時段跟真的太像/);
  });
  it('lockfile 一起帶過去，雜湊值不會被取代規則改壞', async () => {
    const dir = copy(), hash = 'sha512-ab+dad/mom=='; writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify({ name: 'home-3d', packages: { '': { name: 'home-3d' }, 'node_modules/x': { integrity: hash } } }));
    pass(await run(dir, 'make-public.mjs')); const j = JSON.parse(readFileSync(path.join(dir, 'public-repo/package-lock.json'), 'utf8')); assert.equal(j.name, 'our-home-3d'); assert.equal(j.packages['node_modules/x'].integrity, hash);
  });
  it('平日一直有人在家時，照抄每個人的時刻也要擋下', async () => {
    const home = (s) => s.replace('07:45 上班', '07:45 用電腦').replace("trip = (day) => insert(day, '15:00', '17:00', '出門走走')", 'trip = (day) => day'), dir = copy({ 'src/family.js': home });
    const renamed = readFileSync(path.join(dir, 'src/family.js'), 'utf8').replace(/\bdad\b/g, 'papa').replace(/\bmom\b/g, 'mama').replace(/\bkid\b/g, 'mugi').replace("'爸爸'", "'阿丘'").replace("'媽媽'", "'梅子'").replace("'小安'", "'小麥'");
    writeFileSync(path.join(dir, 'public-edition/family.js'), renamed); const r = await run(dir, 'make-public.mjs'); caught(r, /看起來是照抄的/); assert.doesNotMatch(r.stderr, /家裡沒有人的時段/);
  });
  it('公開版的代號跟座位對不上', async () => caught(await run(copy({ 'public-edition/rules.mjs': ["[/\\bkid\\b/g, 'mugi']", "[/\\bkid\\b/g, 'child']"] }), 'make-public.mjs'), /公開版的檢查沒有過：.*沒有替小麥設定位置/));
  it('一個字的稱呼不會把「我們家」擋下，但會提醒要自己看', async () => { const r = await run(copy({ 'src/family.js': ["name: '爸爸'", "name: '我'"] }), 'make-public.mjs'); pass(r); assert.match(r.stdout, /「我」只有一個字，沒有掃描/); });
  it('列出訪客看得到的活動，並指出沒有人做的', async () => { const r = await run(copy({ 'src/activities.js': ["出門走走: away('出門走走'),", "出門走走: away('出門走走'), 回診: away('去醫院'),"] }), 'make-public.mjs'); pass(r); assert.match(r.stdout, /回診（去醫院）/); assert.match(r.stdout, /⚠ 活動 回診 在公開版沒有人做/); });
  it('家人交代過的習慣不會跟著公開', async () => { const dir = copy(); pass(await run(dir, 'make-public.mjs')); assert.ok(!existsSync(path.join(dir, 'public-repo/scripts/habits.mjs'))); });
  it('混進照片', async () => { const dir = copy(); writeFileSync(path.join(dir, 'src', 'IMG_0001.jpg'), 'x'); caught(await run(dir, 'make-public.mjs'), /不該有影片、照片/); });
  it('私人版改過那一句，取代規則對不上', async () => caught(await run(copy({ 'package.json': ['"name": "home-3d"', '"name": "my-home"'] }), 'make-public.mjs'), /應該剛好出現一次，現在是 0 次/));
  it('重新產生時留下公開儲存庫的 .git，清掉舊檔案', async () => {
    const dir = copy(), out = path.join(dir, 'public-repo'); mkdirSync(path.join(out, '.git'), { recursive: true }); writeFileSync(path.join(out, '.git', 'HEAD'), 'ref'); writeFileSync(path.join(out, 'old.js'), '');
    pass(await run(dir, 'make-public.mjs')); assert.ok(existsSync(path.join(out, '.git', 'HEAD'))); assert.ok(!existsSync(path.join(out, 'old.js')));
  });
});

describe('打包', () => {
  it('npm install 與 vite build 之後，是一個不連外的單一 HTML，公開版掃描連打包結果一起過', { timeout: 240_000 }, async (t) => {
    const dir = copy(); pass(await run(dir, 'make-public.mjs')); const out = path.join(dir, 'public-repo'), npm = (...a) => spawnSync('npm', a, { cwd: out, encoding: 'utf8', shell: process.platform === 'win32' });
    const got = npm('install', '--no-audit', '--no-fund', '--prefer-offline', '--fetch-retries=1', '--fetch-timeout=20000');
    if (got.status !== 0 && !process.env.CI) return t.skip(`npm install 沒有成功（沒有網路？），略過打包：${got.stderr.trim().split('\n')[0]}`);
    assert.equal(got.status, 0, got.stderr); const built = npm('run', 'build'); assert.equal(built.status, 0, built.stderr);
    assert.deepEqual(readdirSync(path.join(out, 'dist')), ['index.html']); const html = readFileSync(path.join(out, 'dist/index.html'), 'utf8');
    assert.ok(html.length > 300_000, '太小，程式沒有打包進去'); assert.doesNotMatch(html, /<(script|link|img)[^>]+(src|href)=["']?(https?:)?\/\//); assert.doesNotMatch(html, /<script[^>]+src=/);
    const scan = await run(dir, 'make-public.mjs', '--scan'); pass(scan); assert.match(scan.stdout, /含打包後的 dist/);
    writeFileSync(path.join(out, 'dist/index.html'), html.replace('</body>', '<!-- 小安 --></body>')); caught(await run(dir, 'make-public.mjs', '--scan'), /dist\/index\.html/);
  });
});
