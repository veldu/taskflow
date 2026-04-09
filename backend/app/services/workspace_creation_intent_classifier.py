import json
import logging
from typing import Any, Dict, Optional

from app.schemas.workspace_creation import WorkspaceCreationMessageIntentResult
from app.engine.mlx_engine import get_create_model_path, get_spotlight_model_path

logger = logging.getLogger(__name__)


def _extract_json_object(text_response: str) -> str:
    text = text_response.strip()
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        return text[start:end + 1]
    return text


def _parse_classifier_result(text_response: str) -> WorkspaceCreationMessageIntentResult:
    clean_text = _extract_json_object(text_response)
    try:
        payload = json.loads(clean_text)
    except json.JSONDecodeError as exc:
        raise ValueError(
            "Intent classifier response is not valid JSON. "
            f"Raw response: {text_response}"
        ) from exc
    for key in ("seed_examples_preference", "guidance_notes_preference"):
        if payload.get(key) in {None, "", "unspecified"}:
            payload[key] = "unchanged"
    return WorkspaceCreationMessageIntentResult.model_validate(payload)


def _build_classifier_prompt(
    *,
    session_status: str,
    latest_user_message: str,
    last_assistant_message: str,
    state_summary: Dict[str, Any],
) -> str:
    summary_json = json.dumps(state_summary, indent=2, ensure_ascii=False)
    return (
        "You classify the user's latest message inside TaskFlow Create With AI.\n"
        "This is a state-aware conversational intent classifier, not a freeform assistant.\n"
        "Work across languages and mixed-language messages. Focus on intent, not keywords.\n"
        "Allowed message_intent values:\n"
        "- provide_context\n"
        "- answer_followup\n"
        "- close_context\n"
        "- confirm_build\n"
        "- request_changes\n"
        "- reject_proposal\n"
        "- preference_update\n"
        "- unclear\n\n"
        "Preference decisions must be one of: include, exclude, unchanged.\n"
        "Classify based on the session state and the user's latest message.\n"
        "Do not assume that short words like 'no' always mean the same thing. Use context.\n"
        "If the session is ready_to_build, distinguish confirmation from revision requests.\n"
        "If the session is interviewing, detect whether the user is closing the interview.\n"
        "should_trigger_build is only true when the message clearly confirms building now.\n"
        "requires_revision is true when the user is asking to change the proposal instead of building it.\n"
        "should_exit_interview is true ONLY when the user explicitly closes the interview "
        "(e.g. 'no more to add', 'that's it', 'let's go', 'proceed', 'nothing else', 'eso es todo', 'adelante'). "
        "It is NOT true just because the brief seems detailed or complete — the system will decide on its own when to stop asking.\n\n"
        f"Current session status: {session_status}\n"
        f"Last assistant message: {last_assistant_message or '(none)'}\n"
        f"Latest user message: {latest_user_message}\n\n"
        "Current compact state summary:\n"
        f"{summary_json}\n\n"
        "Return ONLY a JSON object with this exact shape:\n"
        "{\n"
        '  "message_intent": "provide_context" | "answer_followup" | "close_context" | "confirm_build" | "request_changes" | "reject_proposal" | "preference_update" | "unclear",\n'
        '  "confidence": 0.0,\n'
        '  "seed_examples_preference": "include" | "exclude" | "unchanged",\n'
        '  "guidance_notes_preference": "include" | "exclude" | "unchanged",\n'
        '  "should_exit_interview": false,\n'
        '  "should_trigger_build": false,\n'
        '  "requires_revision": false,\n'
        '  "language_hint": "string"\n'
        "}\n"
        "Do not use markdown fences."
    )


def _build_retry_message(error_message: str) -> str:
    return (
        "Your previous classifier response was invalid.\n"
        f"Validation error: {error_message}\n\n"
        "Please correct it and respond ONLY with the raw JSON object."
    )


async def classify_workspace_creation_user_intent(
    *,
    session_status: str,
    latest_user_message: str,
    last_assistant_message: Optional[str],
    state_summary: Dict[str, Any],
) -> WorkspaceCreationMessageIntentResult:
    from app.engine.mlx_engine import engine

    messages = [{
        "role": "system",
        "content": _build_classifier_prompt(
            session_status=session_status,
            latest_user_message=latest_user_message,
            last_assistant_message=last_assistant_message or "",
            state_summary=state_summary,
        ),
    }]

    try:
        response_text = await engine.generate_response_with_fallback(
            messages,
            max_tokens=256,
            temperature=0.05,
            primary_model_path=get_create_model_path(),
            fallback_model_path=get_spotlight_model_path(),
        )
        return _parse_classifier_result(response_text)
    except Exception as exc:
        logger.warning("Workspace creation intent classification failed: %s", exc)
        retry_messages = list(messages)
        retry_messages.append({
            "role": "user",
            "content": _build_retry_message(str(exc)),
        })
        response_text = await engine.generate_response_with_fallback(
            retry_messages,
            max_tokens=256,
            temperature=0.0,
            primary_model_path=get_create_model_path(),
            fallback_model_path=get_spotlight_model_path(),
        )
        return _parse_classifier_result(response_text)
