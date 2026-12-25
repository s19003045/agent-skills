# 我們家的一天

卡通風的 3D 房子，家人照一週作息過日子。

- 開發：`npm install`、`npm run dev`（http://localhost:5188）
- 檢查：`npm run check`（資料、走得到走不到、整週模擬、聲音）
- 打包：`npm run build`，產生 `dist/index.html`，單一檔案，雙擊就能開
- 公開版：`npm run public`，寫到 `public-repo/`

| 想改的 | 檔案 |
|---|---|
| 牆、門窗、房間、家具擺放、窗簾 | `src/plan.js` |
| 家具長什麼樣子 | `src/house.js` 的 `MAKE` |
| 家人的樣子、每天幾點做什麼 | `src/family.js` |
| 每個活動在哪裡做、什麼姿勢 | `src/activities.js`；姿勢本身在 `src/people.js` 的 `POSE` |
| 家人交代過、不能改掉的習慣 | `scripts/habits.mjs`（不進公開版） |
| 配樂、音效 | `src/music.js`、`src/sfx.js` |
| 公開版要換掉什麼 | `public-edition/` |

## 哪些是真的、哪些是估的

- 照影片或照片做的：（列出來）
- 家人說明過的：（列出來）
- 先填的合理值、自由創作的：（列出來，等家人確認）
