# Backend Architecture

Guía operativa para backend, persistencia y contratos API.

## Patrón general

El backend es un sidecar local en FastAPI con SQLite y SQLModel. La fuente de verdad persiste aquí; el frontend refleja y optimiza la UX, pero no sustituye la persistencia.

## Modelado actual

Archivo principal:
[`backend/app/db/models.py`](../../backend/app/db/models.py)

Entidades relevantes hoy:

- `Workspace`
- `Widget`
- `ChatHistory`
- `Workflow`
- `WorkflowState`
- `WorkflowTransition`
- `Task`
- `KanbanTask`

## Patrón híbrido real

- `Workspace` y `Widget` son entidades base.
- `Widget.layout` y `Widget.config` se guardan como JSON.
- Kanban y tareas tienen tablas relacionales propias para el dominio vivo.
- Notas persisten su contenido HTML dentro de `Widget.config.content`.

Esto se parece a la visión híbrida original del proyecto, pero debe leerse desde el código actual, no desde prompts antiguos.

## Endpoints importantes

- Workspaces:
  [`backend/app/api/workspaces.py`](../../backend/app/api/workspaces.py)
- Widgets:
  [`backend/app/api/widgets.py`](../../backend/app/api/widgets.py)
- Kanban:
  [`backend/app/api/kanban.py`](../../backend/app/api/kanban.py)
- Tasks:
  [`backend/app/api/tasks.py`](../../backend/app/api/tasks.py)
- IA/spotlight:
  [`backend/app/api/ai_input.py`](../../backend/app/api/ai_input.py)

## Regla clave de mutación

Priorizar mutaciones atómicas y acotadas:

- `PATCH /workspaces/:id`
- `PATCH /widgets/:id`
- `PATCH /widgets/:id/config`
- `PATCH /widgets/:id/layout`
- endpoints concretos de kanban y tareas

Evitar rediseñar el flujo hacia escrituras masivas del árbol completo salvo que la tarea lo exija de forma explícita.

## Servicios importantes

- Workspaces:
  [`backend/app/services/workspace_service.py`](../../backend/app/services/workspace_service.py)
- Widgets:
  [`backend/app/services/widget_service.py`](../../backend/app/services/widget_service.py)
- Ciclo de vida de widgets:
  [`backend/app/services/widget_lifecycle.py`](../../backend/app/services/widget_lifecycle.py)
- Kanban:
  [`backend/app/services/kanban_service.py`](../../backend/app/services/kanban_service.py)
- Orquestación IA:
  [`backend/app/services/orchestrator.py`](../../backend/app/services/orchestrator.py)

## Criterios al tocar backend

- Mantener tipado fuerte con SQLModel/Pydantic.
- No inventar nuevos contratos si ya existe schema o servicio.
- Si cambias una respuesta API consumida por frontend, revisa el store o el consumidor correspondiente.
- Si cambias modelo persistido, revisa bootstrap, tests y compatibilidad con datos existentes.
