# Propuesta: vista Today y mejora de widgets

Estado: borrador para decidir. Fecha: 28-12-2026.

## Resumen

Hoy TaskFlow organiza bien un proyecto, pero no responde a "¿qué hago ahora?". La propuesta es:

1. Arreglar los fallos de los temporizadores (Tracker y cuenta atrás ya corregidos en v0.1.0).
2. Hacer que una tarea se maneje igual en todos los widgets.
3. Añadir **Today**, una vista con lo de hoy de todos los workspaces.
4. Mejorar cada widget y reducir solapes, sin añadir widgets nuevos.

La IA queda fuera. Today le deja preparado el terreno para "planifícame el día".

## 1. Fallos que arreglar primero

| Fallo | Qué pasa | Arreglo |
|---|---|---|
| Tracker: no se puede elegir tarea (**corregido en v0.1.0**) | Al elegir una en el buscador, la selección se borra al instante y `Start` sigue desactivado. Solo funciona si inicias el tiempo desde el detalle de la tarea | Guardar la tarea elegida en la configuración del widget |
| Cuenta atrás: se queda sin duración (**corregido en v0.1.0**) | Al llegar a cero pierde los minutos configurados y `Reset` no los recupera | Separar la duración configurada del tiempo restante |
| Temporizadores mudos | Cuenta atrás y pomodoro terminan sin sonido ni aviso | Notificación de macOS y sonido opcional |

## 2. Una tarea, los mismos gestos

La misma tarea se comporta distinto según dónde la mires:

| Gesto | Kanban | Task List | Checklist ("Due today") |
|---|---|---|---|
| Clic en el título | Edita el título | Abre el detalle | Nada |
| Abrir el detalle | Doble clic en la tarjeta | Clic | No se puede |
| Borrar | Al momento, sin confirmar | Pide confirmación | No se puede |
| Crear | Crea una tarjeta sin nombre propio que luego hay que renombrar | Abre el editor completo | Solo crea items sueltos |

Propuesta, igual en todos:

- **Clic** abre el detalle. El título se edita ahí, o con un icono de lápiz al pasar el ratón.
- **Borrar** es inmediato y ofrece `Undo` unos segundos, sin diálogo.
- **Crear** es escribir el título y pulsar `Enter`, y queda listo para la siguiente. `Cmd+Enter` abre el detalle completo.
- **Menú de clic derecho** en cualquier tarea: `Do today`, `Start timer`, `Move to…`, `Set deadline`, `Delete`.
- **Arrastrar la tarjeta** desde cualquier punto, no solo desde el asa.

Es el cambio que más se nota en intuición, y no añade ninguna pantalla.

## 3. Today

Vista propia junto a Home, no un widget: su valor es cruzar workspaces, y un widget vive dentro de uno.

```text
┌ Today · Mon 28 Dec ─────────────────────────────────────┐
│ ▶ 00:42  Write report · Client A               [Pause]  │
├──────────────────────────────┬──────────────────────────┤
│ OVERDUE (2)      [Move all]  │ 09 ┌ Write report ─────┐ │
│ ○ Send invoice    Client A   │ 10 └───────────────────┘ │
│ ○ Fix login bug   TaskFlow   │ 11 ┌ Team call ────────┐ │
│                              │ 12 └───────────────────┘ │
│ TODAY (3)                    │ 13                       │
│ ○ Write report    Client A   │ 14   (drag a task here)  │
│ ○ Study chapter 4 Degree     │                          │
│ + Add a task                 │ Planned 4h · Tracked 42m │
└──────────────────────────────┴──────────────────────────┘
```

- **Overdue:** abiertas con deadline pasado. `Move all` las pasa a hoy sin cambiar su deadline.
- **Today:** con deadline hoy, o marcadas con `Do today`.
- **Línea del día:** eventos y bloques planificados. Arrastrar una tarea crea un bloque.
- **Cabecera:** el temporizador activo, si lo hay.
- **Añadir:** la tarea va al último workspace usado, y se puede cambiar.
- Clic en el nombre del workspace lleva a la tarea en su contexto.

**Coste contenido:** el modelo ya tiene bloques planificados de día completo, y `Do today` puede ser uno. No hace falta migrar datos. Falta un endpoint que lea tareas, bloques y eventos de un rango en todos los workspaces.

## 4. Widget a widget

### Kanban
Base muy buena. Además de los gestos comunes:
- Escribir la tarea nueva dentro de la columna.
- Contador de tareas por columna, con límite opcional.
- Plegar columnas; la de `Done` empieza plegada si tiene muchas.

