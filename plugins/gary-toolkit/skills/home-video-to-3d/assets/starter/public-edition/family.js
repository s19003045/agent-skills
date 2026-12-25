// 公開版的家人與作息：名字、時間、行程全部虛構。
// 光改名字不夠。真實的作息等於公布「家裡每週什麼時候沒有人」，所以出門與回家的時間一定要另外編，
// make-public.mjs 會比對兩份（每個人的時刻、出門時間、家裡沒有人的時段），太像就停下來
import { parse, patch, insert } from './schedule.js';

export const FAMILY = [
  { id: 'papa', name: '阿丘', h: 1.72, color: '#6fa3dc', skin: '#f6cfae', hair: '#3f322e', top: '#5b8fcb', bottom: '#5f6472' },
  { id: 'mama', name: '梅子', h: 1.6, color: '#f08f86', skin: '#ffdcc4', hair: '#6a4334', top: '#ee8a80', bottom: '#8a7f9c', long: true },
  { id: 'mugi', name: '小麥', h: 1.25, color: '#8cc152', skin: '#f9d3b3', hair: '#40322d', top: '#8ec255', bottom: '#c99a5e' },
];

const papa = parse(`
  00:00 睡覺
  08:10 盥洗
  08:30 看書
  09:00 吃早餐
  09:40 用電腦
  12:30 吃午餐
  13:10 用電腦
  17:20 出門走走
  18:20 看書
  19:20 吃晚餐
  20:00 用電腦
  22:10 洗澡
  22:35 看書
  23:20 睡覺
`);
const mama = parse(`
  00:00 睡覺
  07:40 盥洗
  07:55 拉開窗簾
  08:05 煮飯
  09:00 吃早餐
  10:10 上班
  15:10 看書
  18:20 煮飯
  19:20 吃晚餐
  20:00 看書
  21:35 洗澡
  22:00 收窗簾
  22:12 看書
  23:00 睡覺
`);
const mugi = parse(`
  00:00 睡覺
  08:35 盥洗
  09:00 吃早餐
  09:30 上學
  14:20 看書
  15:00 寫作業
  17:30 看書
  19:20 吃晚餐
  20:00 看書
  20:55 洗澡
  21:20 睡覺
`);
const mamaOff = patch(mama, { '10:10': '看書', '11:40': '煮飯', '12:30': '吃午餐', '13:10': '看書', '15:10': null });
const mugiOff = patch(mugi, { '09:30': '看書', '12:30': '吃午餐', '13:10': '看書', '14:20': null });
const picnic = (day) => insert(day, '10:30', '12:20', '出門走走');

export const WEEK = {
  papa: [papa, papa, papa, papa, papa, picnic(papa), papa],
  mama: [mama, mama, mama, mama, mama, picnic(mamaOff), mamaOff],
  mugi: [mugi, mugi, mugi, mugi, mugi, picnic(mugiOff), mugiOff],
};
