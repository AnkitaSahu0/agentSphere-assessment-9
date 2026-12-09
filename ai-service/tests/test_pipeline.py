import base64
import time
from fastapi.testclient import TestClient
from app.main import app
from app.config import settings

client = TestClient(app)
HEADERS = {"x-ai-service-key": settings.ai_service_api_key}


def test_process_markdown_document_success():
    content = (
        "# AgentSphere Incident Runbook\n\n"
        "Tenant isolation requires strict tenant_id scoping on every SQL query and vector search.\n\n"
        "Human approval is mandatory before executing external webhook or billing adjustment tools. "
    ) * 6
    resp = client.post(
        "/v1/pipeline/process",
        headers=HEADERS,
        json={
            "filename": "runbook.md",
            "mime_type": "text/markdown",
            "raw_text": content,
            "chunk_size": 300,
            "chunk_overlap": 50,
            "tenant_id": "tenant-1",
            "document_id": "doc-1",
        },
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["chunk_count"] >= 2
    assert len(body["chunks"]) == body["chunk_count"]
    assert len(body["chunks"][0]["embedding"]) == settings.embedding_dimensions
    assert body["chunks"][0]["metadata"]["tenant_id"] == "tenant-1"


def test_process_csv_base64_success():
    csv_b64 = base64.b64encode(b"policy,owner,sla\nZero Trust,SecOps,15m\nCost Cap,FinOps,5m\n").decode()
    resp = client.post(
        "/v1/pipeline/process",
        headers=HEADERS,
        json={
            "filename": "policies.csv",
            "mime_type": "text/csv",
            "content_base64": csv_b64,
            "tenant_id": "tenant-1",
            "document_id": "doc-csv",
        },
    )
    assert resp.status_code == 200
    assert "Zero Trust | SecOps | 15m" in resp.json()["extracted_text"]


def test_reject_unsupported_extension():
    resp = client.post(
        "/v1/pipeline/process",
        headers=HEADERS,
        json={
            "filename": "malware.exe",
            "mime_type": "application/octet-stream",
            "raw_text": "binary",
            "tenant_id": "tenant-1",
            "document_id": "doc-bad",
        },
    )
    assert resp.status_code == 400
    assert "Unsupported file extension" in resp.json()["detail"]


def test_reject_unauthorized_internal_key():
    resp = client.post(
        "/v1/pipeline/process",
        headers={"x-ai-service-key": "wrong-key"},
        json={
            "filename": "notes.txt",
            "raw_text": "hello",
            "tenant_id": "t1",
            "document_id": "d1",
        },
    )
    assert resp.status_code == 401


def test_pipeline_throughput_benchmark():
    large_doc = ("AgentSphere enforces tenant-isolated vector retrieval and bounded tool loops. " * 200).strip()
    started = time.perf_counter()
    resp = client.post(
        "/v1/pipeline/process",
        headers=HEADERS,
        json={
            "filename": "benchmark.txt",
            "raw_text": large_doc,
            "chunk_size": 450,
            "chunk_overlap": 75,
            "tenant_id": "bench-tenant",
            "document_id": "bench-doc",
        },
    )
    elapsed_ms = (time.perf_counter() - started) * 1000
    assert resp.status_code == 200
    assert resp.json()["chunk_count"] > 20
    assert elapsed_ms < 2000
