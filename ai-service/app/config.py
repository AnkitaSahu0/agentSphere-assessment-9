from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    service_name: str = "agentsphere-ai-service"
    ai_service_api_key: str = "local-internal-service-token-dev"
    openai_api_key: str = ""
    anthropic_api_key: str = ""
    gemini_api_key: str = ""
    default_timeout_seconds: float = 15.0
    max_retries: int = 2
    chunk_size: int = 450
    chunk_overlap: int = 75
    embedding_dimensions: int = 64

    model_config = {"env_file": "../.env", "extra": "ignore"}


settings = Settings()
