# Plan: IA conversacional

Estado: borrador para decidir. Fecha: 28-12-2026. Complementa a [propuesta-widgets.md](propuesta-widgets.md).

## Resumen

La IA pasa de "caja de comandos con avisos" a **un asistente que actúa y habla**:

- Lo sencillo lo hace al momento y lo cuenta en una frase, con `Undo`.
- Lo grande o delicado lo propone en una tarjeta, y tú decides.
- Las preguntas las responde en lenguaje natural con tus datos reales.

La conversación vive en un panel a la derecha. Los widgets minimizados se mudan abajo a la izquierda.

## 1. Por qué hoy se siente floja

| Qué pasa | Causa en el código |
|---|---|
| Hace algo y no dice nada | Si hay cambios, la interfaz descarta el texto de la IA |
| No conversa | El prompt le prohíbe saludar, explicar o comentar |
| "Crea una tarea" responde "enfoca un kanban" | Sin widget enfocado solo puede crear, archivar, restaurar y renombrar widgets |
| No sabe qué tienes pendiente | Sin foco recibe los widgets, pero no las tareas, eventos ni epics |
| Un plan se queda a medias en silencio | Si falla el tercer cambio de cinco, para ahí y no avisa |
| Lo que dijo desaparece | El aviso dura entre 4 y 12 segundos y no hay historial visible |
| `Undo` no recupera "borra todas las notas" | El botón solo recarga los datos; no restaura los widgets archivados |
| Mezcla idiomas | Algunos mensajes de seguridad están escritos en español fijo |

Un panel de chat por sí solo no arregla esto. Las filas 3 y 4 son las que más pesan.

## 2. Cuatro tipos de respuesta

| Tipo | Cuándo | Qué se ve |
|---|---|---|
| **Respuesta** | Pregunta | Texto corto. Las tareas citadas se pueden abrir |
| **Hecho** | Un cambio pequeño y reversible | "Created *Call client* for tomorrow" · `Open` · `Undo` |
| **Propuesta** | Varios cambios, borrados o un plan | Lista editable · `Apply` · `Discard` |
| **Pregunta** | Falta un dato | Botones con las opciones más probables, y texto libre |

Quién decide entre hacer y proponer es **el código, no el modelo**: un cambio reversible se ejecuta; tres o más, o cualquier borrado, se proponen. Así el comportamiento es predecible con cualquier modelo.

Reglas de tono: una o dos frases, en el idioma del usuario, sin saludos de relleno. Nunca dice que ha hecho algo que no esté confirmado en la base de datos.

## 3. Encaje en la interfaz

**Dos tamaños de la misma conversación:**

1. **Compacto (por defecto).** La barra sigue abajo en el centro. La última respuesta aparece justo encima y se queda hasta que la cierres o escribas otra cosa.
2. **Panel.** 360 px a la derecha, con historial. La barra se muda dentro. El canvas se estrecha, no queda tapado. Se abre con `Cmd+J` o desde la tarjeta.

Las propuestas de más de tres cambios abren el panel solas.

**Widgets minimizados: abajo a la izquierda**, junto a la sidebar.

- Muestra los iconos que quepan y agrupa el resto en `+N`, que se despliega hacia arriba con icono y nombre.
- El número lo decide el espacio real. Con la ventana inicial (1220 px) y la sidebar abierta quedan unos 126 px libres a cada lado de la barra: un icono y `+N`. Con la sidebar cerrada, unos 254 px: hasta cuatro y `+N`.
- La barra central pasa a tener ancho flexible. Hoy mide 712 px con sus botones, y en la ventana mínima (900 px) con sidebar solo hay 644 px: ya no cabe.

Descarto la barra superior para los minimizados: ya reúne búsqueda, zoom, añadir, tema y paneles.

Los avisos que no son de IA, como un movimiento no permitido en el Kanban, siguen siendo avisos breves.

## 4. Que proponga sin molestar

