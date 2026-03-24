# Widget Domain

Catálogo operativo de widgets y contratos útiles para no improvisar estructuras.

## Fuente de verdad

- Catálogo visual:
  [`frontend/src/lib/widgetCatalog.ts`](../../frontend/src/lib/widgetCatalog.ts)
- Tipos TS:
  [`frontend/src/types/widget.ts`](../../frontend/src/types/widget.ts)
- Modelo persistido:
  [`backend/app/db/models.py`](../../backend/app/db/models.py)

## Widgets soportados hoy

### `notes`

- Nombre visual: `Notes`
- Uso: edición de notas enriquecidas
- Persistencia principal: `Widget.config.content`
- Formato esperado: HTML de TipTap
- La IA puede crear, renombrar, archivar/restaurar y editar contenido

### `kanban`

- Nombre visual: `Kanban`
- Uso: tablero con columnas y tareas
- Config principal: `columnOrder`, `columns`, `tagCatalog`, `completionMode`
- Dominio vivo relacionado: tareas y workflow
- La IA puede operar sobre columnas y tareas según los handlers actuales

### `checklist`

- Nombre visual: `Checklist`
- Config principal: `items`, `showTodayTasks`
- Aparece en catálogo y tools de ciclo de vida del widget
- Antes de ampliar soporte IA específico, revisar si ya hay handlers dedicados o si solo existe soporte de create/archive/restore

### `clock`

- Nombre visual: `Clock`
- Config principal: modo, countdown, stopwatch y pomodoro
- Hoy parece estar soportado sobre todo como widget de UI y ciclo de vida básico

### `task_list`

- Nombre visual: `Task List`
- Config principal: `boardId`, `showCompleted`
- Está en frontend y catálogo, pero no aparece en `ManageWidgetTool.widget_type` actual
- No asumir soporte IA para crear/manipular este widget hasta alinear schema, handlers y consumidores

## Alertas importantes

- El catálogo frontend y el schema de tools IA no están completamente alineados: `task_list` existe en frontend, pero no en `backend/app/schemas/tools.py`.
- No todos los widgets usan el mismo formato de `config`.
- En notas, el contenido persistido es HTML aunque algunos prompts históricos hablen de Markdown.

## Regla de implementación

Cuando añadas o modifiques un widget, revisa siempre estas cuatro capas:

1. tipos frontend
2. catálogo/render frontend
3. persistencia/backend
4. soporte IA si el widget debe responder a spotlight
