# Conventions

Convenciones operativas para implementar cambios en TaskFlow sin romper la coherencia del proyecto.

## Prioridades del repo

1. Mantener el contrato real entre backend, frontend y flujo IA.
2. Favorecer cambios pequeños y locales frente a refactors grandes sin necesidad.
3. Reutilizar helpers, servicios y stores existentes antes de crear nuevas capas.
4. Documentar aquí cualquier patrón nuevo que se vuelva recurrente.

## Convenciones de backend

- La fuente de verdad persiste en SQLite a través de FastAPI y SQLModel.
- Las mutaciones deben ser atómicas y específicas del recurso.
- Compatibilidad mínima efectiva del backend: Python 3.9. Evitar sintaxis de tipos no soportada ahí en runtime, especialmente `A | B`; usar `Optional[...]` o `Union[...]`.
- Cuando se modifica un `Widget`, normalmente también se actualiza `updated_at` mediante `touch_widget()` en
  [`backend/app/services/widget_service.py`](../../backend/app/services/widget_service.py).
- Si un cambio toca kanban, revisar si hay que sincronizar workflow con `kanban_service.sync_board_workflow(...)`.
- Si introduces edición de workflows, separar workflows reutilizables editables por CRUD de workflows implícitos de boards, que deben seguir sincronizados por `sync_board_workflow(...)`.
- No introducir respuestas API ad hoc si ya existe un shape consumido por frontend.

## Convenciones de frontend

- El estado cliente principal vive en Zustand.
- Los cambios optimistas deben pasar por los stores y helpers existentes.
- El foco temporal compartido entre widgets debe vivir en `useWorkspaceUIStore` y no en `Widget.config`, salvo que el requisito pida una vista guardada.
- No degradar el drag del workspace: mantener movimiento inmediato del widget bajo el cursor. No introducir easing, smoothing, springs, interpolación o retrasos visuales en el arrastre salvo petición explícita del usuario.
  Si el drag usa Framer Motion, no subir `dragElastic` por encima de `0` en widgets ni reactivar `dragMomentum`.
- Las configuraciones de widgets deben alinearse con los defaults definidos en
  [`frontend/src/store/workspaceStoreUtils.ts`](../../frontend/src/store/workspaceStoreUtils.ts).
- Si cambias el contrato de un widget, actualiza también sus tipos en
  [`frontend/src/types/widget.ts`](../../frontend/src/types/widget.ts).
- Si la operación viene de IA, revisar su aplicación en
  [`frontend/src/store/workspaceAIOperations.ts`](../../frontend/src/store/workspaceAIOperations.ts).

## Convenciones para widgets

- Todo widget nuevo o modificado debe revisarse en cuatro capas:
  1. tipo TS
  2. defaults frontend
  3. persistencia/backend
  4. soporte IA si aplica
- No asumir que `config` es libre: cada widget tiene una estructura implícita que ya consume la UI.
- Para notas, `config.content` debe tratarse como HTML persistido.

## Convenciones para IA

- Las tools son el contrato principal entre LLM y backend.
- Si cambias una tool en
  [`backend/app/schemas/tools.py`](../../backend/app/schemas/tools.py),
  revisa también:
  [`backend/app/services/orchestrator.py`](../../backend/app/services/orchestrator.py)
  y
  [`backend/app/services/orchestrator_handlers.py`](../../backend/app/services/orchestrator_handlers.py).
- Si cambias `operation` o el `patch` devuelto por el backend, actualiza el consumidor frontend.
- Mantener comportamiento seguro por defecto en fuzzy match y resolución de objetivos.

## Checklist por tipo de cambio

### Si cambias un endpoint

- Revisar schema de entrada y salida.
- Revisar servicio backend asociado.
- Revisar consumidores frontend.
- Revisar tests del área si existen.

### Si cambias un modelo o contrato persistido

- Revisar impacto en servicios.
- Revisar serialización y schemas.
- Revisar consumers frontend.
- Revisar bootstrap o compatibilidad con datos existentes.

### Si añades o cambias un widget

- Actualizar catálogo visual si corresponde.
- Actualizar defaults de nombre, layout y config.
- Verificar render del widget en el canvas.
- Verificar persistencia.
- Verificar si IA debe soportarlo o ignorarlo explícitamente.

### Si cambias el flujo de IA

- Revisar prompt builder.
- Revisar schema de tools.
- Revisar handlers.
- Revisar aplicación de mutaciones en frontend.
- Revisar tests de orquestación.

## Alertas reales del estado actual

- `task_list` existe en frontend, pero no está alineado todavía con `ManageWidgetTool.widget_type`.
- El contenido de notas vive en HTML, no en Markdown persistido.
- Parte de la documentación histórica sigue siendo útil como contexto, pero no debe tomarse como contrato vigente.

## Regla de cierre

Si un cambio introduce una nueva convención que vaya a repetirse, anótala aquí en la misma tarea.
