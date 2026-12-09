"""
读取 verification/fixtures/receipts：RapidOCR + 比对规则 +（可选）隔离 API 走 buyer/deal。
"""
from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import tempfile
import time
from pathlib import Path

import requests

REPO = Path(__file__).resolve().parent.parent
FIXTURES = REPO / "verification" / "fixtures" / "receipts"
API_DIR = REPO / "api"
OCR_SCRIPT = API_DIR / "ocr.py"
MANIFEST = FIXTURES / "manifest.json"
PORT = "3093"


def normalize_receipt_text(text: str) -> str:
    return re.sub(r"[\s·•‧．.\u00b7\u30fb\-—_]", "", text)


def match_transaction_receipt(parsed: str, booth_name: str, amount: float) -> bool:
    amounts = re.findall(
        r"(?:实付|合计|交易金额|支付金额|total|amount)[：:\s￥¥]*([0-9,]+(?:\.\d{1,2})?)",
        parsed,
        flags=re.I,
    )
    amount_ok = any(float(m.replace(",", "")) == float(amount) for m in amounts)
    norm = normalize_receipt_text(parsed)
    name = normalize_receipt_text(booth_name)
    name_ok = len(name) >= 2 and name in norm
    return amount_ok and name_ok


def run_ocr(image_path: Path) -> str:
    py = os.environ.get("OCR_PYTHON", "python")
    r = subprocess.run(
        [py, str(OCR_SCRIPT), str(image_path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=120,
        cwd=str(API_DIR),
    )
    if r.returncode != 0:
        raise RuntimeError(r.stderr or r.stdout or "ocr failed")
    return r.stdout.strip()


def to_data_url(image_path: Path) -> str:
    data = image_path.read_bytes()
    ext = image_path.suffix.lower().lstrip(".")
    mime = "jpeg" if ext in ("jpg", "jpeg") else ext
    if mime not in ("png", "jpeg", "webp"):
        mime = "png"
    return f"data:image/{mime};base64," + base64.b64encode(data).decode()


def api_e2e_for_pass_cases(cases: list[dict]):
    """仅对 expectMatch=true 的样张走 buyer/deal（需展位名与 local.sql 种子一致）。"""
    env = {
        **os.environ,
        "CARNIVAL_LOCAL_DB": "1",
        "CARNIVAL_MP_DEV": "1",
        "CARNIVAL_API_PORT": PORT,
        "CARNIVAL_DB_FILE": os.path.join(tempfile.gettempdir(), f"carnival-fixture-{PORT}.sqlite"),
        "CARNIVAL_META_FILE": os.path.join(tempfile.gettempdir(), f"carnival-fixture-meta-{PORT}.sqlite"),
    }
    proc = subprocess.Popen(
        ["node", "dist/main.js"],
        cwd=str(API_DIR),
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
                time.sleep(0.25)
        else:
            raise RuntimeError("API not up for fixture e2e")

        admin = requests.post(
            base + "login",
            json={"phone": "13800000001", "password": "Carnival2027!"},
            timeout=30,
        )
        admin.raise_for_status()
        ah = {"Authorization": "Bearer " + admin.json()["token"]}
        booth = requests.get(base + "state", headers=ah, timeout=30).json()["booths"][0]

        for case in cases:
            if not case.get("expectMatch"):
                continue
            if normalize_receipt_text(case["boothName"]) != normalize_receipt_text(booth["name"]):
                continue
            phone = "139" + str(time.time_ns())[-8:]
            auth = requests.post(
                base + "auth/miniprogram",
                json={"phone": phone, "name": "样张买家"},
                timeout=30,
            )
            auth.raise_for_status()
            body = auth.json()
            h = {"Authorization": "Bearer " + body["token"]}
            uid = body["userId"]
            path = FIXTURES / case["file"]
            deal = requests.post(
                base + "buyer/deal",
                headers={**h, "Content-Type": "application/json"},
                json={
                    "userId": uid,
                    "dealCode": booth["dealCode"],
                    "amount": case["amount"],
                    "image": to_data_url(path),
                },
                timeout=120,
            )
            deal.raise_for_status()
            res = deal.json()
            assert res.get("verifyStatus") == "通过" and res.get("couponIssued"), (
                case["id"],
                res,
            )
            print("  API PASS", case["id"])
    finally:
        proc.terminate()
        proc.wait(timeout=15)


def main():
    if not (API_DIR / "dist" / "main.js").is_file():
        raise SystemExit("请先 cd api && npm run build")

    gen = FIXTURES / "generate_samples.py"
    subprocess.run([os.environ.get("OCR_PYTHON", "python"), str(gen)], check=True)

    manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
    cases = manifest["cases"]
    print("OCR fixture cases:", len(cases))
    for case in cases:
        path = FIXTURES / case["file"]
        assert path.is_file(), path
        parsed = run_ocr(path)
        matched = match_transaction_receipt(parsed, case["boothName"], case["amount"])
        assert matched == case["expectMatch"], (
            case["id"],
            "expected",
            case["expectMatch"],
            "got",
            matched,
            "ocr:",
            parsed[:200],
        )
        print("  OCR PASS", case["id"], "·", case.get("note", ""))

    pass_for_api = [c for c in cases if c["expectMatch"]]
    if pass_for_api:
        api_e2e_for_pass_cases(pass_for_api)
    print("PASS ocr-receipt-fixtures")


if __name__ == "__main__":
    main()