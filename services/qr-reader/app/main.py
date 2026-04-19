import os
from io import BytesIO

import cv2
import numpy as np
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from PIL import Image

app = FastAPI(title="Trachun QR Reader")

EXPECTED_SECRET = os.environ.get("QR_SERVICE_SECRET", "")
WECHAT_DIR = os.environ.get("WECHAT_QR_MODEL_DIR", "").strip()


def _require_secret(x_trachun_secret: str | None):
    if not EXPECTED_SECRET:
        return
    if x_trachun_secret != EXPECTED_SECRET:
        raise HTTPException(status_code=403, detail="Invalid secret")


def _decode_opencv_basic(gray: np.ndarray) -> list[str]:
    det = cv2.QRCodeDetector()
    texts: list[str] = []
    for scale in (1.0, 0.75, 0.5, 1.25, 1.5):
        g = cv2.resize(gray, None, fx=scale, fy=scale, interpolation=cv2.INTER_LINEAR)
        ok, decoded, _, _ = det.detectAndDecodeMulti(g)
        if ok and decoded:
            for s in decoded:
                if isinstance(s, str) and s:
                    texts.append(s)
        # Python binding: (decoded_string, points, straight_qrcode) — not 4-tuple, see OpenCV test_qrcode_detect.py
        dec, _pts, _sq = det.detectAndDecode(g)
        if isinstance(dec, str) and dec:
            texts.append(dec)
    return list(dict.fromkeys(texts))


def _decode_wechat_optional(bgr: np.ndarray) -> list[str]:
    if not WECHAT_DIR:
        return []
    base = WECHAT_DIR.rstrip("/")
    paths = (
        f"{base}/detect.prototxt",
        f"{base}/detect.caffemodel",
        f"{base}/sr.prototxt",
        f"{base}/sr.caffemodel",
    )
    if not all(os.path.exists(p) for p in paths):
        return []
    try:
        detector = cv2.wechat_qrcode_WeChatQRCode(*paths)
        res, _pts = detector.detectAndDecode(bgr)
        return [s for s in res if isinstance(s, str) and s]
    except Exception:
        return []


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/decode")
async def decode(
    file: UploadFile = File(...),
    x_trachun_secret: str | None = Header(default=None),
):
    _require_secret(x_trachun_secret)
    try:
        data = await file.read()
        buf = np.frombuffer(data, dtype=np.uint8)
        bgr = cv2.imdecode(buf, cv2.IMREAD_COLOR)
        if bgr is None:
            try:
                Image.open(BytesIO(data)).verify()
            except Exception as exc:
                raise HTTPException(status_code=400, detail="Invalid image") from exc
            pil = Image.open(BytesIO(data)).convert("RGB")
            bgr = cv2.cvtColor(np.array(pil), cv2.COLOR_RGB2BGR)

        gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        texts: list[str] = []
        texts.extend(_decode_wechat_optional(bgr))
        texts.extend(_decode_opencv_basic(gray))
        texts = list(dict.fromkeys(texts))
        urls = [t for t in texts if t.startswith("http://") or t.startswith("https://")]
        return {"urls": urls, "texts": texts}
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"{type(exc).__name__}: {exc}",
        ) from exc
