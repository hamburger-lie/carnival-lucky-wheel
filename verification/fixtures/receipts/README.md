# 成交凭证 OCR 样张

## 用法

```bash
python verification/fixtures/receipts/generate_samples.py   # 生成/覆盖合成样张
python verification/ocr-receipt-fixtures.py                   # 跑 OCR + 规则 + 可选 API 联调
```

## 添加实拍小票

1. 将 `.jpg` / `.png` / `.webp` 放入本目录（建议 &lt; 2MB）。
2. 在 `manifest.json` 的 `cases` 里增加一项：

```json
{
  "id": "photo-001",
  "file": "your-photo.jpg",
  "boothName": "与后台展位完全一致的企业名",
  "amount": 500,
  "expectMatch": true,
  "note": "说明来源与场景"
}
```

3. 重新运行 `ocr-receipt-fixtures.py`。

`expectMatch` 表示 RapidOCR 识别结果经 `matchTransactionReceipt` 规则后是否应通过。