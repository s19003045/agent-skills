---
name: codex-gemini-relay
description: |
  從 Claude Code（或任何能跑指令的 agent）把工作交給 ChatGPT 與 Gemini：請另一個 AI 審查 Claude 的產出（第二意見）、
  產生圖片、產生影片。用使用者已經付費的訂閱（ChatGPT 方案、Google AI Pro），不需要 API 金鑰——審查與產圖走
  Codex CLI（codex exec／codex review）與 Antigravity CLI（agy -p），影片只能走 Gemini 網頁版的 Veo。
  涵蓋文件沒寫的坑：終端機的 Codex CLI 比 ChatGPT 桌面 app 內建的舊時，設定檔的預設模型被拒、錯誤訊息卻說是帳號不支援
  （兩支共用同一份模型清單，誰最後跑就寫成誰的）、codex review --commit 不能帶自訂指示、agy 沒登入時印出登入網址卻以結束碼 0 結束、
  Sora 網頁版已停止服務、Gemini「深入分析」模式回答自己只是文字 AI。
  附不花額度的預檢腳本，以及送一題預埋 bug 審查的實測。

  遇到下列情況就該使用：使用者說「請 ChatGPT／GPT／Codex／Gemini 看一下」「找別的 AI 審查」「要第二意見」「交叉檢查」
  「做一張圖」「產生插圖」「做一段影片」「Veo」「Sora」「Nano Banana」；要交叉檢查 Claude 自己寫的程式、文件或計畫；
  使用者提到有 ChatGPT 或 Gemini 的訂閱、想讓不同的 AI 分工。
---

# 把工作交給 ChatGPT 與 Gemini

以下每一條都在 2026-11-29 實測過（版本與數字見 `references/measurements.md`）。

## 先決定交給誰

| 任務 | 交給 | 怎麼叫 | 實測時間 |
|---|---|---|---|
| 審查（第二意見） | Codex 與 Gemini，重要的兩個都問 | `codex exec`／`codex review`、`agy -p` | 10–50 秒 |
| 圖片 | Codex 或 Gemini | 同上，叫它把檔案存進指定資料夾 | 約 45 秒 |
| 影片 | Gemini 網頁版（Veo） | 操作瀏覽器 | 約 70 秒，得到 10 秒短片 |

- 兩條 CLI 都用使用者的**訂閱額度**登入，不需要 API 金鑰。
- **兩條 CLI 都沒有影片功能**：Codex 沒有；Antigravity 自己回答只有產圖（`image-generator` 子代理）。
- ChatGPT 這邊沒有可用的影片路線：`sora.chatgpt.com` 顯示「Sora is no longer available」。

## 開工前：預檢

```bash
node scripts/preflight.mjs          # 不花額度：裝了沒、Codex 登入了沒、預設模型這個帳號能不能用
node scripts/preflight.mjs --live   # 另外各送一題預埋 3 個 bug 的審查（花一點額度）
```

- `--live` 是唯一看得出 **agy 有沒有登入**、以及 **Codex 該加哪個 `-m`** 的方法，也順便量兩邊各抓到幾個 bug。
- 預檢說某個 `-m` 可以時，之後的呼叫都加上它；不要擅自改使用者的設定檔。
- **登入只能使用者自己做**：`codex login`、在終端機跑一次 `agy`。agent 不要替他按登入、不要碰帳密。

## 送出去之前

- 內容會送到 OpenAI 或 Google。**不送**金鑰、密碼、`.env`、個資、病歷或客戶資料；審查只送需要看的檔案或 diff。
- Gemini 網頁版第一次使用會跳說明，預設會拿對話訓練模型。那是使用者本人的同意，不要替他按；建議他關掉活動記錄。
- 從網頁**下載**產出（影片、圖片）前，先告訴使用者檔名、來源、大小，等他說好。

## 審查（第二意見）

**Codex**——在一個工作資料夾裡、唯讀執行，最後一則回覆寫進檔案：

```bash
codex exec --skip-git-repo-check -s read-only -C <工作資料夾> -m <可用模型> -o <結果檔> "<指示>"
```

