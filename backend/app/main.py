from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

from app import category, classification


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[1] / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    cors_origins: list[str] = ["http://localhost:8081"]
    typesafe_api_key: SecretStr | None = None


settings = Settings()
app = FastAPI(title="Budget Visualizer Classification API", version="0.1.0")
app.state.settings = settings
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization"],
)


app.include_router(category.router, prefix="/api")
app.include_router(classification.router, prefix="/api")
