from fastapi.testclient import TestClient
from app.main import app
from app.config import settings

client = TestClient(app)
HEADERS = {"x-ai-service-key": settings.ai_service_api_key}


def test_gateway_generate_local_mock_with_context():
    resp = client.post(
        "/v1/gateway/generate",
        headers=HEADERS,
        json={
            "provider_type": "local-mock",
            "model": "agentsphere-local-v1",
            "messages": [
                {"role": "system", "content": "You are a concise policy assistant."},
                {"role": "user", "content": "What is our SLA for tenant isolation?"},
            ],
            "context_chunks": [
                {"document_title": "Security Policy", "content": "Tenant isolation SLA is strict zero cross-tenant access.", "score": 0.92}
            ],
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["provider_used"] == "local-mock"
    assert data["fallback_triggered"] is False
    assert data["total_tokens"] > 0
    assert "Security Policy" in data["output_text"]


def test_gateway_fallback_on_simulated_outage():
    resp = client.post(
        "/v1/gateway/generate",
        headers=HEADERS,
        json={
            "provider_type": "openai",
            "model": "gpt-4o-mini",
            "simulate_outage": True,
            "fallback_to_mock": True,
            "max_retries": 1,
            "messages": [{"role": "user", "content": "Summarize status"}],
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["fallback_triggered"] is True
    assert "fallback" in data["provider_used"]


def test_gateway_failure_without_fallback():
    resp = client.post(
        "/v1/gateway/generate",
        headers=HEADERS,
        json={
            "provider_type": "openai",
            "model": "gpt-4o-mini",
            "simulate_outage": True,
            "fallback_to_mock": False,
            "max_retries": 0,
            "messages": [{"role": "user", "content": "Fail fast"}],
        },
    )
    assert resp.status_code == 503


def test_gateway_streaming_sse():
    with client.stream(
        "POST",
        "/v1/gateway/stream",
        headers=HEADERS,
        json={
            "provider_type": "local-mock",
            "model": "agentsphere-local-v1",
            "messages": [{"role": "user", "content": "Stream hello world"}],
        },
    ) as resp:
        assert resp.status_code == 200
        body = "".join(resp.iter_text())
        assert "data:" in body
        assert '"type": "done"' in body


def test_gateway_provider_health():
    resp = client.get("/v1/gateway/providers/health", headers=HEADERS)
    assert resp.status_code == 200
    providers = [p["provider"] for p in resp.json()["providers"]]
    assert "local-mock" in providers
    assert "openai" in providers
    assert "anthropic" in providers