- Al abrir la conversación, hasta tres sugerencias: "2 tasks are overdue. Reschedule?", "Plan my day", "Summarize this week".
- Se calculan con reglas sobre tus datos, sin llamar al modelo: instantáneas, gratis y sin inventos.
- Tras una acción, como mucho una continuación útil: "Block time for it?".
- Nunca abre el panel, notifica ni cambia nada por iniciativa propia.

Primeros casos que deben salir redondos:

1. "¿Qué tengo pendiente esta semana?"
2. "Apunta llamar al cliente mañana"
3. "Planifícame el día": propone bloques en los huecos libres
4. "Divide esta tarea en pasos"
5. "Resume esta nota y saca las tareas"

## 5. Cambios técnicos

**Backend**
- **Contexto:** resumen compacto del workspace siempre presente: tareas abiertas, vencidas, agenda próxima y epics.
- **Herramientas por intención, no por foco:** un primer paso decide si es pregunta o acción y sobre qué área; solo entonces se cargan sus herramientas. El widget enfocado pasa a ser una pista. Cargar las 26 a la vez saturaría al modelo local.
- **Propuestas guardadas:** se validan y se guardan sin ejecutar. `Apply` ejecuta exactamente esa lista, sin volver a llamar al modelo, y avisa si los datos cambiaron entretanto.
- **Todo o nada:** hoy cada herramienta confirma por su cuenta en la base de datos. Hay que agruparlas en una transacción para no dejar planes a medias.
- **Undo real:** guardar el estado anterior de cada cambio de la IA.
- **Mensajes:** guardar rol, texto, tipo y resultado. Hoy se guarda el JSON en bruto del modelo.
- **Texto en vivo:** el proveedor cloud ya lo permite. El local entrega todo al final y hay que adaptarlo.

**Frontend**
- Un store y un componente de conversación, con los dos tamaños.
- Aplicar los cambios y mostrar siempre el mensaje.
- Estados visibles: leyendo, preparando, aplicando; botón `Stop`.
- `Create With AI` sigue aparte. Reutiliza piezas visuales, no la sesión.

**Privacidad:** más contexto significa enviar más datos en modo cloud. El panel indica `Local` o `Cloud`, y los ajustes explican qué se envía.

## 6. Medir antes de tocar prompts

Hay tests del mecanismo, pero ninguno mide si la IA acierta. Propongo unas 40 frases fijas en español e inglés, con el resultado esperado, ejecutables contra el modelo local y el cloud.

| Medida | Objetivo inicial |
|---|---|
| Acción correcta | 90 % cloud, 75 % local |
| Dice haber hecho algo que no hizo | 0 |
| Borra sin confirmación | 0 |
| Pide "enfoca un widget" | 0 |

Son objetivos de partida; se ajustan tras la primera medición. El modelo local por defecto es Qwen2.5 7B: puede quedarse corto en planes largos. Si la medición lo confirma, se prueba otro modelo o se limitan esos planes en local, avisando.

## 7. Entregas

| Fase | Contenido | Tamaño |
|---|---|---|
| **1. Que hable** | Mensaje siempre visible, tarjeta compacta, arreglo de `Undo`, errores parciales, idioma, minimizados abajo a la izquierda, barra flexible | Mediano |
| **2. Que sepa** | Batería de frases, contexto del workspace, herramientas por intención | Grande |
| **3. Que proponga** | Panel, historial, propuestas, transacción y Undo | Grande |
| **4. Que ayude** | Sugerencias, "planifícame el día", dividir tareas, texto en vivo | Mediano |

La fase 1 se nota enseguida y no depende del modelo. La 2 va antes que el panel: un chat grande con una IA que no conoce tus tareas decepciona más que el actual.

## 8. Decisiones pendientes

1. **¿Compacto y panel, o siempre panel?** Recomiendo los dos: comandos rápidos sin perder canvas.
2. **¿Conversación por workspace o global?** Recomiendo por workspace, como se guarda hoy. Global cuando exista Today.
3. **¿Confirmar a partir de cuántos cambios?** Recomiendo tres, y siempre al borrar.

## Fuera de alcance

Voz, varias conversaciones por workspace, agentes en segundo plano y acciones fuera de TaskFlow.
