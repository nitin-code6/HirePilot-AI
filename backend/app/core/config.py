import os
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import Optional

BASE_DIR = Path(__file__).resolve().parent.parent.parent.parent
DEFAULT_DB_PATH = (BASE_DIR / "hirepilot.db").as_posix()

class Settings(BaseSettings):
    APP_ENV: str = "development"
    DEBUG: bool = True
    APP_NAME: str = "HirePilot AI"
    BACKEND_URL: str = "http://localhost:8000"
    FRONTEND_URL: str = "http://localhost:5173"
    # Comma-separated list of browser origins allowed to call the API directly
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    
    # Database - default to absolute path to root hirepilot.db so cwd doesn't matter
    DATABASE_URL: str = f"sqlite+aiosqlite:///{DEFAULT_DB_PATH}"
    REDIS_URL: str = "redis://localhost:6379/0"
    
    # Security
    SECRET_KEY: str = "dev-hirepilot-super-secret-key-change-in-production-32bytes"
    JWT_SECRET_KEY: str = "dev-hirepilot-jwt-secret-key-change-in-production-32bytes"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    
    # LLM & AI
    LLM_PROVIDER: str = "groq"
    GROQ_API_KEY: Optional[str] = None
    GROQ_MODEL: str = "llama-3.3-70b-versatile"
    LANGSMITH_API_KEY: Optional[str] = None
    LANGSMITH_TRACING: bool = False
    LANGSMITH_PROJECT: str = "hirepilot-ai"
    
    # External Integrations
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USERNAME: Optional[str] = None
    SMTP_PASSWORD: Optional[str] = None
    EMAIL_FROM: str = "recruitment@hirepilot.ai"
    EMAIL_FROM_NAME: str = "Lumora Labs Hiring"

    # Agents
    AGENT_MAX_STEPS: int = 12
    AGENT_EVENTS_SYNC: bool = False      # run event-triggered agents inline (tests) instead of in a thread
    SCHEDULER_ENABLED: bool = True       # background loop for check days, deadlines and reminders
    SCHEDULER_INTERVAL_SECONDS: int = 300
    
    GOOGLE_CLIENT_ID: Optional[str] = None
    GOOGLE_CLIENT_SECRET: Optional[str] = None
    GOOGLE_REDIRECT_URI: str = "http://localhost:8000/api/v1/integrations/google/callback"
    
    # Storage
    UPLOAD_DIR: str = str(BASE_DIR / "uploads")
    MAX_UPLOAD_SIZE_MB: int = 10
    
    model_config = SettingsConfigDict(
        env_file=(str(BASE_DIR / ".env"), str(BASE_DIR / "backend" / ".env")),
        env_file_encoding="utf-8",
        extra="ignore"
    )

    @property
    def cors_origins_list(self) -> list:
        origins = [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]
        if self.FRONTEND_URL and self.FRONTEND_URL not in origins:
            origins.append(self.FRONTEND_URL)
        return origins

settings = Settings()
