import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import './style.css';
import { H, CUT, ROOMS, BOUNDS, MID, SIZE, roomAt, mainRect, sizeText } from './plan.js';
import { cut, bake } from './kit.js';
import { buildHouse } from './house.js';
import { makePerson } from './people.js';
import { makeDaylight } from './daylight.js';
import { makeLife } from './life.js';
import { makeAudio } from './audio.js';
import { FAMILY, WEEK } from './family.js';
import { DAYS, timetable, toText } from './schedule.js';

const $ = (q) => document.querySelector(q), $$ = (q) => [...document.querySelectorAll(q)];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.localClippingEnabled = true; // 少了這行，材質上的剖切面完全沒有作用，也不會報錯
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false; // 影子最花時間，只在東西真的動了才重算（下面的 dirty）
let ratio = Math.min(devicePixelRatio, 2);

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(36, 1, 0.05, 120);
const reg = buildHouse(scene); bake(scene, reg.moving);
const life = makeLife(FAMILY, timetable(WEEK)), { clock } = life, daylight = makeDaylight(scene);
for (const w of life.people) { w.body = makePerson(w); scene.add(w.body.root); }
let dirty = true, jumped = true;

// ---- 三種看法：模型、平面圖、走進去 ----
const orbit = new OrbitControls(camera, canvas); orbit.enableDamping = !calm; orbit.dampingFactor = 0.09; orbit.minDistance = 2.4; orbit.maxDistance = 90; orbit.maxPolarAngle = 1.32;
const eye = new THREE.Vector3(), lastAt = new THREE.Vector3();
let mode = 'model', wallH = CUT, wallTo = CUT, tween = null, yaw = 0, pitch = 0, follow = null;
const far = () => Math.max(1, 1.35 / (innerWidth / innerHeight)); // 直的手機螢幕要退遠一點
function view(m, at) {
  const k = far() * (at ? 1 : SIZE), [x, z] = at ?? MID;
  if (m === 'plan') return { p: [x, (at ? 17 : 36) * k, z + 0.01], t: [x, 0, z], fov: 20 }; // 用很遠的長鏡頭當平面圖，就能和模型平順切換，不必換成正交鏡頭
  return at ? { p: [x + 1.5, 5.4 * Math.sqrt(k), z + 4.3 * Math.sqrt(k)], t: [x, 0.5, z], fov: 36 } : { p: [x + 4.2 * k, 13 * k, z + 11.5 * k], t: [x, 0, z + 0.4], fov: 36 };
}
function fly({ p, t, fov }, ms = 850) { tween = { t0: performance.now(), ms: calm ? 1 : ms, a: [camera.position.clone(), orbit.target.clone(), camera.fov], b: [new THREE.Vector3(...p), new THREE.Vector3(...t), fov] }; }
function setFollow(w) { follow = w; if (w) lastAt.set(w.x, 0, w.z); for (const b of $$('#family button')) b.setAttribute('aria-pressed', b.dataset.who === w?.id); }
function stand(x, z, lx, lz, look = -0.14) { eye.set(x, 1.48, z); yaw = Math.atan2(-(lx - x), -(lz - z)); pitch = look; camera.fov = innerWidth < innerHeight ? 82 : 66; camera.updateProjectionMatrix(); }
function setMode(m, room = null, instant = false) {
  const was = mode; mode = m; document.body.dataset.mode = m; setFollow(null); for (const b of $$('.modes button')) b.setAttribute('aria-pressed', b.dataset.mode === m);
  dirty = true; orbit.enabled = m !== 'walk'; orbit.enableRotate = m === 'model';
  if (m === 'walk') { tween = null; wallH = wallTo = H + 0.01; stand(...(room ?? ROOMS[0]).eye); say(matchMedia('(pointer: fine)').matches ? '拖曳轉頭，WASD 或方向鍵走動' : '拖曳轉頭，用搖桿走動'); return; }
  wallTo = CUT; if (was === 'walk') wallH = CUT; fly(view(m, room?.at), instant || was === 'walk' ? 1 : 850);
}
let hintT; function say(t) { $('#hint').textContent = t; $('#hint').classList.add('on'); clearTimeout(hintT); hintT = setTimeout(() => $('#hint').classList.remove('on'), 4600); }
function visit(w) {
  if (w.away) return say(`${w.name}${life.textOf(w)}`); if (follow === w) return setMode(mode);
  if (mode === 'walk') setMode('model'); setFollow(w); fly(view(mode, [w.x, w.z]));
}

