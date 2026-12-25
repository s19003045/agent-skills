# agent-skills

可同時用於 **Claude Code** 與 **Codex** 的 skill 集合。

兩邊的 skill 格式相同（`SKILL.md` + YAML frontmatter + `references/` `assets/` `scripts/`），
所以同一份內容不必寫兩次，只有安裝方式不同。

## 收錄的 skill

| Skill | 做什麼 | 來源 |
|---|---|---|
| [`gas-sheets-app`](skills/gas-sheets-app) | 用 Google 試算表當資料庫、Google 帳號登入、不架後端做出有權限控管的網頁應用。含可直接跑的骨架、本機測試工具、部署流程 | 一個實際開發並部署完成的課程管理系統 |
| [`shared-agent-instructions`](skills/shared-agent-instructions) | 讓一份專案說明書同時被 Codex（AGENTS.md）與 Claude Code（CLAUDE.md）完整讀到：符號連結在 Windows 變成一行字、Codex 只讀前 32 KiB 且無聲截斷、Codex 不讀 CLAUDE.md。含靜態檢查與「看 Codex 實際收到什麼」的腳本 | 一個要交接給 Windows + Codex 團隊的平台專案 |
| [`plane-selfhost`](skills/plane-selfhost) | 用 docker compose 自架 Plane 社群版並用 API 串接：官方的 minio/minio 映像已下架、proxy 綁 0.0.0.0 繞過防火牆、後端不等 MinIO、/god-mode/ 先到先得、備份時 pg_dump 要密碼與 MinIO 沒有 tar。含 override、備份腳本、不印機密的設定檢查、線上實例檢查，以及從原始碼查證的 API 事實 | 一個自架 Plane 當 issue 後端的進度牆專案 |
| [`agent-ready-docs`](skills/agent-ready-docs) | 讓 agent 照 repo 裡的文件開發、換人換 agent 也接得下去的文件分工：說明書只放規則與指路、計畫、點子暫存區、封閉的規格清單、劇本、交接與決策紀錄。附六個踩出來的做法（規則要寫誰在哪天決定、「規則只在哪個檔」、agent 的本機記憶不會交接…）與檢查文件有沒有爛掉的腳本（指到不存在的檔案、索引漏列） | 同一個要交接給 Windows + Codex 團隊的平台專案 |
| [`codex-gemini-relay`](skills/codex-gemini-relay) | 從 Claude Code 把工作交給 ChatGPT 與 Gemini，用已付費的訂閱、不需要 API 金鑰：請另一個 AI 審查（Codex CLI、Antigravity CLI）、產圖（兩邊的 CLI 都行）、產影片（只有 Gemini 網頁版的 Veo）。坑：終端機的 Codex 比桌面 app 內建的舊時預設模型被拒、訊息卻說是帳號；兩支共用模型清單檔；agy 沒登入仍以 0 結束；Sora 已停止服務。含不花額度的預檢與送預埋 bug 審查的實測腳本 | 同一個平台專案裡讓三家 AI 分工的實測 |
| [`home-video-to-3d`](skills/home-video-to-3d) | 把居家巡視影片做成網頁上的卡通風 3D 房子，家人照一週作息在裡面生活，有合成的配樂與音效，再產生去掉私人資料的公開版。含可直接跑的 three.js 骨架（虛構的房子與家人）、把影片拆成帶時間的總覽圖、不開瀏覽器走完一整週的檢查、公開版掃描。坑：直拍影片的寬高是反的、門口一道看不見的牆、剖切設了沒作用、背景分頁量到的格數是假的、改了名字的作息仍公布家裡何時沒人 | 一個實際做完並上線的 3D 住家專案 |

---

## 安裝

### Claude Code

在 Claude Code 的對話框裡輸入（這兩行是 Claude Code 的指令，不是 shell 指令）：

```text
/plugin marketplace add s19003045/agent-skills
/plugin install gary-toolkit@gary-agent-skills
```

在終端機裝，用 `claude` 指令：

```bash
claude plugin marketplace add s19003045/agent-skills
```

```bash
claude plugin install gary-toolkit@gary-agent-skills --scope user
```

marketplace 的名稱是 `gary-agent-skills`，不是 repo 名稱 `agent-skills`：Claude Code（2026-11 實測 2.1.330）把
`agent-skills` 保留給 Anthropic 官方，用這個名稱的 marketplace 會被拒絕加入
（`The name 'agent-skills' is reserved for official Anthropic marketplaces`）。`claude plugin validate` 不檢查這一點。

