"""Cache only derived features of the bundled public examples."""

import base64
import hashlib
import json

import numpy as np

from server.vision import CLIP_VERSION, OCR_VERSION, ROOT, engines

folder = ROOT / "samples"
index = {}
vectors = []
for file in sorted(folder.glob("*.png")):
    blob = file.read_bytes()
    vector, category = engines.encode(blob)
    lines = engines.ocr(blob)
    vectors.append(vector)
    print(file.name, category, [line["text"] for line in lines], flush=True)
    index[hashlib.sha256(blob).hexdigest()] = dict(
        lines=lines,
        category=category,
        vector=base64.b64encode(vector.tobytes()).decode(),
    )
(folder / "features.json").write_text(
    json.dumps(dict(clip=CLIP_VERSION, ocr=OCR_VERSION, items=index), ensure_ascii=False)
)
matrix = np.array(vectors)
for i, scores in enumerate(np.einsum("ij,kj->ik", matrix, matrix)):
    print(
        i + 1,
        [(int(j) + 1, round(float(scores[j]), 3)) for j in scores.argsort()[::-1][1:4]],
    )
queries = [
    "三张表横向排列的关系图",
    "几条曲线在右端挤在一起",
    "黑色背景上的紫色圆环",
    "校园网",
    "山和太阳",
]
for query, scores in zip(queries, np.einsum("ij,kj->ik", engines.texts(queries), matrix)):
    print(
        query,
        [(int(j) + 1, round(float(scores[j]), 3)) for j in scores.argsort()[::-1][:5]],
    )
