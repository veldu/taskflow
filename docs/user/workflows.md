# Workflows Explained

## Qué es un workflow en TaskFlow

Un workflow es la definición de un proceso reutilizable.

No es solo una lista visual de columnas.
Es la estructura que dice por qué estados puede pasar una tarea y qué significado tiene cada estado.

En TaskFlow, un workflow puede alimentar varias vistas del mismo workspace.

## Qué contiene un workflow

Un workflow define:

- un nombre
- una lista ordenada de estados
- el tipo de cada estado
- las transiciones entre estados

Los estados pueden pertenecer a estas categorías:

- `pending`
- `active`
- `done`
- `cancelled`

La categoría importa porque no es solo estética.
Afecta a cómo la app interpreta el progreso y la finalización de las tareas.

## Workflow vs Kanban

Esta distinción es clave:

- el `workflow` define las reglas del proceso
- el `kanban` es una vista para operar ese proceso

Si un kanban está enlazado a un workflow reutilizable:

- las columnas del board salen del workflow
- el board no debería redefinir por su cuenta esas columnas
- los cambios estructurales deben hacerse en `Workflow Builder`

En otras palabras: el workflow manda y el kanban lo representa.

## Cuándo una tarea se considera completada

TaskFlow usa dos lógicas posibles:

### 1. Finalización derivada del workflow

Si el workflow tiene al menos un estado de categoría `done`, la app trata ese proceso como terminal.

Eso significa que:

- una tarea se considera completada cuando entra en un estado `done`
- la finalización ya no depende solo de un checkbox manual

Este es el modo más coherente cuando tu proceso real sí tiene una idea clara de “terminado”.

### 2. Finalización manual

Si el workflow no tiene ningún estado `done`, la app no puede inferir automáticamente cuándo algo está terminado.

En ese caso, la finalización sigue siendo manual.

Esto puede ser útil en sistemas muy abiertos o en listas simples donde no quieres un estado terminal explícito.

## Qué pasa al mover una tarea

Cuando mueves una tarea entre columnas de un board conectado a workflow:

- estás cambiando su estado real dentro del proceso
- no solo la estás recolocando visualmente

Por eso tiene sentido pensar los boards como vistas operativas del dominio, no como tableros aislados.

## Qué relación tienen los task types con los workflows

Los `Task Types` clasifican tareas.
Además, pueden sugerir un `default workflow`.

Ejemplo:

- tipo `Bug` -> workflow de incidencias
- tipo `Feature` -> workflow de producto
- tipo `Research` -> workflow de exploración

Esto ayuda a que las tareas nuevas nazcan dentro del proceso correcto sin depender del board desde el que se crean.

## Qué pasa si cambias el tipo de una tarea

Si asignas a una tarea un tipo cuyo workflow por defecto es distinto, la tarea puede recolocarse en ese nuevo workflow.

La idea de producto es simple:

- el tipo de tarea no es solo una etiqueta
- también puede indicar a qué proceso pertenece esa tarea

## Por qué existe Workflow Builder

`Workflow Builder` existe para editar el proceso de forma explícita.

Es la herramienta adecuada para:

- crear workflows reutilizables
- definir estados
- ajustar transiciones
- mantener un proceso común para varias vistas

Si cambias la estructura del proceso en un sitio central, tus boards y vistas pueden mantenerse alineados.

## Regla mental útil

Piensa así:

- `Task`: unidad de trabajo
- `Task Type`: clase de trabajo
- `Workflow`: proceso por el que pasa ese trabajo
- `Kanban`: vista visual de ese proceso
- `Task List`: vista compacta del mismo dominio

Cuando entiendes esa separación, TaskFlow se vuelve mucho más predecible y potente.
