from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api import widgets
from app.api import workspaces
from app.api import ai_input
from app.api import kanban
from contextlib import asynccontextmanager
from sqlmodel import SQLModel
from sqlalchemy import text
from app.db.database import engine
from app.db import models
from app.engine.mlx_engine import engine as llm_engine

async def ensure_sqlite_schema_compatibility() -> None:
    async with engine.begin() as conn:
        result = await conn.execute(text("PRAGMA table_info('kanbantask')"))
        existing_columns = {row[1] for row in result.fetchall()}

        if "tags" not in existing_columns:
            await conn.execute(
                text("ALTER TABLE kanbantask ADD COLUMN tags JSON NOT NULL DEFAULT '[]'")
            )
            print("Migración SQLite: añadida columna kanbantask.tags.")

        if "due_date" not in existing_columns:
            await conn.execute(
                text("ALTER TABLE kanbantask ADD COLUMN due_date DATE")
            )
            print("Migración SQLite: añadida columna kanbantask.due_date.")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # --- Lógica de Arranque ---
    print("Iniciando conexión a la base de datos...")
    async with engine.begin() as conn:
        # Crea las tablas si no existen en taskflow.db
        await conn.run_sync(SQLModel.metadata.create_all)
    await ensure_sqlite_schema_compatibility()
    print("Base de datos lista.")
    
    # Purgar widgets archivados hace más de 7 días (hard-delete automático)
    async with engine.begin() as conn:
        result = await conn.execute(
            text("DELETE FROM widget WHERE is_archived = 1 AND updated_at < datetime('now', '-7 days')")
        )
        if result.rowcount > 0:
            print(f"Auto-purge: {result.rowcount} widget(s) archivado(s) eliminados definitivamente (>7 días).")
        else:
            print("Auto-purge: No hay widgets obsoletos que purgar.")

    try:
        print("Warm-up: precargando modelo de IA...")
        await llm_engine.warmup()
        print("Warm-up: modelo listo en memoria.")
    except Exception as exc:
        print(f"Warm-up: fallo al precargar el modelo ({exc}). La app seguirá arrancando.")
    
    yield # Aquí FastAPI empieza a recibir tráfico
    
    # --- Lógica de Apagado (Opcional) ---
    print("Cerrando aplicación...")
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
app.include_router(workspaces.router, prefix="/api/workspaces")
app.include_router(ai_input.router, prefix="/api/ai_input")

@app.get("/")
async def root():
    return {"status": "online", "message": "TaskFlow AI Backend is running"}

@app.get("/ai/health")
async def health():
    return {"model": "Qwen-2.5-Quantized", "engine": "Apple MLX", "device": "Apple Silicon GPU"}
