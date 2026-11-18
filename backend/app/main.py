from pathlib import Path
from typing import Literal

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import AnyHttpUrl, Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from app import category, classification, recommendations
from app.llm import OllamaClient
from app.category_review.report import router as report_router


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[1] / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    cors_origins: list[str] = ["http://localhost:8081"]
    categories_db_path: Path = Path(__file__).resolve().parents[1] / "data" / "categories.sqlite3"
    typesafe_api_key: SecretStr | None = None
    ollama_model: str = "qwen2.5:1.5b"
    ollama_timeout_seconds: float = Field(default=120, gt=0)
    ollama_context_tokens: int = Field(default=8192, ge=512)
    ollama_output_tokens: int = Field(default=1024, gt=0)
    openai_api_key: SecretStr | None = None
    recommendation_provider: Literal["ollama", "openai"] = "ollama"
    recommendation_model: str | None = None
    ollama_base_url: str = "http://localhost:11434"
    recommendation_timeout_seconds: float | None = Field(default=None, gt=0, le=600)

    @model_validator(mode="after")
    def recommendation_defaults(self):
        if self.recommendation_model is None:
            self.recommendation_model = self.ollama_model
        if self.recommendation_timeout_seconds is None:
            self.recommendation_timeout_seconds = min(600, self.ollama_timeout_seconds)
        return self

    @field_validator("ollama_base_url")
    @classmethod
    def validate_ollama_url(cls, value: str) -> str:
        # Keep HTTP URL validation while matching clients that use string URL methods.
        return str(AnyHttpUrl(value)).rstrip("/")


settings = Settings()
app = FastAPI(title="Budget Visualizer Classification API", version="0.1.0")
app.state.settings = settings
app.state.categories = category.CategoryStore(settings.categories_db_path)
app.state.llm = OllamaClient(base_url=settings.ollama_base_url, model=settings.ollama_model,
    timeout_seconds=settings.ollama_timeout_seconds, context_tokens=settings.ollama_context_tokens,
    output_tokens=settings.ollama_output_tokens)
app.state.recommendation_llm = OllamaClient(base_url=settings.ollama_base_url, model=settings.recommendation_model,
    timeout_seconds=settings.recommendation_timeout_seconds, context_tokens=settings.ollama_context_tokens,
    output_tokens=settings.ollama_output_tokens)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Content-Type", "Authorization", "ngrok-skip-browser-warning"],
)


app.include_router(category.router, prefix="/api")
app.include_router(classification.router, prefix="/api")
app.include_router(recommendations.router, prefix="/api")

app.include_router(report_router, prefix="/api")
