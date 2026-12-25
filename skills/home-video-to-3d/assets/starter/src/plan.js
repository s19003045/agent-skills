// 房子的平面：牆、門窗、房間、家具的位置與大小。這個檔案只有資料，不碰 three.js，所以 node 也能讀來檢查。
// 單位是公尺：x 向東、z 向南、y 向上。範例是虛構的房子，換成自己的就改這裡。
export const H = 2.7; // 天花板高
export const T = 0.12; // 牆厚
export const CUT = 1.3; // 模型與平面圖把牆切到多高

// 先把每一道牆的位置取名字，牆與房間都引用它；之後量到實際尺寸，只要改這裡
export const X = { W: -4, KITCHEN: -1, KIDS: 0.8, MASTER: 2, E: 5 };
export const Z = { N: -3.5, HALL: 0, S: 4 };

const door = (from, to, name, y1 = 2.05) => ({ kind: 'door', from, to, y0: 0, y1, name }); // 沒有 name 的是只有開口、沒有門扇
const win = (from, to, y0 = 0.95, y1 = 2.15) => ({ kind: 'window', from, to, y0, y1 });

// axis 'x'：沿 x 方向的牆，位在 z = at；axis 'z'：沿 z 方向的牆，位在 x = at
export const WALLS = [
  { axis: 'x', at: Z.N, from: X.W, to: X.E, open: [win(-3.1, -1.9, 1.1), win(-0.3, 0.2, 1.4, 2.1), win(2.1, 3.7)] },
  { axis: 'x', at: Z.HALL, from: X.W, to: X.E, open: [door(-3, -1.9, undefined, 2.2), door(-0.55, 0.2, '浴室門'), door(1, 1.8, '小孩房門')] },
  { axis: 'x', at: Z.S, from: X.W, to: X.E, open: [door(-3.5, -2.6, '大門'), win(-1.4, 0.9)] },
  { axis: 'z', at: X.W, from: Z.N, to: Z.S, open: [] },
  { axis: 'z', at: X.KITCHEN, from: Z.N, to: Z.HALL, open: [] },
  { axis: 'z', at: X.KIDS, from: Z.N, to: Z.HALL, open: [] },
  { axis: 'z', at: X.MASTER, from: Z.HALL, to: Z.S, open: [door(0.5, 1.3, '主臥室門')] },
  { axis: 'z', at: X.E, from: Z.N, to: Z.S, open: [win(1.4, 2.9)] },
];

// rects：[x0, z0, x1, z1]，L 形的房間用兩塊；eye：走進去時站的位置與看的方向 [x, z, 看向 x, 看向 z]
export const ROOMS = [
  { id: 'living', name: '客廳', rects: [[X.W, Z.HALL, X.MASTER, Z.S]], eye: [0.5, 1, -2.6, 2.4], floor: '#e3bd8c', color: '#f6d9a8' },
  { id: 'master', name: '主臥室', rects: [[X.MASTER, Z.HALL, X.E, Z.S]], eye: [2.5, 1.4, 4.2, 2.9], floor: '#dcb585', color: '#cdbfe8' },
  { id: 'kids', name: '小孩房', rects: [[X.KIDS, Z.N, X.E, Z.HALL]], eye: [1.7, -0.6, 3.6, -2.8], floor: '#e3bd8c', color: '#f3c1b0' },
  { id: 'bath', name: '浴室', rects: [[X.KITCHEN, Z.N, X.KIDS, Z.HALL]], eye: [-0.6, -0.4, 0.3, -2.6], floor: '#cfe3e6', color: '#bfe3ea' },
  { id: 'kitchen', name: '廚房', rects: [[X.W, Z.N, X.KITCHEN, Z.HALL]], eye: [-1.6, -0.6, -2.9, -3], floor: '#ddd2bd', color: '#f2a59d' },
];
export const roomAt = (x, z) => ROOMS.find((r) => r.rects.some(([a, b, c, d]) => x >= a && x < c && z >= b && z < d))?.id ?? null;

// 家具：x、z 是中心，w、d 是寬與深，ry 是轉幾度（0 正面朝南、90 朝東、180 朝北、-90 朝西）。
// flat 是人可以走過或坐上去的，不擋路。kind 要在 house.js 的 MAKE 裡有；床的枕頭在背面那一側
export const FURNITURE = [
  { kind: 'table', x: -2.4, z: 1.9, w: 1.3, d: 0.8, ry: 0, color: '#c98f5a' },
  { kind: 'stool', x: -2.72, z: 1.2, w: 0.36, d: 0.36, ry: 0, color: '#8ec255', flat: true },
  { kind: 'stool', x: -2.08, z: 1.2, w: 0.36, d: 0.36, ry: 0, color: '#f0a35e', flat: true },
  { kind: 'stool', x: -2.4, z: 2.6, w: 0.36, d: 0.36, ry: 0, color: '#6fa3dc', flat: true },
  { kind: 'shelf', x: -3.78, z: 2.2, w: 1.2, d: 0.3, ry: 90, color: '#b9835a' },
  { kind: 'sofa', x: 1.5, z: 2.6, w: 1.7, d: 0.8, ry: -90, color: '#7fb3a8' },
  { kind: 'rug', x: 0.3, z: 2.6, w: 1.5, d: 1.8, ry: 0, color: '#f7dfa6', flat: true },
  { kind: 'counter', x: -2.5, z: -3.13, w: 2.8, d: 0.6, ry: 0, color: '#f3efe4' },
  { kind: 'fridge', x: -3.62, z: -1, w: 0.62, d: 0.62, ry: 90, color: '#dfe7e8' },
  { kind: 'tub', x: -0.1, z: -3.08, w: 1.6, d: 0.7, ry: 0, color: '#ffffff' },
  { kind: 'sink', x: 0.5, z: -1.4, w: 0.5, d: 0.44, ry: -90, color: '#ffffff' },
  { kind: 'bed', x: 3.9, z: 2.92, w: 1.6, d: 2, ry: 180, color: '#f2a59d' },
  { kind: 'desk', x: 3.6, z: 0.34, w: 1.2, d: 0.5, ry: 0, color: '#c98f5a' },
  { kind: 'stool', x: 3.6, z: 0.9, w: 0.36, d: 0.36, ry: 0, color: '#f0a35e', flat: true },
  { kind: 'wardrobe', x: 2.36, z: 3.3, w: 1.1, d: 0.55, ry: 90, color: '#e8d3ad' },
  { kind: 'bed', x: 4.4, z: -2.4, w: 1, d: 2, ry: 0, color: '#9cc4ec' },
  { kind: 'desk', x: 1.14, z: -2.2, w: 1.2, d: 0.5, ry: 90, color: '#e2b26f' },
  { kind: 'stool', x: 1.66, z: -2.2, w: 0.36, d: 0.36, ry: 90, color: '#8ec255', flat: true },
  { kind: 'shelf', x: 2.9, z: -0.22, w: 1.2, d: 0.3, ry: 180, color: '#d99a6c' },
];

