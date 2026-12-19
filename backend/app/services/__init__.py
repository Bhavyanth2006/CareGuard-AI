"""External and auxiliary services for the CareGuard AI backend."""

from .gemini_explainer import (
    DEFAULT_GEMINI_MODEL,
    DEFAULT_GEMINI_TIMEOUT_MS,
    ExplanationResult,
    GeminiStructuredAnalysis,
    GeminiStructuredQAResponse,
    MAX_HISTORY_ITEMS,
    PatientQuestionResponse,
    QA_SYSTEM_INSTRUCTION,
    SYSTEM_INSTRUCTION,
    answer_patient_question,
    build_deterministic_fallback,
    build_deterministic_qa_fallback,
    build_explanation_prompt,
    build_qa_prompt,
    generate_ai_explanation,
)

__all__ = [
    "DEFAULT_GEMINI_MODEL",
    "DEFAULT_GEMINI_TIMEOUT_MS",
    "ExplanationResult",
    "GeminiStructuredAnalysis",
    "GeminiStructuredQAResponse",
    "MAX_HISTORY_ITEMS",
    "PatientQuestionResponse",
    "QA_SYSTEM_INSTRUCTION",
    "SYSTEM_INSTRUCTION",
    "answer_patient_question",
    "build_deterministic_fallback",
    "build_deterministic_qa_fallback",
    "build_explanation_prompt",
    "build_qa_prompt",
    "generate_ai_explanation",
]
