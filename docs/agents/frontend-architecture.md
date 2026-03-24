# Frontend Architecture

Guía rápida para tocar frontend sin romper el flujo real del proyecto.

## Patrón principal

El frontend usa Zustand como capa principal de estado cliente. No asumir React Query ni un store global distinto salvo que el código nuevo lo introduzca de forma deliberada.

La UI trabaja con:

- workspaces cargados en memoria
- widgets anidados dentro de cada workspace
- caches auxiliares para kanban y tareas
- persistencia optimista hacia el backend

## Stores importantes

- Workspace domain store:
  [`frontend/src/store/useWorkspaceStore.ts`](../../frontend/src/store/useWorkspaceStore.ts)
- Persistencia de config con debounce:
  [`frontend/src/store/workspaceWidgetPersistence.ts`](../../frontend/src/store/workspaceWidgetPersistence.ts)
- Operaciones aplicadas desde IA:
  [`frontend/src/store/workspaceAIOperations.ts`](../../frontend/src/store/workspaceAIOperations.ts)
- Estado UI de foco:
  [`frontend/src/store/useWorkspaceUIStore.ts`](../../frontend/src/store/useWorkspaceUIStore.ts)
- Cache kanban:
  [`frontend/src/store/useKanbanStore.ts`](../../frontend/src/store/useKanbanStore.ts)
- Cache de tareas:
  [`frontend/src/store/useTaskStore.ts`](../../frontend/src/store/useTaskStore.ts)

## Reglas prácticas

- El workspace activo sale de `useWorkspaceStore`.
- Crear workspaces se hace vía `createWorkspace`.
- Cambios de `config` de widgets deben pasar por la lógica de persistencia existente, no por fetches manuales arbitrarios.
- Al cambiar de workspace se hace flush de guardados pendientes.
- Al tocar kanban o tareas, revisa también sus caches dedicadas.
- `useWorkspaceUIStore` puede alojar foco temporal compartido del workspace, como búsqueda de tareas o chips efímeros de filtro, siempre que no formen parte de una vista persistida.
- Preferencia explícita de UX del usuario para el canvas: el arrastre de widgets debe sentirse 1:1 con el ratón, sin smoothing, sin retardo visual y sin introducir animaciones/inercia que hagan que el widget "persiga" al cursor.
  En Framer Motion, preservar especialmente `dragElastic={0}` y `dragMomentum={false}` en los widgets salvo petición explícita del usuario.
  Si el canvas usa zoom por `scale`, el drag del widget debe compensar esa escala. Si no, cursor y header se separan aunque `dragElastic` sea `0`.
- Para overlays reutilizables que salen por portal o `position: fixed`, no leer el zoom global directamente. Usar el contexto de workspace overlay scale para que dentro del canvas hereden zoom y fuera de él se queden en `1`.
- Para overlays contextuales nacidos dentro del workspace, usar también la capa contextual de overlays del workspace. No deben pasar por encima de la sidebar o la titlebar; los únicos que deben superar el shell son modales globales reales.
- Excepción importante: una confirmación modal puede nacer desde un widget pero seguir comportándose como modal de pantalla, con tamaño estable independiente del zoom. No heredar `overlayScale` por defecto cuando la UX esperada es de modal global.
- El orden visual de widgets en el canvas debe seguir la interacción del usuario, no sólo el orden de creación. Al enfocar/clicar un widget, su `layout.zIndex` debe subir y persistirse en backend.
- Ese stack de `layout.zIndex` debe mantenerse compacto dentro de cada workspace. Si un widget pasa al frente, reindexar el orden relativo a una secuencia corta (`1..n`) en vez de dejar crecer el contador sin límite.
- El zoom del workspace es una preferencia persistente de UI. Debe sobrevivir a recargas y a cambios de foco/ventana de la app, no resetearse a `1` al desmontar el canvas.

## Persistencia optimista

El patrón actual es:

1. actualizar el store local primero
2. persistir al backend después
3. restaurar estado previo si falla

Para `config` de widget hay debounce de 800 ms en `workspaceWidgetPersistence.ts`.

El foco temporal del workspace no se persiste en `Widget.config`; es estado de sesión y debe vivir en stores UI.

## Flujo de widgets

- Catálogo visual y tamaños por defecto:
  [`frontend/src/lib/widgetCatalog.ts`](../../frontend/src/lib/widgetCatalog.ts)
- Tipos y contratos TS:
  [`frontend/src/types/widget.ts`](../../frontend/src/types/widget.ts)
- Render del canvas:
  [`frontend/src/features/workspace/WorkspaceRenderer.tsx`](../../frontend/src/features/workspace/WorkspaceRenderer.tsx)
- Tarjeta/contenedor visual:
  [`frontend/src/features/workspace/WorkspaceWidgetCard.tsx`](../../frontend/src/features/workspace/WorkspaceWidgetCard.tsx)

## Cómo añadir o cambiar un widget

1. Ajustar tipos en `frontend/src/types/widget.ts` si cambia el contrato.
2. Actualizar catálogo en `frontend/src/lib/widgetCatalog.ts` si es un widget visible/creable.
3. Conectar render en workspace si aplica.
4. Alinear defaults de nombre, layout o config con los helpers/store existentes.
5. Revisar el impacto en IA si el widget puede ser manipulado por spotlight.

## No asumir

- No asumir Tailwind como sistema principal de estilos si el código no lo usa ahí.
- No asumir que un cambio de store se persiste solo.
- No asumir que todos los widgets comparten el mismo contrato de `config`.