### Task List
Buen filtrado, pero todo exige abrir el panel.
- Fila fija de añadir, como la de Checklist.
- Vistas rápidas arriba: `Open`, `Today`, `This week`, `Overdue`.
- Clic en el estado para cambiarlo. Hoy filtra; ese filtro pasa al menú contextual.
- Agrupar por estado, epic o deadline.

### Checklist
Se confunde con Task List porque ambos parecen tareas.
- Definirlo como **listas repetibles**: hábitos, publicar una versión, cerrar un mes.
- `Reset` que desmarca todo, y reinicio automático diario o semanal.
- `Convert to task` en cada item.
- Retirar "Due today" cuando exista Today.

### Calendar
El widget con más potencial y el menos flexible: ocupa 1180 × 820 fijos.
- Redimensionable. En ancho pequeño pasa a vista de día.
- Crear arrastrando sobre las horas. Hoy hace falta doble clic, y nada lo indica.
- Lista lateral `Unscheduled` con tareas para arrastrar a una hora.
- Diferenciar mejor planificado (contorno) y registrado (relleno).

### Tracker + Clock
Dos widgets para medir tiempo que no se hablan. Propuesta: uno solo, **Focus**.
- Eliges tarea y modo: libre, pomodoro o cuenta atrás. El tiempo se guarda en la tarea.
- Al abrirlo sugiere tareas de hoy y las últimas usadas.
- Resumen de hoy y de la semana, por tarea.
- El reloj de hora actual sigue existiendo como modo.
- Los Clock y Tracker existentes se convierten sin perder datos.

### Notes
- Barra de formato al seleccionar texto. Hoy hay que conocer `/`.
- Listas con casillas, imágenes y tablas. Hoy el menú `/` ofrece texto, títulos, código, cita, separador y enlace interno.
- `Turn into task` sobre texto seleccionado, dejando el enlace en la nota.

### Epics
- Desplegar las tareas de una epic en el propio widget. Hoy solo se ven dentro de la ventana de edición.
- Avisar si el ritmo no alcanza la fecha objetivo.
- Ocultar `Tracked 0m · Estimate 0m` cuando no hay datos.

### Workflow Builder
Es configuración, no trabajo diario, y ocupa 1000 × 800 del canvas.
- Moverlo a un panel que se abre desde el Kanban o los ajustes del workspace.
- Mostrar primero solo la lista de estados. La matriz de transiciones queda en `Advanced`.
- Los widgets existentes siguen funcionando; solo deja de ofrecerse al añadir.

### Canvas y selector de widgets
- El selector agrupa por intención: `Plan`, `Do`, `Write`.
- Guías de alineación al mover y opción de ordenar los widgets.
- Widgets vacíos con una acción clara, no un hueco en blanco.

## 5. Capacidades nuevas en las tareas

| Capacidad | Para qué | Datos |
|---|---|---|
| Recordatorio | Aviso a una hora | Campo nuevo |
| Repetición | "Cada lunes", "día 1 de mes". Al completar se crea la siguiente | Campo nuevo |
| Pasos | Subtareas ligeras dentro de una tarea, con progreso en la tarjeta | Campo nuevo |
| Captura rápida | Atajo global de macOS para apuntar sin abrir la ventana | Sin cambios |

Los recordatorios solo avisan con TaskFlow abierto, aunque sea sin ventana. Conviene un icono en la barra de menús y arranque al iniciar sesión, opcional.

## 6. Orden propuesto

| Entrega | Contenido | Tamaño |
|---|---|---|
| A | Fallos (sección 1) y gestos comunes (sección 2) | Mediano |
| B | Today | Mediano |
| C | Focus (Tracker + Clock) y Calendar | Grande |
| D | Recordatorios, repetición, pasos y captura rápida | Grande |
| E | Kanban, Task List, Checklist, Notes, Epics y Workflow Builder | Mediano, divisible |

A va antes que B porque Today usa esos mismos gestos. Cada entrega deja la app usable y se puede publicar sola.

**Cómo sabremos que funciona:** crear tres tareas seguidas sin tocar el ratón, planificar el día sin entrar en ningún workspace, y usar la app una semana sin apuntar nada en otro sitio.

## 7. Decisiones pendientes

1. **¿Unir Tracker y Clock en Focus?** Recomiendo sí. Alternativa barata: conectar el pomodoro al Tracker y mantener los dos.
2. **¿Sacar Workflow Builder del canvas?** Recomiendo sí. Contra: pierde visibilidad algo que diferencia a TaskFlow.
3. **¿Qué se abre al arrancar?** Recomiendo Today si ya hay workspaces, y Home si no.

## Fuera de alcance

IA, sincronización entre equipos, móvil, colaboración y widgets nuevos.
