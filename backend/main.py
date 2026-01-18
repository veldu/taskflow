from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="TaskFlow AI Engine")

# Permitir que tu Frontend (Vite/Electron) hable con Python
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # En producción lo limitaremos a localhost
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/")
async def root():
    return {"status": "online", "message": "TaskFlow AI Backend is running"}

@app.get("/ai/health")
async def health():
    # Aquí es donde más adelante comprobaremos si el modelo MLX está cargado
    return {"model": "Llama-3-Local", "device": "Apple Silicon GPU"}