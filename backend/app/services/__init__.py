"""External and auxiliary services for the CareGuard AI backend."""

from .gemini_explainer import (
    DEFAULT_GEMINI_MODEL,
    DEFAULT_GEMINI_TIMEOUT_MS,
    ExplanationResult,
    SYSTEM_INSTRUCTION,
    build_deterministic_fallback,
    build_explanation_prompt,
    generate_ai_explanation,
)

__all__ = [
    "DEFAULT_GEMINI_MODEL",
    "DEFAULT_GEMINI_TIMEOUT_MS",
    "ExplanationResult",
    "SYSTEM_INSTRUCTION",
    "build_deterministic_fallback",
    "build_explanation_prompt",
    "generate_ai_explanation",
]
