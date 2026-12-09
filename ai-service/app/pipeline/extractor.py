import base64
import csv
import io
import json
from pathlib import Path
from typing import Optional
from pypdf import PdfReader

SUPPORTED_EXTENSIONS = {".txt", ".md", ".csv", ".json", ".pdf"}
MAX_FILE_BYTES = 5 * 1024 * 1024  # 5 MB


class DocumentValidationError(ValueError):
    """Raised when an uploaded file fails format, size, or content checks."""


def extract_text(
    filename: str,
    mime_type: str,
    content_base64: Optional[str] = None,
    raw_text: Optional[str] = None,
) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise DocumentValidationError(
            f"Unsupported file extension '{ext}'. Allowed: {', '.join(sorted(SUPPORTED_EXTENSIONS))}"
        )

    if raw_text is not None and raw_text.strip():
        text = raw_text.strip()
        if len(text.encode("utf-8")) > MAX_FILE_BYTES:
            raise DocumentValidationError("Document exceeds 5 MB size limit")
        return text

    if not content_base64:
        raise DocumentValidationError("Either raw_text or content_base64 must be provided")

    try:
        raw_bytes = base64.b64decode(content_base64, validate=True)
    except Exception as exc:
        raise DocumentValidationError("Invalid base64 document payload") from exc

    if len(raw_bytes) == 0:
        raise DocumentValidationError("Document payload is empty")
    if len(raw_bytes) > MAX_FILE_BYTES:
        raise DocumentValidationError("Document exceeds 5 MB size limit")

    if ext == ".pdf" or mime_type == "application/pdf":
        try:
            reader = PdfReader(io.BytesIO(raw_bytes))
            pages = [page.extract_text() or "" for page in reader.pages]
            extracted = "\n\n".join(p.strip() for p in pages if p.strip())
            if not extracted:
                raise DocumentValidationError("PDF contains no extractable text")
            return extracted
        except DocumentValidationError:
            raise
        except Exception as exc:
            raise DocumentValidationError(f"Failed to parse PDF document: {exc}") from exc

    try:
        decoded = raw_bytes.decode("utf-8")
    except UnicodeDecodeError as exc:
        raise DocumentValidationError("File must be UTF-8 encoded text") from exc

    if ext == ".json":
        try:
            parsed = json.loads(decoded)
            return json.dumps(parsed, indent=2, ensure_ascii=False)
        except json.JSONDecodeError as exc:
            raise DocumentValidationError(f"Invalid JSON document: {exc}") from exc

    if ext == ".csv":
        reader = csv.reader(io.StringIO(decoded))
        rows = [" | ".join(cell.strip() for cell in row) for row in reader if any(c.strip() for c in row)]
        if not rows:
            raise DocumentValidationError("CSV document contains no rows")
        return "\n".join(rows)

    stripped = decoded.strip()
    if not stripped:
        raise DocumentValidationError("Document text is empty")
    return stripped
