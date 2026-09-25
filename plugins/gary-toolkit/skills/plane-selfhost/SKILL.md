---
name: plane-selfhost
description: |
  用 docker compose 自架 Plane 社群版（開源的 Jira／Linear 替代品，makeplane/plane），
  以及透過它的 REST API 串接自己的系統。涵蓋官方安裝檔照做會壞、而且文件沒寫的事：
  - 官方設定用的 minio/minio 映像已從 Docker Hub 下架，照裝會拉不到。
  - proxy 預設綁 0.0.0.0，會繞過主機防火牆。
  - 冷啟動時 API 比 MinIO 先起來，找不到 uploads bucket。
  - 改了資料庫密碼、連線字串卻還寫死 plane:plane。
  - 第一個打開 /god-mode/ 的人就成為整台的管理員。
  - 在 god-mode 建工作區又關掉「其他人建立工作區」，管理員自己會卡在新手引導進不去。
  - 備份時 pg_dump 要密碼、MinIO 映像沒有 tar。
  附可直接用的 compose.override.yml、備份腳本、不印出機密的設定檢查、線上實例的安全檢查，
  以及從原始碼查證的 API 事實（驗證標頭、限流、游標分頁、用 external_id 防重複建立）。

  只要遇到下列任何一種情況就該使用：要安裝、升級、搬移或備份自架的 Plane；
  docker compose pull 出現 minio/minio「repository does not exist」；登入後只看到
  「You don't seem to have any invites to a workspace」；建網路時出現
  「all predefined address pools have been fully subnetted」；Plane 放在既有的 nginx 或反向代理後面；API 找不到 uploads bucket；要用程式建立 Plane 的 work item、留言、改狀態，
  或同步 Plane 的資料到自己的系統；評估要不要用 Plane 管 issue。
---

# 自架 Plane 社群版

Plane 官方的自架方式是下載 `docker-compose.yml` 與 `variables.env` 再 `docker compose up`。
照著做會遇到下面這些問題，官方文件都沒寫。每一條都在 Plane v1.4.2（2026-08 發佈）上實測過，
重現方法見 `references/measurements.md`。

## 八個坑

1. **`minio/minio` 已經不在 Docker Hub。** `docker compose pull` 回
   `pull access denied for minio/minio, repository does not exist`，`quay.io/minio/minio` 也拉不到。
   整個 compose 會因此起不來。社群維護的 `pgsty/minio` 是同一個伺服器、同樣的啟動參數，換 image 即可，
   並固定版號（見 `assets/compose.override.yml`）。
2. **proxy 預設綁在 `0.0.0.0:80` 與 `:443`。** 主機上已經有 nginx 時會衝突；
   而且 docker 公開的連接埠會**繞過主機防火牆**（ufw 擋不住）。
   要改成 `127.0.0.1:<埠>`，並且 override 必須寫 `ports: !override`（Compose 2.24 以上）：
   少了 `!override`，compose 會把新設定**附加**在原本的 0.0.0.0 綁定後面，而不是取代。
3. **後端不等 MinIO。** 官方檔案裡 `api`、`worker` 沒有 `depends_on: plane-minio`。
   冷啟動時 API 先起來，log 出現 `Could not connect to the endpoint URL: "http://plane-minio:9000/uploads"`，
   上傳檔案會失敗，要重啟 api 才會建 bucket。override 補上 `depends_on`。
   另外，`docker compose up -d proxy` 不會帶起 `plane-minio` 與 `migrator`（沒有人依賴它們）；
   第一次請直接 `docker compose up -d`。
4. **改密碼要連線字串一起改。** `variables.env` 的 `DATABASE_URL=`、`AMQP_URL=` 是空的，
   compose 會用預設值 `postgresql://plane:plane@…`、`amqp://plane:plane@…`。
   只改 `POSTGRES_PASSWORD`／`RABBITMQ_PASSWORD` 的話，資料庫用新密碼初始化，後端卻用舊密碼連，連不上。
   另外 `SECRET_KEY`、`LIVE_SERVER_SECRET_KEY` 的範本值是 `change-this-key-on-deployment`，
   MinIO 帳密是 `access-key`／`secret-key`，都要換掉。
5. **`/god-mode/` 先到先得。** 裝好之後、還沒建 instance admin 之前，**第一個打開 `/god-mode/` 的人
   就成為整台 Plane 的管理員**，而且預設 `enable_signup: true`（任何人可註冊）。
   在反向代理把網址對外之前，先限制來源（只允許自己的 IP 或 VPN），完成設定、關掉公開註冊，再決定要不要放寬。
   `scripts/check-live.mjs` 會告訴你目前是不是這個狀態。
6. **備份的兩個細節。**
   - Plane 的資料庫容器設了 `PGHOST=plane-db`，在容器裡直接 `pg_dump` 會走 TCP 並要求密碼
     （`fe_sendauth: no password supplied`）。要加 `-h /var/run/postgresql` 走本機 socket。
   - MinIO 映像裡沒有 `tar`（exit 127）。上傳檔要用一個臨時容器唯讀掛上資料卷來打包。
   - `assets/backup.sh` 兩件都處理了；任何一步失敗會刪掉不完整的備份並回非 0。
