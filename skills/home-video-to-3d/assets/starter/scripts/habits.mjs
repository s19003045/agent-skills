// 使用者特別交代過的習慣，寫成檢查；之後調整時間不小心改掉時，npm run check 會提醒。這個檔案不進公開版。
// 每一條：[說明, 成立嗎]。start(誰, 星期, 活動) 是那天第一次做這件事的分鐘數，at(誰, 星期, 分鐘) 是當時在做什麼
export default [
  ['平日媽媽比爸爸早起', ({ start, weekdays }) => weekdays.every((d) => start('mom', d, '盥洗') < start('dad', d, '盥洗'))],
  ['每天全家一起吃晚餐', ({ at, week }) => week.every((d) => ['dad', 'mom', 'kid'].every((id) => at(id, d, 19 * 60) === '吃晚餐'))],
];
