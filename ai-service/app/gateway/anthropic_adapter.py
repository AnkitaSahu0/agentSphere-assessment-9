import json
import time
from typing import AsyncIterator
import httpx
from app.config import settings
from app.gateway.base import ProviderAdapter, ProviderError
from app.gateway.mock_adapter import calculate_cost
from app.pipeline.chunker import estimate_tokens
from app.schemas import GenerateRequest, GenerateResponse


class AnthropicAdapter(ProviderAdapter):
    provider_name = "anthropic"

    async def generate(self, req: GenerateRequest) -> GenerateResponse:
        started = time.perf_counter()
        if req.simulate_outage:
            raise ProviderError("Simulated Anthropic API outage", retryable=True, status_code=503)

        api_key = req.api_key or settings.anthropic_api_key
        if not api_key:
            raise ProviderError("No API key configured for provider 'anthropic'", retryable=False, status_code=401)

        system_parts = [m.content for m in req.messages if m.role == "system"]
        user_messages = [
            {"role": "user" if m.role in ("user", "tool") else "assistant", "content": m.content}
            for m in req.messages
            if m.role != "system"
        ]
        if not user_messages:
            user_messages = [{"role": "user", "content": "Proceed."}]

        payload = {
            "model": req.model or "claude-3-5-sonnet-20241022",
            "max_tokens": req.max_tokens,
            "temperature": req.temperature,
            "system": "\n\n".join(system_parts),
            "messages": user_messages,
        }
        headers = {
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        base_url = (req.base_url or "https://api.anthropic.com").rstrip("/")

        try:
            async with httpx.AsyncClient(timeout=req.timeout_seconds) as client:
                resp = await client.post(f"{base_url}/v1/messages", json=payload, headers=headers)
        except httpx.TimeoutException as exc:
            raise ProviderError(f"Anthropic timeout after {req.timeout_seconds}s", retryable=True, status_code=504) from exc
        except httpx.HTTPError as exc:
            raise ProviderError(f"Anthropic HTTP error: {exc}", retryable=True, status_code=502) from exc

        if resp.status_code >= 500 or resp.status_code == 429:
            raise ProviderError(f"Anthropic transient error {resp.status_code}", retryable=True, status_code=resp.status_code)
        if resp.status_code >= 400:
            raise ProviderError(f"Anthropic rejected request ({resp.status_code})", retryable=False, status_code=resp.status_code)

        data = resp.json()
        blocks = data.get("content") or []
        text = "\n".join(b.get("text", "") for b in blocks if b.get("type") == "text").strip()
        usage = data.get("usage") or {}
        prompt_tokens = int(usage.get("input_tokens") or sum(estimate_tokens(m["content"]) for m in user_messages))
        completion_tokens = int(usage.get("output_tokens") or estimate_tokens(text))

        return GenerateResponse(
            provider_used=self.provider_name,
            model_used=req.model,
            fallback_triggered=False,
            output_text=text,
            proposed_tool_calls=[],
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=prompt_tokens + completion_tokens,
            estimated_cost_usd=calculate_cost(req.model, prompt_tokens, completion_tokens),
            latency_ms=round((time.perf_counter() - started) * 1000, 2),
        )

    async def stream(self, req: GenerateRequest) -> AsyncIterator[str]:
        res = await self.generate(req)
        yield f"data: {json.dumps({'type': 'delta', 'content': res.output_text})}\n\n"
        yield f"data: {json.dumps({'type': 'done', 'usage': {'prompt_tokens': res.prompt_tokens, 'completion_tokens': res.completion_tokens, 'cost_usd': res.estimated_cost_usd}, 'provider_used': res.provider_used})}\n\n"

    async def health(self) -> dict:
        configured = bool(settings.anthropic_api_key)
        return {
            "provider": self.provider_name,
            "status": "healthy" if configured else "standby_no_global_key",
            "mode": "live-http" if configured else "tenant-key-required",
        }
