import json
import re
import logging
from typing import List, Dict, Any, Optional

from rapidfuzz import process, fuzz
import markdown
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.schemas.tools import (
    ToolCallList, ManageWidgetTool, RenameWidgetTool, UpdateNoteContentTool
)
from app.db.models import Widget
from app.engine.mlx_engine import engine
from app.engine import prompts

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
        chat_history: List[Dict[str, str]] = None
    ) -> ToolCallList:
        tools_schema = ToolCallList.model_json_schema()
        system_prompt = prompts.build_system_prompt(tools_schema, widgets, focused_widget_id, chat_history)
        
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
        
        tool_call_list = await self._generate_with_retry(user_prompt, widgets, focused_widget_id, chat_history)
        mutations = []

        for tool in tool_call_list.root:
            print(f"[ORCHESTRATOR] Tool: {type(tool).__name__} | widget_id={getattr(tool, 'widget_id', 'N/A')} | widget_name={getattr(tool, 'widget_name', 'N/A')}")
            
            # Fallback defensivo: Si estamos en modo FOCO y la herramienta no tiene destino, inyectar el ID enfocado
            if focused_widget_id and hasattr(tool, 'widget_id') and not getattr(tool, 'widget_id', None) and not getattr(tool, 'widget_name', None):
                tool.widget_id = focused_widget_id
                print(f"[ORCHESTRATOR] Fallback: Inyectado focused_widget_id={focused_widget_id}")
            
            # Convertir Markdown crudo de la IA a HTML para que TipTap lo renderice correctamente
            if hasattr(tool, "content") and isinstance(tool.content, str) and tool.content:
                tool.content = markdown.markdown(tool.content, extensions=['fenced_code', 'tables'])
            if hasattr(tool, "initial_content") and isinstance(tool.initial_content, str) and tool.initial_content:
                tool.initial_content = markdown.markdown(tool.initial_content, extensions=['fenced_code', 'tables'])
            try:
                if isinstance(tool, ManageWidgetTool):
                    if tool.action == "create":
                        layout = self._build_widget_layout(tool.widget_type, viewport_center)
                        new_widget = Widget(
                            name=tool.widget_name or "Nueva Nota",
                            type=tool.widget_type,
                            workspace_id=workspace_id,
                            config={"content": tool.initial_content or ""},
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
                                "content": tool.initial_content or "",
                                "layout": new_widget.layout,
                            }
                        })

                    elif tool.action == "archive":
                        widgets = await self._get_widgets(session, workspace_id, archived=False)
                        if tool.apply_to_all:
                            for w in widgets:
                                if w.type == tool.widget_type:
                                    w.is_archived = True
                                    session.add(w)
                            await session.commit()
                            mutations.append({
                                "operation": "BULK_ARCHIVE",
                                "widget_id": "",
                                "patch": {"type": tool.widget_type}
                            })
                        else:
                            w = self._resolve_target(getattr(tool, 'widget_id', None), tool.widget_name, widgets)
                            w.is_archived = True
                            session.add(w)
                            await session.commit()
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
            except SemanticValidationError as e:
                logger.warning(f"Herramienta ignorada por seguridad: {str(e)}")
                # Rompemos el bucle pero NO lanzamos la excepción.
                # Así devolvemos las mutaciones exitosas procesadas hasta ahora.
                break

        return {
            "status": "success" if mutations else "error",
            "mutations": mutations
        }

orchestrator = AIOrchestrator()
