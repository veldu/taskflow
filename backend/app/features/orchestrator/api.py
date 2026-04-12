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
            .limit(5)
        )
        history_db = result_history.scalars().all()
        chat_history = [
            {"user_prompt": h.user_prompt, "ai_action": h.ai_action}
            for h in reversed(history_db)
        ]
        
        # 2. El Orchestrator orquesta Inference + Validation + Self-Correction + DB Mutations + Fuzzy Match
        result = await orchestrator.process_user_intent(
            request.prompt,
            request.workspace_id,
            session,
            chat_history,
            request.focused_widget_id,
            request.viewport_center,
            request.user_timezone,
        )
        
        # 4. Guardar Historial
        mutations = result.get("mutations", [])
        
        if not mutations and result.get("status") == "error":
            return AIInputResponse(
                status="error",
                mutations=[],
                error_message="El elemento al que te refieres no está claro o no existe."
            )
            
        action_summary = f"Executed {len(mutations)} mutation(s)"
        if mutations:
            first_mut = mutations[0]
            op = first_mut.get("operation", "")
            patch = first_mut.get("patch", {})
            title = patch.get("title", first_mut.get("widget_id", "")[:8])
            action_summary = f"{op} '{title}'" + (" and more" if len(mutations) > 1 else "")
        
        new_history = ChatHistory(
            workspace_id=request.workspace_id,
            user_prompt=request.prompt,
            ai_action=action_summary
        )
        session.add(new_history)
        await session.commit()
            
        logger.info(f"AI Input Response ready: {result}")
        return AIInputResponse(status="success", mutations=mutations)
        
    except (CloudModeNotReadyError, CloudProviderRequestError):
        raise
    except Exception as e:
        logger.error(f"Internal AI Input Error: {str(e)}")
        raise HTTPException(status_code=500, detail="Fallo inesperado al procesar la intención con IA.")