### Codex

複製到 `$CODEX_HOME/skills/`（預設是 `~/.codex/skills/`）：

```bash
git clone https://github.com/s19003045/agent-skills.git /tmp/agent-skills
cp -r /tmp/agent-skills/skills/gas-sheets-app ~/.codex/skills/
cp -r /tmp/agent-skills/skills/shared-agent-instructions ~/.codex/skills/
cp -r /tmp/agent-skills/skills/plane-selfhost ~/.codex/skills/
cp -r /tmp/agent-skills/skills/agent-ready-docs ~/.codex/skills/
cp -r /tmp/agent-skills/skills/codex-gemini-relay ~/.codex/skills/
cp -r /tmp/agent-skills/skills/home-video-to-3d ~/.codex/skills/
```

也可以請 Codex 用內建的 `skill-installer` 從這個 repo 的 `skills` 路徑安裝。

需確認 `~/.codex/config.toml` 有啟用：

```toml
[features]
skills = true
```

### 手動安裝（任何支援 SKILL.md 的工具）

直接把 `skills/<name>/` 整個目錄複製到該工具的 skill 目錄即可。
skill 內容不含任何工具專屬的路徑或指令。

---

## 這個 repo 的品質標準

skill 最大的風險不是寫得不好，而是**悄悄腐化** —— 內容過期、資產壞掉、
description 打錯導致永遠不被觸發。這些都不會有人主動發現，
只會在某天被用到時給出很有自信的錯誤指引。

所以每份 skill 都要滿足：

**1. 內容必須是查不到的東西。** 判準是「這個知識是不是文件裡沒有、或查到的是錯的」。
模型本來就會的事情（怎麼寫 React component）不該放進來 —— 那只會佔用 context 又沒有增益。

**2. 附可執行的驗證。** 光有文字沒有用。`gas-sheets-app` 附了 `smoke.test.js`，
CI 會照 `SKILL.md` 教的步驟把骨架實際組起來跑一遍。
撰寫時就是靠這個驗證當場抓到兩個 bug。`shared-agent-instructions` 的檢查腳本附 `scripts/*.test.mjs`，
用真的 git repo 重現每一種壞法；寫的時候也抓到腳本自己的一個 bug。

**3. description 要寫明觸發情境。** 它是唯一決定「會不會在對的時機被想起來」的欄位。
內容再好，不觸發就等於不存在。CI 會擋掉太短的 description。

**4. 不夾帶憑證或個資。** CI 會掃私鑰、OAuth 用戶端 ID、Apps Script 部署 ID、GitHub token。

---

## 開發

```bash
npm install
npm run check
```

`check` 會依序跑三件事：

| 指令 | 檢查什麼 |
|---|---|
| `npm run validate` | frontmatter、name 與目錄一致、description 長度、內文引用的檔案存在、無憑證外洩、無 Claude 專屬路徑 |
| `npm run sync:check` | `plugins/` 底下的副本與 `skills/` 一致 |
| `npm test` | 照 SKILL.md 的步驟組裝骨架並實際跑測試；skill 的 `scripts/*.test.mjs` 用 `node --test` 跑 |

### 目錄結構

```
skills/<name>/            ← 正本。Codex 直接用，手動安裝也用這裡
  SKILL.md                  內容主體（500 行以內，其餘放 references/）
  references/               按需讀取的細節文件
  assets/                   可複製使用的程式碼
  scripts/                  可執行的工具
  evals/                    觸發測試用的提問範例

.claude-plugin/           ← Claude Code marketplace 目錄（必須在 repo 根目錄）
plugins/<plugin>/skills/  ← 由 skills/ 同步而來，勿手動編輯
```

`plugins/` 底下是重複的一份，因為 Claude Code 的 marketplace 要求那個目錄結構。
本來可以用 symlink 省掉，但 marketplace 安裝時若遇到不支援 symlink 的環境會**靜默失敗** ——
那是「沒有人裝得起來」等級的問題，不值得為了省 100KB 冒險。
改用同步腳本 + CI 檢查，讓 drift 不可能發生。

### 新增一個 skill

```bash
mkdir -p skills/<name>
# 寫 SKILL.md，把細節放 references/
npm run sync      # 同步到 plugins/
npm run check     # 全部通過才提交
```

新 skill 也要加進 `.claude-plugin/marketplace.json` 對應 plugin 的說明，
並更新本檔案上方的表格。

---

## 授權

MIT
