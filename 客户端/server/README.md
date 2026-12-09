# 本地 OCR 与转盘奖品联调

## 成交凭证核验

`server/receipt_ocr.py` 使用 RapidOCR 的本地 ONNX 模型，识别时不把图片发给外部 OCR 服务。需要 Python 3.12。部署环境按 OpenCV 和 ONNX Runtime 的要求提供系统运行库。

```sh
python -m pip install -r Demo/server/requirements.txt
python -m unittest discover -s Demo/server -p 'test_*.py'
```

后台内部可直接调用 `verify_data_url(image, amount_fen, merchant_names)`，也可执行 `python Demo/server/receipt_ocr.py`，向 stdin 传入一份 JSON。禁止把成交凭证或手机号拼入命令行参数。参数如下。

| 字段 | 来源 | 说明 |
| --- | --- | --- |
| `image` | 买家上传，经已有鉴权接口收取 | JPEG、PNG 或 WebP 的 Base64 Data URL，原图不超过 2 MB |
| `amountFen` | 后台将表单金额精确转成整数分 | 例如 500.00 元为 `50000`。超过两位小数或不足 500 元不能通过 |
| `merchantNames` | 后台根据已校验的展商码查得 | 展商全称和经过审核的收款别名。不得使用买家自行填写的别名 |

返回 `status`、`code`、`reason` 和已识别金额 `amountFen`。只有 `approved / OCR_MATCHED` 才表示实付金额与提交金额逐分一致且商户名称匹配。原价、订单编号和退款金额不能用于匹配。模糊、歧义或金额不符时返回拒绝。模型异常时 CLI 返回 `pending / OCR_UNAVAILABLE`，不发券。

后台负责鉴权、展商码校验、重复凭证检查，以及通过后原子写入核验结果和发券。可按买家、展商和凭证交易标识做防重，并用 `requestId` 保证重试幂等。OCR 只核对凭证内容。可对接交易记录时，后台应同时校验交易真实性。上线验收要用实际微信、支付宝及现场付款样张测试，包括一分钱错额、原价相同但实付不同、低清和重复凭证。单独验证服务重启后模型可以加载，并根据实测吞吐配置请求队列。

## 后台自定义转盘

管理后台每个奖池独立编辑奖品。后端保存后，买家状态中的 `pools.pro.prizes` 和 `pools.deal.prizes` 应按配置顺序返回，每项提供稳定的 `id`、`name`、`stock`，可附 `image`、`tier` 和 `description`。现有后台返回 `qualification`、`transaction` 或 `remaining` 时，由接入层统一映射。服务端负责决定库存、开奖结果和奖品排序。建议运营在手机端预览实际奖品数量和图标可辨识度后发布。

H5 按可用奖品等分盘面。库存为 0 的奖品仍可在奖品清单查看，缺图时显示默认奖品图。增加或移除奖品后，H5 下次拿到后台状态即按新清单渲染。抽奖响应需用相同的奖品 ID，转盘按本次点击时的顺序执行动画。

当前工作区提供 H5、接口草案和可运行的服务端 OCR 组件。实际后台的保存接口、H5 桥接和生产部署需要在后台服务工程中完成。