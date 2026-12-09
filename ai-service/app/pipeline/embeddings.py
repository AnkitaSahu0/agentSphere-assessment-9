import hashlib
import math
import re
from typing import List

TOKEN_PATTERN = re.compile(r"[a-z0-9_]+")


def compute_embedding(text: str, dimensions: int = 64) -> List[float]:
    """
    Deterministic signed-projection semantic hash embedding (L2-normalized).
    Produces stable unit vectors across Python & Node without external model weights,
    enabling fast, offline, reproducible cosine similarity retrieval and benchmarking.
    """
    vec = [0.0] * dimensions
    tokens = TOKEN_PATTERN.findall(text.lower())
    if not tokens:
        return vec

    # Include unigrams and character trigrams for robust semantic + fuzzy matching
    features: List[tuple[str, float]] = []
    for tok in tokens:
        features.append((f"w:{tok}", 1.5))
        if len(tok) >= 4:
            for i in range(len(tok) - 2):
                features.append((f"c:{tok[i:i+3]}", 0.35))

    for feat, weight in features:
        digest = hashlib.blake2b(feat.encode("utf-8"), digest_size=8).digest()
        bucket = int.from_bytes(digest[:4], "little") % dimensions
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[bucket] += sign * weight

    norm = math.sqrt(sum(v * v for v in vec))
    if norm > 0:
        vec = [round(v / norm, 6) for v in vec]
    return vec
