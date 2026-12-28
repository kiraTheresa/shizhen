"""Exact text, character BM25, and local visual vector retrieval for small libraries."""

import math
import re
import unicodedata
from collections import Counter

import numpy as np
from fastapi import HTTPException

from .vision import CLIP_VERSION, engines


def vector(shot):
    if shot["vector"] and shot["clip_version"] == CLIP_VERSION:
        return np.frombuffer(shot["vector"], dtype=np.float32)


def group(shots):
    # None allows automatic grouping. Empty string explicitly keeps a photo apart.
    anchors = []
    ids = []
    for item in shots:
        item["group"] = item["manual_group"]
        if item["trash"] or item["manual_group"] is not None:
            continue
        vec = vector(item)
        if vec is None:
            continue
        score, anchor = max(
            ((float(np.dot(vec, v)), i) for i, v in enumerate(anchors)),
            default=(-1, -1),
        )
        if score < 0.93:
            anchors.append(vec)
            item["group"] = "auto:" + item["id"]
            ids.append(item["group"])
        else:
            item["group"] = ids[anchor]
    counts = Counter(s["group"] for s in shots if not s["trash"])
    for s in shots:
        if s["trash"] or not s["group"] or counts[s["group"]] < 2:
            s["group"] = None


def clean(s):
    return "".join(unicodedata.normalize("NFKC", s).casefold().split())


def tokens(s):
    for part in re.findall(r"[a-z0-9_]+|[\u3400-\u9fff]+", clean(s)):
        if part.isascii() or len(part) < 2:
            yield part
        else:
            yield from (part[i : i + 2] for i in range(len(part) - 1))


def lexical_rank(query, items):
    terms = set(tokens(query))
    docs = {s["id"]: Counter(t for line in s["lines"] for t in tokens(line["text"])) for s in items}
    mean = sum(d.total() for d in docs.values()) / max(1, len(docs)) or 1
    idf = {
        t: math.log(1 + (len(docs) - n + 0.5) / (n + 0.5))
        for t in terms
        if (n := sum(t in d for d in docs.values()))
    }
    scores = {}
    for ident, doc in docs.items():
        k = 1.2 * (0.25 + 0.75 * doc.total() / mean)
        score = sum(weight * doc[t] * 2.2 / (doc[t] + k) for t, weight in idf.items())
        # A single common bigram is weak evidence for a long description.
        if score and len(terms.intersection(doc)) >= max(1, math.ceil(len(terms) * 0.2)):
            scores[ident] = score
    return sorted(scores, key=scores.get, reverse=True)


def find(query, mode, items, labels, reference=None):
    term = clean(query)
    matches = {}
    names = {label["id"]: label["name"] for label in labels}
    if term and mode != "visual" and reference is None:
        for s in items:
            lines = [i for i, line in enumerate(s["lines"]) if term in clean(line["text"])]
            tag = next((names[t] for t in s["tags"] if term in clean(names[t])), None)
            why = ""
            if lines:
                why = "命中原文"
            elif tag:
                why = "标签 · " + tag
            elif term in clean(s["note"]):
                why = "命中备注"
            elif term in clean(s["name"]):
                why = "文件名"
            elif len(term) >= 5 and term.isascii():
                # Never silently rewrite the recognized line or the clipboard.
                lines = [
                    i
                    for i, line in enumerate(s["lines"])
                    if term.replace("0", "o") in clean(line["text"]).replace("0", "o")
                ]
                if lines:
                    why = "近似原文 · 核对 O / 0"
            if why:
                matches[s["id"]] = dict(id=s["id"], why=why, lines=lines)
    if matches or mode == "exact" and reference is None:
        return sorted(
            matches.values(),
            key=lambda m: (m["why"].startswith("近似"), m["why"] != "命中原文"),
        )
    lexical = lexical_rank(term, items) if reference is None and mode == "auto" else []
    candidates = [s for s in items if vector(s) is not None]
    if candidates and reference is None:
        try:
            reference = engines.texts([query])[0]
        except Exception as exc:
            if not lexical:
                raise HTTPException(
                    503, "画面检索暂不可用，请检查本地模型或切换到原文检索"
                ) from exc
    visual = []
    if reference is not None:
        ranked = sorted(
            ((float(np.dot(vector(s), reference)), s["id"]) for s in candidates),
            reverse=True,
        )
        if ranked:
            cutoff = ranked[0][0] - (0.13 if not term else 0.039)
            visual = [ident for score, ident in ranked if score >= cutoff][:12]
    scores = Counter()
    for ranking in (lexical, visual):
        for rank, ident in enumerate(ranking):
            scores[ident] += 1 / (60 + rank + 1)
    return [
        dict(
            id=ident,
            lines=[],
            why=("文字与画面" if ident in visual else "相关文字")
            if ident in lexical
            else ("画面相似" if not term else "画面接近"),
        )
        for ident, _ in scores.most_common(12)
    ]
