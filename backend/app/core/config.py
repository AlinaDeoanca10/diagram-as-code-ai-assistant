import os
from dataclasses import dataclass
import math
from pathlib import Path


BACKEND_ROOT = Path(__file__).resolve().parents[2]


def _read_float(name: str, default: float) -> float:
    value = float(os.getenv(name, str(default)))
    if not math.isfinite(value) or value < 0:
        raise ValueError(f"{name} must be non-negative.")
    return value


def _read_positive_int(name: str, default: int) -> int:
    value = int(os.getenv(name, str(default)))
    if value < 1:
        raise ValueError(f"{name} must be at least 1.")
    return value


def _read_nonnegative_int(name: str, default: int) -> int:
    value = int(os.getenv(name, str(default)))
    if value < 0:
        raise ValueError(f"{name} must be non-negative.")
    return value


@dataclass(frozen=True)
class Settings:
    cors_origins: tuple[str, ...] = ("http://localhost:5173", "http://127.0.0.1:5173")
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "qwen2.5:3b"
    ollama_timeout_seconds: float = 300.0
    ollama_temperature: float = 0.0
    ollama_max_tokens: int = 2048
    ollama_max_retries: int = 1
    llm_failure_log_path: Path = BACKEND_ROOT / "logs" / "lab3_llm_failures.jsonl"

    @classmethod
    def from_environment(cls) -> "Settings":
        temperature = _read_float("OLLAMA_TEMPERATURE", 0.0)
        if temperature > 2:
            raise ValueError("OLLAMA_TEMPERATURE must be between 0 and 2.")
        retries = _read_nonnegative_int("OLLAMA_MAX_RETRIES", 1)
        if retries > 5:
            raise ValueError("OLLAMA_MAX_RETRIES must not exceed 5.")
        base_url = os.getenv(
            "OLLAMA_BASE_URL", "http://localhost:11434"
        ).strip().rstrip("/")
        model = os.getenv("OLLAMA_MODEL", "qwen2.5:3b").strip()
        if not base_url:
            raise ValueError("OLLAMA_BASE_URL cannot be blank.")
        if not model:
            raise ValueError("OLLAMA_MODEL cannot be blank.")
        return cls(
            ollama_base_url=base_url,
            ollama_model=model,
            ollama_timeout_seconds=_read_positive_int(
                "OLLAMA_TIMEOUT_SECONDS", 300
            ),
            ollama_temperature=temperature,
            ollama_max_tokens=_read_positive_int("OLLAMA_MAX_TOKENS", 2048),
            ollama_max_retries=retries,
            llm_failure_log_path=Path(
                os.getenv(
                    "LLM_FAILURE_LOG_PATH",
                    str(BACKEND_ROOT / "logs" / "lab3_llm_failures.jsonl"),
                )
            ),
        )


settings = Settings.from_environment()
