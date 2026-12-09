import json
import time
from typing import AsyncIterator
import httpx
from app.config import settings
from app.gateway.base import ProviderAdapter, ProviderError
from app.gateway.mock_adapter import calculate_cost
from app.pipeline.chunker import estimate_tokens
from app.schemas import GenerateRequest, GenerateResponse


class OpenAICompatibleAdapter(ProviderAdapter):
    provider_name = "openai"

    def _resolve_endpoint(self, req: GenerateRequest) -> tuple[str, str]:
        if req.provider_type == "gemini":
            base = req.base_url or "https://generativelanguage.googleapis.com/v1beta/openai"
            key = req.api_key or settings.gemini_api_key
        else:
            base = req.base_url or "https://api.openai.com/v1"
            key = req.api_key or settings.openai_api_key
        return base.rstrip("/"), key

    async def generate(self, req: GenerateRequest) -> GenerateResponse:
        started = time.perf_counter()
        if req.simulate_outage:
            raise ProviderError(f"Simulated {req.provider_type} upstream timeout/outage", retryable=True, status_code=503)

        base_url, api_key = self._resolve_endpoint(req)
        if not api_key:
            raise ProviderError(f"No API key configured for provider '{req.provider_type}'", retryable=False, status_code=401)

        messages = [{"role": m.role if m.role != "tool" else "assistant", "content": m.content} for m in req.messages]
        if req.context_chunks:
            ctx = "\n".join(f"- {c.get('document_title', 'Doc')}: {c.get('content', '')}" for c in req.context_chunks[:4])
            messages.insert(0, {"role": "system", "content": f"Verified tenant context:\n{ctx}"})

        payload = {
            "model": req.model,
            "messages": messages,
            "temperature": req.temperature,
            "max_tokens": req.max_tokens,
        }
        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}

        try:
            async with httpx.AsyncClient(timeout=req.timeout_seconds) as client:
                resp = await client.post(f"{base_url}/chat/completions", json=payload, headers=headers)
        except httpx.TimeoutException as exc:
            raise ProviderError(f"Upstream timeout after {req.timeout_seconds}s", retryable=True, status_code=504) from exc
        except httpx.HTTPError as exc:
            raise ProviderError(f"Upstream HTTP error: {exc}", retryable=True, status_code=502) from exc

        if resp.status_code >= 500 or resp.status_code == 429:
            raise ProviderError(f"Upstream transient error {resp.status_code}", retryable=True, status_code=resp.status_code)
        if resp.status_code >= 400:
            raise ProviderError(f"Upstream rejected request ({resp.status_code})", retryable=False, status_code=resp.status_code)

        data = resp.json()
        choices = data.get("choices") or []
        content = choices[0].get("message", {}).get("content", "") if choices else ""
        usage = data.get("usage") or {}
        prompt_tokens = int(usage.get("prompt_tokens") or sum(estimate_tokens(m["content"]) for m in messages))
        completion_tokens = int(usage.get("completion_tokens") or estimate_tokens(content))

        return GenerateResponse(
            provider_used=req.provider_type,
            model_used=req.model,
            fallback_triggered=False,
            output_text=content,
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
        configured = bool(settings.openai_api_key or settings.gemini_api_key)
        return {
            "provider": self.provider_name,
            "status": "healthy" if configured else "standby_no_global_key",
            "mode": "live-http" if configured else "tenant-key-required",
        }
