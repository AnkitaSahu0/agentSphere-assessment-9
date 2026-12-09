from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class DocumentProcessRequest(BaseModel):
    filename: str = Field(..., min_length=1, max_length=255)
    mime_type: str = Field(default="text/plain")
    content_base64: Optional[str] = None
    raw_text: Optional[str] = None
    chunk_size: int = Field(default=450, ge=100, le=4000)
    chunk_overlap: int = Field(default=75, ge=0, le=1000)
    tenant_id: str = Field(..., min_length=1)
    document_id: str = Field(..., min_length=1)


class ProcessedChunk(BaseModel):
    chunk_index: int
    content: str
    token_count: int
    metadata: Dict[str, Any]
    embedding: List[float]


class DocumentProcessResponse(BaseModel):
    document_id: str
    tenant_id: str
    extracted_text: str
    char_count: int
    chunk_count: int
    processing_ms: float
    chunks: List[ProcessedChunk]


class EmbedRequest(BaseModel):
    texts: List[str] = Field(..., min_length=1, max_length=100)


class EmbedResponse(BaseModel):
    dimensions: int
    embeddings: List[List[float]]


class ChatMessage(BaseModel):
    role: Literal["system", "user", "assistant", "tool"]
    content: str


class ToolSpec(BaseModel):
    slug: str
    name: str
    description: str
    input_schema: Dict[str, Any] = Field(default_factory=dict)


class GenerateRequest(BaseModel):
    provider_type: Literal["local-mock", "openai", "anthropic", "gemini", "openai-compatible"] = "local-mock"
    model: str = Field(default="gpt-4o-mini", min_length=1)
    base_url: Optional[str] = None
    api_key: Optional[str] = None
    messages: List[ChatMessage] = Field(..., min_length=1)
    temperature: float = Field(default=0.2, ge=0.0, le=2.0)
    max_tokens: int = Field(default=1024, ge=16, le=16384)
    timeout_seconds: float = Field(default=15.0, ge=1.0, le=120.0)
    max_retries: int = Field(default=2, ge=0, le=5)
    fallback_to_mock: bool = True
    simulate_outage: bool = False
    simulate_malformed: bool = False
    tools: List[ToolSpec] = Field(default_factory=list)
    context_chunks: List[Dict[str, Any]] = Field(default_factory=list)
    stream: bool = False


class ToolCallProposal(BaseModel):
    tool_slug: str
    arguments: Dict[str, Any] = Field(default_factory=dict)


class GenerateResponse(BaseModel):
    provider_used: str
    model_used: str
    fallback_triggered: bool
    output_text: str
    proposed_tool_calls: List[ToolCallProposal] = Field(default_factory=list)
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    estimated_cost_usd: float
    latency_ms: float
    finish_reason: str = "stop"
