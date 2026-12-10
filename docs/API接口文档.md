# 万有引力嘉年华 · HTTP 接口文档

面向 **买家端 / 展商端客户端** 对接。管理后台与现场工具复用同一套 API。

| 项目 | 说明 |
|------|------|
| 默认基址 | `http://127.0.0.1:3000` |
| 数据格式 | `application/json`（上传图片字段为 Base64 Data URL 字符串） |
| 字符编码 | UTF-8 |
| 联调密码 | 本地统一测试密码 `Carnival2027!`（见 `交付与验收.md`） |

> **H5 / 小程序联调（优先）** 见 `docs/前后台接口对齐.md` 与 `docs/前后台接口对齐-实现状态.md`。买家入口：`POST /auth/miniprogram` → `POST /buyer/application` → `POST /buyer/deal`；抽奖 `POST /draw` 须带定位；邀约/成交码为 6 位 `inviteCode` / `dealCode`。

---

## 1. 通用约定

### 1.1 鉴权

登录/登记成功后返回 `token`。需登录的接口在请求头携带：

```http
Authorization: Bearer <token>
```

会话有效期 **24 小时**（`sessions.expires` 为毫秒时间戳）。无效或过期返回 **401**。

### 1.2 错误响应

失败时 HTTP 状态码多为 **400**（业务校验）、**401**（未登录）、**403**（无权限）。Body 示例：

```json
{ "message": "请填写姓名、企业或门店名、手机号和凭证编号", "statusCode": 400 }
```

部分校验错误 `message` 为字符串数组。

### 1.3 角色

| role | 说明 |
|------|------|
| `buyer` | 买家（登记注册后） |
| `merchant` | 展商 |
| `admin` | 管理员 |
| `reviewer` | 后台操作员 |
| `checkin` | 现场签到 |
| `redeemer` | 兑奖 |

客户端主要使用 **`buyer`**、**`merchant`**；公开接口无需登录。

### 1.4 本地时间与模拟

`GET /activity` 与 `GET /state` 中的 `settings` 含：

| 字段 | 说明 |
|------|------|
| `start` / `end` | 活动日期 `YYYY-MM-DD` |
| `simulation` | `true` 时用 `date`、`simulationMinute` 代替真实日期/时刻 |
| `drawSchedules` | `[{ date, open, close }]` 抽奖开放时段（`HH:mm`） |
| `dailyLimit` | 买家单日抽奖次数上限 |
| `inviteLimit` | 邀请奖励资格券上限（默认 3） |
| `appearance` | 前端标题、banner HTTPS、主题色等 |

---

## 2. 公开接口（无需登录）

### 2.1 活动与奖池配置

`GET /activity`

**响应示例（字段节选）：**

```json
{
  "prizes": [
    {
      "id": 1,
      "pool": "qualification",
      "name": "示例奖品",
      "remaining": 10,
      "total": 10,
      "prize_date": null,
      "image": "https://...",
      "description": ""
    }
  ],
  "rates": [{ "prize_id": 1, "basis_points": 50000 }],
  "settings": {
    "start": "2027-03-10",
    "end": "2027-03-12",
    "drawSchedules": [],
    "dailyLimit": 5,
    "appearance": { "title": "", "banner": "", "color": "", "drawLabel": "" }
  }
}
```

- `pool`：`qualification` 专业买家池，`transaction` 展商成交池。  
- `basis_points`：百万分比概率（合计不超过 1000000 = 100%）。

### 2.2 裂变排行榜

`GET /leaderboard`

```json
[{ "name": "张三", "total": 5 }]
```

按 **成功邀请且受邀人已审核通过** 的人数降序。

### 2.3 埋点（可选）

`POST /track`

```json
{
  "visitor": "550e8400-e29b-41d4-a716-446655440000",
  "event": "landing"
}
```

`event` 枚举：`landing` | `invite_open` | `share_copy` | `register_start`。  
`visitor` 为 UUID。同访客同事件只记一次。

### 2.4 现场闸机签到配置（读取）

`GET /venue-gate`

```json
{
  "latitude": 31.2,
  "longitude": 121.5,
  "radius": 200,
  "link": "http://127.0.0.1:5173/",
  "code": "当日签到码 UUID",
  "day": "2027-03-10"
}
```

无配置时返回 `null`。

---

## 3. 账号

### 3.1 登录（展商 / 后台人员 / 已入库买家）

`POST /login`

```json
{ "phone": "13800000001", "password": "Carnival2027!" }
```

**响应：**

```json
{ "token": "...", "id": 1, "name": "管理员", "role": "admin" }
```

连续失败 **5 次** 锁定约 **15 分钟**（`登录已锁定，请稍后再试`）。

测试账号（见交付说明）：

| 手机号 | 角色 |
|--------|------|
| 13800000001 | admin |
| 13800000002 | buyer（需先登记或有库内用户） |
| 13800000003 | merchant |

