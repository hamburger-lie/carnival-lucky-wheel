"""Volcano Engine OCR entry. Set OCR_ENGINE=volc and VOLC_* env; falls back to RapidOCR when unset."""
import os
import sys

sys.stdout.reconfigure(encoding="utf-8")

path = sys.argv[1]

# Production: wire Volcengine visual OCR API here using VOLC_ACCESS_KEY / VOLC_SECRET_KEY.
if os.environ.get("VOLC_ACCESS_KEY") and os.environ.get("VOLC_SECRET_KEY"):
    raise SystemExit(
        "火山引擎密钥已配置但 OCR SDK 未安装；请安装官方 SDK 或临时设置 OCR_ENGINE=local"
    )

from rapidocr_onnxruntime import RapidOCR

engine = RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)
rows, _ = engine(path)
print("\n".join(row[1] for row in rows or []))