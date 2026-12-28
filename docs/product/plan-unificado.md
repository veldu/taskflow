# Plan unificado: pages, widgets e IA

Estado: borrador para decidir. Fecha: 28-12-2026.
Une la rama `feature/document-page` con [propuesta-widgets.md](propuesta-widgets.md) y [plan-ia.md](plan-ia.md). **Si algo se contradice, manda este documento.**

## Resumen

TaskFlow pasa de "un canvas por workspace" a **un workspace con varias páginas sobre los mismos datos**. Una tarea es la misma en el tablero, en un documento, en Today y en la conversación con la IA.

La rama se integra **primero**: cambia sidebar, barra superior, editor y navegación, justo donde se apoyan los otros dos planes.

## 1. Qué hay en la rama

`feature/document-page`: 21 commits del 1 al 3 de mayo de 2026, 55 archivos, unas 6.700 líneas nuevas. Incluye también `feature/pages`. Está en GitHub y nunca se mezcló.

- Dos tipos de página: **whiteboard** (el canvas de siempre) y **document**.
- Documentos en árbol, sin límite de niveles, con arrastrar para reordenar y mover.
- Editor con tablas, código, enlaces internos y **widgets vivos incrustados**.
- Panel derecho con árbol de documentos, índice y búsqueda.
- Sidebar con las páginas de cada workspace. Desaparece la barra de pestañas.
- Al arrancar, los widgets existentes pasan solos a una página "Whiteboard".

**Probado en una copia aislada** (con las fechas de los modelos adaptadas a las librerías actuales): crea páginas anidadas y muestra un documento con una Task List incrustada que lee las tareas reales, sin errores en consola.

Hay además un **stash** con la guía de usuario reescrita para este modelo. Enlaza a `workspace-pages.md`, que no está guardado en ningún sitio y habría que escribir.

## 2. Qué cuesta mezclarla

La rama sale de antes de la puesta a punto. Ensayé la mezcla: 22 archivos cambiados en ambos lados y **9 con conflicto**, casi todos pequeños. Los que piden cuidado son `RichTextEditor.tsx` y `MainLayout.tsx`.

Lo importante no lo marca Git:

| Hueco | Consecuencia si se olvida |
|---|---|
| Crea la columna y las tablas a mano; `develop` usa migraciones Alembic | Bases de datos existentes sin actualizar bien. Hace falta una migración propia |
| Exportar e importar no conoce las páginas | **Se pierden los documentos** al exportar un workspace |
| Los widgets creados por la IA no guardan su página | Tras reiniciar aparecen en el primer whiteboard |
| Fechas sin adaptar a las librerías actuales | Crear un workspace falla |
| Errores del servidor en español | Rompe la interfaz en inglés |
| Las páginas no tienen tests propios | Cambios a ciegas en lo más nuevo |

Los 6 tests que fallan en la rama no la descalifican: 5 fallaban igual en su punto de partida. El sexto, de `MainLayout`, hay que revisarlo.

También por pulir: el título queda pegado al borde con los dos paneles abiertos, y el texto dentro de los widgets incrustados se ve apagado.

## 3. Cómo encaja todo

**Navegación (sidebar):** `Home`, `Today`, `Search` y debajo cada workspace con sus páginas. Today cruza workspaces, así que va arriba.

**Panel derecho: uno solo, con dos pestañas.** La rama ya pone ahí el árbol del documento, y el plan de IA quería el mismo sitio para la conversación.
- `Document`: árbol e índice. Solo en documentos.
- `Assistant`: conversación. En cualquier página.

**Widgets minimizados:** abajo a la izquierda, solo en whiteboards.

**Qué cambia en los otros planes**

| Antes | Ahora |
|---|---|
| Notes crece con tablas, imágenes y casillas | Notes se queda como nota rápida; lo largo va a un documento. `Turn into page` conecta ambos |
| Workflow Builder a un panel | Igual, abierto desde los ajustes del workspace |
| Calendar ocupa demasiado canvas | Además de redimensionable, puede abrirse como página completa |
| La IA recibe el widget enfocado | Recibe la página activa y, si lo hay, el widget |
| La IA resume una nota | También lee y redacta documentos, siempre como propuesta |

## 4. Tipos de página

- **Ahora:** `Whiteboard` y `Document`, los de la rama.
- **Después:** `Board`, `List` y `Calendar` a página completa. Reutilizan los widgets actuales, sin duplicar datos ni lógica.
- **No:** bases de datos configurables como las de Notion. Es otro producto, y ahí TaskFlow no gana.

La diferencia con Notion: tareas, tiempo y planificación ya vienen hechos y conectados, y todo es local.

## 5. Orden

| Entrega | Contenido | Tamaño |
|---|---|---|
| **0. Integrar pages** | Mezcla en rama nueva desde `develop`, migración, exportar/importar, página en widgets de IA, tests, guía del stash | Grande |
| **1. Base común** | Fallo de `Undo` y avisos al acabar los temporizadores (Tracker y cuenta atrás, corregidos en v0.1.0); mismos gestos en todas las tareas | Mediano |
| **2. IA que habla** | Fase 1 de IA y minimizados abajo a la izquierda | Mediano |
| **3. Today** | Vista global en la sidebar | Mediano |
| **4. IA que sabe y propone** | Fases 2 y 3 de IA; panel derecho con pestañas | Grande |
| **5. Widgets y páginas de vista** | Focus, Calendar y el resto; `Board`, `List`, `Calendar` como página | Grande |
| **6. Ayuda y hábitos** | "Planifícame el día", recordatorios, repetición, pasos | Grande |

Cada entrega deja la app usable. La 0 no se mezcla en `develop` hasta abrir una copia de tu base de datos real y comprobar que no se pierde nada.

## 6. Decisiones pendientes

1. **¿Integrar pages antes que lo demás?** Recomiendo sí. Hacerlo después obliga a rehacer sidebar, panel derecho y editor.
2. **¿Un panel derecho con pestañas?** Recomiendo sí. Dos paneles a la vez no caben en la ventana inicial.
3. **¿Notes se queda como nota rápida?** Recomiendo sí, para no mantener dos editores grandes.

Siguen abiertas las de los otros dos documentos.
