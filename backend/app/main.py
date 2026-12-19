from fastapi import FastAPI

from .api import monitoring_router, triage_router

app = FastAPI(
    title="CareGuard AI",
    description="Emergency Triage and Dynamic Patient Monitoring System",
    version="1.0.0",
)

app.include_router(triage_router)
app.include_router(monitoring_router)


@app.get("/", tags=["General"])
def root() -> dict[str, str]:
    """Return a welcome message and confirm the API is running."""
    return {
        "message": "Welcome to CareGuard AI API",
        "status": "running",
    }


@app.get("/health", tags=["Health"])
def health_check() -> dict[str, str]:
    """Return the backend health status and service name."""
    return {
        "status": "healthy",
        "service": "CareGuard AI Backend",
    }
