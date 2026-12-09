"""Smoke: RapidOCR + POST /buyer/deal with synthetic receipt (real HTTP + image)."""
import base64
import io
import time

import requests
from PIL import Image, ImageDraw, ImageFont

A = "http://127.0.0.1:3000"


def receipt(company: str, amount: float, label: str = ""):
    im = Image.new("RGB", (850, 360), "white")
    d = ImageDraw.Draw(im)
    try:
        f = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 48)
    except OSError:
        f = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 52)
    d.text((40, 30), company, fill="black", font=f)
    d.text((40, 130), f"实付: {amount:.2f}", fill="black", font=f)
    d.text((40, 230), label or str(time.time_ns()), fill="black", font=f)
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


def main():
    phone = "139" + str(time.time_ns())[-8:]
    r = requests.post(A + "/auth/miniprogram", json={"phone": phone, "name": "OCR验收"}, timeout=30)
    assert r.ok, r.text
    auth = r.json()
    token = auth["token"]
    uid = auth["userId"]
    h = {"Authorization": "Bearer " + token}

    admin = requests.post(
        A + "/login", json={"phone": "13800000001", "password": "Carnival2027!"}
    )
    assert admin.ok, admin.text
    ah = {"Authorization": "Bearer " + admin.json()["token"]}
    booths = requests.get(A + "/state", headers=ah).json()["booths"]
    booth = booths[0]
    deal_code = booth.get("dealCode")
    assert deal_code and len(deal_code) == 6, booth

    pic = receipt(booth["name"], 500, phone)
    deal = requests.post(
        A + "/buyer/deal",
        headers={**h, "Content-Type": "application/json"},
        json={"userId": uid, "dealCode": deal_code, "amount": 500, "image": pic},
        timeout=120,
    )
    assert deal.ok, deal.text
    body = deal.json()
    print("deal response:", body)
    assert body.get("verifyStatus") == "通过", body
    assert body.get("couponIssued") is True, body

    pic_bad = receipt(booth["name"], 999, phone + "-bad")
    deal2 = requests.post(
        A + "/buyer/deal",
        headers={**h, "Content-Type": "application/json"},
        json={"userId": uid, "dealCode": deal_code, "amount": 500, "image": pic_bad},
        timeout=120,
    )
    assert deal2.ok, deal2.text
    dup = deal2.json()
    assert dup.get("duplicate"), dup

    print("PASS buyer/deal OCR: match 500 -> 通过+发券; duplicate booth rejected")


if __name__ == "__main__":
    main()