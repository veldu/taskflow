import logging
from typing import List, Dict, Any, Optional, Tuple

from rapidfuzz import fuzz
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.schemas.tools import (
    ArchiveWidgetTool,
    CreateWidgetTool,
    GLOBAL_TOOL_MODELS,
    RenameWidgetTool,
    RespondTool,
    RestoreWidgetTool,
    UpdateNoteContentTool,
    build_tool_json_schema,
    get_tool_names_for_context,
    ManageChecklistItemTool,
    ConfigureChecklistTool,
    ConfigureKanbanTool,
    ConfigureClockTool,
    ConfigureTrackerTool,
    ConfigureWorkflowBuilderTool,
    ControlClockTool,
    ManageInitiativeTool,
    ManageKanbanColumnTool,
    ManageTaskScheduleBlockTool,
    ManageTaskTypeTool,
    ManageTaskTool,
    TransitionTaskTool,
    ConfigureTaskListTool,
    ManageTaskTimeTool,
    ManageCalendarEventTool,
    ConfigureCalendarTool,
    ManageWorkflowStateTool,
    ManageWorkflowTool,
    ManageWorkflowTransitionTool,
)
from app.db.models import Widget
from app.engine import prompts
from app.llm import LLMModelRole, llm_service
from app.services import kanban_service, task_service, temporal_service
from app.services import task_type_service, workflow_service
from app.services.kanban_service import KanbanDomainError
from app.services.service_errors import ServiceNotFoundError
from app.features.orchestrator.errors import SemanticValidationError
from app.features.orchestrator.content_enrichment import RichContentEnricher
from app.features.orchestrator.handlers import (
    OrchestratorExecutionContext,
    execute_tool,
)
from app.features.orchestrator.support import (
    build_temporal_context,
    parse_tool_call_list,
    render_markdown_to_html,
)

logger = logging.getLogger(__name__)


