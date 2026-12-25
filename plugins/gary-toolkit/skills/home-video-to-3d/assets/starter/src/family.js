// 家人與一週作息（範例是虛構的）。活動名稱要跟 activities.js 裡的一樣。
// 這是整個專案裡最私密的檔案：公開版要整份換成 public-edition/family.js
import { parse, patch, insert } from './schedule.js';

export const FAMILY = [
  { id: 'dad', name: '爸爸', h: 1.72, color: '#6fa3dc', skin: '#f6cfae', hair: '#3f322e', top: '#5b8fcb', bottom: '#5f6472' },
  { id: 'mom', name: '媽媽', h: 1.6, color: '#f08f86', skin: '#ffdcc4', hair: '#6a4334', top: '#ee8a80', bottom: '#8a7f9c', long: true },
  { id: 'kid', name: '小安', h: 1.25, color: '#8cc152', skin: '#f9d3b3', hair: '#40322d', top: '#8ec255', bottom: '#c99a5e' },
];

const dad = parse(`
  00:00 睡覺
  06:40 盥洗
  06:55 看書
  07:15 吃早餐
  07:40 上班
  18:20 看書
  18:50 吃晚餐
  19:20 用電腦
  21:30 洗澡
  21:50 看書
  22:40 睡覺
`);
const mom = parse(`
  00:00 睡覺
  06:20 盥洗
  06:32 拉開窗簾
  06:42 煮飯
  07:15 吃早餐
  07:45 上班
  17:40 煮飯
  18:50 吃晚餐
  19:20 看書
  20:55 洗澡
  21:20 收窗簾
  21:30 用電腦
  22:20 睡覺
`);
const kid = parse(`
  00:00 睡覺
  07:00 盥洗
  07:15 吃早餐
  07:35 上學
  16:40 看書
  17:10 寫作業
  18:50 吃晚餐
  19:20 看書
  20:20 洗澡
  20:45 睡覺
`);
const dadOff = patch(dad, { '06:40': '睡覺', '06:55': '睡覺', '07:15': null, '07:40': null, '08:00': '盥洗', '08:20': '吃早餐', '08:50': '用電腦', '12:20': '吃午餐', '12:50': '看書', '14:00': '用電腦' });
const momOff = patch(mom, { '06:20': null, '06:32': null, '06:42': null, '07:15': null, '07:20': '盥洗', '07:32': '拉開窗簾', '07:42': '煮飯', '07:45': null, '08:20': '吃早餐', '08:50': '看書', '11:20': '煮飯', '12:20': '吃午餐', '12:50': '看書' });
const kidOff = patch(kid, { '07:00': null, '07:15': null, '07:35': null, '07:40': '盥洗', '07:55': '看書', '08:20': '吃早餐', '08:50': '寫作業', '10:30': '看書', '12:20': '吃午餐', '12:50': '寫作業', '14:30': '看書' });
const trip = (day) => insert(day, '15:00', '17:00', '出門走走'); // 週日下午全家出門

export const WEEK = {
  dad: [dad, dad, dad, dad, dad, dadOff, trip(dadOff)],
  mom: [mom, mom, mom, mom, mom, momOff, trip(momOff)],
  kid: [kid, kid, kid, kid, kid, kidOff, trip(kidOff)],
};
