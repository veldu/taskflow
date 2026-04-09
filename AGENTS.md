# AGENTS.md

Base de conocimiento operativa para trabajar en TaskFlow sin improvisar cambios ni depender de prompts largos desactualizados.

Este archivo es un índice. Antes de tocar código, lee solo los documentos relevantes para la tarea.

## Cómo usar esta base

1. Empieza por este archivo.
2. Abre únicamente los MDs relacionados con la tarea actual.
3. Si un MD entra en conflicto con el código, manda el código actual.
4. Si un MD queda desactualizado después de un cambio importante, actualízalo en la misma tarea.

## Mapa rápido

- [`docs/agents/project-overview.md`](docs/agents/project-overview.md)
  Estado real del proyecto, stack, estructura del repo, comandos y principios globales.
- [`docs/agents/frontend-architecture.md`](docs/agents/frontend-architecture.md)
  Stores, flujo UI, persistencia optimista y cómo se añaden o actualizan widgets desde React/Electron.
- [`docs/agents/backend-architecture.md`](docs/agents/backend-architecture.md)
  FastAPI, SQLModel, persistencia, endpoints y patrón de mutaciones atómicas.
- [`docs/agents/ai-orchestration.md`](docs/agents/ai-orchestration.md)
  Motor MLX, orquestador, tool-calling, fuzzy match y contrato IA -> frontend.
- [`docs/agents/widget-domain.md`](docs/agents/widget-domain.md)
  Widgets soportados hoy, contratos de config/layout y notas prácticas por tipo.
- [`docs/agents/conventions.md`](docs/agents/conventions.md)
  Convenciones de implementación, checklist por tipo de cambio y alertas para no romper contratos.

## Qué leer según la tarea

- Si la tarea es de UI, render o store:
  [`docs/agents/frontend-architecture.md`](docs/agents/frontend-architecture.md)
  y
  [`docs/agents/widget-domain.md`](docs/agents/widget-domain.md)
- Si la tarea toca modelos, servicios, endpoints o SQLite:
  [`docs/agents/backend-architecture.md`](docs/agents/backend-architecture.md)
- Si la tarea toca comandos IA, MLX o spotlight:
  [`docs/agents/ai-orchestration.md`](docs/agents/ai-orchestration.md)
  y
  [`docs/agents/backend-architecture.md`](docs/agents/backend-architecture.md)
- Si la tarea es transversal o de onboarding:
  [`docs/agents/project-overview.md`](docs/agents/project-overview.md)
- Si la tarea implica decidir cómo implementar algo:
  [`docs/agents/conventions.md`](docs/agents/conventions.md)

## Reglas del proyecto que no debemos romper

- TaskFlow es local-first: frontend React/Electron + backend FastAPI sidecar + SQLite local.
- La fuente de verdad persistente está en backend/SQLite, no en el frontend.
- En frontend se prioriza UI optimista y persistencia atómica.
- El estado real del repo manda sobre prompts antiguos o documentación histórica.
- La IA no debe inventar contratos ni estructuras de widget: usar los tipos, stores y servicios actuales.

## Fuentes de verdad principales

- README general: [`README.md`](README.md)
- Modelos backend: [`backend/app/db/models.py`](backend/app/db/models.py)
- Schemas de tools IA: [`backend/app/schemas/tools.py`](backend/app/schemas/tools.py)
- Capa LLM backend: [`backend/app/llm/service.py`](backend/app/llm/service.py)
- Orquestador IA: [`backend/app/features/orchestrator/service.py`](backend/app/features/orchestrator/service.py)
- Handlers de tools: [`backend/app/features/orchestrator/handlers.py`](backend/app/features/orchestrator/handlers.py)
- Create With AI: [`backend/app/features/workspace_creation/__init__.py`](backend/app/features/workspace_creation/__init__.py)
- Stores frontend: [`frontend/src/store/useWorkspaceStore.ts`](frontend/src/store/useWorkspaceStore.ts)
- Persistencia debounced de widgets: [`frontend/src/store/workspaceWidgetPersistence.ts`](frontend/src/store/workspaceWidgetPersistence.ts)
- Catálogo de widgets: [`frontend/src/lib/widgetCatalog.ts`](frontend/src/lib/widgetCatalog.ts)
- Tipos de widget: [`frontend/src/types/widget.ts`](frontend/src/types/widget.ts)

## Mantenimiento recomendado

- Cuando cambie la arquitectura, actualiza primero el MD temático correspondiente.
- Si aparece un nuevo widget, añade su entrada en `widget-domain.md`.
- Si cambia el flujo IA, actualiza `ai-orchestration.md`.
- Si cambian patrones de implementación o contratos compartidos, actualiza `conventions.md`.