class AIOrchestrator:
    def __init__(self):
        self.max_retries = 1
        self.fuzzy_threshold = 70.0
        self._content_enricher = RichContentEnricher()
        self._widget_type_labels = {
            "notes": "una nota",
            "checklist": "una checklist",
            "clock": "un reloj",
            "kanban": "un kanban",
            "task_list": "una lista de tareas",
            "tracker": "un tracker",
            "calendar": "un calendario",
            "workflow_builder": "un editor de workflows",
            "epic_overview": "un widget de épicas",
        }

    def _parse_and_validate(self, text_response: str, tool_context: str) -> List[Any]:
        return parse_tool_call_list(text_response, tool_context)

    def _resolve_tool_context(self, focused_widget: Optional[Widget]) -> str:
        if not focused_widget:
            return "global"

        widget_type = focused_widget.type
        if widget_type == "notes":
            return "focused_notes"
        if widget_type == "checklist":
            return "focused_checklist"
        if widget_type == "clock":
            return "focused_clock"
        if widget_type == "kanban":
            return "focused_kanban"
        if widget_type == "task_list":
            return "focused_task_list"
        if widget_type == "tracker":
            return "focused_tracker"
        if widget_type == "calendar":
            return "focused_calendar"
        if widget_type == "workflow_builder":
            return "focused_workflow_builder"
        if widget_type == "epic_overview":
            return "focused_epic_overview"
        return "global"

    async def _generate_with_retry(
        self,
        user_prompt: str,
        widgets: List[Widget],
        tool_context: str,
        focused_widget_id: Optional[str] = None,
        chat_history: List[Dict[str, str]] = None,
        focused_kanban_tasks: Optional[List[Dict[str, Any]]] = None,
        user_timezone: Optional[str] = None,
        workspace_domain: Optional[Dict[str, Any]] = None,
    ) -> Tuple[List[Any], str]:
        global_tool_names = [model.__name__ for model in GLOBAL_TOOL_MODELS]
        contextual_tool_names = [
            name for name in get_tool_names_for_context(tool_context) if name not in global_tool_names
        ]
        tools_schema = build_tool_json_schema(tool_context)
        system_prompt = prompts.build_system_prompt(
            tools_schema,
            widgets,
            tool_context,
            global_tool_names,
            contextual_tool_names,
            focused_widget_id,
            focused_kanban_tasks,
            temporal_context=build_temporal_context(user_timezone),
            workspace_domain=workspace_domain,
        )

        messages: List[Dict[str, Any]] = [{"role": "system", "content": system_prompt}]
        for entry in (chat_history or []):
            assistant_content = entry.get("assistant_response")
            # Sin assistant_response no hay turn válido: dos user consecutivos sin assistant
            # entre ellos es una estructura inválida que confunde al modelo. Se omite la entrada completa.
            if not assistant_content:
                continue
            messages.append({"role": "user", "content": entry["user_prompt"]})
            messages.append({"role": "assistant", "content": assistant_content})
        messages.append({"role": "user", "content": user_prompt})
        
        # Fuera del try: un fallo del proveedor no es una respuesta que el modelo pueda corregir.
        logger.info("Orchestrator: Solicitando generación al LLM (Intento 1)...")
        response = await llm_service.generate(
            messages,
            role=LLMModelRole.SPOTLIGHT,
            max_tokens=4096,
        )
        response_text = response.text
        logger.info(f"Orchestrator: Respuesta raw de la IA:\n{response_text}")

        try:
            return self._parse_and_validate(response_text, tool_context), response_text
        except Exception as e:
            logger.warning(f"Error de validación: {str(e)}. Self-Correction...")
            messages.append({"role": "assistant", "content": response_text})
            messages.append({"role": "user", "content": prompts.build_retry_message(str(e))})

            response2 = await llm_service.generate(
                messages,
                role=LLMModelRole.SPOTLIGHT,
                max_tokens=4096,
            )
            response_text2 = response2.text
            logger.info(f"Orchestrator: Respuesta raw (Intento 2):\n{response_text2}")
            return self._parse_and_validate(response_text2, tool_context), response_text2

    async def _get_widgets(self, session: AsyncSession, workspace_id: str, archived: bool = False) -> List[Widget]:
        result = await session.execute(
            select(Widget).where(
                Widget.workspace_id == workspace_id, 
                Widget.is_archived == archived
            ).order_by(Widget.updated_at.desc())
        )
        return list(result.scalars().all())

    def _fuzzy_match(self, target_name: str, widgets: List[Widget]) -> Widget:
        if not widgets:
            raise SemanticValidationError("No hay widgets disponibles para modificar.")
            
        best_match = None
        best_score = 0.0
        
        for w in widgets:
            # 1. Puntuación contra el título exacto (evita la dilución)
            title_score = fuzz.WRatio(target_name, w.name)
            
            # 2. Puntuación contra el contenido interno (Deep Search)
            content_score = 0.0
            if isinstance(w.config, dict) and w.config.get("content"):
                content_score = fuzz.WRatio(target_name, str(w.config["content"]))
                
            # 3. Nos quedamos con la mejor de las dos
            widget_max_score = max(title_score, content_score)
            
            if widget_max_score > best_score:
                best_score = widget_max_score
                best_match = w
        
        if not best_match or best_score < self.fuzzy_threshold:
            raise SemanticValidationError(
                f"No se encontró un widget seguro para '{target_name}' (Mejor coincidencia al {best_score:.1f}% < {self.fuzzy_threshold}%)."
            )
            
        return best_match

    def _resolve_target(self, tool_widget_id: Optional[str], tool_widget_name: Optional[str], widgets: List[Widget]) -> Widget:
        if tool_widget_id:
            w = next((w for w in widgets if str(w.id) == tool_widget_id), None)
            if w:
                return w
            # ID was provided but not found - raise clear error
            raise SemanticValidationError(f"Widget con ID '{tool_widget_id}' no encontrado en el workspace actual.")
        
        if tool_widget_name:
            return self._fuzzy_match(tool_widget_name, widgets)
        
        raise SemanticValidationError("No se especificó un destino válido para la operación.")

    async def _get_widget_by_id(
        self,
        session: AsyncSession,
        workspace_id: str,
        widget_id: str,
        expected_type: Optional[str] = None,
    ) -> Widget:
        widget = await session.get(Widget, widget_id)
        if not widget or widget.workspace_id != workspace_id or widget.is_archived:
            raise SemanticValidationError(f"Widget con ID '{widget_id}' no encontrado en el workspace actual.")
        if expected_type and widget.type != expected_type:
            raise SemanticValidationError(
                f"Widget con ID '{widget_id}' no es de tipo '{expected_type}', sino '{widget.type}'."
            )
        return widget

    async def _build_focused_kanban_tasks(self, session: AsyncSession, focused_widget_id: Optional[str]) -> Optional[List[Dict[str, Any]]]:
        if not focused_widget_id:
            return None

        widget = await session.get(Widget, focused_widget_id)
        if not widget or widget.type not in {"kanban", "task_list", "epic_overview", "calendar", "tracker"} or widget.is_archived:
            return None

        if widget.type == "kanban":
            tasks = await kanban_service.list_tasks(session, focused_widget_id)
        elif widget.type in {"task_list", "epic_overview", "calendar", "tracker"}:
            tasks = await task_service.list_workspace_tasks(session, widget.workspace_id)
        else:
            return None

        return [
            {
                "task_id": task.id,
                "column_id": getattr(task, "column_id", None),
                "workflow_id": getattr(task, "workflow_id", None),
                "current_state_id": getattr(task, "current_state_id", None),
                "initiative_id": getattr(task, "initiative_id", None),
                "task_type_id": getattr(task, "task_type_id", None),
                "title": task.title,
                "description": task.description,
                "completed": task.completed,
                "due_date": task.due_date.isoformat() if task.due_date else None,
                "estimate_minutes": getattr(task, "estimate_minutes", None),
                "tags": task.tags,
            }
            for task in tasks
        ]

    async def _build_workspace_domain_context(
        self,
        session: AsyncSession,
        workspace_id: str,
    ) -> Dict[str, Any]:
        initiatives = await temporal_service.list_workspace_initiatives(session, workspace_id)
        task_types = await task_type_service.list_workspace_task_types(session, workspace_id)
        workflows_raw = await workflow_service.list_workspace_workflows(session, workspace_id)

        workflows_with_states = []
        for wf in workflows_raw:
            states = await workflow_service.list_workflow_states(session, wf.id)
            workflows_with_states.append({
                "id": wf.id,
                "name": wf.name,
                "states": [
                    {"id": s.id, "name": s.name, "category": s.category}
                    for s in states
                ],
            })

        return {
            "initiatives": [
                {"id": i.id, "title": i.title, "color": i.color, "status": i.status}
                for i in initiatives
            ],
            "task_types": [
                {"id": t.id, "name": t.name, "icon": t.icon, "color": t.color}
                for t in task_types
            ],
            "workflows": workflows_with_states,
        }

    def _find_task_column_id(self, kanban_config: Dict[str, Any], task_id: str) -> Optional[str]:
        columns = kanban_config.get("columns", {})
        if not isinstance(columns, dict):
            return None

        for column_id, column in columns.items():
            if not isinstance(column, dict):
                continue
            task_ids = column.get("taskIds") if isinstance(column.get("taskIds"), list) else []
            if task_id in task_ids:
                return column_id

        return None

    def _join_widget_type_labels(self, widget_types: Tuple[str, ...]) -> str:
        labels = [self._widget_type_labels.get(widget_type, f"un widget {widget_type}") for widget_type in widget_types]
        if not labels:
            return "el widget correcto"
        if len(labels) == 1:
            return labels[0]
        return ", ".join(labels[:-1]) + f" o {labels[-1]}"

    def _build_focus_guidance_message(
        self,
        action_label: str,
        widget_types: Tuple[str, ...],
        *,
        mention_exact_name: bool = True,
    ) -> str:
        target_label = self._join_widget_type_labels(widget_types)
        message = f"Para {action_label}, pon el focus en {target_label}."
        if mention_exact_name:
            message += " Si no, dime su nombre exacto."
        return message

    def _focus_guidance_for_tool(self, tool: Any) -> Optional[str]:
        if isinstance(tool, UpdateNoteContentTool):
            return self._build_focus_guidance_message("editar esa nota", ("notes",))
        if isinstance(tool, (ManageChecklistItemTool, ConfigureChecklistTool)):
            return self._build_focus_guidance_message("editar esa checklist", ("checklist",))
        if isinstance(tool, (ConfigureClockTool, ControlClockTool)):
            return self._build_focus_guidance_message("configurar ese reloj", ("clock",))
        if isinstance(tool, ConfigureTrackerTool):
            return self._build_focus_guidance_message("asignar o limpiar la tarea de ese tracker", ("tracker",))
        if isinstance(tool, (ManageKanbanColumnTool, ConfigureKanbanTool)):
            return self._build_focus_guidance_message("cambiar las columnas de ese kanban", ("kanban",))
        if isinstance(tool, ManageInitiativeTool):
            return self._build_focus_guidance_message("gestionar esas épicas", ("epic_overview",))
        if isinstance(
            tool,
            (
                ConfigureWorkflowBuilderTool,
                ManageWorkflowTool,
                ManageWorkflowStateTool,
                ManageWorkflowTransitionTool,
                ManageTaskTypeTool,
            ),
        ):
            return self._build_focus_guidance_message("gestionar ese workflow builder", ("workflow_builder",))
        if isinstance(tool, (ManageTaskTool, TransitionTaskTool)):
            return self._build_focus_guidance_message("gestionar esas tareas", ("kanban", "task_list"))
        if isinstance(tool, ConfigureTaskListTool):
            return self._build_focus_guidance_message("configurar esa lista de tareas", ("task_list",))
        if isinstance(tool, ManageTaskTimeTool):
            return self._build_focus_guidance_message("registrar o mover tiempo", ("tracker", "calendar"))
        if isinstance(tool, ManageTaskScheduleBlockTool):
            return self._build_focus_guidance_message("planificar tiempo de tareas en el calendario", ("calendar",))
        if isinstance(tool, (ManageCalendarEventTool, ConfigureCalendarTool)):
            return self._build_focus_guidance_message("editar ese calendario", ("calendar",))
        return None

    def _infer_focus_guidance_from_prompt(self, user_prompt: str) -> Optional[str]:
        prompt = (user_prompt or "").strip().lower()
        if not prompt:
            return None

        if any(token in prompt for token in ("columna", "columnas", "kanban", "tablero", "board")):
            return self._build_focus_guidance_message("cambiar las columnas de un kanban existente", ("kanban",))
        if any(token in prompt for token in ("checklist", "check list", "item", "items")):
            return self._build_focus_guidance_message("editar esa checklist", ("checklist",))
        if any(token in prompt for token in ("pomodoro", "countdown", "stopwatch", "temporizador", "cron", "reloj")):
            return self._build_focus_guidance_message("configurar ese reloj", ("clock",))
        if any(token in prompt for token in ("evento", "calendario", "calendar", "reunion", "reunión")):
            return self._build_focus_guidance_message("editar ese calendario", ("calendar",))
        if any(token in prompt for token in ("tracking", "trackear", "tiempo", "timer", "sesion", "sesión", "tracker", "play", "pause", "pausa")):
            return self._build_focus_guidance_message("registrar o mover tiempo", ("tracker", "calendar"))
        if any(token in prompt for token in ("epic", "epics", "épica", "épicas", "initiative", "initiatives")):
            return self._build_focus_guidance_message("gestionar esas épicas", ("epic_overview",))
        if any(token in prompt for token in ("workflow", "workflows", "estado", "estados", "transicion", "transición", "task type", "tipo de tarea")):
            return self._build_focus_guidance_message("gestionar ese workflow builder", ("workflow_builder",))
        if any(token in prompt for token in ("tarea", "tareas", "task", "tasks", "mover", "move")):
            return self._build_focus_guidance_message("gestionar esas tareas", ("kanban", "task_list"))
        if any(token in prompt for token in ("nota", "nota", "apunta", "escribe", "resume", "añade a")):
            return self._build_focus_guidance_message("editar esa nota", ("notes",))
        return None

    def _is_explicit_reset_request(self, user_prompt: str) -> bool:
        prompt = (user_prompt or "").lower()
        explicit_reset_tokens = (
            "desde cero",
            "recrear",
            "recrea",
            "rehaz",
            "rehacer",
            "reset",
            "resetea",
            "vaciar",
            "vacia",
            "vacía",
            "borrar todo",
            "empezar de cero",
            "replace from scratch",
            "start from scratch",
        )
        return any(token in prompt for token in explicit_reset_tokens)

    def _build_recreation_guard_message(
        self,
        archive_tool: ArchiveWidgetTool,
        create_tool: CreateWidgetTool,
    ) -> str:
        if create_tool.widget_type == "kanban":
            return (
                "No voy a recrear ese kanban para cambiar columnas porque podrías perder tareas. "
                "Pon el focus en ese kanban o dime su nombre exacto."
            )

        target_label = self._widget_type_labels.get(create_tool.widget_type, "ese widget")
        return (
            f"No voy a recrear {target_label} para modificarlo porque podrías perder datos. "
            f"Pon el focus en {target_label} o dime su nombre exacto."
        )

    def _detect_dangerous_recreation(
        self,
        tool_calls: List[Any],
        widgets: List[Widget],
        user_prompt: str,
        focused_widget_id: Optional[str],
    ) -> Optional[str]:
        if self._is_explicit_reset_request(user_prompt):
            return None

        archive_tools = [tool for tool in tool_calls if isinstance(tool, ArchiveWidgetTool)]
        create_tools = [tool for tool in tool_calls if isinstance(tool, CreateWidgetTool)]
        if not archive_tools or not create_tools:
            return None

        for archive_tool in archive_tools:
            for create_tool in create_tools:
                if archive_tool.widget_type != create_tool.widget_type:
                    continue

                archived_widget = None
                if archive_tool.widget_id:
                    archived_widget = next((widget for widget in widgets if str(widget.id) == archive_tool.widget_id), None)
                elif archive_tool.widget_name:
                    archived_widget = next(
                        (
                            widget for widget in widgets
                            if widget.type == archive_tool.widget_type and widget.name.strip().lower() == archive_tool.widget_name.strip().lower()
                        ),
                        None,
                    )

                if archived_widget is None:
                    continue

                same_named_replacement = (
                    isinstance(create_tool.widget_name, str)
                    and create_tool.widget_name.strip()
                    and create_tool.widget_name.strip().lower() == archived_widget.name.strip().lower()
                )
                focused_target = focused_widget_id and str(archived_widget.id) == focused_widget_id

                if same_named_replacement or focused_target:
                    return self._build_recreation_guard_message(archive_tool, create_tool)

        return None

    async def process_user_intent(
        self, 
        user_prompt: str, 
        workspace_id: str,
        session: AsyncSession,
        chat_history: List[Dict[str, str]] = None,
        focused_widget_id: Optional[str] = None,
        viewport_center: Optional[Dict[str, float]] = None,
        user_timezone: Optional[str] = None,
    ) -> Dict[str, Any]:
        
        print(f"[ORCHESTRATOR] Modo: {'🎯 FOCO (' + focused_widget_id + ')' if focused_widget_id else '🌍 GLOBAL'}")
        logger.info(f"Orchestrator: Modo {'FOCO (' + focused_widget_id + ')' if focused_widget_id else 'GLOBAL'}")
        # 1. Recuperar contexto ligero del estado activo para inyectar en el prompt mediante el patrón Builder Modulares
        widgets = await self._get_widgets(session, workspace_id, archived=False)
        focused_widget = next((w for w in widgets if str(w.id) == focused_widget_id), None) if focused_widget_id else None
        tool_context = self._resolve_tool_context(focused_widget)
        
        focused_kanban_tasks = await self._build_focused_kanban_tasks(session, focused_widget_id)

        workspace_domain: Optional[Dict[str, Any]] = None
        if tool_context in {
            "focused_task_list",
            "focused_kanban",
            "focused_calendar",
            "focused_tracker",
            "focused_epic_overview",
            "focused_workflow_builder",
        }:
            workspace_domain = await self._build_workspace_domain_context(session, workspace_id)

        tool_calls, llm_response = await self._generate_with_retry(
            user_prompt,
            widgets,
            tool_context,
            focused_widget_id,
            chat_history,
            focused_kanban_tasks,
            user_timezone,
            workspace_domain=workspace_domain,
        )
        recreation_guard_message = self._detect_dangerous_recreation(
            tool_calls,
            widgets,
            user_prompt,
            focused_widget_id,
        )
        if recreation_guard_message:
            logger.warning("Orchestrator: bloqueado patrón peligroso archive+create para editar widget existente.")
            return {
                "status": "success",
                "mutations": [],
                "llm_response": llm_response,
                "ai_message": recreation_guard_message,
            }

        mutations = []
        ai_message: Optional[str] = None
        execution_context = OrchestratorExecutionContext(
            session=session,
            workspace_id=workspace_id,
            viewport_center=viewport_center,
            user_timezone=user_timezone,
            get_widgets=self._get_widgets,
            resolve_target=self._resolve_target,
            get_widget_by_id=self._get_widget_by_id,
        )

        focus_compatible_tools = (
            UpdateNoteContentTool,
            ManageChecklistItemTool,
            ConfigureChecklistTool,
            ConfigureClockTool,
            ConfigureTrackerTool,
            ControlClockTool,
            ManageKanbanColumnTool,
            ConfigureKanbanTool,
            ManageInitiativeTool,
            ConfigureWorkflowBuilderTool,
            ManageWorkflowTool,
            ManageWorkflowStateTool,
            ManageWorkflowTransitionTool,
            ManageTaskTypeTool,
            ManageTaskTool,
            TransitionTaskTool,
            ConfigureTaskListTool,
            ManageTaskTimeTool,
            ManageTaskScheduleBlockTool,
            ManageCalendarEventTool,
            ConfigureCalendarTool,
            RenameWidgetTool,
            ArchiveWidgetTool,
            RestoreWidgetTool,
        )

        for tool in tool_calls:
            if isinstance(tool, RespondTool):
                ai_message = tool.message
                logger.info(f"Orchestrator: RespondTool → '{tool.message[:80]}{'...' if len(tool.message) > 80 else ''}'")
                continue

            print(f"[ORCHESTRATOR] Tool: {type(tool).__name__} | widget_id={getattr(tool, 'widget_id', 'N/A')} | widget_name={getattr(tool, 'widget_name', 'N/A')}")
            
            # Fallback defensivo: Si estamos en modo FOCO y la herramienta no tiene destino, inyectar el ID enfocado
            if (
                focused_widget_id
                and isinstance(tool, focus_compatible_tools)
                and hasattr(tool, 'widget_id')
                and not getattr(tool, 'widget_id', None)
                and not getattr(tool, 'widget_name', None)
            ):
                tool.widget_id = focused_widget_id
                print(f"[ORCHESTRATOR] Fallback: Inyectado focused_widget_id={focused_widget_id}")

            await self._content_enricher.maybe_expand_tool_content(tool, user_prompt)

            # Convertir Markdown crudo de la IA a HTML solo para notas.
            if isinstance(tool, UpdateNoteContentTool) and isinstance(tool.content, str) and tool.content:
                tool.content = render_markdown_to_html(tool.content) or ""
            if isinstance(tool, CreateWidgetTool) and isinstance(tool.initial_content, str) and tool.initial_content:
                tool.initial_content = render_markdown_to_html(tool.initial_content) or ""
            if isinstance(tool, ManageTaskTool) and tool.description is not None:
                tool.description = render_markdown_to_html(tool.description)
            if isinstance(tool, ManageInitiativeTool) and tool.description is not None:
                tool.description = render_markdown_to_html(tool.description)
            if isinstance(tool, ManageCalendarEventTool) and tool.description is not None:
                tool.description = render_markdown_to_html(tool.description)
            try:
                mutations.extend(await execute_tool(tool, execution_context))
            except (SemanticValidationError, ValueError, ServiceNotFoundError) as e:
                logger.warning(f"Herramienta ignorada por seguridad: {str(e)}")
                if not mutations and not ai_message:
                    ai_message = str(e) or self._focus_guidance_for_tool(tool) or self._infer_focus_guidance_from_prompt(user_prompt)
                # Rompemos el bucle pero NO lanzamos la excepción.
                # Así devolvemos las mutaciones exitosas procesadas hasta ahora.
                break
            except KanbanDomainError as e:
                logger.warning(f"Herramienta kanban ignorada por seguridad: {str(e)}")
                if not mutations and not ai_message:
                    ai_message = str(e) or self._focus_guidance_for_tool(tool) or self._infer_focus_guidance_from_prompt(user_prompt)
                break

        if not mutations and not ai_message:
            ai_message = self._infer_focus_guidance_from_prompt(user_prompt)

        return {
            "status": "success" if (mutations or ai_message) else "error",
            "mutations": mutations,
            "llm_response": llm_response,
            "ai_message": ai_message,
        }

orchestrator = AIOrchestrator()
