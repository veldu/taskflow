<p align="center">
  <img src="./resources/taskflow-logo-light.png" alt="TaskFlow" width="220" />
</p>

<h1 align="center">TaskFlow</h1>

<p align="center">
  App de escritorio local-first para organizar trabajo personal con widgets persistidos, workflows y asistencia de IA.
</p>

<p align="center">
  <img alt="Electron" src="https://img.shields.io/badge/Electron-Desktop-1f2937?style=for-the-badge&logo=electron&logoColor=9feaf9">
  <img alt="React 19" src="https://img.shields.io/badge/React-19-0f172a?style=for-the-badge&logo=react&logoColor=61dafb">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-Backend-0b1320?style=for-the-badge&logo=fastapi&logoColor=22c55e">
  <img alt="SQLite" src="https://img.shields.io/badge/SQLite-Local_First-1e293b?style=for-the-badge&logo=sqlite&logoColor=60a5fa">
  <img alt="MLX" src="https://img.shields.io/badge/MLX-Local_AI-111827?style=for-the-badge&logo=apple&logoColor=white">
</p>

<p align="center">
  <img alt="Status" src="https://img.shields.io/badge/status-active%20development-c2410c?style=flat-square">
  <img alt="Desktop" src="https://img.shields.io/badge/platform-macOS%20desktop-334155?style=flat-square">
  <img alt="TypeScript" src="https://img.shields.io/badge/frontend-TypeScript-1d4ed8?style=flat-square">
  <img alt="Python" src="https://img.shields.io/badge/backend-Python%203.12-15803d?style=flat-square">
</p>

---

## Qué es TaskFlow

TaskFlow es una app de productividad personal construida como desktop app local-first. El núcleo del producto gira en torno a workspaces con widgets persistidos, dominio relacional real para tareas y workflows, y una capa de IA que puede operar sobre un workspace existente o ayudarte a generar uno nuevo desde una sesión guiada.

Hoy el proyecto ya va más allá de una demo conceptual: tiene base funcional clara, arquitectura reconocible y un stack coherente para iterar rápido sobre producto.

## Características

| Característica | Estado actual |
| --- | --- |
| `Workspaces` | Gestión de espacios de trabajo persistidos |
| `Widget canvas` | Lienzo con widgets, layout y estado persistente |
| `Notes` | Notas enriquecidas con HTML/TipTap |
| `Kanban + Tasks` | Tareas, estados, tipos de tarea y filtros |
| `Reusable workflows` | Workflows reutilizables y editor dedicado |
| `Tracker + Calendar` | Seguimiento temporal, bloques planificados y calendario |
| `Epics` | Gestión de iniciativas/épicas vinculadas a tareas |
| `AI commands` | Comandos IA sobre workspaces existentes |
| `Create With AI` | Flujo guiado para crear un workspace completo |

## Arquitectura de un vistazo

```text
Electron shell
├── Frontend (React + TypeScript + Zustand)
│   ├── Canvas de workspace
│   ├── Widgets
│   ├── Stores y persistencia optimista
│   └── UI de IA y Create With AI
└── Backend sidecar (FastAPI + SQLite + SQLModel)
    ├── Persistencia local
    ├── Servicios de dominio
    ├── Orquestador IA
    └── Capa LLM local/cloud
```

## Stack

- `Frontend`: React 19, TypeScript, Vite, Zustand
- `Desktop shell`: Electron
- `UI/UX`: TipTap, dnd-kit, framer-motion
- `Backend`: FastAPI, SQLModel, SQLite, aiosqlite
- `AI local`: `mlx-lm`
- `AI cloud`: proveedor OpenAI-compatible configurable desde backend

## Requisitos

- `Node.js 24+`
- `Python 3.12`
- `macOS con Apple Silicon` para el flujo completo con MLX local

Notas importantes:

- El modo cloud evita depender de MLX para inferencia, pero el repo sigue incluyendo dependencias y tests ligados a MLX.
- El frontend asume por defecto que el backend vive en `http://localhost:8000/api`.

## Puesta en marcha

### 1. Instalar frontend

```bash
cd frontend
npm install
```

### 2. Configurar backend

```bash
cd ../backend
python3.12 -m venv venv
source venv/bin/activate
pip install -r requirements-dev.txt
pip install -r requirements-mlx.txt   # opcional: IA local, solo Apple Silicon
```

### 3. Arrancar la app

Desde la raíz:

```bash
npm install
npm run dev
```

Esto levanta en paralelo:

- `frontend`: Vite + Electron en desarrollo
- `backend`: `uvicorn main:app --reload --port 8000`

## Scripts útiles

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
npm run lint
npm run typecheck
npm run test
npm run check
```

`npm run check` ejecuta `typecheck + lint + vitest`.

### Backend

```bash
cd backend
npm run dev
source venv/bin/activate
pytest
```

## Calidad y pruebas

El repositorio sí tiene una base de checks y tests activa:

- `frontend`: ESLint, TypeScript y Vitest
- `backend`: `pytest` sobre bootstrap, settings IA, servicios, orquestación y dominio temporal

Estado práctico actual:

- el frontend expone `npm run check`
- la suite backend incluye también un benchmark de MLX en `backend/app/engine/tests/test_model_efficiency.py`, así que `pytest` no siempre es una verificación ligera ni portable en cualquier entorno

## Limitaciones actuales

- El flujo de Electron está orientado sobre todo a desarrollo; packaging y distribución final no son todavía la prioridad.
- La URL base del backend está fijada en frontend a `http://localhost:8000/api`.
- Las migraciones SQLite se resuelven de forma manual al arrancar el backend, no mediante un sistema versionado de migraciones.
- Parte de la operativa de tests backend depende del entorno local y de dependencias de MLX.
- La documentación técnica se mantiene, pero puede haber desfases puntuales respecto al código cuando el repo evoluciona rápido.

## Documentación útil

- Usuario final:
  - [User Guide](./docs/user/README.md)
  - [Quick Start](./docs/user/quick-start.md)
  - [Tutorial](./docs/user/tutorial.md)
  - [Workflows Explained](./docs/user/workflows.md)
  - [Shortcuts](./docs/user/shortcuts.md)
- [AGENTS.md](./AGENTS.md)
- [Project Overview](./docs/agents/project-overview.md)
- [Frontend Architecture](./docs/agents/frontend-architecture.md)
- [Backend Architecture](./docs/agents/backend-architecture.md)
- [AI Orchestration](./docs/agents/ai-orchestration.md)

## Información académica

- Autor: Óscar Velduque Almenara
- Tutor: Antonio Molina Marco
- Grado: Ingeniería Informática
- Universidad: Universitat Politècnica de València
