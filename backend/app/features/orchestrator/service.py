import logging
from typing import List, Dict, Any, Optional

from rapidfuzz import fuzz
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.schemas.tools import (
    ArchiveWidgetTool,
    CreateWidgetTool,
    GLOBAL_TOOL_MODELS,
    RenameWidgetTool,
    RestoreWidgetTool,
    UpdateNoteContentTool,
    build_tool_json_schema,
    get_tool_names_for_context,
    ManageChecklistItemTool,
    ConfigureChecklistTool,
    ConfigureClockTool,
    ControlClockTool,
    ManageKanbanColumnTool,
    ManageTaskTool,
    TransitionTaskTool,
    ConfigureTaskListTool,
    ManageTaskTimeTool,
    ManageCalendarEventTool,
    ConfigureCalendarTool,
)
from app.db.models import Widget
from app.engine import prompts
from app.llm import LLMModelRole, llm_service
from app.services import kanban_service
from app.services.kanban_service import KanbanDomainError
from app.services.service_errors import ServiceNotFoundError
from app.features.orchestrator.errors import SemanticValidationError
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
    ) -> List[Any]:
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
            chat_history,
            focused_kanban_tasks,
            temporal_context=build_temporal_context(user_timezone),
        )
        
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ]
        
        try:
            logger.info("Orchestrator: Solicitando generación al LLM (Intento 1)...")
            response = await llm_service.generate(
                messages,
                role=LLMModelRole.SPOTLIGHT,
                max_tokens=4096,
            )
            response_text = response.text
            logger.info(f"Orchestrator: Respuesta raw de la IA:\n{response_text}")
            
            return self._parse_and_validate(response_text, tool_context)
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
            return self._parse_and_validate(response_text2, tool_context)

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
        if not widget or widget.type != "kanban" or widget.is_archived:
            return None

        tasks = await kanban_service.list_tasks(session, focused_widget_id)
        return [
            {
                "task_id": task.id,
                "column_id": task.column_id,
                "title": task.title,
                "description": task.description,
                "due_date": task.due_date.isoformat() if task.due_date else None,
                "tags": task.tags,
            }
            for task in tasks
        ]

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
        tool_calls = await self._generate_with_retry(
            user_prompt,
            widgets,
            tool_context,
            focused_widget_id,
            chat_history,
            focused_kanban_tasks,
            user_timezone,
        )
        mutations = []
        execution_context = OrchestratorExecutionContext(
            session=session,
            workspace_id=workspace_id,
            viewport_center=viewport_center,
            get_widgets=self._get_widgets,
            resolve_target=self._resolve_target,
            get_widget_by_id=self._get_widget_by_id,
        )

        focus_compatible_tools = (
            UpdateNoteContentTool,
            ManageChecklistItemTool,
            ConfigureChecklistTool,
            ConfigureClockTool,
            ControlClockTool,
            ManageKanbanColumnTool,
            ManageTaskTool,
            TransitionTaskTool,
            ConfigureTaskListTool,
            ManageTaskTimeTool,
            ManageCalendarEventTool,
            ConfigureCalendarTool,
            RenameWidgetTool,
            ArchiveWidgetTool,
            RestoreWidgetTool,
        )

        for tool in tool_calls:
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
            
            # Convertir Markdown crudo de la IA a HTML solo para notas.
            if isinstance(tool, UpdateNoteContentTool) and isinstance(tool.content, str) and tool.content:
                tool.content = render_markdown_to_html(tool.content) or ""
            if isinstance(tool, CreateWidgetTool) and isinstance(tool.initial_content, str) and tool.initial_content:
                tool.initial_content = render_markdown_to_html(tool.initial_content) or ""
            if isinstance(tool, ManageTaskTool) and tool.description is not None:
                tool.description = render_markdown_to_html(tool.description)
            if isinstance(tool, ManageCalendarEventTool) and tool.description is not None:
                tool.description = render_markdown_to_html(tool.description)
            try:
                mutations.extend(await execute_tool(tool, execution_context))
            except (SemanticValidationError, ValueError, ServiceNotFoundError) as e:
                logger.warning(f"Herramienta ignorada por seguridad: {str(e)}")
                # Rompemos el bucle pero NO lanzamos la excepción.
                # Así devolvemos las mutaciones exitosas procesadas hasta ahora.
                break
            except KanbanDomainError as e:
                logger.warning(f"Herramienta kanban ignorada por seguridad: {str(e)}")
                break

        return {
            "status": "success" if mutations else "error",
            "mutations": mutations
        }

orchestrator = AIOrchestrator()
