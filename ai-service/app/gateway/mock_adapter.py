import asyncio
import json
import time
from typing import AsyncIterator, List
from app.gateway.base import ProviderAdapter, ProviderError
from app.pipeline.chunker import estimate_tokens
from app.schemas import GenerateRequest, GenerateResponse, ToolCallProposal

MODEL_PRICING_PER_1K = {
    "gpt-4o-mini": (0.00015, 0.0006),
    "gpt-4o": (0.0025, 0.01),
    "claude-3-5-sonnet": (0.003, 0.015),
    "gemini-2.5-flash": (0.0001, 0.0004),
    "agentsphere-local-v1": (0.00005, 0.00015),
}


def calculate_cost(model: str, prompt_tokens: int, completion_tokens: int) -> float:
    in_rate, out_rate = MODEL_PRICING_PER_1K.get(model, (0.0002, 0.0008))
    return round((prompt_tokens / 1000.0) * in_rate + (completion_tokens / 1000.0) * out_rate, 6)


class LocalMockAdapter(ProviderAdapter):
    provider_name = "local-mock"

    async def generate(self, req: GenerateRequest) -> GenerateResponse:
        started = time.perf_counter()
        if req.simulate_outage and req.provider_type == "local-mock":
            raise ProviderError("Simulated local-mock provider outage", retryable=True, status_code=503)

        if req.simulate_malformed:
            prompt_tokens = sum(estimate_tokens(m.content) for m in req.messages)
            return GenerateResponse(
                provider_used=self.provider_name,
                model_used=req.model or "agentsphere-local-v1",
                fallback_triggered=False,
                output_text="{malformed_json_output: [unclosed",
                proposed_tool_calls=[],
                prompt_tokens=prompt_tokens,
                completion_tokens=8,
                total_tokens=prompt_tokens + 8,
                estimated_cost_usd=calculate_cost(req.model, prompt_tokens, 8),
                latency_ms=round((time.perf_counter() - started) * 1000, 2),
                finish_reason="malformed",
            )

        user_messages = [m.content for m in req.messages if m.role == "user"]
        latest_query = user_messages[-1] if user_messages else ""
        lower_q = latest_query.lower()

        tool_results = [m.content for m in req.messages if m.role == "tool"]
        proposed_tools: List[ToolCallProposal] = []

        # Only propose tool calls on the initial turn before tool results exist
        if req.tools and not tool_results:
            for tool in req.tools:
                slug_l = tool.slug.lower()
                if any(kw in lower_q for kw in slug_l.replace("-", " ").replace("_", " ").split()):
                    args = {}
                    props = tool.input_schema.get("properties", {}) if isinstance(tool.input_schema, dict) else {}
                    for key in props:
                        if "query" in key or "message" in key or "summary" in key or "text" in key:
                            args[key] = latest_query[:180]
                        elif "channel" in key:
                            args[key] = "#ops-alerts"
                        elif "severity" in key or "priority" in key:
                            args[key] = "high" if "urgent" in lower_q or "critical" in lower_q else "normal"
                        elif "amount" in key or "limit" in key:
                            args[key] = 100
                        else:
                            args[key] = "agentsphere-request"
                    proposed_tools.append(ToolCallProposal(tool_slug=tool.slug, arguments=args))
                    break

        lines: List[str] = []
        if proposed_tools:
            t = proposed_tools[0]
            lines.append(
                f"Initiating tool action `{t.tool_slug}` with validated payload `{json.dumps(t.arguments)}`."
            )
        else:
            if req.context_chunks:
                lines.append("Grounded synthesis from tenant knowledge base:")
                for i, chunk in enumerate(req.context_chunks[:3], start=1):
                    title = chunk.get("document_title", "Knowledge Doc")
                    snippet = str(chunk.get("content", "")).strip().replace("\n", " ")[:220]
                    score = chunk.get("score", 0.0)
                    lines.append(f"[{i}] ({title}, relevance {score:.2f}): {snippet}")
            if tool_results:
                lines.append("")
                lines.append("Verified tool execution output:")
                for tr in tool_results[:2]:
                    lines.append(f"- {tr[:300]}")
            if not req.context_chunks and not tool_results:
                lines.append(
                    f"Agent response ({req.model or 'agentsphere-local-v1'}): Processed request \"{latest_query[:160]}\" within configured policy guardrails."
                )

        output_text = "\n".join(lines).strip()
        prompt_tokens = sum(estimate_tokens(m.content) for m in req.messages) + sum(
            estimate_tokens(str(c.get("content", ""))) for c in req.context_chunks
        )
        completion_tokens = estimate_tokens(output_text)
        latency_ms = round((time.perf_counter() - started) * 1000, 2)

        return GenerateResponse(
            provider_used=self.provider_name,
            model_used=req.model or "agentsphere-local-v1",
            fallback_triggered=False,
            output_text=output_text,
            proposed_tool_calls=proposed_tools,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            total_tokens=prompt_tokens + completion_tokens,
            estimated_cost_usd=calculate_cost(req.model, prompt_tokens, completion_tokens),
            latency_ms=latency_ms,
            finish_reason="tool_calls" if proposed_tools else "stop",
        )

    async def stream(self, req: GenerateRequest) -> AsyncIterator[str]:
        res = await self.generate(req)
        words = res.output_text.split(" ")
        for i, word in enumerate(words):
            chunk = word + (" " if i < len(words) - 1 else "")
            yield f"data: {json.dumps({'type': 'delta', 'content': chunk})}\n\n"
            await asyncio.sleep(0.01)
        yield f"data: {json.dumps({'type': 'done', 'usage': {'prompt_tokens': res.prompt_tokens, 'completion_tokens': res.completion_tokens, 'cost_usd': res.estimated_cost_usd}, 'provider_used': res.provider_used})}\n\n"

    async def health(self) -> dict:
        return {"provider": self.provider_name, "status": "healthy", "mode": "deterministic-local"}
