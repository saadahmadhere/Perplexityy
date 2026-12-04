from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8")

    supabase_url: str
    supabase_anon_key: str
    supabase_service_role_key: str
    supabase_jwt_secret: str = ""
    groq_api_key: str
    tavily_api_key: str
    mem0_api_key: str
    langchain_tracing_v2: str = "false"
    langchain_api_key: str = ""
    langchain_project: str = "perplexity-clone-dev"
    langchain_endpoint: str = "https://api.smith.langchain.com"
    cors_origins: str = "http://localhost:5173"
    rate_limit_per_day: int = 10
    max_conversation_turns: int = 6
    groq_model: str = "llama-3.1-8b-instant"
    tavily_max_results: int = 5
    cache_disabled: bool = False
    env: str = "development"

    @property
    def cors_origins_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",")]


settings = Settings()
