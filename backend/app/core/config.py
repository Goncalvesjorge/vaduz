from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env")

    database_url: str
    jwt_secret: str = Field(min_length=32)
    device_key: str = Field(min_length=16)
    jwt_expire_minutes: int = 720
    cors_origins: list[str] = []
    stop_minutes: int = 3
    stop_max_gap_seconds: int = 120
    signal_lost_minutes: int = 45
    audit_window_minutes: int = 15
    audit_horizon_hours: int = 24


settings = Settings()
