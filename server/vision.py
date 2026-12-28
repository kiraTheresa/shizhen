"""Local PP-OCR and Chinese CLIP inference. All boxes use relative coordinates."""

import io
import os
import threading
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
MODEL = ROOT / "models" / "chinese-clip"
CLIP_VERSION = "OFA-Sys/chinese-clip-vit-base-patch16@36e679e"
OCR_VERSION = "RapidOCR 1.4.4 / PP-OCRv4"
PROMPTS = {
    "图表": "一张数据图表，曲线图、表格或数据库关系图",
    "代码": "黑色背景的编程代码编辑器、终端命令行报错截图",
    "文档": "一页有很多文字的文章或通知文档截图",
    "界面": "手机或电脑软件的设置界面截图",
    "设计": "色彩丰富的网页设计、平面设计海报和插画",
    "生活": "一张日常生活出行的火车票或订单截图",
}
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")


def pixels(blob):
    with Image.open(io.BytesIO(blob)) as im:
        oriented = ImageOps.exif_transpose(im)
        if im.has_transparency_data:
            rgba = oriented.convert("RGBA")
            bg = Image.new("RGB", rgba.size, "white")
            bg.paste(rgba, mask=rgba.getchannel("A"))
            return bg
        return oriented.convert("RGB")


class Engines:
    def __init__(self):
        self.reader = self.model = None
        self.lock = threading.RLock()
        self.ocr_lock = threading.Lock()

    def ocr(self, data):
        with self.ocr_lock:
            if self.reader is None:
                from rapidocr_onnxruntime import RapidOCR

                self.reader = RapidOCR(
                    intra_op_num_threads=3,
                    inter_op_num_threads=1,
                    max_side_len=1800,
                    use_cls=False,
                )
            image = pixels(data)
            results, _ = self.reader(np.asarray(image)[:, :, ::-1].copy())
            w, h = image.size
            lines = []
            for corners, text, confidence in results or ():
                xs, ys = zip(*corners)
                bounds = [
                    min(xs) / w,
                    min(ys) / h,
                    (max(xs) - min(xs)) / w,
                    (max(ys) - min(ys)) / h,
                ]
                lines.append(
                    dict(
                        text=text,
                        box=[round(float(v), 6) for v in bounds],
                        confidence=round(float(confidence), 3),
                    )
                )
            return lines

    def load(self):
        if self.model is not None:
            return
        if not (MODEL / "pytorch_model.bin").is_file():
            raise RuntimeError("尚未安装 Chinese CLIP")
        import torch
        from transformers import BertTokenizer, ChineseCLIPModel

        torch.set_num_threads(4)
        self.torch = torch
        self.tokenizer = BertTokenizer(vocab_file=str(MODEL / "vocab.txt"))
        self.model = ChineseCLIPModel.from_pretrained(
            MODEL, local_files_only=True, weights_only=True
        ).eval()
        self.prototypes = self.texts(list(PROMPTS.values()))

    def texts(self, queries):
        with self.lock:
            self.load()
            with self.torch.inference_mode():
                encoded = self.tokenizer(
                    queries,
                    return_tensors="pt",
                    padding=True,
                    truncation=True,
                    max_length=52,
                )
                # Match ChineseCLIPModel.forward: this checkpoint has no BERT pooler.
                hidden = self.model.text_model(**encoded).last_hidden_state
                features = self.model.text_projection(hidden[:, 0, :])
                return self.torch.nn.functional.normalize(features).numpy()

    def encode(self, data):
        image = pixels(data).resize((224, 224), Image.Resampling.BICUBIC)
        rgb = np.asarray(image, dtype=np.float32) / 255.0
        rgb = (rgb - [0.48145466, 0.4578275, 0.40821073]) / [
            0.26862954,
            0.26130258,
            0.27577711,
        ]
        with self.lock:
            self.load()
            with self.torch.inference_mode():
                tensor = self.torch.tensor(rgb.transpose(2, 0, 1)[None], dtype=self.torch.float32)
                features = self.model.get_image_features(pixel_values=tensor)
                vector = self.torch.nn.functional.normalize(features)[0].numpy()
                return vector, list(PROMPTS)[int(np.argmax(self.prototypes @ vector))]


engines = Engines()
