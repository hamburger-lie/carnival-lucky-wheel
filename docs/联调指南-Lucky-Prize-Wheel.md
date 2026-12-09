# 联调指南 · Lucky-Prize-Wheel（GitHub 客户端）

仓库：[yuq7-Yang/Lucky-Prize-Wheel](https://github.com/yuq7-Yang/Lucky-Prize-Wheel.git)

客户端通过 `window.LuckyWheelHost` 对接后台，**不要**走 OpenAPI 里的 `/api/v1` 前缀；实际对接本仓库 **Nest API 根路径**（与 `docs/前后台接口对齐-实现状态.md` 一致）。

## 1. 启动后台

```powershell
cd D:\workspace\大转盘\api
$env:CARNIVAL_LOCAL_DB = "1"
$env:CARNIVAL_MP_DEV = "1"
npm run start:dev
```

管理端改奖池/审核：`admin` → `npm run dev`，`13800000001` / `Carnival2027!`

## 2. 拉取客户端并开静态站

```powershell
git clone https://github.com/yuq7-Yang/Lucky-Prize-Wheel.git
cd Lucky-Prize-Wheel
python -m http.server 8080
```

浏览器打开（**联调模式**，会加载 `host-carnival.js`）：

```
http://127.0.0.1:8080/index.html?api=1&phone=13900009988#/wheel
```

- `phone`：11 位买家手机号（`CARNIVAL_MP_DEV=1` 下免微信校验）
- 可选 `apiBase=http://你的API地址:3000`
- 定位与抽奖需 **HTTPS 或 localhost**；真机小程序内用正式域名

## 3. 桥接映射（LuckyWheelHost → 本 API）

| 客户端方法 | 后台接口 |
|------------|----------|
| （会话） | `POST /auth/miniprogram` |
| `getState()` | `GET /state` + `GET /activity` |
| `submitApplication()` | `POST /buyer/application` + `POST /material` |
| `getVendor(code)` | `POST /lookup-deal-code` |
| `verifyDeal()` | `POST /buyer/deal` |
| `draw()` | `POST /draw`（带 latitude/longitude/accuracy） |

成交展商码 = 后台 **dealCode**（6 位）；报名邀约展商码 = **inviteCode**（6 位，与 dealCode 不同）。

## 4. 建议联调顺序

1. 打开 H5 → 自动免登 → 报名 + 上传资质  
2. 后台「资质审核」通过 → 刷新 H5，专业池次数 +1  
3. 展位与额度复制 **dealCode** → H5 登记成交 + 凭证图  
4. 展馆内「检测定位」→ 专业池 / 成交池抽奖  

自动化冒烟（仅 API）：`python verification/h5-alignment-e2e.py`

## 5. 已知差异（评审时说明）

| 项 | 客户端 OpenAPI | 当前后台 |
|----|----------------|----------|
| 路径前缀 | `/api/v1/me/...` | 无 v1，见上表 |
| 会话 | `POST /session` launchTicket | `POST /auth/miniprogram`（生产待 jsCode） |
| 买家裂变邀约码 | 服务端下发 6 位 | 桥接暂 **本地生成** 展示；裂变奖励仍按后台 `invitations` |
| OCR | 文案写火山 | **RapidOCR**（`ocr.py`），识别逻辑已通 |
| 凭证类型 `kind` | 三选一 | 写入 `sector` 字段 |

桥接代码在客户端仓库：`host-carnival.js`（联调阶段可合入该仓库主分支）。