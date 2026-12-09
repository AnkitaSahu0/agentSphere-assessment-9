import asyncio
from typing import AsyncIterator, Dict
from app.gateway.anthropic_adapter import AnthropicAdapter
from app.gateway.base import ProviderAdapter, ProviderError
from app.gateway.mock_adapter import LocalMockAdapter
from app.gateway.openai_adapter import OpenAICompatibleAdapter
from app.schemas import GenerateRequest, GenerateResponse


class GatewayRouter:
    def __init__(self) -> None:
        self.mock = LocalMockAdapter()
        self.openai = OpenAICompatibleAdapter()
        self.anthropic = AnthropicAdapter()
        self.adapters: Dict[str, ProviderAdapter] = {
            "local-mock": self.mock,
            "openai": self.openai,
            "openai-compatible": self.openai,
            "gemini": self.openai,
            "anthropic": self.anthropic,
        }

    async def generate_with_resilience(self, req: GenerateRequest) -> GenerateResponse:
        adapter = self.adapters.get(req.provider_type, self.mock)
        last_error: ProviderError | None = None

        attempts = max(1, req.max_retries + 1)
        for attempt in range(attempts):
            try:
                return await adapter.generate(req)
            except ProviderError as exc:
                last_error = exc
                if not exc.retryable or attempt == attempts - 1:
                    break
                await asyncio.sleep(min(0.4 * (2**attempt), 2.0))

        if req.fallback_to_mock and adapter is not self.mock:
            fallback_req = req.model_copy(update={"provider_type": "local-mock", "simulate_outage": False})
            res = await self.mock.generate(fallback_req)
            return res.model_copy(
                update={
                    "fallback_triggered": True,
                    "provider_used": f"local-mock (fallback from {req.provider_type}: {last_error})",
                }
            )

        assert last_error is not None
        raise last_error

    async def stream_with_resilience(self, req: GenerateRequest) -> AsyncIterator[str]:
        adapter = self.adapters.get(req.provider_type, self.mock)
        try:
            async for chunk in adapter.stream(req):
                yield chunk
        except ProviderError:
            if req.fallback_to_mock and adapter is not self.mock:
                fallback_req = req.model_copy(update={"provider_type": "local-mock", "simulate_outage": False})
                async for chunk in self.mock.stream(fallback_req):
                    yield chunk
            else:
                raise

    async def all_health(self) -> list[dict]:
        return [
            await self.mock.health(),
            await self.openai.health(),
            await self.anthropic.health(),
        ]