7. **`docker compose config` 會把 env 檔裡的所有機密展開印出來。** 在 agent 的對話、CI log、
   issue 裡跑它等於公開機密。要檢查設定合不合法，用 `--quiet`；要看服務，用 `--services`；
   要檢查內容，用 `scripts/check-compose.mjs`（只印規則名稱，不印值）。
8. **管理員自己卡在新手引導。** 在 god-mode 的 Workspaces 建了工作區，又打開
   「Prevent anyone else from creating a workspace.」之後，用管理員帳號登入一般畫面會停在：
   「You don't seem to have any invites to a workspace and your instance admin has restricted creation of new workspaces.」
   資料庫裡這個人其實已經是該工作區的管理員（`workspace_members.role = 20`），但他的 `profiles.is_onboarded`
   還是 `false`：網頁版只要引導沒完成，就只給「接受邀請」或「建立工作區」兩條路，不看既有的成員資格。
   - 預防：**先用管理員帳號登入一般畫面、在那裡完成引導並建第一個工作區**，再去 god-mode 關掉建立工作區。
   - 已經卡住時，只改那一個人的引導狀態（在資料庫容器裡跑，替換 email 與工作區代號）：
     ```sql
     UPDATE profiles p SET is_onboarded = true,
       onboarding_step = '{"workspace_join": true, "profile_complete": true, "workspace_create": true, "workspace_invite": true}'::jsonb,
       last_workspace_id = (SELECT id FROM workspaces WHERE slug = '<工作區代號>' AND deleted_at IS NULL)
     FROM users u WHERE p.user_id = u.id AND u.email = '<管理員 email>';
     ```
     要剛好更新 1 筆；重新整理後直接進工作區。另一個做法（暫時打開建立工作區）會讓引導畫面叫你**再建一個**工作區，不建議。

## 建議的做法

1. 官方的 `docker-compose.yml` 與 `variables.env` **原封不動**放進 repo；所有本地修改放在另一個
   `compose.override.yml`，每一條寫原因。升級時直接覆蓋官方檔，再逐條檢查 override 還需不需要。
2. 從 `variables.env` 複製出 `plane.env`（權限 600、不進 git），換掉第 4 點的所有值，
   `APP_RELEASE` 固定成實際版號（範本是 `stable`）。
3. 放在既有反向代理後面時：Plane 設 `LISTEN_HTTP_PORT=<本機埠>`、`SITE_ADDRESS=:80`、
   `WEB_URL=https://<網域>`、`CORS_ALLOWED_ORIGINS=https://<網域>`；TLS 在反向代理終結。
   反向代理要轉 WebSocket（`Upgrade`／`Connection` 標頭），Plane 的即時協作用得到。
4. 主機上已經有很多 docker 專案時，先看 `docker network create` 還建不建得出網路：Docker 預設的位址池
   （172.17–31/16 與 192.168.x/20）用完時會出現 `all predefined address pools have been fully subnetted`，
   整個 compose 起不來。這時在 override 的 `networks:` 用 `ipam.config.subnet` 指定主機路由表裡沒有的網段
   （`ip route show table all` 查，連 Tailscale 的也要看），不要去改 Docker daemon 的全域設定。
5. 跑檢查：
   ```bash
   node scripts/check-compose.mjs <放 docker-compose.yml 的目錄>
   ```
   全部 ✓ 才 `docker compose up -d`。
6. 起來之後、對外之前：
   ```bash
   node scripts/check-live.mjs http://127.0.0.1:<本機埠>
   ```
   先看到兩個 ✗（還沒有管理員、開放註冊）是正常的；限制來源 → 完成 `/god-mode/` → 關註冊，再跑一次要全 ✓。
7. 排程跑 `assets/backup.sh`，並至少做一次還原演練（`pg_restore` 到一個臨時資料庫）。

## 用 API 串接

寫程式呼叫 Plane 之前先讀 `references/api.md`。重點：

- 驗證是 `X-Api-Key` 標頭；每把金鑰預設 **60 次／分鐘**。每次有人看頁面都去問 Plane 很快就會用完，
  讀取多的系統要自己存一份鏡像，背景同步。
- 清單是游標分頁（`results`、`next_cursor`、`next_page_results`），不是頁碼。
- 建立 work item 或留言時帶 `external_source`＋`external_id`：重送同一筆會得到 **409**，不會重複建立。
  留言的回應也帶 `external_source`，可以用來分辨「我的程式寫的」與「人在 Plane 裡寫的」。
  **不要用作者判斷**：API 金鑰常常就是開發者本人的帳號。
- 社群版的 work item 清單不接受 `pql`／`filters`（回 400），要自己在程式裡篩。

## 檔案

| 檔案 | 用途 |
|---|---|
| `assets/compose.override.yml` | 第 1、2、3 點的修正，直接放在官方檔案旁邊用 |
| `assets/backup.sh` | 資料庫＋上傳檔的備份（第 6 點） |
| `assets/plane-v1.4.2/` | 實測時的官方原檔，給檢查腳本的測試用，也方便比對新版改了什麼 |
| `scripts/check-compose.mjs` | 解析實際的 compose 設定，檢查第 1～4 點與網址設定；只印結果不印值 |
| `scripts/check-live.mjs` | 檢查線上實例是否還沒有管理員、是否開放註冊（第 5 點） |
| `references/api.md` | 從 plane-backend 原始碼查證的 API 事實 |
| `references/measurements.md` | 每一條的實測日期、版本與重現方法 |
