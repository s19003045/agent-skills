# Plane REST API（社群版 v1.4.2）

以下是讀 `makeplane/plane-backend:v1.4.2` 映像裡的原始碼（`plane/api/urls/`、`plane/api/views/`、
`plane/api/serializers/`、`plane/utils/paginator.py`）查證的，不是只看文件。要自己查：

```bash
cid=$(docker create makeplane/plane-backend:v1.4.2) && docker cp "$cid":/code/plane/api ./plane-api && docker rm "$cid"
```

## 驗證與限流

- 標頭 `X-Api-Key: <token>`（`plane/api/middleware/api_authentication.py`）。
- 限流由 `API_KEY_RATE_LIMIT` 決定，預設 `60/minute`。
- 金鑰在 Plane 網頁的設定裡建立；它代表建立它的那個使用者，權限也跟那個人一樣。

## 路由（都在 `/api/v1/` 底下，結尾要有 `/`）

| 用途 | 方法與路徑 |
|---|---|
| 目前金鑰的使用者 | `GET users/me/` → `{id, first_name, last_name, email, avatar, avatar_url, display_name}` |
| 工作區成員 | `GET workspaces/<slug>/members/` → **直接回陣列**，每筆是上面那種使用者加 `role` |
| 專案 | `GET workspaces/<slug>/projects/<project_id>/` → 內含 `identifier`（UT-12 的 UT） |
| 狀態 | `GET …/projects/<id>/states/` → 每筆有 `group`：`backlog`、`unstarted`、`started`、`completed`、`cancelled` |
| 標籤 | `GET`／`POST …/projects/<id>/labels/`（`{name, color}`） |
| work item 清單／建立 | `GET`／`POST …/projects/<id>/issues/` |
| 單一 work item | `GET`／`PATCH`／`DELETE …/projects/<id>/issues/<issue_id>/` |
| 用編號找 | `GET workspaces/<slug>/issues/<IDENT>-<n>/` |
| 留言 | `GET`／`POST …/issues/<issue_id>/comments/` |

work item 的欄位：`id`、`sequence_id`（編號的數字）、`name`、`description_html`、`state`（狀態 id）、
`labels`（id 陣列）、`created_at`、`updated_at`。回應不含 `description_stripped`。

留言的欄位：`id`、`comment_html`、`actor`（作者 id）、`created_at`、`created_by`、
`external_source`、`external_id`。不含 `comment_stripped`。

## 分頁

清單回：

```json
{ "results": [], "next_cursor": "100:1:0", "next_page_results": true, "total_results": 0, "count": 0 }
```

用 `?per_page=100&cursor=<next_cursor>` 翻頁，直到 `next_page_results` 是 `false`。`per_page` 上限 1000。
有些端點（例如成員）不分頁、直接回陣列，程式要兩種都接受。

## 防止重複建立

`POST …/issues/` 與 `POST …/comments/` 都接受 `external_source`、`external_id`。
同一組再送一次：

- work item：**409**，用 `GET …/issues/?external_source=<s>&external_id=<id>` 取回原本那筆（回單一物件）。
- 留言：**409**，回應內容是 `{"error": "...", "id": "<原本那則的 id>"}`。

網路逾時後重送，用這個就不會多出一筆。

## 社群版的限制

- `GET …/issues/` 帶 `pql` 或 `filters` 參數回 400（「not supported on this Plane edition」）。
  可以用 `order_by`（白名單內的欄位，例如 `-created_at`、`state__group`）。
- 雲端免費版與社群版功能相同；GitHub 整合、Intake 的表單與 email 收件是付費版才有，要自己用 API 做。