### 3.2 小程序免登（H5 买家入口，推荐）

`POST /auth/miniprogram`（无需 Bearer）

本地联调设置环境变量 `CARNIVAL_MP_DEV=1`：

```json
{ "phone": "13800000002", "name": "测试买家" }
```

**响应：** `token`、`userId`、`role`、`phone`、`name`、`application`（可为 null）。

生产环境需传 `jsCode` 或 `mpSession`（微信服务端校验待接入）。

### 3.3 H5 报名（免登后）

`POST /buyer/application` · 需买家 token

```json
{
  "name": "张三",
  "company": "示例门店",
  "credential": "可选",
  "sector": "专业美容院线",
  "inviteCode": "6位展商邀约码",
  "inviterId": "可选，同行裂变"
}
```

### 3.4 码表查询（公开）

- `POST /lookup-invite-code` · `{ "inviteCode": "A3B9K2" }`
- `POST /lookup-deal-code` · `{ "dealCode": "X7M2P4" }`

### 3.5 买家成交提交（OCR 核验 + 发券）

`POST /buyer/deal` · 需买家 token

```json
{
  "dealCode": "6位成交展商码",
  "amount": 500,
  "image": "data:image/jpeg;base64,..."
}
```

**响应：** `transactionId`、`verifyStatus`（通过/不通过/待核验）、`reason`、`couponIssued`、`parsedExcerpt`。

OCR：`OCR_ENGINE=volc` 走火山引擎入口 `ocr-volc.py`，默认 `local` 为 RapidOCR。

### 3.6 买家登记（遗留 H5，不推荐）

`POST /register`

```json
{
  "name": "李四",
  "company": "示例美容院",
  "phone": "13900001111",
  "credential": "CRED-001",
  "sector": "专业美容院线",
  "inviterId": 12
}
```

| 字段 | 必填 | 说明 |
|------|------|------|
| name, company, phone, credential | 是 | 手机号 11 位；企业在排除名单则拒绝 |
| inviterId | 否 | 邀请人 `user_id`，须已通过审核 |

**响应：**

```json
{ "id": 99, "token": "...", "role": "buyer", "name": "李四" }
```

---

## 4. 买家 · 资质与状态

以下接口需 `Authorization: Bearer <buyer_token>`。

### 4.1 合并状态（推荐轮询）

`GET /state`

按角色裁剪数据。买家可见自身：

- `applications` 报名与审核状态  
- `coupons` 资格券 / 成交券  
- `draws` 抽奖记录  
- `transactions` 成交单  
- `invitations` 发出的邀请  
- `checkins` 签到记录  
- `settings` 活动配置  

`application` 主要字段：`id`, `status`（`pending`|`approved`|`supplement`|`rejected`）, `review_note`, `submissions`, `credential_number`, `created_at`, `company`, `latest_submission`。

### 4.2 上传资质材料（首次）

`POST /material`

```json
{
  "userId": 99,
  "image": "data:image/jpeg;base64,..."
}
```

要求：`jpeg|png|webp` Data URL，≤ 约 2MB。仅 `pending` 状态可传。

### 4.3 补件 / 重新提交

`POST /supplement`

Body 同 `/material`。仅 `rejected` 或 `supplement` 可提交；成功后将状态置为 `pending`，`submissions` 递增。

### 4.4 查看材料（原图）

`GET /material/:fileId`

**响应：**

```json
{ "image": "data:image/jpeg;base64,..." }
```

文件内容为存盘的 Data URL 文本。

---

## 5. 买家 · 签到

### 5.1 扫码地理签到

`POST /scan-checkin`

```json
{
  "userId": 99,
  "code": "venue-gate 当日 code",
  "latitude": 31.23,
  "longitude": 121.47,
  "accuracy": 30
}
```

校验当日码、定位精度与展馆半径后调用签到逻辑。

### 5.2 人工 / 后台代签到

`POST /checkin`

```json
{ "userId": 99, "operatorId": 1 }
```

规则摘要：

- 须 **审核通过**  
- 展期内（或模拟日期在 `start`–`end`）  
- **同日仅一次**；签到接口仍保留给现场台账，**不作为**买家 H5 抽奖前置（抽奖只校验定位围栏，见 `POST /draw`）

**响应：** `{ "ok": true }`

---

## 6. 买家 · 抽奖

`POST /draw`

```json
{
  "userId": 99,
  "couponId": 1001,
  "key": "client-unique-request-id",
  "latitude": 23.103,
  "longitude": 113.361,
  "accuracy": 35
}
```

**必填定位**：须在展馆围栏内（默认广州琶洲，半径 1200m，见 `GET /activity.settings`）。定位失败 **不扣券**。资格池要求 **审核通过**，不再要求 `/checkin` 签到。

| 字段 | 说明 |
|------|------|
| couponId | 可用券 `status=available` |
| key | 客户端幂等键，≤100 字符；同一券重复请求返回**原抽奖结果** |

