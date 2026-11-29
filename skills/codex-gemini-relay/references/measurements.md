# 實測紀錄

## 2026-11-29

環境：Ubuntu 桌面；`codex-cli 0.156.1`（ChatGPT 帳號，Pro Lite 方案）；Antigravity CLI `agy 1.5.20`（Google 帳號）；
Gemini 網頁版（Google AI Pro）。驅動端是 Claude Code。

### 審查：預埋 3 個 bug

樣本是 `assets/planted-bugs.ts`：第 9 行 SQL 字串拼接、第 12–13 行把錯誤吞掉回空陣列、第 19 行版號用字串比大小。
提示詞要求只回 JSON（同 `scripts/preflight.mjs` 的 `reviewPrompt`）。

| 送給 | 指令 | 時間 | 抓到 |
|---|---|---|---|
| Codex | `codex exec -s read-only -m <可用模型> -c model_reasoning_effort=medium -o …` | 9 秒 | 2／3：SQL、版號（漏了吞錯誤） |
| Gemini | `agy --sandbox --print-timeout 3m -p …` | 20 秒 | 3／3 |

### 審查：真實的 commit

`codex review --commit <sha> -c model=… -c sandbox_mode="read-only"` 審一個 370 行的 commit（排程用的 shell 腳本與測試），51 秒。
提兩點，回原始碼查證：
- 「`docker ps` 只列出執行中的容器，容器停了會被當成『這台沒有』而略過、整支回報正常」——**屬實**，之後修掉。
- 「檢查的是佈署資料夾的套件清單，不一定是正在跑的那一版」——**只在特定情況成立**（佈署做到一半、用舊標籤退回而沒有簽出舊版）。

`codex review --commit <sha> "<自訂指示>"` 直接報錯：`the argument '--commit <SHA>' cannot be used with '[PROMPT]'`。

### 圖片

同一段描述（扁平插畫、護理師在電腦前、旁邊一個小機器人、淺藍白色調、16:9、無文字）：

| 送給 | 時間 | 結果 |
|---|---|---|
| Codex（`-s workspace-write`，內建 `image_gen`，不需要 `OPENAI_API_KEY`） | 42 秒 | 1672×941 PNG，照要求 |
| Gemini（agy 的 `image-generator` 子代理） | 51 秒 | 1376×768 PNG，照要求 |

### 影片

- 問 agy 有沒有影片工具：它列出自己的工具，`image-generator`「僅支援圖片生成與編輯，不支援影片生成」，12 秒。
- Codex 內建的 skill 只有 imagegen 等，沒有影片相關的。
- `https://sora.chatgpt.com/` 轉到 `/sunset`：「Sora is no longer available. You can export your data at any time.」
- Gemini 網頁版：三次嘗試的經過見 `references/gemini-web-video.md`；成功那次送出到完成約 70 秒，得到 10 秒影片，第 3 秒左右出現描述的揮手動作。

### 其他

- **預設模型被拒，原因是 CLI 太舊，不是帳號**：同一台電腦有兩支 Codex——終端機用的 `codex-cli 0.156.1`
  與 ChatGPT 桌面 app 內建的 `/usr/lib/chatgpt/resources/codex`（`0.171.0-alpha.13.2`）。設定檔的預設模型
  `gpt-6.1-sol` 是新版才有的：
  - 0.156.1 不加 `-m`：5 秒內失敗，`The 'gpt-6.1-sol' model is not supported when using Codex with a ChatGPT account.`
    （`model_not_found`／`model_not_in_accessible_catalog`）——訊息說的是帳號，其實是版本。
  - 0.171.0 同一個帳號、同一份設定：7 秒成功。
  - 0.156.1 依新版清單往下試：`gpt-6.2-sol`、`gpt-6.2-astra`、`gpt-6.1-terra` 也被拒，`gpt-6-astra` 可以（`gpt-6-sol` 也可以）。
  - 兩支共用 `$CODEX_HOME/models_cache.json`：0.156.1 跑完，檔案的 `client_version` 是 0.156.1、沒有 `gpt-6.1-sol`；
    0.171.0 跑完變成 0.171.0、有 `gpt-6.1-sol`。所以只看清單檔下不了結論，`preflight.mjs` 只在 `client_version`
    與這支 CLI 相同時才拿清單判斷，否則以 `--live` 實際呼叫為準（被拒的請求幾秒就回，照清單往下試）。
- **agy 沒登入**：`agy --sandbox --print-timeout 4m -p "…"` 印出 Google 的 OAuth 網址、
  `Waiting for authentication (timeout 30s)...`、`Error: authentication timed out.`，**結束碼 0**，31 秒。
  使用者在終端機跑一次 `agy` 登入之後，同樣的指令就正常。登入後憑證存在系統的鑰匙圈，不送題目看不出有沒有登入。
- **兩個瀏覽器**：預設連到的瀏覽器裡，ChatGPT 是免費版、Gemini 是另一個免費帳號；付費帳號在另一個瀏覽器設定檔。
  用瀏覽器工具的切換功能、由使用者在那個瀏覽器按連線後才拿到付費帳號。

## 重量一次

```bash
node scripts/preflight.mjs --live
```

它送同一份樣本給兩邊、算各抓到幾個，順便確認 agy 有沒有登入、Codex 的 `-m` 選對沒有。
圖片與影片沒有自動化的量法：照 SKILL.md 送同一段描述，記下時間、尺寸，打開看是否照要求，更新上面的表。
