// 每個活動：在哪裡做、什麼姿勢。這個檔案也只有資料。
// spot = [位置 x, z, 先走到這裡再就位的 x, z, 面向幾度]；角度與 plan.js 相同（0 南、90 東、180 北、-90 西）
// by：固定給某個人的位置；spots：先到先用的位置。y：離地多高（躺在床上）
// seat：坐多高；每個位置高度不同時用 seats，順序跟 spots 一樣（配 by 時寫成 { 誰: 高度 }）
// pose 要在 people.js 的 POSE 裡有：stand walk wash cook reach sit eat read write type sleep。躺著的人面向要跟床的 ry 相同
import { FRONT } from './plan.js';

const S = 0, E = 90, N = 180, W = -90;
const SEAT = { mom: [-2.72, 1.2, -2.72, 0.85, S], kid: [-2.08, 1.2, -2.08, 0.85, S], dad: [-2.4, 2.6, -2.4, 2.95, N] };
const OUT = [[...FRONT.out, ...FRONT.in, FRONT.deg]]; // 出門：從大門走出去
const eat = { by: SEAT, pose: 'eat', seat: 0.46, kind: 'meal' };
const away = (text) => ({ spots: OUT, pose: 'stand', kind: 'out', text });

export const ACTS = {
  睡覺: { by: { dad: [4.3, 2.95, 4.3, 1.65, N], mom: [3.5, 2.95, 3.5, 1.65, N], kid: [4.4, -2.45, 3.62, -2, S] }, pose: 'sleep', y: 0.5, kind: 'sleep' },
  盥洗: { spots: [[0.08, -1.4, -0.05, -1.4, E]], pose: 'wash', kind: 'care' },
  洗澡: { spots: [[-0.1, -3.08, -0.1, -2.5, S]], pose: 'stand', kind: 'care', hidden: true, shut: '浴室門' }, // 洗澡時不畫人，只把門關上
  煮飯: { spots: [[-2.5, -2.58, -2.5, -2.45, N]], pose: 'cook', kind: 'cook' },
  吃早餐: eat, 吃午餐: { ...eat }, 吃晚餐: { ...eat },
  看書: { spots: [[1.38, 2.2, 0.9, 2.2, W], [1.38, 3, 0.9, 3, W], [0.35, 2.6, 0.35, 2.4, E]], pose: 'read', seats: [0.42, 0.42, 0.12], kind: 'hobby' },
  寫作業: { by: { kid: [1.62, -2.2, 1.85, -2.2, W] }, pose: 'write', seat: 0.46, kind: 'work' },
  用電腦: { spots: [[3.6, 0.84, 3.6, 1.1, N]], pose: 'type', seat: 0.46, kind: 'work' },
  拉開窗簾: { spots: [[-0.25, 3.62, -0.25, 3.45, S]], pose: 'reach', kind: 'chore', curtain: ['living', true] },
  收窗簾: { spots: [[-0.25, 3.62, -0.25, 3.45, S]], pose: 'reach', kind: 'chore', curtain: ['living', false] },
  上班: away('在公司'), 上學: away('在學校'), 出門走走: away('出門走走'),
};
export const spotsOf = (def, id) => (def.by ? [def.by[id]].filter(Boolean) : def.spots);