**成功响应：**

```json
{
  "id": 501,
  "prize_id": 3,
  "prize": "奖品名称或「未中奖」"
}
```

常见错误：未在开放时段、今日次数用完、邀请券未签到、券不可用、库存不足等。

**业务摘要：**

- `qualification` 池：`basis_points` 为相对权重，库存只限制份数、不乘进权重。售罄奖退出，其权重按剩余奖相对份额分给仍有库存的奖；谢谢参与 = 100% − 全部奖品配置权重，不因售罄变大。库存原子扣减。  
- `transaction` 池：每日释放窗口内可能中出当日大奖（`daily_releases`）。  
- 常规资格池每人通常最多中一次（由券消耗与抽奖记录保证）。

---

## 7. 买家 · 成交确认

展商创建成交后，买家在 App 确认以领取 **成交券**。

### 7.1 展商码反查企业名（可选）

`POST /lookup-code`

```json
{ "code": "展商专属 UUID 码" }
```

→ `{ "company": "展商企业名" }`

### 7.2 确认成交

`POST /confirm`

```json
{
  "id": 交易单 id,
  "userId": 买家 id,
  "code": "展商专属码"
}
```

须：交易 `pending`、凭证 OCR 核验通过、展商码与展位企业一致。

**响应：** `{ "ok": true }` → 发放 `transaction` 类型券。

---

## 8. 展商端

登录 `role=merchant` 后 `GET /state` 仅返回：

- `booths` 本展商展位（含 `code` 专属展商码、`quota`/`used`）  
- `transactions` 本展位成交单  

### 8.1 录入成交

`POST /transaction`（展商 token 或 admin）

```json
{
  "boothId": 1,
  "phone": "13900001111",
  "amount": 500,
  "image": "data:image/png;base64,..."
}
```

| 规则 | 说明 |
|------|------|
| 金额 | ≥ 500 |
| 凭证 | 必传；本地 OCR 识别文字 |
| 核验 | 识别金额与录入一致且含展商名称，否则 `ok: false` 且单子作废 |
| 配额 | 展位 `used < quota`；凭证图不可重复用于其他单 |

**响应：**

```json
{ "ok": true, "reason": "" }
```

或 `{ "ok": false, "reason": "凭证中的企业或成交金额与开单不符" }`

### 8.2 取消未确认单（释放配额）

`POST /cancel`

```json
{ "id": 交易单 id, "boothId": 1 }
```

---

## 9. 管理端常用接口（参考）

操作员/管理员 token。客户端一般不需要，列出便于联调与排查。

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/state` | 全量业务数据（按角色过滤） |
| POST | `/review` | 资质审核 `{ id, status, submissions, checks, note, operatorId }` |
| POST | `/settings` | 活动/抽奖/裂变/外观配置 |
| POST | `/prizes` | 奖品保存 |
| POST | `/staff` | 创建后台账号（admin） |
| GET | `/evidence-image/:transactionId/:index` | 成交凭证原图 |
| POST | `/new-booth` `/quota` `/booth-number` | 展商展位管理 |
| POST | `/redeem` | 现场核销中奖 `{ id: drawId, operatorId }` |
| POST | `/paper` | 纸单补录 |
| POST | `/exclude` | 排除手机号 |

`POST /review`：`status` 为 `approved` / `rejected`（不通过）/ `supplement`（缺材料）。三项人工核验已取消，`checks` 可省略。

```json
{
  "id": 1,
  "status": "approved",
  "submissions": 1,
  "checks": {
    "材料完整清晰": "通过",
    "凭证真实性": "通过",
    "去重与名单核对": "通过"
  },
  "note": "",
  "operatorId": 1
}
```

---

## 10. 典型客户端流程

```mermaid
sequenceDiagram
  participant App as 买家 App
  participant API as API :3000

  App->>API: GET /activity
  App->>API: POST /register
  App->>API: POST /material
  Note over App,API: 等待审核通过（轮询 GET /state）
  App->>API: POST /scan-checkin
  App->>API: POST /draw
  Note over App,API: 展商 POST /transaction 后
  App->>API: POST /confirm
  App->>API: POST /draw（成交池券）
```

**展商端：**

1. `POST /login`（merchant）  
2. `GET /state` 读配额与展商码  
3. `POST /transaction` 上传凭证与买家手机号  

---

## 11. 环境与 CORS

- 本地：`启动系统.ps1` 启动 API **3000**、买家 **5173**、后台 **5174**。  
- 前端环境变量：`VITE_CARNIVAL_API` 指向 API 基址。  
- 跨域：开发态 Vite 代理或 API 需允许浏览器源（当前原型多为同机联调）。

---

## 12. 变更记录

| 日期 | 说明 |
|------|------|
| 2027-03 原型 | 初始文档，与 `api/src/app.controller.ts` 一致 |

如有字段增删，以仓库内 controller 为准；本文档路径：`docs/API接口文档.md`。