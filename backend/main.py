from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api import widgets
from app.api import workspaces
from contextlib import asynccontextmanager
from sqlmodel import SQLModel
from app.db.database import engine
from app.db import models

@asynccontextmanager
async def lifespan(app: FastAPI):
    # --- Lógica de Arranque ---
    print("Iniciando conexión a la base de datos...")
    async with engine.begin() as conn:
        # Crea las tablas si no existen en taskflow.db
        await conn.run_sync(SQLModel.metadata.create_all)
    print("Base de datos lista.")
    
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
app.include_router(workspaces.router, prefix="/api/workspaces")

@app.get("/")
async def root():
    return {"status": "online", "message": "TaskFlow AI Backend is running"}

@app.get("/ai/health")
async def health():
    return {"model": "Qwen-2.5-Quantized", "engine": "Apple MLX", "device": "Apple Silicon GPU"}