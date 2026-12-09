"""
H5 对齐全链路：免登 → 报名(邀约码) → 审核 → 成交 OCR → 双池抽奖(定位)。
自启隔离 API（temp SQLite）+ 真实 RapidOCR + 合成凭证图。
"""
from __future__ import annotations

import base64
import io
import os
import subprocess
import tempfile
import time

import requests
from PIL import Image, ImageDraw, ImageFont

API_ROOT = os.path.join(os.path.dirname(__file__), "..", "api")
PORT = "3092"
# 琶洲展馆围栏中心（与默认 venue_gate 一致）
GEO = {"latitude": 23.103, "longitude": 113.361, "accuracy": 25.0}
CHECKS = {
    "材料完整清晰": "通过",
    "凭证真实性": "通过",
    "去重与名单核对": "通过",
}


def receipt(company: str, amount: float, tag: str = "") -> str:
    im = Image.new("RGB", (850, 360), "white")
    d = ImageDraw.Draw(im)
    try:
        f = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 48)
    except OSError:
        f = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 52)
    d.text((40, 30), company, fill="black", font=f)
    d.text((40, 130), f"实付：{amount:.2f}", fill="black", font=f)
    d.text((40, 230), tag or str(time.time_ns()), fill="black", font=f)
    buf = io.BytesIO()
    im.save(buf, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()


class Client:
    def __init__(self, base: str):
        self.base = base.rstrip("/") + "/"
        self.token = ""

    def post(self, path: str, body: dict | None = None, *, auth=True, ok=True, timeout=120):
        headers = {"Content-Type": "application/json"}
        if auth and self.token:
            headers["Authorization"] = "Bearer " + self.token
        r = requests.post(self.base + path, json=body or {}, headers=headers, timeout=timeout)
        if ok:
            assert r.ok, (path, r.status_code, r.text)
            return r.json()
        return r.status_code, r.json() if r.content else {}

    def get_state(self):
        r = requests.get(
            self.base + "state",
            headers={"Authorization": "Bearer " + self.token},
            timeout=30,
        )
        assert r.ok, r.text
        return r.json()


def mp_buyer(base: str, phone: str, name: str = "全链路买家") -> Client:
    c = Client(base)
    data = c.post("auth/miniprogram", {"phone": phone, "name": name}, auth=False)
    c.token = data["token"]
    return c, data["userId"]


def login(base: str, phone: str) -> Client:
    c = Client(base)
    data = c.post(
        "login",
        {"phone": phone, "password": "Carnival2027!"},
        auth=False,
    )
    c.token = data["token"]
    return c


def configure_draw_window(admin: Client):
    cfg = admin.get_state()["settings"]
    cfg.update(
        start="2027-03-10",
        end="2027-03-12",
        date="2027-03-10",
        simulation=True,
        simulationMinute=720,
        dailyLimit=10,
        releaseStart=0,
        releaseEnd=1440,
        drawSchedules=[{"date": "2027-03-10", "open": "00:00", "close": "23:59"}],
    )
    admin.post("settings", cfg)


def run():
    with tempfile.TemporaryDirectory() as tmp:
        env = {
            **os.environ,
            "CARNIVAL_LOCAL_DB": "1",
            "CARNIVAL_MP_DEV": "1",
            "CARNIVAL_API_PORT": PORT,
            "CARNIVAL_DB_FILE": os.path.join(tmp, "b.sqlite"),
            "CARNIVAL_META_FILE": os.path.join(tmp, "m.sqlite"),
        }
        proc = subprocess.Popen(
            ["node", "dist/main.js"],
            cwd=API_ROOT,
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )
        base = f"http://127.0.0.1:{PORT}/"
        try:
            for _ in range(40):
                try:
                    if requests.get(base + "activity", timeout=2).ok:
                        break
                except requests.RequestException:
                    pass
                time.sleep(0.25)
            else:
                err = proc.stderr.read().decode("utf-8", errors="replace")
                raise RuntimeError("API did not start: " + err[-800:])

            admin = login(base, "13800000001")
            configure_draw_window(admin)
            st = admin.get_state()
            booth = st["booths"][0]
            assert booth.get("inviteCode") and booth.get("dealCode"), booth
            booth_name = booth["name"]

            # 1 邀约码校验
            pub = Client(base)
            lookup = pub.post(
                "lookup-invite-code",
                {"inviteCode": booth["inviteCode"]},
                auth=False,
            )
            assert lookup["boothName"] == booth_name

            # 2 免登 + 报名
            phone = "139" + str(time.time_ns())[-8:]
            buyer, uid = mp_buyer(base, phone)
            buyer.post(
                "buyer/application",
                {
                    "userId": uid,
                    "name": "全链路",
                    "company": "全链路测试公司",
                    "credential": phone,
                    "sector": "专业美容院线",
                    "inviteCode": booth["inviteCode"],
                },
            )
            app_id = buyer.get_state()["applications"][0]["id"]
            assert buyer.get_state()["applications"][0]["status"] == "pending"

            # 3 审核通过 → 资格券
            admin.post(
                "review",
                {"id": app_id, "status": "approved", "checks": CHECKS},
            )
            bst = buyer.get_state()
            qual = [c for c in bst["coupons"] if c["type"] == "qualification"]
            assert len(qual) >= 1, bst["coupons"]

            # 4 成交 OCR 不通过 → 换图重试（同展位）
            pic_bad = receipt(booth_name, 888.88, phone + "-bad")
            deal_fail = buyer.post(
                "buyer/deal",
                {
                    "userId": uid,
                    "dealCode": booth["dealCode"],
                    "amount": 500,
                    "image": pic_bad,
                },
            )
            assert deal_fail["verifyStatus"] == "不通过" and not deal_fail["couponIssued"], deal_fail

            pic_ok = receipt(booth_name, 500, phone)
            deal_ok = buyer.post(
                "buyer/deal",
                {
                    "userId": uid,
                    "dealCode": booth["dealCode"],
                    "amount": 500,
                    "image": pic_ok,
                },
            )
            assert deal_ok["verifyStatus"] == "通过" and deal_ok["couponIssued"], deal_ok

            pic_dup = receipt(booth_name, 500, phone + "-dup")
            dup = buyer.post(
                "buyer/deal",
                {
                    "userId": uid,
                    "dealCode": booth["dealCode"],
                    "amount": 500,
                    "image": pic_dup,
                },
            )
            assert dup.get("duplicate") and dup["couponIssued"], dup

            bst = buyer.get_state()
            tx_coupons = [
                c
                for c in bst["coupons"]
                if c["type"] == "transaction" and c["status"] == "available"
            ]
            assert len(tx_coupons) == 1, bst["coupons"]

            qual_id = qual[0]["id"]
            tx_id = tx_coupons[0]["id"]

            # 6 无定位不可抽奖
            code, body = buyer.post(
                "draw",
                {"userId": uid, "couponId": qual_id, "key": "no-geo"},
                ok=False,
            )
            assert code == 400 and "定位" in body.get("message", ""), body

            # 7 资格券抽奖（带定位）
            key1 = str(time.time_ns())
            d1 = buyer.post(
                "draw",
                {"userId": uid, "couponId": qual_id, "key": key1, **GEO},
            )
            assert "id" in d1, d1

            # 8 场外定位被拒（用券前）
            bad_geo = {**GEO, "latitude": 22.5}
            code9, body9 = buyer.post(
                "draw",
                {
                    "userId": uid,
                    "couponId": tx_id,
                    "key": "outside",
                    **bad_geo,
                },
                ok=False,
            )
            assert code9 == 400 and "展馆" in body9.get("message", ""), body9

            # 9 成交券抽奖（带定位）
            key2 = str(time.time_ns())
            d2 = buyer.post(
                "draw",
                {"userId": uid, "couponId": tx_id, "key": key2, **GEO},
            )
            assert "id" in d2, d2

            post_booth = admin.post(
                "new-booth",
                {
                    "name": "E2E新展企业",
                    "phone": "13800000003",
                    "boothNumber": "E2E01",
                    "area": 9,
                },
            )
            assert (
                len(post_booth.get("inviteCode", "")) == 6
                and len(post_booth.get("dealCode", "")) == 6
            ), post_booth

            print(
                "PASS h5-alignment e2e: mp, invite, application, review, OCR fail/retry/dup, draw+geo, new-booth codes"
            )
        finally:
            proc.terminate()
            proc.wait(timeout=10)


if __name__ == "__main__":
    run()