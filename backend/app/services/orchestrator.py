import json
import logging
import uuid
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional

from rapidfuzz import fuzz
import markdown
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.schemas.tools import (
    ToolCallList,
    ManageWidgetTool,
    RenameWidgetTool,
    UpdateNoteContentTool,
    ManageKanbanColumnTool,
    ManageKanbanTaskTool,
)
from app.db.models import Widget
from app.engine.mlx_engine import engine
from app.engine import prompts
from app.services import kanban_service
from app.services.kanban_service import KanbanDomainError
from app.services.widget_lifecycle import archive_widget as archive_widget_record

logger = logging.getLogger(__name__)

class SemanticValidationError(Exception):
    pass

class AIOrchestrator:
    def __init__(self):
        self.max_retries = 1
        self.fuzzy_threshold = 70.0

    def _build_widget_layout(
        self,
        widget_type: str,
        viewport_center: Optional[Dict[str, float]] = None
    ) -> Dict[str, float]:
        default_dimensions = {
            "notes": {"w": 550, "h": 600},
            "kanban": {"w": 900, "h": 620},
            "checklist": {"w": 500, "h": 620},
            "clock": {"w": 360, "h": 360},
        }
        dimensions = default_dimensions.get(widget_type, {"w": 550, "h": 600})
        center = viewport_center or {"x": 500, "y": 400}
        x = center["x"] - dimensions["w"] / 2
        y = center["y"] - dimensions["h"] / 2

        return {
            "x": x,
            "y": y,
            "w": dimensions["w"],
            "h": dimensions["h"],
            "zIndex": 100,
        }

    def _extract_json(self, text_response: str) -> str:
        text = text_response.strip()
        start = text.find('[')
        end = text.rfind(']')
        if start != -1 and end != -1:
            return text[start:end+1]
        return text

    def _render_markdown_to_html(self, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        if not value:
            return ""
        return markdown.markdown(value, extensions=['fenced_code', 'tables'])

    def _parse_and_validate(self, text_response: str) -> ToolCallList:
        try:
            clean_text = self._extract_json(text_response)
            return ToolCallList.model_validate_json(clean_text)
        except Exception as e:
            raise ValueError(f"Invalid JSON array format or Schema validation failed: {str(e)}\nRaw Response: {text_response}")

    async def _generate_with_retry(
        self, 
        user_prompt: str, 
        widgets: List[Widget],
        focused_widget_id: Optional[str] = None,
        chat_history: List[Dict[str, str]] = None,
        focused_kanban_tasks: Optional[List[Dict[str, Any]]] = None,
    ) -> ToolCallList:
        tools_schema = ToolCallList.model_json_schema()
        system_prompt = prompts.build_system_prompt(
            tools_schema,
            widgets,
            focused_widget_id,
            chat_history,
            focused_kanban_tasks,
        )
        
        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt}
        ]
        
        try:
            logger.info("Orchestrator: Solicitando generación al LLM (Intento 1)...")
            response_text = await engine.generate_response(messages, max_tokens=4096)
            logger.info(f"Orchestrator: Respuesta raw de la IA:\n{response_text}")
            
            return self._parse_and_validate(response_text)
        except Exception as e:
            logger.warning(f"Error de validación: {str(e)}. Self-Correction...")
            messages.append({"role": "assistant", "content": response_text})
            messages.append({"role": "user", "content": prompts.build_retry_message(str(e))})
            
            response_text2 = await engine.generate_response(messages, max_tokens=4096)
            logger.info(f"Orchestrator: Respuesta raw (Intento 2):\n{response_text2}")
            return self._parse_and_validate(response_text2)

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

    def _generate_kanban_column_id(self) -> str:
        return str(uuid.uuid4())

    def _generate_kanban_task_id(self) -> str:
        return str(uuid.uuid4())

    def _create_default_kanban_config(self) -> Dict[str, Any]:
        first_column_id = self._generate_kanban_column_id()
        second_column_id = self._generate_kanban_column_id()
        return {
            "version": 2,
            "columnOrder": [first_column_id, second_column_id],
            "columns": {
                first_column_id: {"id": first_column_id, "title": "To Do"},
                second_column_id: {"id": second_column_id, "title": "In Progress"},
            },
            "tagCatalog": [],
        }

    def _create_default_checklist_config(self) -> Dict[str, Any]:
        return {
            "version": 1,
            "items": [
                {"id": str(uuid.uuid4()), "label": "Define the goal", "completed": False},
                {"id": str(uuid.uuid4()), "label": "Break it into actionable steps", "completed": False},
                {"id": str(uuid.uuid4()), "label": "Mark progress as you go", "completed": True},
            ],
        }

    def _create_default_clock_config(self) -> Dict[str, Any]:
        return {
            "version": 1,
            "mode": "current_time",
            "countdownDurationMs": 300000,
            "countdownTargetAt": None,
            "countdownRunning": False,
            "stopwatchElapsedMs": 0,
            "stopwatchStartedAt": None,
            "stopwatchRunning": False,
            "pomodoroFocusMinutes": 25,
            "pomodoroBreakMinutes": 5,
            "pomodoroPhase": "focus",
            "pomodoroTargetAt": None,
            "pomodoroRunning": False,
            "pomodoroCompletedCycles": 0,
        }

    def _build_kanban_tags(self, labels: Optional[List[str]]) -> Optional[List[Dict[str, str]]]:
        if labels is None:
            return None

        palette = ["#ef4444", "#0ea5e9", "#8b5cf6", "#10b981", "#f59e0b", "#ec4899"]
        normalized: List[Dict[str, str]] = []
        seen = set()
        for index, label in enumerate(labels):
            if not isinstance(label, str):
                continue
            clean_label = label.strip()
            if not clean_label:
                continue
            lowered = clean_label.lower()
            if lowered in seen:
                continue
            seen.add(lowered)
            normalized.append({
                "id": str(uuid.uuid4()),
                "label": clean_label,
                "color": palette[index % len(palette)],
            })
        return normalized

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

    def _normalize_kanban_config(self, raw_config: Any) -> Dict[str, Any]:
        if not isinstance(raw_config, dict):
            raw_config = {}

        tasks: Dict[str, Dict[str, Any]] = {}
        raw_tasks = raw_config.get("tasks")
        if isinstance(raw_tasks, dict):
            for task_id, task in raw_tasks.items():
                if not isinstance(task_id, str) or not isinstance(task, dict):
                    continue
                tasks[task_id] = {
                    "id": task_id,
                    "content": task.get("content") if isinstance(task.get("content"), str) else "",
                    "createdAt": task.get("createdAt") if isinstance(task.get("createdAt"), str) else datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
                }

        columns: Dict[str, Dict[str, Any]] = {}
        raw_columns = raw_config.get("columns")
        if isinstance(raw_columns, dict):
            for column_id, column in raw_columns.items():
                if not isinstance(column_id, str) or not isinstance(column, dict):
                    continue
                raw_task_ids = column.get("taskIds") if isinstance(column.get("taskIds"), list) else []
                columns[column_id] = {
                    "id": column_id,
                    "title": column.get("title") if isinstance(column.get("title"), str) and column.get("title").strip() else "Nueva columna",
                    "taskIds": [task_id for task_id in raw_task_ids if isinstance(task_id, str) and task_id in tasks],
                }

        raw_order = raw_config.get("columnOrder") if isinstance(raw_config.get("columnOrder"), list) else []
        column_order = [column_id for column_id in raw_order if isinstance(column_id, str) and column_id in columns]
        for column_id in columns.keys():
            if column_id not in column_order:
                column_order.append(column_id)

        if not column_order:
            first_column_id = self._generate_kanban_column_id()
            second_column_id = self._generate_kanban_column_id()
            columns = {
                first_column_id: {"id": first_column_id, "title": "Por hacer", "taskIds": []},
                second_column_id: {"id": second_column_id, "title": "En progreso", "taskIds": []},
            }
            column_order = [first_column_id, second_column_id]

        return {
            "version": 1,
            "columnOrder": column_order,
            "columns": columns,
            "tasks": tasks,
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

    async def process_user_intent(
        self, 
        user_prompt: str, 
        workspace_id: str,
        session: AsyncSession,
        chat_history: List[Dict[str, str]] = None,
        focused_widget_id: Optional[str] = None,
        viewport_center: Optional[Dict[str, float]] = None
    ) -> Dict[str, Any]:
        
        print(f"[ORCHESTRATOR] Modo: {'🎯 FOCO (' + focused_widget_id + ')' if focused_widget_id else '🌍 GLOBAL'}")
        logger.info(f"Orchestrator: Modo {'FOCO (' + focused_widget_id + ')' if focused_widget_id else 'GLOBAL'}")
        # 1. Recuperar contexto ligero del estado activo para inyectar en el prompt mediante el patrón Builder Modulares
        widgets = await self._get_widgets(session, workspace_id, archived=False)
        
        focused_kanban_tasks = await self._build_focused_kanban_tasks(session, focused_widget_id)
        tool_call_list = await self._generate_with_retry(
            user_prompt,
            widgets,
            focused_widget_id,
            chat_history,
            focused_kanban_tasks,
        )
        mutations = []

        for tool in tool_call_list.root:
            print(f"[ORCHESTRATOR] Tool: {type(tool).__name__} | widget_id={getattr(tool, 'widget_id', 'N/A')} | widget_name={getattr(tool, 'widget_name', 'N/A')}")
            
            # Fallback defensivo: Si estamos en modo FOCO y la herramienta no tiene destino, inyectar el ID enfocado
            if focused_widget_id and hasattr(tool, 'widget_id') and not getattr(tool, 'widget_id', None) and not getattr(tool, 'widget_name', None):
                tool.widget_id = focused_widget_id
                print(f"[ORCHESTRATOR] Fallback: Inyectado focused_widget_id={focused_widget_id}")
            
            # Convertir Markdown crudo de la IA a HTML solo para notas.
            if isinstance(tool, UpdateNoteContentTool) and isinstance(tool.content, str) and tool.content:
                tool.content = self._render_markdown_to_html(tool.content) or ""
            if isinstance(tool, ManageWidgetTool) and isinstance(tool.initial_content, str) and tool.initial_content:
                tool.initial_content = self._render_markdown_to_html(tool.initial_content) or ""
            if isinstance(tool, ManageKanbanTaskTool) and tool.description is not None:
                tool.description = self._render_markdown_to_html(tool.description)
            try:
                if isinstance(tool, ManageWidgetTool):
                    if tool.action == "create":
                        layout = self._build_widget_layout(tool.widget_type, viewport_center)
                        widget_config = (
                            {"content": tool.initial_content or "", "content_format": "html"}
                            if tool.widget_type == "notes"
                            else self._create_default_checklist_config()
                            if tool.widget_type == "checklist"
                            else self._create_default_clock_config()
                            if tool.widget_type == "clock"
                            else self._create_default_kanban_config()
                        )
                        default_name = (
                            "Nueva Nota"
                            if tool.widget_type == "notes"
                            else "Nueva Checklist"
                            if tool.widget_type == "checklist"
                            else "Nuevo Reloj"
                            if tool.widget_type == "clock"
                            else "Nuevo Kanban"
                        )
                        new_widget = Widget(
                            name=tool.widget_name or default_name,
                            type=tool.widget_type,
                            workspace_id=workspace_id,
                            config=widget_config,
                            layout=layout
                        )
                        session.add(new_widget)
                        await session.commit()
                        await session.refresh(new_widget)
                        mutations.append({
                            "operation": "CREATE",
                            "widget_id": str(new_widget.id),
                            "patch": {
                                "type": tool.widget_type,
                                "title": new_widget.name,
                                "config": new_widget.config,
                                "content": tool.initial_content or "",
                                "layout": new_widget.layout,
                            }
                        })

                    elif tool.action == "archive":
                        widgets = await self._get_widgets(session, workspace_id, archived=False)
                        if tool.apply_to_all:
                            for w in widgets:
                                if w.type == tool.widget_type:
                                    await archive_widget_record(w, session)
                            mutations.append({
                                "operation": "BULK_ARCHIVE",
                                "widget_id": "",
                                "patch": {"type": tool.widget_type}
                            })
                        else:
                            w = self._resolve_target(getattr(tool, 'widget_id', None), tool.widget_name, widgets)
                            w = await archive_widget_record(w, session)
                            mutations.append({
                                "operation": "ARCHIVE",
                                "widget_id": str(w.id),
                                "patch": {}
                            })

                    elif tool.action == "restore":
                        archived = await self._get_widgets(session, workspace_id, archived=True)
                        if tool.apply_to_all:
                            for w in archived:
                                if w.type == tool.widget_type:
                                    w.is_archived = False
                                    session.add(w)
                            await session.commit()
                            mutations.append({
                                "operation": "BULK_RESTORE",
                                "widget_id": "",
                                "patch": {"type": tool.widget_type}
                            })
                        else:
                            if getattr(tool, 'widget_id', None) or tool.widget_name:
                                try:
                                    w = self._resolve_target(getattr(tool, 'widget_id', None), tool.widget_name, archived)
                                except SemanticValidationError:
                                    if archived:
                                        w = archived[0]
                                    else:
                                        raise
                            else:
                                if not archived:
                                    raise SemanticValidationError("No hay elementos archivados para restaurar.")
                                w = archived[0]
                            
                            w.is_archived = False
                            session.add(w)
                            await session.commit()
                            await session.refresh(w)
                            mutations.append({
                                "operation": "RESTORE",
                                "widget_id": str(w.id),
                                "patch": {
                                    "type": w.type,
                                    "title": w.name,
                                    "config": w.config,
                                    "content": w.config.get("content", ""),
                                    "layout": w.layout
                                }
                            })

                elif isinstance(tool, RenameWidgetTool):
                    widgets = await self._get_widgets(session, workspace_id, archived=False)
                    w = self._resolve_target(getattr(tool, 'widget_id', None), tool.widget_name, widgets)
                    w.name = tool.new_name
                    session.add(w)
                    await session.commit()
                    mutations.append({
                        "operation": "UPDATE",
                        "widget_id": str(w.id),
                        "patch": {"title": tool.new_name}
                    })

                elif isinstance(tool, UpdateNoteContentTool):
                    widgets = await self._get_widgets(session, workspace_id, archived=False)
                    w = self._resolve_target(getattr(tool, 'widget_id', None), tool.widget_name, widgets)
                    
                    new_config = dict(w.config)
                    current_text = new_config.get("content", "")
                    
                    if tool.action == "clear":
                        new_text = ""
                    elif tool.action == "append":
                        new_text = current_text + "\n" + tool.content if current_text else tool.content
                    else:
                        new_text = tool.content
                        
                    new_config["content"] = new_text
                    w.config = new_config
                    session.add(w)
                    await session.commit()
                    
                    mutations.append({
                        "operation": "UPDATE",
                        "widget_id": str(w.id),
                        "patch": {"content": new_text}
                    })

                elif isinstance(tool, ManageKanbanColumnTool):
                    w = await self._get_widget_by_id(session, workspace_id, tool.widget_id, expected_type="kanban")
                    kanban_config = kanban_service.normalize_board_config(w.config)
                    columns = kanban_config["columns"]
                    column_order = kanban_config["columnOrder"]

                    if tool.action == "create":
                        if not tool.title or not tool.title.strip():
                            raise SemanticValidationError("Para crear una columna kanban se requiere un título.")
                        column_id = self._generate_kanban_column_id()
                        columns[column_id] = {
                            "id": column_id,
                            "title": tool.title.strip(),
                        }
                        column_order.append(column_id)
                    elif tool.action == "rename":
                        if not tool.column_id or tool.column_id not in columns:
                            raise SemanticValidationError("La columna kanban objetivo no existe para renombrar.")
                        if not tool.title or not tool.title.strip():
                            raise SemanticValidationError("Para renombrar una columna kanban se requiere un título.")
                        columns[tool.column_id]["title"] = tool.title.strip()
                    elif tool.action == "delete":
                        if not tool.column_id or tool.column_id not in columns:
                            raise SemanticValidationError("La columna kanban objetivo no existe para borrar.")
                        await kanban_service.assert_column_can_be_deleted(session, str(w.id), tool.column_id)
                        del columns[tool.column_id]
                        kanban_config["columnOrder"] = [
                            column_id for column_id in column_order if column_id != tool.column_id
                        ]
                        if not kanban_config["columnOrder"]:
                            raise SemanticValidationError("Un tablero kanban debe conservar al menos una columna.")

                    w.config = kanban_config
                    session.add(w)
                    await session.commit()
                    await session.refresh(w)

                    mutations.append({
                        "operation": "UPDATE",
                        "widget_id": str(w.id),
                        "patch": {"config": w.config}
                    })

                elif isinstance(tool, ManageKanbanTaskTool):
                    w = await self._get_widget_by_id(session, workspace_id, tool.widget_id, expected_type="kanban")
                    kanban_config = kanban_service.normalize_board_config(w.config)
                    tags = self._build_kanban_tags(tool.tags)

                    if tool.action == "create":
                        target_column_id = tool.target_column_id or (kanban_config["columnOrder"][0] if kanban_config["columnOrder"] else None)
                        if not target_column_id or target_column_id not in kanban_config["columns"]:
                            raise SemanticValidationError("No se pudo resolver la columna destino para crear la tarea.")
                        task = await kanban_service.create_task(
                            session=session,
                            board_widget_id=str(w.id),
                            column_id=target_column_id,
                            title=tool.title or "Nueva tarea",
                            description=tool.description or "",
                            tags=tags,
                        )
                        mutations.append({
                            "operation": "KANBAN_TASK_CREATED",
                            "widget_id": str(w.id),
                            "patch": {"task": task.model_dump() if hasattr(task, "model_dump") else {
                                "id": task.id,
                                "workspace_id": task.workspace_id,
                                "board_widget_id": task.board_widget_id,
                                "column_id": task.column_id,
                                "title": task.title,
                                "description": task.description,
                                "due_date": task.due_date.isoformat() if task.due_date else None,
                                "tags": task.tags,
                                "position": task.position,
                                "created_at": task.created_at.isoformat(),
                                "updated_at": task.updated_at.isoformat(),
                            }}
                        })
                        continue
                    elif tool.action == "edit":
                        if not tool.task_id:
                            raise SemanticValidationError("La tarea kanban objetivo no existe para editar.")
                        task = await kanban_service.update_task(
                            session=session,
                            task_id=tool.task_id,
                            title=tool.title,
                            description=tool.description,
                            tags=tags,
                        )
                        mutations.append({
                            "operation": "KANBAN_TASK_UPDATED",
                            "widget_id": str(w.id),
                            "patch": {"task": {
                                "id": task.id,
                                "workspace_id": task.workspace_id,
                                "board_widget_id": task.board_widget_id,
                                "column_id": task.column_id,
                                "title": task.title,
                                "description": task.description,
                                "due_date": task.due_date.isoformat() if task.due_date else None,
                                "tags": task.tags,
                                "position": task.position,
                                "created_at": task.created_at.isoformat(),
                                "updated_at": task.updated_at.isoformat(),
                            }}
                        })
                        continue
                    elif tool.action == "move":
                        if not tool.task_id:
                            raise SemanticValidationError("La tarea kanban objetivo no existe para mover.")
                        if not tool.target_column_id or tool.target_column_id not in kanban_config["columns"]:
                            raise SemanticValidationError("La columna destino de la tarea kanban no existe.")
                        task = await kanban_service.move_task(
                            session=session,
                            task_id=tool.task_id,
                            target_column_id=tool.target_column_id,
                            target_index=10_000,
                        )
                        mutations.append({
                            "operation": "KANBAN_TASK_MOVED",
                            "widget_id": str(w.id),
                            "patch": {"task": {
                                "id": task.id,
                                "workspace_id": task.workspace_id,
                                "board_widget_id": task.board_widget_id,
                                "column_id": task.column_id,
                                "title": task.title,
                                "description": task.description,
                                "due_date": task.due_date.isoformat() if task.due_date else None,
                                "tags": task.tags,
                                "position": task.position,
                                "created_at": task.created_at.isoformat(),
                                "updated_at": task.updated_at.isoformat(),
                            }}
                        })
                        continue
                    elif tool.action == "delete":
                        if not tool.task_id:
                            raise SemanticValidationError("La tarea kanban objetivo no existe para borrar.")
                        await kanban_service.delete_task(session, tool.task_id)
                        mutations.append({
                            "operation": "KANBAN_TASK_DELETED",
                            "widget_id": str(w.id),
                            "patch": {"task_id": tool.task_id}
                        })
                        continue
            except SemanticValidationError as e:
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
