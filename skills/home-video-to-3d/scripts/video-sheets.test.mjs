/**
 * video-sheets.mjs 的測試：用 ffmpeg 產生的假影片，確認張數、直拍判斷、時間範圍與錯誤訊息。
 * 沒有 ffmpeg 時，需要它的部分會略過並說明。
 *   node --test scripts/video-sheets.test.mjs
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const TOOL = path.join(path.dirname(fileURLToPath(import.meta.url)), 'video-sheets.mjs'), work = mkdtempSync(path.join(tmpdir(), 'video-sheets-'));
after(() => rmSync(work, { recursive: true, force: true }));
const run = (...a) => spawnSync(process.execPath, [TOOL, ...a], { encoding: 'utf8' });
const skip = ['ffmpeg', 'ffprobe'].some((t) => spawnSync(t, ['-version']).error) && '這台沒有 ffmpeg，略過';
const size = (f) => spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout.trim();
const make = (name, wh, sec) => { const f = path.join(work, name), r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=${wh}:rate=10:duration=${sec}`, '-pix_fmt', 'yuv420p', f], { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return f; };

describe('video-sheets', () => {
  it('存到的其實是登入網頁時，說清楚原因', () => {
    const f = path.join(work, 'drive.mp4'); writeFileSync(f, '<!DOCTYPE html><html><head><title>Sign in</title></head></html>');
    const r = run(f); assert.equal(r.status, 1); assert.match(r.stderr, /是網頁，不是影片/);
  });
  it('檔案不存在時結束碼是 1', () => { const r = run(path.join(work, 'no.mp4')); assert.equal(r.status, 1); assert.match(r.stderr, /找不到/); });
  it('橫拍：40 秒、每 2 秒一格 → 20 格 → 兩張 4×4', { skip }, () => {
    const r = run(make('wide.mp4', '640x360', 40)); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /橫拍/);
    const dir = path.join(work, 'sheets', 'wide'); assert.deepEqual(readdirSync(dir), ['all-001.jpg', 'all-002.jpg']); assert.match(r.stdout, /all-002\.jpg {2}00:32\.0 – 00:40\.0/);
    const [w, h] = size(path.join(dir, 'all-001.jpg')).split(',').map(Number); assert.ok(Math.max(w, h) <= 2000, `${w}×${h} 太大，讀圖時會被縮小`);
  });
  it('直拍（存成橫的加上旋轉標記）要認得出來', { skip }, () => {
    const flat = make('flat.mp4', '640x360', 6), tall = path.join(work, 'tall.mp4');
    // 舊版 ffmpeg 用 metadata、新版用 display_rotation 寫旋轉標記，兩種都試；都寫不進去就直接用直的影片
    let ok = false; for (const a of [['-display_rotation', '90', '-i', flat, '-c', 'copy'], ['-i', flat, '-c', 'copy', '-metadata:s:v:0', 'rotate=90']]) { spawnSync('ffmpeg', ['-v', 'error', '-y', ...a, tall]); if (/rotation|rotate/.test(spawnSync('ffprobe', ['-v', 'error', '-show_streams', tall], { encoding: 'utf8' }).stdout)) { ok = true; break; } }
    const r = run(ok ? tall : make('tall.mp4', '360x640', 6)); assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /360×640（直拍）/);
  });
  it('密集模式：從 0:03 起 2 秒、每秒 3 格，時間從 3 秒算起；重跑不會留下舊圖', { skip }, () => {
    const f = make('door.mp4', '640x360', 10); run(f, '--from', '0:03', '--len', '6', '--fps', '5'); const r = run(f, '--from', '0:03', '--len', '2');
    assert.equal(r.status, 0, r.stderr); assert.match(r.stdout, /每 0\.33 秒一格/); assert.match(r.stdout, /00:03\.0 – 00:05\.0/); assert.deepEqual(readdirSync(path.join(work, 'sheets', 'door')), ['from-3s-001.jpg']);
  });
  it('--from 超過影片長度時報錯', { skip }, () => { const r = run(make('short.mp4', '320x180', 2), '--from', '9'); assert.equal(r.status, 1); assert.match(r.stderr, /超過/); });
});
