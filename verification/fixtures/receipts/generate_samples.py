"""生成/更新本目录下的合成 OCR 样张（实拍图请自行放入并改 manifest.json）。"""
from __future__ import annotations

import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent


def font(size: int = 44):
    for path in ("C:/Windows/Fonts/msyh.ttc", "C:/Windows/Fonts/simhei.ttf", "C:/Windows/Fonts/arial.ttf"):
        try:
            return ImageFont.truetype(path, size)
        except OSError:
            continue
    return ImageFont.load_default()


def write_png(path: Path, company: str, amount_line: str, footer: str = ""):
    im = Image.new("RGB", (900, 400), "#fafafa")
    d = ImageDraw.Draw(im)
    f = font()
    d.rectangle((20, 20, 880, 380), outline="#ccc", width=2)
    d.text((48, 48), company, fill="#111", font=f)
    d.text((48, 140), amount_line, fill="#111", font=f)
    if footer:
        d.text((48, 240), footer, fill="#666", font=font(28))
    im.save(path, format="PNG")


def main():
    write_png(
        ROOT / "pass-huayang-500.png",
        "花漾美业 · A08",
        "实付：500.00",
        "微信支付凭证",
    )
    write_png(
        ROOT / "pass-huayang-500-ascii-colon.png",
        "花漾美业·A08",
        "实付: 500.00",
        "支付宝",
    )
    write_png(
        ROOT / "fail-huayang-wrong-amount.png",
        "花漾美业 · A08",
        "实付：888.00",
        "金额不符样张",
    )
    write_png(
        ROOT / "fail-wrong-company.png",
        "某某未知展商有限公司",
        "实付：500.00",
        "展商名不符样张",
    )
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    for case in manifest["cases"]:
        p = ROOT / case["file"]
        if not p.is_file():
            raise SystemExit(f"缺少样张: {p}")
    print("OK generated", len(manifest["cases"]), "receipt fixtures in", ROOT)


if __name__ == "__main__":
    main()