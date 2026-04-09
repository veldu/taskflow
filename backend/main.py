import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from contextlib import asynccontextmanager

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
from app.api import temporal
from app.features.orchestrator import api as ai_input
from app.features.workspace_creation import api as workspace_creation
from app.bootstrap import run_startup_tasks
from app.db.database import engine
from app.db import models
from app.engine.mlx_engine import engine as llm_engine

@asynccontextmanager
async def lifespan(app: FastAPI):
    await run_startup_tasks(engine, llm_engine)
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
app.include_router(ai_input.router, prefix="/api/ai_input")
app.include_router(workspace_creation.router, prefix="/api/workspace_creation")
app.include_router(temporal.router, prefix="/api")

@app.get("/")
async def root():
    return {"status": "online", "message": "TaskFlow AI Backend is running"}

@app.get("/ai/health")
async def health():
    return {"model": "Qwen-2.5-Quantized", "engine": "Apple MLX", "device": "Apple Silicon GPU"}
