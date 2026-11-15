from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

from app import category, classification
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
    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "qwen2.5:1.5b"
    ollama_timeout_seconds: float = Field(default=120, gt=0)
    ollama_context_tokens: int = Field(default=8192, ge=512)
    ollama_output_tokens: int = Field(default=1024, gt=0)


settings = Settings()
app = FastAPI(title="Budget Visualizer Classification API", version="0.1.0")
app.state.settings = settings
app.state.categories = category.CategoryStore(settings.categories_db_path)
app.state.llm = OllamaClient(
    base_url=settings.ollama_base_url,
    model=settings.ollama_model,
    timeout_seconds=settings.ollama_timeout_seconds,
    context_tokens=settings.ollama_context_tokens,
    output_tokens=settings.ollama_output_tokens,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT"],
    allow_headers=["Content-Type", "Authorization", "ngrok-skip-browser-warning"],
)


app.include_router(category.router, prefix="/api")
app.include_router(classification.router, prefix="/api")

app.include_router(report_router, prefix="/api")
