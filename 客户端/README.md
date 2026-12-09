# 万有引力嘉年华 · 幸运转盘

面向小程序内嵌 H5 的双奖池抽奖项目。客户端支持专业买家报名、成交凭证提交、展馆定位、后台奖品配置、自适应盘面和分池中奖记录。

## 本地预览

直接打开 `preview.html`，或在仓库目录运行 `python -m http.server 8080` 后打开 `http://localhost:8080/preview.html`。本地体验使用演示数据。正式抽奖需要小程序身份和后台接口，定位页面部署时使用 HTTPS。

## 与本项目后台联调

见 **[联调.md](./联调.md)**：`host-carnival.js` + `index.html?api=1&phone=...`

## 文档与联调

- [前后台接口对齐清单](api/前后台接口对齐.md)
- [Apifox 可导入的 OpenAPI 草案](api/lucky-wheel.openapi.json)
- [本地 OCR 与后台奖品配置接入](server/README.md)
- [前台测试与复测报告](转盘前台测试报告.md)
- [奖品与双奖池口径](奖品与双奖池口径对齐.md)

正式服务端负责用户身份、核验发券、开奖与并发库存控制。