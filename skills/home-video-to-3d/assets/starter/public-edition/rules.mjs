// 公開版要換掉什麼。改了私人版的程式後，重跑 node scripts/make-public.mjs 就會重新產生
// scripts/habits.mjs（家人交代過的習慣）刻意不列在 files 裡，不要加進去
export default {
  repo: 'our-home-3d', // 公開儲存庫的名稱
  files: ['index.html', 'package.json', 'vite.config.js', 'src', 'scripts/check.mjs', 'scripts/check-sound.mjs', 'scripts/contact-sheet.js'],
  // 整份換掉的檔案：公開版裡的路徑 → 用哪一份
  swap: { 'src/family.js': 'public-edition/family.js', 'README.md': 'public-edition/README.md', '.github/workflows/pages.yml': 'public-edition/pages.yml' },
  // 每個檔案都套用的取代。換英文代號時前後要加 \b（完整的字才換），先確認新名字沒有跟程式裡的變數撞名
  everywhere: [[/\bdad\b/g, 'papa'], [/\bmom\b/g, 'mama'], [/\bkid\b/g, 'mugi']],
  // 只改某個檔案的某一句：[原文, 換成]。原文必須剛好出現一次，私人版改過這一句就會停下來提醒
  only: { 'package.json': [['"name": "home-3d"', '"name": "our-home-3d"']] },
  // 掃描時不可以出現的字。家人的名字會自動加進來；這裡放店名、學校、社區、車站、寵物名、品牌、公司……
  // 還有會透露「這是照真的房子做的」的說法
  forbid: [/依(影片|照片)|家人提供|影片中/, /[\w.+-]+@(gmail|outlook|yahoo|icloud)\./i, /\/(home|Users)\/\w+/],
};
