// 檢查用：把每個人做每件事的樣子各拍一張，拼成一張總覽圖蓋在畫面上。姿勢有沒有折斷、手有沒有穿過桌子，
// 一眼就看得完，不必一個個等時間到。npm run dev 之後在瀏覽器主控台執行：
//   await (await import('/scripts/contact-sheet.js')).everything()
//   await (await import('/scripts/contact-sheet.js')).sheet([['mom', 0, 410], ['kid', 5, 520]])
import { WEEK } from '/src/family.js';
import { DAYS, timetable, toText } from '/src/schedule.js';
import { roomAt } from '/src/plan.js';

// 從斜前方開始找一個跟他在同一間、沒有卡在家具裡的位置，鏡頭才不會拍到牆的另一面
function seen(p) {
  const here = roomAt(p.x, p.z), { nav, people } = window.home.life, clear = (x, z) => people.every((o) => o === p || o.away || Math.hypot(o.x - x, o.z - z) > 0.6);
  for (const d of [2.1, 1.7, 1.3, 1]) for (const turn of [0.7, -0.7, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5]) { const x = p.x + Math.sin(p.ry + turn) * d, z = p.z + Math.cos(p.ry + turn) * d; if (roomAt(x, z) === here && nav.dist(x, z) > 0.1 && clear(x, z)) return [x, z]; }
  return [p.x + 1, p.z + 1];
}
export function sheet(shots, { cols = 5, w = 300, h = 260 } = {}) {
  const H = window.home, { life, camera: C, renderer: R } = H, out = document.createElement('canvas'), g = out.getContext('2d');
  H.setPlay(false); H.setMode('walk', null, true); R.setAnimationLoop(null); // 自己一格一格推，背景分頁變慢也不影響
  out.width = cols * w; out.height = Math.ceil(shots.length / cols) * h;
  let t = performance.now(); // 整組照片共用一個時鐘；每張都從現在重算的話，時間會倒退
  shots.forEach(([id, day, min], i) => {
    H.jump(day, min); for (let k = 0; k < 40; k++) H.step((t += 50));
    const p = life.by[id], x = (i % cols) * w, y = Math.floor(i / cols) * h, lying = p.def.pose === 'sleep', [cx, cz] = seen(p);
    C.position.set(cx, lying ? 2.4 : 1.6, cz); C.lookAt(p.x, lying ? 0.5 : p.y + p.h * (life.seatOf(p) ? 0.5 : 0.62), p.z); C.aspect = w / h; C.fov = 56; C.updateProjectionMatrix();
    H.reg.ceiling.visible = false; R.setPixelRatio(1); R.setSize(w, h, false); R.shadowMap.needsUpdate = true; R.render(H.scene, C); g.drawImage(R.domElement, x, y, w, h);
    g.fillStyle = '#fff8e9'; g.fillRect(x, y, w, 22); g.fillStyle = '#4b342b'; g.font = '700 14px sans-serif'; g.fillText(`${p.name} 週${DAYS[day]} ${toText(min)} ${life.textOf(p)}`, x + 6, y + 16);
  });
  document.querySelector('#contact')?.remove(); out.id = 'contact'; out.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;object-fit:contain;z-index:99;background:#fff'; document.body.append(out);
  return `${shots.length} 張。看完重新整理頁面，畫面才會恢復`;
}
// 每個人的每種活動各一張（取一週內第一次出現的中間時刻）
export function everything() {
  const { blocksOf } = timetable(WEEK), { life } = window.home, shots = [];
  for (const w of life.people) { const seen = new Set(); for (let d = 0; d < 7; d++) for (const b of blocksOf(w.id, d)) { if (seen.has(b.act)) continue; seen.add(b.act); life.seek(d, b.from + 1); const { kind, hidden } = w.def; if (kind !== 'out' && !hidden) shots.push([w.id, d, (b.from + b.to) / 2]); } }
  return sheet(shots, { cols: Math.ceil(Math.sqrt(shots.length * 1.3)) });
}
