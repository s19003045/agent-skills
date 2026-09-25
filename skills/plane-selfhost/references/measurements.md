# 實測紀錄

環境：Ubuntu，Docker 29.8、Compose v2.33；Plane v1.4.2（GitHub release 2026-08-23）；實測日 2026-09-25。
來源專案：UberTeach 的進度牆（自架 Plane 當 issue 後端，前面是既有的 nginx）。

| # | 現象 | 怎麼重現 | 修法 |
|---|---|---|---|
| 1 | `docker compose pull` → `pull access denied for minio/minio, repository does not exist` | `docker manifest inspect minio/minio:latest` 失敗；`quay.io/minio/minio:latest` 也失敗；對照組 `postgres:15.7-alpine` 成功 | `pgsty/minio:RELEASE.2026-08-04T00-00-00Z`（Docker Hub 上約 77 萬次下載的社群維護版本） |
| 2 | override 的 `ports:` 沒加 `!override` 時，0.0.0.0 的綁定還在 | `scripts/selfhost.test.mjs` 最後一個 compose 測試用真的 `docker compose config` 解析 | `ports: !override` |
| 3 | 冷啟動 API log：`Could not connect to the endpoint URL: "http://plane-minio:9000/uploads"` | `docker compose up -d proxy`（MinIO 沒被帶起來）或 MinIO 比 API 慢 | override 加 `depends_on`；補起 MinIO 後 `docker compose restart api worker`，log 出現 `Bucket 'uploads' created successfully` |
| 4 | 預設 `DATABASE_URL` 寫死 `plane:plane` | 讀 `docker-compose.yml` 的 `x-app-env`：`${DATABASE_URL:-postgresql://plane:plane@plane-db/plane}` | env 裡一起設 `DATABASE_URL`、`AMQP_URL` |
| 5 | 裝好後 `GET /api/instances/` 回 `instance.is_setup_done: false`、`config.enable_signup: true` | `node scripts/check-live.mjs http://127.0.0.1:<埠>` | 先限制來源，再完成 `/god-mode/` 並關註冊 |
| 6a | `docker compose exec plane-db pg_dump -U plane -d plane` → `fe_sendauth: no password supplied` | 容器環境變數有 `PGHOST=plane-db` | `pg_dump -h /var/run/postgresql` |
| 6b | `docker compose exec plane-minio tar …` → exit 127 | MinIO 映像沒有 tar | `docker run --rm -v <專案>_uploads:/export:ro postgres:16-alpine tar -C /export -cf - .` |
| 7 | `docker compose config` 印出所有展開後的機密 | 實際在 agent 對話裡發生過一次，事後換掉了三把金鑰 | 用 `--quiet`／`--services`，或 `scripts/check-compose.mjs` |
| 8 | god-mode 建工作區＋關閉建立工作區後，管理員登入一般畫面卡在「You don't seem to have any invites…」 | 資料庫：`workspace_members.role=20`、`workspace_member_invites` 0 筆、`profiles.is_onboarded=false`、`last_workspace_id` 為空 | SKILL.md 第 8 點的 UPDATE，更新 1 筆後重新整理即進入工作區（2026-09-25 實測） |

備份的還原演練：把 `plane.dump` 用 `pg_restore --no-owner --no-privileges` 還原到一個全新的資料庫，
得到 110 張表、164 筆 Django migration 紀錄，與原資料庫一致。

另一個與 Plane 無關、但自架時會撞到的：主機上 docker 專案很多時，建 compose 網路出現
`all predefined address pools have been fully subnetted`（預設位址池 172.17–31/16 與 192.168.x/20 全用完）。
在 override 裡用 `ipam.config.subnet` 指定未使用的網段（例如 `10.213.0.0/24`）解決。

## 什麼時候要重新確認

- 第 1 條：MinIO 官方如果恢復發佈映像，或 `pgsty/minio` 停止維護。每次升級前跑一次
  `docker manifest inspect` 看兩邊的狀態。
- 第 8 條：Plane 新版的引導流程如果會承認既有的工作區成員資格，就不再需要。
- 第 3、4 條：Plane 新版的 `docker-compose.yml` 可能已經修掉。升級時用 `scripts/check-compose.mjs`
  對**只有官方檔案**的目錄跑一次，看哪幾條不再失敗，就把 override 對應的那段拿掉。
- API（`references/api.md`）：升級後重新讀一次原始碼的 `plane/api/urls/`。
