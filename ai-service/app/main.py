import time
from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse
from app.config import settings
from app.gateway.base import ProviderError
from app.gateway.router import GatewayRouter
from app.pipeline.chunker import chunk_text
from app.pipeline.embeddings import compute_embedding
from app.pipeline.extractor import DocumentValidationError, extract_text
from app.schemas import (
    DocumentProcessRequest,
    DocumentProcessResponse,
    EmbedRequest,
    EmbedResponse,
    GenerateRequest,
    GenerateResponse,
    ProcessedChunk,
)

app = FastAPI(
    title="AgentSphere AI Pipeline & Provider Gateway",
    version="1.0.0",
    description="Python FastAPI service for document extraction, chunking, embeddings, and resilient LLM provider routing.",
)

router = GatewayRouter()
METRICS = {"documents_processed": 0, "chunks_created": 0, "gateway_requests": 0, "gateway_fallbacks": 0}


def verify_internal_key(x_ai_service_key: str | None = Header(default=None)) -> None:
    if settings.ai_service_api_key and x_ai_service_key != settings.ai_service_api_key:
        raise HTTPException(status_code=401, detail="Invalid internal service key")


@app.get("/health")
async def health():
    return {"status": "ok", "service": settings.service_name}


@app.get("/ready")
async def ready():
    providers = await router.all_health()
    return {"status": "ready", "providers": providers}


@app.get("/metrics")
async def metrics():
    return METRICS


@app.post("/v1/pipeline/process", response_model=DocumentProcessResponse, dependencies=[Depends(verify_internal_key)])
async def process_document(req: DocumentProcessRequest):
    started = time.perf_counter()
    try:
        text = extract_text(
            filename=req.filename,
            mime_type=req.mime_type,
            content_base64=req.content_base64,
            raw_text=req.raw_text,
        )
    except DocumentValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    raw_chunks = chunk_text(
        text=text,
        chunk_size=req.chunk_size,
        chunk_overlap=req.chunk_overlap,
        base_metadata={"filename": req.filename, "tenant_id": req.tenant_id, "document_id": req.document_id},
    )

    processed = [
        ProcessedChunk(
            chunk_index=c["chunk_index"],
            content=c["content"],
            token_count=c["token_count"],
            metadata=c["metadata"],
            embedding=compute_embedding(c["content"], settings.embedding_dimensions),
        )
        for c in raw_chunks
    ]

    elapsed_ms = round((time.perf_counter() - started) * 1000, 2)
    METRICS["documents_processed"] += 1
    METRICS["chunks_created"] += len(processed)

    return DocumentProcessResponse(
        document_id=req.document_id,
        tenant_id=req.tenant_id,
        extracted_text=text,
        char_count=len(text),
        chunk_count=len(processed),
        processing_ms=elapsed_ms,
        chunks=processed,
    )


@app.post("/v1/pipeline/embed", response_model=EmbedResponse, dependencies=[Depends(verify_internal_key)])
async def embed_texts(req: EmbedRequest):
    vectors = [compute_embedding(t, settings.embedding_dimensions) for t in req.texts]
    return EmbedResponse(dimensions=settings.embedding_dimensions, embeddings=vectors)


@app.post("/v1/gateway/generate", response_model=GenerateResponse, dependencies=[Depends(verify_internal_key)])
async def gateway_generate(req: GenerateRequest):
    METRICS["gateway_requests"] += 1
    try:
        res = await router.generate_with_resilience(req)
        if res.fallback_triggered:
            METRICS["gateway_fallbacks"] += 1
        return res
    except ProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc


@app.post("/v1/gateway/stream", dependencies=[Depends(verify_internal_key)])
async def gateway_stream(req: GenerateRequest):
    METRICS["gateway_requests"] += 1
    return StreamingResponse(router.stream_with_resilience(req), media_type="text/event-stream")


@app.get("/v1/gateway/providers/health", dependencies=[Depends(verify_internal_key)])
async def providers_health():
    return {"providers": await router.all_health()}
