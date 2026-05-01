import logging

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import sessionmaker

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s — %(message)s",
    datefmt="%H:%M:%S",
)
logging.getLogger("app.features.workspace_creation").setLevel(logging.INFO)
logging.getLogger("app.features.workspace_creation.intent_classifier").setLevel(logging.INFO)

from app.api import kanban
from app.api import tasks
from app.api import task_types
from app.api import widgets
from app.api import workflows
from app.api import workspaces
from app.api import pages
from app.api import temporal
from app.api import workspace_tags
from app.features.orchestrator import api as ai_input
from app.features.settings import api as settings_api
from app.features.settings.service import get_ai_settings
from app.features.workspace_creation import api as workspace_creation
from app.bootstrap import run_startup_tasks
from app.db.database import engine
from app.db import models
from app.llm.errors import CloudModeNotReadyError, CloudProviderRequestError

@asynccontextmanager
async def lifespan(app: FastAPI):
    await run_startup_tasks(engine)
    yield
    await engine.dispose()

# Inicializamos la app con el lifespan
app = FastAPI(title="TaskFlow API", lifespan=lifespan)

# Permitir que tu Frontend (Vite/Electron) hable con Python
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # En producción lo limitaremos a localhost
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(widgets.router, prefix="/api/widgets")
app.include_router(kanban.router, prefix="/api/kanban")
app.include_router(tasks.router, prefix="/api/tasks")
app.include_router(task_types.router, prefix="/api/task-types")
app.include_router(workflows.router, prefix="/api/workflows")
app.include_router(workspaces.router, prefix="/api/workspaces")
app.include_router(pages.router, prefix="/api/pages")
app.include_router(workspace_tags.router, prefix="/api/tags")
app.include_router(ai_input.router, prefix="/api/ai_input")
app.include_router(workspace_creation.router, prefix="/api/workspace_creation")
app.include_router(settings_api.router, prefix="/api/settings")
app.include_router(temporal.router, prefix="/api")


@app.exception_handler(CloudModeNotReadyError)
async def handle_cloud_mode_not_ready(request, exc: CloudModeNotReadyError):
    return JSONResponse(
        status_code=409,
        content={
            "code": "cloud_mode_not_ready",
            "reason": exc.reason,
            "message": str(exc),
        },
    )


@app.exception_handler(CloudProviderRequestError)
async def handle_cloud_provider_error(request, exc: CloudProviderRequestError):
    return JSONResponse(
        status_code=502,
        content={
            "code": "cloud_provider_error",
            "message": str(exc),
        },
    )


@app.get("/")
async def root():
    return {"status": "online", "message": "TaskFlow AI Backend is running"}

@app.get("/ai/health")
async def health():
    async_session = sessionmaker(
        engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )
    async with async_session() as session:
        settings = await get_ai_settings(session)
        provider = settings.cloud_provider.value if settings.cloud_provider is not None else "mlx"
        model = (
            settings.cloud_spotlight_model
            if settings.execution_mode.value == "cloud"
            else "local-model"
        )
        return {
            "mode": settings.execution_mode.value,
            "provider": provider,
            "configured": settings.connection_status.value == "ready",
            "hasApiKey": settings.has_api_key,
            "connectionStatus": settings.connection_status.value,
            "statusReason": settings.status_reason.value if settings.status_reason is not None else None,
            "model": model,
        }