// 窗簾：掛在哪一間、中心位置、布的寬與高、朝向（跟家具一樣，正面朝屋內）。沒有窗簾就留空陣列
export const CURTAINS = [
  { room: 'living', x: -0.25, y: 1.5, z: 3.86, w: 2.5, h: 1.5, ry: 180, color: '#f6b8a4' },
];

// 牆被門窗切開後，剩下哪些實心的段落。畫牆與算碰撞都用這一份，兩邊才不會不一樣
export function wallPieces(w) {
  const out = [];
  const piece = (a, b, y0, y1) => {
    // 門的下緣就是地板，門下面那段牆高度是 0。少了這個判斷，畫面看起來正常，
    // 每個門口卻都有一道看不見的牆，誰也走不過去
    if (b - a < 0.005 || y1 - y0 < 0.005) return;
    out.push({ a, b, y0, y1 });
  };
  let at = w.from - T / 2;
  for (const o of [...w.open].sort((p, q) => p.from - q.from)) {
    piece(at, o.from, 0, H);
    piece(o.from, o.to, 0, o.y0);
    piece(o.from, o.to, o.y1, H);
    at = o.to;
  }
  piece(at, w.to + T / 2, 0, H);
  return out;
}

// 走路與碰撞要避開的矩形
export function solids() {
  const walls = WALLS.flatMap((w) => wallPieces(w).filter((p) => p.y0 === 0).map((p) => (w.axis === 'x'
    ? { x0: p.a, x1: p.b, z0: w.at - T / 2, z1: w.at + T / 2, wall: true }
    : { x0: w.at - T / 2, x1: w.at + T / 2, z0: p.a, z1: p.b, wall: true })));
  const things = FURNITURE.filter((f) => !f.flat).map((f) => {
    const side = Math.abs(f.ry) === 90, w = side ? f.d : f.w, d = side ? f.w : f.d;
    return { x0: f.x - w / 2, x1: f.x + w / 2, z0: f.z - d / 2, z1: f.z + d / 2, name: f.kind };
  });
  return [...walls, ...things];
}

export const DOORS = WALLS.flatMap((w) => w.open.filter((o) => o.kind === 'door').map((o) => {
  const mid = (o.from + o.to) / 2;
  return { ...o, axis: w.axis, at: w.at, x: w.axis === 'x' ? mid : w.at, z: w.axis === 'x' ? w.at : mid };
}));
export const BOUNDS = { x0: X.W, x1: X.E, z0: Z.N, z1: Z.S };
export const MID = [(BOUNDS.x0 + BOUNDS.x1) / 2, (BOUNDS.z0 + BOUNDS.z1) / 2];
// 房子多大（範例是 1）：鏡頭多遠、影子範圍、屋外的小島與樹都照這個比例，換成大一點的房子才不會撞到樹
export const SIZE = (Math.hypot(BOUNDS.x1 - BOUNDS.x0, BOUNDS.z1 - BOUNDS.z0) / 2 + 3.65) / 9.51;

// 出門與回家走的那道門，名字一定要叫「大門」。out 是門外、in 是門內，朝外的方向由房子的中心推算
export const FRONT = (() => {
  const d = DOORS.find((o) => o.name === '大門'); if (!d) throw new Error('plan.js 的 WALLS 裡沒有名叫「大門」的門，家人不知道從哪裡進出');
  const side = Math.sign(d.at - (d.axis === 'x' ? MID[1] : MID[0])), at = (k) => (d.axis === 'x' ? [d.x, d.z + side * k] : [d.x + side * k, d.z]);
  return { out: at(1), in: at(-0.4), deg: d.axis === 'x' ? (side > 0 ? 0 : 180) : side * 90 };
})();

// L 形的房間：標籤、燈與鏡頭都對準最大的那一塊
const area = ([a, b, c, d]) => (c - a) * (d - b);
export const mainRect = (r) => [...r.rects].sort((p, q) => area(q) - area(p))[0];
export const sizeText = (r) => { const [a, b, c, d] = r.rects[0]; return r.rects.length > 1 ? `約 ${r.rects.reduce((s, q) => s + area(q), 0).toFixed(0)} m²` : `約 ${(c - a).toFixed(1)} × ${(d - b).toFixed(1)} m`; };
