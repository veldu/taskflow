import json
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from typing import List, Dict, Any, Optional
import logging
from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.features.orchestrator.service import orchestrator, SemanticValidationError
from app.db.database import get_session
from app.db.models import ChatHistory
from app.llm.errors import CloudModeNotReadyError, CloudProviderRequestError

logger = logging.getLogger(__name__)

HISTORY_LIMIT = 5
# Campos de contenido masivo que no aportan nada útil al historial de conversación.
# "description" incluido porque ManageTaskTool y ManageCalendarEventTool pueden tener HTML extenso.
_LARGE_CONTENT_FIELDS = {"content", "initial_content", "description"}

router = APIRouter()

class AIInputRequest(BaseModel):
    prompt: str
    workspace_id: str
    focused_widget_id: Optional[str] = None
    viewport_center: Optional[Dict[str, float]] = None
    user_timezone: Optional[str] = None

class AIInputResponse(BaseModel):
    status: str
    mutations: List[Dict[str, Any]]
    error_message: Optional[str] = None
    ai_message: Optional[str] = None


def _compact_llm_response(raw: str, max_field_chars: int = 200) -> str:
    """Trunca campos de contenido masivo del JSON del LLM antes de guardarlo en historial.

    Retiene tool_name, widget_id, widget_name y campos operacionales cortos.
    Trunca content/initial_content que pueden ser KB de HTML.
    """
    try:
        calls = json.loads(raw)
        for call in calls:
            for field in _LARGE_CONTENT_FIELDS:
                if field in call and isinstance(call[field], str) and len(call[field]) > max_field_chars:
                    call[field] = call[field][:max_field_chars] + "…[truncated]"
        return json.dumps(calls, ensure_ascii=False)
    except Exception as e:
        logger.warning(f"_compact_llm_response: no se pudo compactar la respuesta del LLM: {e}")
        return raw


@router.post("/", response_model=AIInputResponse)
async def process_ai_input(
    request: AIInputRequest,
    session: AsyncSession = Depends(get_session)
):
    try:
        logger.info(f"AI Input POST received: '{request.prompt}' for workspace {request.workspace_id}")

        # 0. Recuperar historial de chat (Contexto)
        result_history = await session.execute(
            select(ChatHistory)
            .where(ChatHistory.workspace_id == request.workspace_id)
            .order_by(ChatHistory.created_at.desc())
            .limit(HISTORY_LIMIT)
        )
        history_db = result_history.scalars().all()
        chat_history = [
            {
                "user_prompt": h.user_prompt,
                "ai_action": h.ai_action,
                "assistant_response": h.assistant_response,
            }
            for h in reversed(history_db)
        ]

        # 1. El Orchestrator orquesta Inference + Validation + Self-Correction + DB Mutations + Fuzzy Match
        result = await orchestrator.process_user_intent(
            request.prompt,
            request.workspace_id,
            session,
            chat_history,
            request.focused_widget_id,
            request.viewport_center,
            request.user_timezone,
        )

        mutations = result.get("mutations", [])

        # 2. Guardar historial SIEMPRE — incluyendo queries con 0 mutaciones.
        # Esto es esencial para continuidad conversacional: el usuario puede preguntar algo
        # y luego pedir una acción basada en esa respuesta, y el LLM necesita el contexto.
        action_summary = f"Executed {len(mutations)} mutation(s)"
        if mutations:
            first_mut = mutations[0]
            op = first_mut.get("operation", "")
            patch = first_mut.get("patch", {})
            title = patch.get("title", first_mut.get("widget_id", "")[:8])
            action_summary = f"{op} '{title}'" + (" and more" if len(mutations) > 1 else "")

        raw_llm = result.get("llm_response") or ""
        session.add(ChatHistory(
            workspace_id=request.workspace_id,
            user_prompt=request.prompt,
            ai_action=action_summary,
            assistant_response=_compact_llm_response(raw_llm) if raw_llm else None,
        ))
        await session.commit()

        ai_message = result.get("ai_message")

        # 3. Devolver error si no hubo ni mutaciones ni respuesta conversacional
        if not mutations and not ai_message and result.get("status") == "error":
            return AIInputResponse(
                status="error",
                mutations=[],
                error_message="El elemento al que te refieres no está claro o no existe."
            )

        logger.info(f"AI Input Response ready: {result}")
        return AIInputResponse(status="success", mutations=mutations, ai_message=ai_message)

    except (CloudModeNotReadyError, CloudProviderRequestError):
        raise
    except Exception as e:
        logger.error(f"Internal AI Input Error: {str(e)}")
        raise HTTPException(status_code=500, detail="Fallo inesperado al procesar la intención con IA.")
