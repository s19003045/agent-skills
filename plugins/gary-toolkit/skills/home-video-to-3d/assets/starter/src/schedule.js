// 作息的寫法與查詢。資料在 family.js；公開版只換掉 family.js，這個檔案不用動
export const DAYS = ['一', '二', '三', '四', '五', '六', '日']; // 0 是星期一
export const toMin = (t) => +t.slice(0, 2) * 60 + +t.slice(3);
export const toText = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`;

const tidy = (list) => list.sort(([a], [b]) => (a < b ? -1 : 1)).filter(([, act], i, l) => !i || act !== l[i - 1][1]);
// 一天：每行「HH:MM 活動」，第一行一定是 00:00
export const parse = (text) => text.trim().split('\n').map((line) => {
  const m = line.trim().match(/^(\d\d:\d\d)\s+(.+)$/); if (!m) throw new Error(`看不懂這一行作息：「${line.trim()}」`);
  return [m[1], m[2].trim()];
});
// 以某一天為底改幾個時段；值是 null 表示拿掉
export const patch = (base, changes) => {
  const m = new Map(base);
  for (const [t, act] of Object.entries(changes)) act === null ? m.delete(t) : m.set(t, act);
  return tidy([...m]);
};
// 在某天插入一件事，做完接回原本那時候該做的事。離下一件事只剩 10 分鐘以內就直接接下一件，
// 否則會留下「看 3 分鐘書」這種來不及走過去的碎片
export const insert = (base, from, to, act) => {
  const soon = base.find(([t]) => t > to && toMin(t) - toMin(to) <= 10), next = (soon ?? base.findLast(([t]) => t <= to))[1];
  return tidy([...base.filter((e) => e !== soon && (e[0] < from || e[0] > to)), [from, act], [to, next]]);
};

export function timetable(week) {
  const memo = new Map();
  const blocksOf = (id, day) => {
    const key = `${id}${day}`; if (memo.has(key)) return memo.get(key);
    const list = week[id][day], out = list.map(([t, act], i) => ({ act, from: toMin(t), to: i + 1 < list.length ? toMin(list[i + 1][0]) : 1440 }));
    memo.set(key, out); return out;
  };
  return { blocksOf, actAt: (id, day, min) => blocksOf(id, day).findLast((b) => b.from <= min) };
}