// ---- 按鈕與標籤 ----
const button = (parent, html, fn, data = {}, color) => { const b = document.createElement('button'); b.innerHTML = html; b.onclick = fn; Object.assign(b.dataset, data); if (color) b.style.setProperty('--c', color); $(parent).append(b); return b; };
const tag = (text) => { const s = document.createElement('span'); s.innerHTML = text; $('#labels').append(s); return s; };
for (const r of ROOMS) { button('#rooms', r.name, () => setMode(mode, r), {}, r.color); const [a, b, c, d] = mainRect(r); r.at = [(a + c) / 2, (b + d) / 2]; r.tag = tag(`${r.name}<small>${sizeText(r)}</small>`); }
for (const w of life.people) { w.card = button('#family', `<i>${w.name.at(-1)}</i><b>${w.name}</b><small></small>`, () => visit(w), { who: w.id }, w.color); w.tag = tag(''); }
for (const b of $$('.modes button')) b.onclick = () => setMode(b.dataset.mode);
const RATES = [1, 4, 15]; let ri = 0;
const setRate = (i) => { ri = i % RATES.length; clock.rate = RATES[ri]; $('#rate').textContent = `${RATES[ri]} 倍`; };
const setPlay = (on) => { clock.playing = on; $('#play').classList.toggle('on', on); $('#play').setAttribute('aria-label', on ? '暫停' : '播放'); };
function jump(day, min) { life.seek(day, min); jumped = dirty = true; }
DAYS.forEach((d, i) => button('#days', d, () => jump(i, clock.min)).setAttribute('aria-label', `週${d}`));
$('#play').onclick = () => setPlay(!clock.playing); $('#rate').onclick = () => setRate(ri + 1); $('#slider').oninput = (e) => jump(clock.day, +e.target.value);
const SOUND = { all: '音樂＋音效', fx: '只有音效', off: '靜音' }, audio = makeAudio(life, (s) => { $('#sound').textContent = SOUND[s]; $('#sound').title = '聲音（按 M 切換）'; });
$('#sound').textContent = SOUND.off; $('#sound').onclick = () => audio.next();
let shown = '';
function hud() {
  const key = `${clock.day} ${Math.floor(clock.min)}`; if (key !== shown) { shown = key; $('#clock').textContent = `週${DAYS[clock.day]} ${toText(clock.min)}`; $('#slider').value = clock.min; [...$('#days').children].forEach((b, i) => b.setAttribute('aria-pressed', i === clock.day)); }
  for (const w of life.people) { const t = life.textOf(w); if (w.shown !== t) { w.shown = t; w.card.lastChild.textContent = t; w.tag.textContent = `${w.name}・${t}`; w.half = w.tag.offsetWidth / 2; } }
}

