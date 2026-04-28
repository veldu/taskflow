# Tutorial

Este tutorial te lleva de un workspace vacío a un sistema funcional y fácil de mantener.

## Objetivo

Montar un workspace básico para seguir trabajo real con:

- una nota de contexto
- una vista de tareas
- un workflow reutilizable
- un board kanban conectado a ese workflow

## Paso 1. Crea el workspace

Desde `Home`, crea un workspace nuevo.

Si no tienes clara la estructura inicial, también puedes usar `Create With AI` y partir de una propuesta generada.

## Paso 2. Añade una nota principal

Crea un widget `Notes` y úsalo para responder tres preguntas:

- qué estoy gestionando aquí
- qué significa que algo avance
- qué reglas o criterios no quiero olvidar

Esta nota actúa como referencia del workspace y evita que todo el contexto viva solo en tu cabeza.

## Paso 3. Crea un workflow reutilizable

Añade un widget `Workflow Builder`.

Piensa en tu proceso como una secuencia de estados. Un ejemplo sencillo:

- `Inbox`
- `In Progress`
- `Review`
- `Done`

Consejo:
si un estado significa claramente “terminado”, márcalo como estado de tipo `done`.
Eso hará que la finalización de las tareas pueda derivarse automáticamente del workflow.

## Paso 4. Conecta un board a ese workflow

Añade un widget `Kanban` y enlázalo al workflow que acabas de crear.

Cuando un board está enlazado a un workflow reutilizable:

- las columnas reflejan ese workflow
- los cambios estructurales del proceso deben hacerse en `Workflow Builder`
- el board se convierte en una vista operativa del proceso, no en el dueño de sus reglas

## Paso 5. Crea tareas

Crea algunas tareas de ejemplo y muévelas por el board.

Observa dos comportamientos importantes:

- si el workflow tiene una columna `Done`, la tarea puede marcarse como completada automáticamente al llegar ahí
- si el workflow no tiene una columna `Done`, la finalización puede seguir siendo manual

## Paso 6. Añade una Task List si quieres otra vista

Si además del board quieres una vista más compacta, añade `Task List`.

La idea no es duplicar trabajo, sino mirar el mismo dominio desde otra superficie:

- `Kanban` para mover estados visualmente
- `Task List` para revisar, filtrar o crear más rápido

## Paso 7. Usa tipos de tarea cuando tu sistema madure

Si no todas las tareas son iguales, define `Task Types`.
Por ejemplo:

- Bug
- Feature
- Research
- Admin

Un `Task Type` puede sugerir un workflow por defecto.
Eso ayuda a que las tareas nuevas nazcan ya en el proceso correcto.

## Resultado

Cuando termines este flujo, tendrás:

- contexto compartido en notas
- tareas persistidas
- un proceso reutilizable explícito
- un board alineado con ese proceso

Ese es un punto de partida muy sólido para casi cualquier workspace.
