from pathlib import Path
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_DEV_DEFAULT_KEY = "vinatrust-internal-ai-dev-key"


class Settings(BaseSettings):
    """Stateless AI service configuration (strictly no Core Banking DB credentials)."""

    app_name: str = "VinaTrust AI Helpdesk Service"
    env: str = "dev"
    internal_api_key: str = _DEV_DEFAULT_KEY
    data_dir: Path = Path(__file__).resolve().parents[2] / "data"
    kb_file: str = "banking_knowledge_base_v5.json"
    historical_tickets_file: str = "historical_tickets_v5.json"
    dataset_file: str = "banking_helpdesk_dataset_v5.json"
    triage_backend: str = "auto"  # auto | phobert | tfidf
    rag_backend: str = "auto"     # auto | hybrid | bm25
    device: str = "auto"          # auto | cpu | cuda
    phobert_artifact_dir: Path = Path(__file__).resolve().parents[2] / "artifacts" / "phobert_triage"
    hybrid_rag_artifact_dir: Path = Path(__file__).resolve().parents[2] / "artifacts" / "hybrid_rag"

    model_config = SettingsConfigDict(env_prefix="AI_", extra="ignore")

    @model_validator(mode="after")
    def validate_prod_secrets(self) -> "Settings":
        if self.env.lower() == "prod" and (
            not self.internal_api_key or self.internal_api_key == _DEV_DEFAULT_KEY
        ):
            raise ValueError("AI_INTERNAL_API_KEY must be explicitly set to a strong secret in prod.")
        return self


settings = Settings()