// ---- 走動與點擊 ----
const keys = new Set(), KEY = { KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', KeyD: 'r', ArrowLeft: 'tl', ArrowRight: 'tr' };
addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey) return; if (mode === 'walk' && KEY[e.code] && e.target !== $('#slider')) { keys.add(KEY[e.code]); e.preventDefault(); } if (e.code === 'KeyM' && !e.repeat) audio.next(); if (e.code === 'Escape' && mode === 'walk') setMode('model'); });
addEventListener('keyup', (e) => keys.delete(KEY[e.code])); addEventListener('blur', () => keys.clear());
const stick = { x: 0, y: 0 }, knob = $('#stick i');
$('#stick').onpointerdown = (e) => { e.currentTarget.setPointerCapture(e.pointerId); stick.on = true; $('#stick').onpointermove(e); };
$('#stick').onpointermove = (e) => { if (!stick.on) return; const b = $('#stick').getBoundingClientRect(), x = (e.clientX - b.x - b.width / 2) / 40, y = (e.clientY - b.y - b.height / 2) / 40, l = Math.max(1, Math.hypot(x, y)); stick.x = x / l; stick.y = y / l; knob.style.transform = `translate(${stick.x * 34}px,${stick.y * 34}px)`; };
$('#stick').onpointerup = $('#stick').onpointercancel = () => { stick.on = false; stick.x = stick.y = 0; knob.style.transform = ''; };
const blocked = (x, z) => life.nav.dist(x, z) < 0.15 || x < BOUNDS.x0 || x > BOUNDS.x1 || z < BOUNDS.z0 || z > BOUNDS.z1;
function walk(dt) {
  yaw += ((keys.has('tl') ? 1 : 0) - (keys.has('tr') ? 1 : 0)) * dt * 1.9;
  let f = (keys.has('f') ? 1 : 0) - (keys.has('b') ? 1 : 0) - stick.y, s = (keys.has('r') ? 1 : 0) - (keys.has('l') ? 1 : 0) + stick.x; const l = Math.max(1, Math.hypot(f, s)), q = (1.9 * dt) / l;
  const dx = (-Math.sin(yaw) * f + Math.cos(yaw) * s) * q, dz = (-Math.cos(yaw) * f - Math.sin(yaw) * s) * q, stuck = blocked(eye.x, eye.z); // 已經卡在牆裡時先放行，才走得出來
  if (stuck || !blocked(eye.x + dx, eye.z)) eye.x += dx; if (stuck || !blocked(eye.x, eye.z + dz)) eye.z += dz; // 兩個方向分開算，貼著牆會滑過去而不是停住
  camera.position.copy(eye); camera.rotation.set(pitch, yaw, 0, 'YXZ');
}
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let down = null;
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, mx: e.clientX, my: e.clientY, id: e.pointerId }; tween = null; if (mode === 'walk') canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => { if (down?.id !== e.pointerId || mode !== 'walk') return; yaw += (e.clientX - down.mx) * 0.0042; pitch = Math.max(-1.2, Math.min(1.1, pitch + (e.clientY - down.my) * 0.0042)); down.mx = e.clientX; down.my = e.clientY; });
addEventListener('pointerup', (e) => {
  if (down?.id === e.pointerId && e.target === canvas && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) {
    ptr.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); ray.setFromCamera(ptr, camera);
    // 剖切只是不畫，形狀還在：點擊測試仍會打到看不見的牆頂與門的上半部，要自己濾掉比切面高的
    const hit = ray.intersectObjects(life.people.filter((w) => !w.away && !w.def.hidden).map((w) => w.body.root), true).find((h) => h.point.y <= wallH); if (hit) visit(life.by[hit.object.userData.click.userData.person]);
  }
  down = null;
});

