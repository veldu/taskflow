# TaskFlow

TaskFlow es una aplicación de escritorio local-first para organizar trabajo personal con widgets y automatizaciones asistidas por IA. El stack combina Electron + React en frontend y Python + FastAPI + SQLite en backend, con un motor local basado en MLX orientado a Apple Silicon.

## Estado actual

El proyecto está en desarrollo activo. A día de hoy la base funcional más clara es:

- Gestión de workspaces.
- Sistema de widgets persistidos en SQLite.
- Kanban y notas.
- Orquestación de comandos IA contra el estado del workspace.
- Arranque local de frontend y backend en paralelo.

Hay partes del README histórico que describían una visión más amplia que la implementación actual. Este documento intenta reflejar el estado real del repositorio.

## Arquitectura

La aplicación sigue un patrón Electron sidecar:

- `frontend/`: renderer React y proceso principal de Electron.
- `backend/`: API local en FastAPI, servicios de dominio, persistencia SQLite y motor MLX.
- `resources/`: iconos y recursos de escritorio.
- `docs/`: documentación técnica puntual.

## Stack

- Frontend: React 19, TypeScript, Vite, Electron, Zustand.
- Backend: Python, FastAPI, SQLModel, SQLite, aiosqlite.
- IA local: MLX / `mlx-lm`.
- UI/editor: TipTap, dnd-kit, framer-motion.

## Requisitos

- Node.js 18 o superior.
- Python 3.10 o superior.
- macOS con Apple Silicon para el flujo completo con MLX.

## Puesta en marcha

### 1. Instalar dependencias del frontend

```bash
cd frontend
npm install
```

### 2. Configurar el backend

```bash
cd ../backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

### 3. Arrancar el proyecto

Desde la raíz:

```bash
npm install
npm run dev
```

Esto ejecuta:

- `frontend`: Vite + Electron en desarrollo.
- `backend`: `uvicorn` sobre `main:app` en el puerto `8000`.

## Scripts disponibles

### Raíz

```bash
npm run dev
npm run dev:front
npm run dev:back
```

### Frontend

```bash
cd frontend
npm run dev
npm run dev:react
npm run electron
```

### Backend

```bash
cd backend
npm run dev
```

## Calidad y pruebas

Ahora mismo el repositorio sí contiene tests backend con `pytest`, especialmente sobre servicios y bootstrap. El frontend todavía no expone scripts de test o lint en `package.json`, así que no se documentan aquí como si estuvieran operativos.

Ejecutar tests backend:

```bash
cd backend
source venv/bin/activate
pytest
```

## Limitaciones actuales

- El flujo de Electron está orientado a desarrollo, no a packaging final.
- La URL del backend está fijada a `http://localhost:8000/api`.
- Las migraciones SQLite están resueltas de forma manual en arranque.
- La documentación y algunos objetivos funcionales van por delante de partes aún no implementadas.

## Información académica

- Autor: Óscar Velduque Almenara
- Tutor: Antonio Molina Marco
- Grado: Ingeniería Informática
- Universidad: Universitat Politècnica de València
