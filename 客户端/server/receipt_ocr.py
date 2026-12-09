"""Server-side receipt OCR and strict settlement-amount comparison."""

import base64
import binascii
import io
import json
import math
import re
import sys
import unicodedata
from dataclasses import asdict, dataclass
from decimal import Decimal
from functools import lru_cache
from threading import Lock


MAX_BYTES = 2 * 1024 * 1024
MAX_PIXELS = 12_000_000
MIN_SCORE = 0.85
PAID_LABEL = re.compile(
    r"^(?:实际支付金额|实付金额|实付款|实付|实收金额|实收|支付金额|付款金额)(?=\s|[:¥0-9]|$)\s*:?\s*"
)
MERCHANT_LABEL = re.compile(r"^(?:商户全称|商户名称|商家名称|收款方|收款商户|商户)[:]")
AMOUNT = re.compile(r"¥?(?:0|[1-9][0-9]{0,8}|[1-9][0-9]{0,2}(?:,[0-9]{3}){1,2})(?:\.[0-9]{1,2})?元?")
IMAGE_FORMAT = {"jpeg": "JPEG", "png": "PNG", "webp": "WEBP"}
INFERENCE_LOCK = Lock()


@dataclass(frozen=True)
class TextLine:
    text: str
    score: float
    box: tuple[float, float, float, float]


@dataclass(frozen=True)
class Result:
    status: str
    code: str
    reason: str
    amountFen: int | None = None


def normalize(text):
    return "".join(unicodedata.normalize("NFKC", text).split())


def parse_amount(text):
    if not AMOUNT.fullmatch(text):
        return None
    return int(Decimal(text.strip("¥元").replace(",", "")) * 100)


def amount_on_right(label, lines):
    _, top, right, bottom = label.box
    height = bottom - top
    candidates = []
    for line in lines:
        value_left, value_top, _, value_bottom = line.box
        overlap = min(bottom, value_bottom) - max(top, value_top)
        if right <= value_left <= right + 12 * height and overlap >= height / 2:
            value = parse_amount(unicodedata.normalize("NFKC", line.text).strip())
            if value is not None:
                candidates.append(value)
    return candidates


def check_receipt(lines, amount_fen, merchant_names):
    if type(amount_fen) is not int or amount_fen < 50000:
        return Result("rejected", "AMOUNT_TOO_LOW", "单笔成交金额至少 500 元，并须按整分提交")
    lines = [line for line in lines if math.isfinite(line.score) and line.score >= MIN_SCORE]
    names = {normalize(name) for name in merchant_names if isinstance(name, str) and name.strip()}
    amounts = set()
    uncertain = False
    for line in lines:
        # Keep whitespace between different tokens so two numbers cannot join.
        text = unicodedata.normalize("NFKC", line.text).strip()
        label = PAID_LABEL.match(text)
        if not label:
            continue
        tail = text[label.end():]
        if not tail:
            values = amount_on_right(line, lines)
        else:
            value = parse_amount(tail)
            if value is None and re.search(r"[0-9]\s+¥?[0-9]", tail):
                uncertain = True
            values = [] if value is None else [value]
        amounts.update(values)
    if uncertain or len(amounts) > 1:
        return Result("rejected", "AMOUNT_AMBIGUOUS", "凭证中有多个可能的实付金额，请上传清晰的单笔支付凭证")
    if not amounts:
        return Result("rejected", "AMOUNT_NOT_FOUND", "未识别到明确的实付金额，请重新上传")
    actual = amounts.pop()
    if actual != amount_fen:
        return Result("rejected", "AMOUNT_MISMATCH", "凭证实付金额与填写金额不一致", actual)
    merchant_lines = (MERCHANT_LABEL.sub("", normalize(line.text)) for line in lines)
    if not any(text in names for text in merchant_lines):
        return Result("rejected", "MERCHANT_MISMATCH", "未识别到与该展商匹配的商户名称", actual)
    return Result("approved", "OCR_MATCHED", "凭证实付金额和商户名称均匹配", actual)


@lru_cache(maxsize=1)
def model():
    from rapidocr_onnxruntime import RapidOCR
    return RapidOCR(intra_op_num_threads=1, inter_op_num_threads=1)


def verify_data_url(image, amount_fen, merchant_names):
    from PIL import Image, ImageOps, UnidentifiedImageError

    if not isinstance(image, str) or len(image) > (MAX_BYTES + 2) // 3 * 4 + 32:
        return Result("rejected", "INVALID_IMAGE", "请上传不超过 2 MB 的凭证图片")
    kind, separator, encoded = image.partition(",")
    mime = re.fullmatch(r"data:image/(jpeg|png|webp);base64", kind)
    if not separator or not mime:
        return Result("rejected", "INVALID_IMAGE", "请上传 JPEG、PNG 或 WebP 凭证图片")
    try:
        raw = base64.b64decode(encoded, validate=True)
        with Image.open(io.BytesIO(raw)) as picture:
            if len(raw) > MAX_BYTES or picture.format != IMAGE_FORMAT[mime[1]] or picture.width * picture.height > MAX_PIXELS or getattr(picture, "n_frames", 1) != 1:
                raise ValueError("Image limits exceeded")
            clean = ImageOps.exif_transpose(picture).convert("RGB")
            clean.thumbnail((2000, 2000))
            buffered = io.BytesIO()
            clean.save(buffered, format="PNG")
    except (binascii.Error, ValueError, OSError, UnidentifiedImageError, Image.DecompressionBombError):
        return Result("rejected", "INVALID_IMAGE", "凭证图片无效或尺寸超限，请重新上传")

    with INFERENCE_LOCK:
        detections, _ = model()(buffered.getvalue())
    lines = []
    for points, text, confidence in detections or []:
        xs, ys = zip(*points)
        lines.append(TextLine(text, float(confidence), (min(xs), min(ys), max(xs), max(ys))))
    return check_receipt(lines, amount_fen, merchant_names)


def main():
    try:
        payload = json.loads(sys.stdin.buffer.read((MAX_BYTES + 2) // 3 * 4 + 16384))
        if not isinstance(payload, dict) or not isinstance(payload.get("merchantNames"), list):
            raise ValueError("Invalid request")
    except (ValueError, TypeError):
        print(json.dumps(asdict(Result("rejected", "INVALID_REQUEST", "OCR 核验参数无效"))))
        return 2
    try:
        result = verify_data_url(payload.get("image"), payload.get("amountFen"), payload["merchantNames"])
    except Exception:
        print(json.dumps(asdict(Result("pending", "OCR_UNAVAILABLE", "凭证识别暂不可用，请稍后重试"))))
        return 1
    print(json.dumps(asdict(result)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