- 要它只回 JSON（`{"findings":[{"line":…,"severity":…,"issue":…}]}`），比較好整理；範例提示詞在 `scripts/preflight.mjs` 的 `reviewPrompt`。
- **回 `model_not_found`、訊息說「not supported when using Codex with a ChatGPT account」時，多半不是帳號的問題**：
  同一台電腦可能有兩支 Codex（終端機裝的 CLI、ChatGPT 桌面 app 內建的那支），設定檔的預設模型是較新的那支選的，
  舊的 CLI 不認得。它們還共用 `$CODEX_HOME/models_cache.json`，誰最後執行就寫成誰的清單（檔裡的 `client_version`），
  所以只看清單檔判斷不準。解法三選一：照 `--live` 說的 `-m`；更新 CLI；或直接用較新的那支（例如 Linux 上
  ChatGPT app 的 `resources/codex`）。
- 審一個 commit：`codex review --commit <sha> -c model="<可用模型>" -c sandbox_mode="read-only"`。
  **`--commit` 不能同時帶自訂指示**（直接報參數錯誤）；要自訂指示，就用 `codex exec` 並把 `git show <sha>` 的內容放進提示。
- Codex 的 log 可能混著別的 MCP 伺服器的錯誤（例如某個外掛的登入過期），與這次任務無關；以 `-o` 的檔案為準。

**Gemini**——agy 在目前目錄工作（沒有 `-C`），先 `cd`：

```bash
cd <工作資料夾> && agy --sandbox --print-timeout 3m -p "<指示>"
```

- **不要只看結束碼**：沒登入時它印出 Google 登入網址、等 30 秒、印 `Error: authentication timed out.`，結束碼仍是 0。
  輸出裡有 `Authentication required` 就是沒登入。

**拿回來之後**

- 每一條都是「別人的說法」：**回原始碼查證，再轉告使用者**，標明哪些查證屬實、哪些只在特定情況成立。
  實測時 Codex 對一個真實 commit 提兩點：一點屬實，一點只在特定情況成立。
- 兩邊抓到的不一樣。預埋 3 個 bug：Codex 抓 2 個（漏了「錯誤被吞掉回空陣列」），Gemini 抓 3 個。重要的東西兩邊都問。

## 圖片

**Codex**——要 `workspace-write` 才能把檔案放進資料夾：

```bash
codex exec --skip-git-repo-check -s workspace-write -C <輸出資料夾> -m <可用模型> -o <結果檔> \
  "用你的圖片產生功能畫一張圖：<描述>。畫好後把圖片檔複製到目前資料夾，檔名 <名稱>.png，最後只回報檔案路徑與尺寸。"
```

用的是 Codex 內建的圖片工具（ChatGPT 帳號就有，不需要 `OPENAI_API_KEY`）。沒叫它複製的話，
圖只會留在 Codex 自己的資料夾（`$CODEX_HOME/generated_images/`）。

**Gemini**：

```bash
cd <輸出資料夾> && agy --sandbox --print-timeout 4m -p \
  "用你的圖片產生工具畫一張圖：<描述>。存成目前資料夾的 <名稱>.png，最後只回報檔案路徑與尺寸。"
```

**交出去之前**：確認檔案存在、**自己打開看一眼**（有沒有照要求：無文字、比例、色調），再給使用者。
同一段 16:9 的描述，實測 Codex 給 1672×941、Gemini 給 1376×768。

## 影片（Gemini 網頁版的 Veo）

完整步驟與失敗時的樣子在 `references/gemini-web-video.md`。重點：

1. **先確認是付費帳號**：使用者付費的 Google 帳號不一定在 agent 連到的那個瀏覽器或設定檔裡。
   左下角帳號下方寫 Pro（或更高）才是；右上有「升級」多半是免費帳號。不是就停下來，請使用者換瀏覽器或設定檔，不要替他登入。
2. 開**新對話** → 輸入框的 `+` → 「建立影片」→ 模式選「自動」→ 送出描述。
3. 約一分鐘後出現「Your video is ready!」。**重播一次、在中段截圖**，確認描述的動作真的有出現，再回報。
4. 下載要使用者同意。

「深入分析」模式會回「我是一个文本 AI，这超出了我的能力范围」，在同一段對話改模式再送也一樣被拒；開新對話、用「自動」就成功。

## 版本會變

這些行為量自特定版本的 Codex CLI、Antigravity CLI 與當天的網頁。改版後懷疑行為變了，
**先跑 `scripts/preflight.mjs --live`**，再依 `references/measurements.md` 的方法重量、更新紀錄。
預檢腳本本身的測試：`node --test scripts/preflight.test.mjs`（假的 codex 與 agy，照實測行為回應，不連網）。
