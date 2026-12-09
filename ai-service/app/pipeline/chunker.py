from typing import Any, Dict, List


def estimate_tokens(text: str) -> int:
    return max(1, (len(text) + 3) // 4)


def chunk_text(
    text: str,
    chunk_size: int = 450,
    chunk_overlap: int = 75,
    base_metadata: Dict[str, Any] | None = None,
) -> List[Dict[str, Any]]:
    """
    Deterministic recursive boundary-aware text chunker with overlap.
    Preserves paragraph and sentence boundaries where possible.
    """
    if chunk_overlap >= chunk_size:
        chunk_overlap = max(0, chunk_size // 4)

    normalized = "\n".join(line.rstrip() for line in text.replace("\r\n", "\n").splitlines()).strip()
    if not normalized:
        return []

    chunks: List[Dict[str, Any]] = []
    start = 0
    length = len(normalized)
    idx = 0

    while start < length:
        end = min(length, start + chunk_size)
        if end < length:
            # Prefer paragraph, newline, sentence, or space boundary near the end
            window = normalized[start:end]
            for sep in ("\n\n", "\n", ". ", " "):
                pos = window.rfind(sep)
                if pos > chunk_size // 2:
                    end = start + pos + (1 if sep == ". " else 0)
                    break

        segment = normalized[start:end].strip()
        if segment:
            meta = dict(base_metadata or {})
            meta.update(
                {
                    "chunk_index": idx,
                    "char_start": start,
                    "char_end": end,
                    "char_length": len(segment),
                }
            )
            chunks.append(
                {
                    "chunk_index": idx,
                    "content": segment,
                    "token_count": estimate_tokens(segment),
                    "metadata": meta,
                }
            )
            idx += 1

        if end >= length:
            break
        next_start = max(start + 1, end - chunk_overlap)
        start = next_start

    return chunks
