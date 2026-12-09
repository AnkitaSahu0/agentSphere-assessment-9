from abc import ABC, abstractmethod
from typing import AsyncIterator
from app.schemas import GenerateRequest, GenerateResponse


class ProviderError(Exception):
    def __init__(self, message: str, retryable: bool = True, status_code: int = 502):
        super().__init__(message)
        self.retryable = retryable
        self.status_code = status_code


class ProviderAdapter(ABC):
    provider_name: str

    @abstractmethod
    async def generate(self, req: GenerateRequest) -> GenerateResponse:
        ...

    @abstractmethod
    async def stream(self, req: GenerateRequest) -> AsyncIterator[str]:
        ...

    @abstractmethod
    async def health(self) -> dict:
        ...
