# Quick Start

TaskFlow organiza tu trabajo dentro de `workspaces`.
Cada workspace es un lienzo donde puedes colocar widgets como notas, kanban, task list, calendario, tracker o workflow builder.

## La idea base

- `Home` sirve para abrir o crear workspaces
- `Workspace` es tu espacio operativo real
- `From Template` crea un workspace ya montado: es la forma más rápida de ver cómo encajan las piezas
- `Create With AI` te ayuda a generar un workspace inicial guiado por IA

## Primeros 5 minutos

### 1. Crea o abre un workspace

Desde `Home`, abre un espacio existente o crea uno nuevo.

### 2. Añade tu primer widget

Usa el botón `+` de la barra superior o el atajo `Cmd/Ctrl + Shift + N`.

Widgets recomendados para empezar:

- `Task List` si quieres una lista rápida de tareas
- `Kanban` si prefieres visualizar estados
- `Notes` para contexto, decisiones o documentación del workspace
- `Calendar` si trabajas con tiempo, fechas y planificación

### 3. Mueve el canvas

El workspace es un lienzo, no una página fija.

- arrastra con el ratón para recorrerlo
- usa el overview para encajar todos los widgets visibles
- usa zoom si necesitas más detalle o una visión global

### 4. Usa IA desde la barra inferior

La `AIInputBar` permite pedir acciones o cambios sobre el workspace.
Por ejemplo, puedes describir una necesidad o pedir ayuda para reorganizar contenido.

### 5. Ajusta tu sistema

Cuando tu workspace crezca, lo normal es combinar:

- `Notes` para contexto
- `Task List` o `Kanban` para ejecución
- `Workflow Builder` para definir procesos repetibles
- `Calendar` y `Tracker` para tiempo y seguimiento

## Shortcuts esenciales

- `Cmd/Ctrl + Shift + N`: nuevo widget
- `Cmd/Ctrl + K`: buscador de widgets y tareas
- `Cmd/Ctrl + B`: abrir/cerrar sidebar
- `Cmd/Ctrl + J`: abrir/cerrar barra de IA
- `Shift + 1`: vista general del workspace

Guía completa: [Shortcuts](./shortcuts.md)

## Recomendación de uso

Empieza simple. No intentes llenar el workspace con todos los widgets a la vez.

Una base muy sana suele ser:

1. una nota principal con contexto
2. una vista de tareas
3. un workflow si tu trabajo pasa por estados claros
4. calendario o tracker solo cuando de verdad los necesites

## Tus datos

Todo se guarda en tu ordenador. TaskFlow hace además una copia automática al día; en la app instalada está en `~/Library/Application Support/TaskFlow/data/backups`.

En `Settings > Data` puedes exportar un workspace a un fichero `.taskflow.json` e importarlo después, en este u otro equipo. El historial de chat con la IA no se incluye en el fichero.