// ---- 每一格 ----
const v = new THREE.Vector3(), d3 = new THREE.Vector3(), ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);
const place = (el, on, x, y) => { const o = on ? '1' : '0'; if (el.style.opacity !== o) el.style.opacity = o; if (on) el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) translate(-50%,-50%)`; };
const project = (p) => { v.copy(p).project(camera); return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight, v.z < 1]; };
// 這個位置聽起來多大聲、偏哪一邊
function listen(x, z) {
  const [px, , front] = project(d3.set(x, 0.8, z)), near = d3.distanceTo(camera.position) * (Math.tan((camera.fov * Math.PI) / 360) / 0.325);
  const g = mode === 'walk' ? Math.min(1, (1.6 / Math.max(0.1, near)) ** 1.2) * (roomAt(x, z) === roomAt(eye.x, eye.z) ? 1 : 0.4) : Math.min(1, (6 / Math.max(1, near)) ** 0.7);
  return [g, front ? Math.max(-0.7, Math.min(0.7, (px / innerWidth) * 1.4 - 0.7)) : 0];
}
function resize() { renderer.setPixelRatio(ratio); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }
addEventListener('resize', () => { resize(); if (mode !== 'walk' && !follow) fly(view(mode), 1); });
let last = performance.now(), slow = 0, frames = 0;
function step(now) {
  const raw = now - last, dt = Math.max(0, Math.min(raw / 1000, 0.05)), t = now / 1000, snap = jumped; last = now; jumped = false;
  life.update(dt); hud();
  const lit = new Set(life.people.filter((w) => !w.away && w.def.kind !== 'sleep').map((w) => roomAt(w.x, w.z))); if (mode === 'walk') lit.add(roomAt(eye.x, eye.z));
  if (daylight(clock.min, lit, dt, snap)) dirty = true;
  for (const w of life.people) { const r = w.body.root, on = !w.away && !(w.def.hidden && !w.walking); r.visible = on; if (on) w.body.update(w, t, dt, life.seatOf(w), snap); }
  for (const name in reg.doors) { const g = reg.doors[name], d = g.userData.door, to = life.doors[name].open ? d.open : d.closed, gap = to - g.rotation.y; if (Math.abs(gap) > 0.004) { g.rotation.y += snap ? gap : gap * Math.min(1, dt * 8); dirty = true; } }
  for (const room in reg.curtains) { const c = reg.curtains[room], gap = (life.curtainOpen(room) ? 1 : 0) - c.k; if (gap) { c.k = snap ? c.k + gap : c.k + Math.sign(gap) * Math.min(Math.abs(gap), dt / 1.3); c.slide(c.k * c.k * (3 - 2 * c.k)); dirty = true; } }
  if (mode === 'walk') walk(dt);
  else {
    if (tween) { const k = Math.min(1, (now - tween.t0) / tween.ms), e = ease(Math.max(0, k)); camera.position.lerpVectors(tween.a[0], tween.b[0], e); orbit.target.lerpVectors(tween.a[1], tween.b[1], e); camera.fov = tween.a[2] + (tween.b[2] - tween.a[2]) * e; camera.updateProjectionMatrix(); if (k >= 1) tween = null; }
    if (follow?.away) setMode(mode);
    if (follow) { d3.set(follow.x, 0, follow.z).sub(lastAt); lastAt.add(d3); for (const p of tween ? [tween.b[0], tween.b[1]] : [camera.position, orbit.target]) p.add(d3); }
    orbit.update();
  }
  if (Math.abs(wallH - wallTo) > 0.002) { wallH += (wallTo - wallH) * Math.min(1, dt * 7); dirty = true; }
  cut.constant = wallH; reg.cap.position.y = wallH - 0.012; reg.cap.visible = mode !== 'walk'; reg.ceiling.visible = mode === 'walk';
  audio.update(listen, snap);
  if (dirty) { renderer.shadowMap.needsUpdate = true; dirty = false; }
  renderer.render(scene, camera);
  for (const r of ROOMS) { const [x, y] = project(d3.set(r.at[0], 0, r.at[1])); place(r.tag, mode === 'plan' && !follow, x, y); }
  // 名牌：由下往上排，會疊到的就往上推
  const rows = []; for (const w of life.people) { if (!w.body.root.visible) { place(w.tag, false); continue; } w.body.head.getWorldPosition(d3); d3.y += 0.5; const [x, y, front] = project(d3), on = front && (mode !== 'walk' || roomAt(w.x, w.z) === roomAt(eye.x, eye.z)); on ? rows.push({ w, x, y }) : place(w.tag, false); }
  rows.sort((a, b) => b.y - a.y).forEach((r, i) => { for (const o of rows.slice(0, i)) if (Math.abs(o.x - r.x) < o.w.half + r.w.half + 4 && Math.abs(o.y - r.y) < 28) r.y = o.y - 28; place(r.w.tag, true, r.x, r.y); });
  if (raw < 250 && ++frames && (slow += raw) && frames >= 50) { if (slow / frames > 30 && ratio > 0.8) { ratio = Math.max(0.8, ratio * 0.82); resize(); } frames = slow = 0; } // 跑不順就降低解析度
}
{ const d = new Date(); jump((d.getDay() + 6) % 7, d.getHours() * 60 + d.getMinutes()); }
resize(); setRate(0); setPlay(true); setMode('model', null, true); if (audio.asleep) say('點一下畫面，就會有聲音');
renderer.setAnimationLoop(step);

// 給檢查用的把手（scripts/contact-sheet.js 與瀏覽器主控台）。
// cost()：畫一格要幾毫秒。分頁在背景時瀏覽器會把每秒格數壓到個位數，量格數不準，要這樣直接量；
// 前 5 格先暖機不算，換了看法後第一格要編譯著色器，會慢好幾倍
window.home = {
  THREE, scene, camera, renderer, life, audio, reg, step, setMode, setPlay, setRate, jump, visit, stand, ROOMS,
  cost(n = 20) { const gl = renderer.getContext(), px = new Uint8Array(4), go = (k) => { const t0 = performance.now(); for (let i = 0; i < k; i++) { renderer.shadowMap.needsUpdate = true; renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } return (performance.now() - t0) / k; }; go(5); const ms = go(n); return { ms: +ms.toFixed(1), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }; },
};
