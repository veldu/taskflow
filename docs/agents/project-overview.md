# Project Overview

Resumen operativo del estado real de TaskFlow a fecha del código actual del repositorio.

## Qué es TaskFlow hoy

TaskFlow es una app de escritorio local-first para organizar trabajo personal con workspaces y widgets persistidos. El proyecto mantiene una visión de productividad generativa con IA, pero la implementación actual gira en torno a:

- gestión de workspaces
- sistema de widgets persistidos en SQLite
- edición de notas
- tableros kanban y tareas asociadas
- comandos de IA aplicados contra el estado del workspace
- ejecución local con Electron + React + FastAPI

## Stack real

- Contenedor: Electron
- Frontend: React 19 + TypeScript + Vite + Zustand
- UI/UX: framer-motion, dnd-kit, TipTap
- Backend: FastAPI + SQLModel + SQLite + aiosqlite
- IA local: MLX con `mlx-lm`

Nota: en documentación histórica se mencionan React Query, Tailwind o una arquitectura algo distinta. Para trabajar en este repo manda el código actual, no esos textos antiguos.

## Estructura del repo

- `frontend/`: renderer React, stores Zustand, widgets y proceso Electron
- `backend/`: API local, features backend, persistencia, bootstrap y motor MLX
- `resources/`: iconos y recursos
- `docs/`: documentación técnica puntual

Nota práctica de estructura backend:

- La implementación nueva de dominios complejos se agrupa por feature en `backend/app/features/`.
- Hoy `workspace_creation` y `orchestrator` ya viven ahí como vertical slices.
- `app/services/` y `app/api/` todavía conservan algunos módulos finos o shims de compatibilidad, pero la fuente de verdad para esos slices está en `features/`.

## Scripts y arranque

Raíz:

- `npm run dev`
- `npm run dev:front`
- `npm run dev:back`

Frontend:

- `cd frontend && npm run dev`

Backend:

- `cd backend && npm run dev`
- `cd backend && pytest`

## Principios de trabajo

- Local-first y simplicidad de despliegue.
- La implementación real prima sobre la visión futura.
- Evitar meter abstracciones nuevas si el patrón actual ya resuelve el caso.
- Mantener coherencia entre contrato backend, stores frontend y mutaciones IA.

## Archivos de referencia rápida

- Estado general y arranque: [`README.md`](../../README.md)
- Scripts raíz: [`package.json`](../../package.json)
- Punto de entrada backend: [`backend/main.py`](../../backend/main.py)
- Punto de entrada frontend: [`frontend/src/main.tsx`](../../frontend/src/main.tsx)
- Shell Electron: [`frontend/electron/main.ts`](../../frontend/electron/main.ts)
