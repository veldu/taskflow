import json
import logging
import re
import uuid
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.db.models import WorkspaceCreationSession
from app.schemas.workspace_creation import (
    WorkspaceCreationBlueprint,
    WorkspaceCreationBuildResponse,
    WorkspaceCreationInterviewResult,
    WorkspaceCreationMessage,
    WorkspaceCreationSessionEnvelope,
    WorkspaceCreationSessionRead,
)
from app.services.workspace_creation_builder import build_workspace_from_blueprint

logger = logging.getLogger(__name__)

ACTIVE_SESSION_STATUSES = ("interviewing", "ready_to_build", "building", "failed")
CREATE_WITH_AI_MODEL_PATH = "mlx-community/Qwen2.5-14B-Instruct-4bit"
SUPPORTED_MODULE_TYPES = {
    "kanban",
    "notes",
    "checklist",
    "task_list",
    "tracker",
    "calendar",
}


def _utcnow() -> datetime:
    return datetime.utcnow()


def _build_initial_blueprint_draft() -> Dict[str, Any]:
    return {
        "seed_policy": {
            "include_example_tasks": True,
            "include_guidance_notes": True,
        },
        "modules": [],
    }


def _build_initial_system_message() -> Dict[str, str]:
    return {
        "id": str(uuid.uuid4()),
        "role": "system",
        "content": (
            "Create With AI is a guided conversation to design a workspace from scratch. "
            "I will ask proactive questions, shape the structure with you, and only build the workspace "
            "when there is enough context to make it genuinely useful."
        ),
    }


def _serialize_messages(raw_messages: Any) -> List[WorkspaceCreationMessage]:
    if not isinstance(raw_messages, list):
        return []

    messages: List[WorkspaceCreationMessage] = []
    for raw_message in raw_messages:
        if not isinstance(raw_message, dict):
            continue
        try:
            messages.append(WorkspaceCreationMessage.model_validate(raw_message))
        except Exception:
            continue
    return messages


def _make_session_read(session_record: WorkspaceCreationSession) -> WorkspaceCreationSessionRead:
    missing_info = [
        item for item in (session_record.missing_info_json or [])
        if isinstance(item, str) and item.strip()
    ]
    can_build = session_record.status == "ready_to_build" and len(missing_info) == 0
    return WorkspaceCreationSessionRead(
        id=str(session_record.id),
        status=session_record.status,
        messages=_serialize_messages(session_record.messages_json),
        blueprint_draft=session_record.blueprint_draft_json or _build_initial_blueprint_draft(),
        missing_info=missing_info,
        created_workspace_id=session_record.created_workspace_id,
        can_build=can_build,
        updated_at=session_record.updated_at,
    )


def _extract_json_object(text_response: str) -> str:
    text = text_response.strip()
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        return text[start:end + 1]
    return text


def _parse_interview_result(text_response: str) -> WorkspaceCreationInterviewResult:
    clean_text = _extract_json_object(text_response)
    try:
        payload = json.loads(clean_text)
    except json.JSONDecodeError as exc:
        raise ValueError(
            "Interview response is not valid JSON. "
            f"Raw response: {text_response}"
        ) from exc
    return WorkspaceCreationInterviewResult.model_validate(payload)


def _deep_merge(base: Any, patch: Any) -> Any:
    if isinstance(base, dict) and isinstance(patch, dict):
        merged = dict(base)
        for key, value in patch.items():
            merged[key] = _deep_merge(merged.get(key), value)
        return merged
    return patch


def _unique_strings(values: List[str]) -> List[str]:
    result: List[str] = []
    seen = set()
    for value in values:
        if not isinstance(value, str):
            continue
        clean_value = value.strip()
        if not clean_value:
            continue
        lowered = clean_value.lower()
        if lowered in seen:
            continue
        seen.add(lowered)
        result.append(clean_value)
    return result


def _default_layout_role_for_module(module_type: str) -> str:
    if module_type in {"kanban", "calendar"}:
        return "primary"
    if module_type in {"notes", "task_list"}:
        return "secondary"
    return "supporting"


def _default_name_for_module(module_type: str) -> str:
    if module_type == "kanban":
        return "Main Board"
    if module_type == "notes":
        return "Workspace Guide"
    if module_type == "checklist":
        return "Checklist"
    if module_type == "task_list":
        return "Task List"
    if module_type == "tracker":
        return "Tracker"
    if module_type == "calendar":
        return "Calendar"
    return "Module"


def _contains_any(text: str, candidates: List[str]) -> bool:
    lowered = text.lower()
    return any(candidate in lowered for candidate in candidates)


def _collect_user_text(messages: List[Dict[str, str]]) -> str:
    return "\n".join(
        message["content"]
        for message in messages
        if message.get("role") == "user" and isinstance(message.get("content"), str)
    )


def _extract_workspace_name_from_text(text: str) -> str:
    patterns = [
        r'(?:workspace name|space name|nombre del workspace|nombre del espacio)\s+(?:has to be|must be|should be|is|=|ser[áa]?|es)\s*["\']?([A-Za-z0-9 _-]{2,60})["\']?',
        r'(?:call it|called|ll[aá]malo|se llame)\s*["\']?([A-Za-z0-9 _-]{2,60})["\']?',
    ]
    for pattern in patterns:
        match = re.search(pattern, text, flags=re.IGNORECASE)
        if match:
            return match.group(1).strip().strip('"\'. ')
    return ""


def _infer_workspace_goal_from_text(text: str) -> str:
    cleaned = " ".join(text.split())
    if not cleaned:
        return ""

    patterns = [
        r'(?:goal|objetivo)\s*[:=]\s*(.+)',
        r'(?:i need|necesito)\s+(.+)',
        r'(?:quiero|i want)\s+(.+)',
    ]
    for pattern in patterns:
        match = re.search(pattern, cleaned, flags=re.IGNORECASE)
        if match:
            return match.group(1).strip()
    return cleaned[:260].strip()


def _infer_seed_policy_from_text(seed_policy: Dict[str, Any], text: str) -> Dict[str, bool]:
    normalized = dict(seed_policy)
    lowered = text.lower()
    if _contains_any(lowered, ["no i don't want", "i dont want", "don't include example", "do not include example", "sin tareas de ejemplo", "no quiero ejemplos"]):
        normalized["include_example_tasks"] = False
    if _contains_any(lowered, ["no guidance notes", "without guidance notes", "sin notas guía", "sin notas guia"]):
        normalized["include_guidance_notes"] = False
    if _contains_any(lowered, ["include example", "with example tasks", "quiero ejemplos", "incluye tareas de ejemplo"]):
        normalized["include_example_tasks"] = True
    if _contains_any(lowered, ["include guidance notes", "with guidance notes", "incluye notas guía", "incluye notas guia"]):
        normalized["include_guidance_notes"] = True

    if re.search(r"\b(no|nah|nope)\b", lowered) and re.search(r"\b(start|build|go ahead|continue|seguir|empieza|construye)\b", lowered):
        normalized["include_example_tasks"] = False
        normalized["include_guidance_notes"] = False

    return {
        "include_example_tasks": bool(normalized.get("include_example_tasks", True)),
        "include_guidance_notes": bool(normalized.get("include_guidance_notes", True)),
    }


def _build_software_kanban_payload(include_example_tasks: bool) -> Dict[str, Any]:
    payload = {
        "columns": [
            {"title": "Ready for Dev", "kind": "pending"},
            {"title": "In Progress", "kind": "active"},
            {"title": "Review", "kind": "active"},
            {"title": "QA", "kind": "active"},
            {"title": "Done", "kind": "done"},
        ],
        "tasks": [],
    }
    if include_example_tasks:
        payload["tasks"] = [
            {"title": "Set up repositories and base project structure", "description": "Prepare the repositories and working conventions.", "column_name": "Ready for Dev"},
            {"title": "Implement the first end-to-end vertical slice", "description": "Start with the smallest useful product flow.", "column_name": "Ready for Dev"},
            {"title": "Define testing and traceability criteria", "description": "Decide how each change will be validated and tracked.", "column_name": "QA"},
        ]
    return payload


def _build_discovery_kanban_payload(include_example_tasks: bool) -> Dict[str, Any]:
    payload = {
        "columns": [
            {"title": "Research", "kind": "pending"},
            {"title": "Requirements", "kind": "active"},
            {"title": "Design", "kind": "active"},
            {"title": "Ready for Dev", "kind": "done"},
        ],
        "tasks": [],
    }
    if include_example_tasks:
        payload["tasks"] = [
            {"title": "Define the core product scope", "description": "Capture the main jobs, users and boundaries.", "column_name": "Requirements"},
            {"title": "Outline the first release requirements", "description": "Turn the product idea into concrete deliverables.", "column_name": "Requirements"},
            {"title": "Design the first key user flows", "description": "Clarify interaction structure before implementation.", "column_name": "Design"},
        ]
    return payload


def _build_default_modules_from_text(text: str, include_example_tasks: bool, include_guidance_notes: bool) -> List[Dict[str, Any]]:
    modules: List[Dict[str, Any]] = []
    lowered = text.lower()
    is_software_project = _contains_any(
        lowered,
        ["software", "app", "jira", "requirements", "repositor", "repository", "development", "desarrollo", "testing", "traceability", "trazabilidad"],
    )

    if is_software_project or _contains_any(lowered, ["kanban", "board", "workflow", "sprint", "tasks"]):
        modules.append({
            "module_type": "kanban",
            "name": "Product Discovery",
            "purpose": "Organize requirements and design before implementation.",
            "layout_role": "primary",
            "payload": _build_discovery_kanban_payload(include_example_tasks),
        })
        modules.append({
            "module_type": "kanban",
            "name": "Delivery Board",
            "purpose": "Track implementation work from ready to done.",
            "layout_role": "primary",
            "payload": _build_software_kanban_payload(include_example_tasks),
        })

    if is_software_project or _contains_any(lowered, ["requirements", "docs", "documentation", "spec", "design", "notes", "guía", "guide"]):
        notes_sections = []
        if include_guidance_notes:
            notes_sections = [
                {
                    "heading": "Workspace Intent",
                    "body_markdown": "Use this space to keep requirements, design decisions and implementation tracking aligned in one place.",
                },
                {
                    "heading": "Suggested Flow",
                    "body_markdown": "Start with requirements, move to design, prepare implementation, then review and test each delivery increment.",
                },
            ]
        modules.append({
            "module_type": "notes",
            "name": "Project Guide",
            "purpose": "Reference notes for scope, design and workflow decisions.",
            "layout_role": "secondary",
            "payload": {"sections": notes_sections},
        })

    if is_software_project or _contains_any(lowered, ["list", "overview", "traceability", "trazabilidad"]):
        modules.append({
            "module_type": "task_list",
            "name": "Execution List",
            "purpose": "See the active work in a compact list view.",
            "layout_role": "secondary",
            "payload": {"sort": "due_date_asc", "filters": {}, "linked_module_name": "Delivery Board"},
        })

    if _contains_any(lowered, ["calendar", "deadline", "schedule", "planning", "timeline", "roadmap"]):
        modules.append({
            "module_type": "calendar",
            "name": "Planning Calendar",
            "purpose": "Review planning and deadlines over time.",
            "layout_role": "supporting",
            "payload": {"initial_view": "week", "visible_layers": ["events", "deadlines", "planned", "tracked", "epics"], "show_weekends": True},
        })

    if _contains_any(lowered, ["focus", "tracker", "time tracking", "seguimiento", "time"]):
        modules.append({
            "module_type": "tracker",
            "name": "Focus Tracker",
            "purpose": "Support focused execution sessions.",
            "layout_role": "supporting",
            "payload": {},
        })

    return modules


def _merge_default_modules(
    existing_modules: List[Dict[str, Any]],
    inferred_modules: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    merged = list(existing_modules)
    existing_types = {
        module.get("module_type")
        for module in existing_modules
        if isinstance(module, dict)
    }
    for module in inferred_modules:
        module_type = module.get("module_type")
        if module_type in existing_types:
            continue
        existing_types.add(module_type)
        merged.append(module)
    return merged


def _infer_heuristic_patch(
    current_draft: Dict[str, Any],
    transcript_messages: List[Dict[str, str]],
) -> Dict[str, Any]:
    user_text = _collect_user_text(transcript_messages)
    if not user_text.strip():
        return {}

    inferred_name = current_draft.get("workspace_name") or _extract_workspace_name_from_text(user_text)
    inferred_goal = current_draft.get("workspace_goal") or _infer_workspace_goal_from_text(user_text)
    inferred_seed_policy = _infer_seed_policy_from_text(current_draft.get("seed_policy", {}), user_text)
    inferred_modules = _build_default_modules_from_text(
        user_text,
        inferred_seed_policy["include_example_tasks"],
        inferred_seed_policy["include_guidance_notes"],
    )

    return {
        "workspace_name": inferred_name,
        "workspace_goal": inferred_goal,
        "seed_policy": inferred_seed_policy,
        "modules": _merge_default_modules(current_draft.get("modules", []), inferred_modules),
    }


def _user_signaled_build_intent(text: str) -> bool:
    lowered = text.lower().strip()
    return _contains_any(
        lowered,
        ["start", "build", "create it", "go ahead", "continue", "empieza", "construye", "crealo", "créalo", "dale"],
    )


def _build_ready_summary(draft: Dict[str, Any]) -> str:
    module_names = [module["name"] for module in draft.get("modules", []) if isinstance(module, dict) and module.get("name")]
    if module_names:
        return (
            f"I already have enough context to create {draft.get('workspace_name') or 'this workspace'}. "
            f"I'll start from {', '.join(module_names[:3])}. "
            "If you want me to create it now, just tell me to build it and I'll start."
        )
    return "I already have enough context to build the workspace. If you want me to create it now, just tell me to build it."


def _sanitize_missing_info_for_ui(missing_info: List[str]) -> List[str]:
    sanitized: List[str] = []
    for item in missing_info:
        if not isinstance(item, str):
            continue
        clean_item = item.strip()
        if not clean_item:
            continue
        if "." in clean_item or "_" in clean_item:
            continue
        sanitized.append(clean_item)
    return _unique_strings(sanitized)


def _normalize_blueprint_draft(raw_draft: Any) -> Dict[str, Any]:
    draft = raw_draft if isinstance(raw_draft, dict) else {}
    raw_seed_policy = draft.get("seed_policy") if isinstance(draft.get("seed_policy"), dict) else {}
    normalized_modules: List[Dict[str, Any]] = []

    raw_modules = draft.get("modules")
    if isinstance(raw_modules, list):
        for raw_module in raw_modules:
            if not isinstance(raw_module, dict):
                continue
            module_type = raw_module.get("module_type")
            if not isinstance(module_type, str) or not module_type.strip():
                continue
            clean_module_type = module_type.strip()
            normalized_modules.append({
                "module_type": clean_module_type,
                "name": (
                    raw_module.get("name").strip()
                    if isinstance(raw_module.get("name"), str) and raw_module.get("name").strip()
                    else _default_name_for_module(clean_module_type)
                ),
                "purpose": (
                    raw_module.get("purpose").strip()
                    if isinstance(raw_module.get("purpose"), str) else ""
                ),
                "layout_role": (
                    raw_module.get("layout_role").strip()
                    if isinstance(raw_module.get("layout_role"), str) and raw_module.get("layout_role").strip()
                    else _default_layout_role_for_module(clean_module_type)
                ),
                "payload": raw_module.get("payload") if isinstance(raw_module.get("payload"), dict) else {},
            })

    return {
        "workspace_name": (
            draft.get("workspace_name").strip()
            if isinstance(draft.get("workspace_name"), str) else ""
        ),
        "workspace_goal": (
            " ".join(draft.get("workspace_goal").split())
            if isinstance(draft.get("workspace_goal"), str) else ""
        ),
        "seed_policy": {
            "include_example_tasks": bool(raw_seed_policy.get("include_example_tasks", True)),
            "include_guidance_notes": bool(raw_seed_policy.get("include_guidance_notes", True)),
        },
        "modules": normalized_modules,
    }


def _collect_blocking_missing_info(draft: Dict[str, Any]) -> List[str]:
    missing: List[str] = []
    if not draft.get("workspace_name"):
        missing.append("Tell me what you want to call the workspace.")
    if not draft.get("workspace_goal"):
        missing.append("Confirm the main purpose of the workspace.")

    modules = draft.get("modules", [])
    unsupported = [
        module["module_type"]
        for module in modules
        if module.get("module_type") not in SUPPORTED_MODULE_TYPES
    ]
    if unsupported:
        missing.append(
            "Replace unsupported modules before building: " + ", ".join(sorted(set(unsupported))) + "."
        )

    principal_modules = [
        module
        for module in modules
        if module.get("module_type") in {"kanban", "notes", "checklist", "task_list", "calendar"}
    ]
    if not principal_modules:
        missing.append("I still need at least one main workspace surface to build.")

    return missing


def _build_interview_system_prompt(draft: Dict[str, Any]) -> str:
    blueprint_json = json.dumps(draft, indent=2, ensure_ascii=False)
    return (
        "You are TaskFlow Create With AI, a proactive planning assistant for designing a workspace from scratch.\n"
        "Your job is to interview the user, gather the right context, and evolve a draft blueprint.\n"
        "You are not executing tools and you are not building the workspace yet.\n\n"
        "Supported modules in v1:\n"
        "- kanban: custom columns and optional example tasks\n"
        "- notes: guidance or reference notes, returned as markdown sections\n"
        "- checklist: simple item lists\n"
        "- task_list: optional filters and sorting, optionally linked to a kanban built in the same workspace\n"
        "- tracker: support widget only\n"
        "- calendar: initial view and visible layers only\n\n"
        "Not supported in v1 build:\n"
        "- clock\n"
        "- workflow_builder\n"
        "- events, planned blocks, tracked sessions\n"
        "- reusable workflows and automations\n\n"
        "Interview priorities:\n"
        "1. Clarify the user's goal and the kind of work they manage.\n"
        "2. Decide which internal modules are needed and which one is central, without asking the user to speak in internal schema terms.\n"
        "3. Ask whether they want content seeds or just structure.\n"
        "4. Ask only for information that materially improves the first version.\n"
        "5. Be specific and concise.\n\n"
        "Important UX rule:\n"
        "- Never ask the user to define raw blueprint fields, module ids, or internal schema names.\n"
        "- Translate natural language into the blueprint yourself.\n"
        "- If the user has already provided enough context, stop interviewing and mark the draft ready.\n\n"
        "Readiness rule:\n"
        "- ready_to_build only when the workspace has a clear name, a clear goal, at least one main module, and no blocking uncertainty.\n\n"
        "Current blueprint draft:\n"
        f"{blueprint_json}\n\n"
        "Return ONLY a JSON object with this exact shape:\n"
        "{\n"
        '  "assistant_message": "string",\n'
        '  "blueprint_patch": {},\n'
        '  "missing_info": ["string"],\n'
        '  "readiness": "needs_more_info" | "ready_to_build",\n'
        '  "reasoning_notes_internal": "string"\n'
        "}\n"
        "Do not use markdown fences."
    )


def _build_retry_message(error_message: str) -> str:
    return (
        "Your previous response was invalid.\n"
        f"Validation error: {error_message}\n\n"
        "Please correct it and respond ONLY with the raw JSON object."
    )


async def _generate_interview_result(
    draft: Dict[str, Any],
    transcript_messages: List[Dict[str, str]],
) -> WorkspaceCreationInterviewResult:
    from app.engine.mlx_engine import engine

    messages = [{"role": "system", "content": _build_interview_system_prompt(draft)}]
    for message in transcript_messages:
        if message["role"] == "system":
            messages.append({"role": "assistant", "content": message["content"]})
        else:
            messages.append(message)

    try:
        response_text = await engine.generate_response(
            messages,
            max_tokens=2048,
            temperature=0.2,
            model_path=CREATE_WITH_AI_MODEL_PATH,
        )
        return _parse_interview_result(response_text)
    except Exception as exc:
        logger.warning("Workspace creation interview validation failed: %s", exc)
        retry_messages = list(messages)
        retry_messages.append({"role": "user", "content": _build_retry_message(str(exc))})
        response_text = await engine.generate_response(
            retry_messages,
            max_tokens=2048,
            temperature=0.1,
            model_path=CREATE_WITH_AI_MODEL_PATH,
        )
        return _parse_interview_result(response_text)


async def _get_session_or_raise(
    session: AsyncSession,
    session_id: str,
) -> WorkspaceCreationSession:
    session_record = await session.get(WorkspaceCreationSession, session_id)
    if session_record is None:
        raise ValueError("Workspace creation session not found.")
    return session_record


async def get_or_create_active_session(
    session: AsyncSession,
) -> WorkspaceCreationSessionEnvelope:
    statement = (
        select(WorkspaceCreationSession)
        .where(WorkspaceCreationSession.status.in_(ACTIVE_SESSION_STATUSES))
        .order_by(WorkspaceCreationSession.updated_at.desc(), WorkspaceCreationSession.created_at.desc())
    )
    result = await session.execute(statement)
    active_session = result.scalars().first()

    if active_session is None:
        now = _utcnow()
        active_session = WorkspaceCreationSession(
            status="interviewing",
            messages_json=[_build_initial_system_message()],
            blueprint_draft_json=_build_initial_blueprint_draft(),
            missing_info_json=[
                "Define a clear workspace name.",
                "Explain the main goal of the workspace.",
                "Choose at least one module for the workspace.",
            ],
            created_at=now,
            updated_at=now,
        )
        session.add(active_session)
        await session.commit()
        await session.refresh(active_session)

    return WorkspaceCreationSessionEnvelope(
        status="success",
        session=_make_session_read(active_session),
    )


async def discard_session(
    session: AsyncSession,
    session_id: str,
) -> WorkspaceCreationSessionEnvelope:
    session_record = await _get_session_or_raise(session, session_id)
    session_record.status = "discarded"
    session_record.updated_at = _utcnow()
    session.add(session_record)
    await session.commit()
    await session.refresh(session_record)
    return WorkspaceCreationSessionEnvelope(
        status="success",
        session=_make_session_read(session_record),
    )


async def process_user_message(
    session: AsyncSession,
    session_id: str,
    content: str,
) -> WorkspaceCreationSessionEnvelope:
    session_record = await _get_session_or_raise(session, session_id)
    if session_record.status in {"completed", "discarded"}:
        return WorkspaceCreationSessionEnvelope(
            status="error",
            session=_make_session_read(session_record),
            error_message="This workspace creation session is already closed.",
        )

    user_content = content.strip()
    if not user_content:
        return WorkspaceCreationSessionEnvelope(
            status="error",
            session=_make_session_read(session_record),
            error_message="Write a message before sending it.",
        )

    current_messages = list(session_record.messages_json or [])
    current_messages.append({
        "id": str(uuid.uuid4()),
        "role": "user",
        "content": user_content,
    })

    normalized_draft = _normalize_blueprint_draft(
        session_record.blueprint_draft_json or _build_initial_blueprint_draft()
    )
    transcript_messages = [
        {
            "role": message.get("role"),
            "content": message.get("content"),
        }
        for message in current_messages
        if isinstance(message, dict)
        and isinstance(message.get("role"), str)
        and isinstance(message.get("content"), str)
    ]
    heuristic_patch = _infer_heuristic_patch(normalized_draft, transcript_messages)
    interview_result = await _generate_interview_result(
        _deep_merge(normalized_draft, heuristic_patch),
        transcript_messages,
    )

    merged_draft = _deep_merge(normalized_draft, heuristic_patch)
    merged_draft = _deep_merge(merged_draft, interview_result.blueprint_patch or {})
    normalized_merged_draft = _normalize_blueprint_draft(merged_draft)
    blocking_missing_info = _collect_blocking_missing_info(normalized_merged_draft)
    combined_missing_info = _sanitize_missing_info_for_ui(blocking_missing_info + list(interview_result.missing_info))
    next_status = "ready_to_build" if len(blocking_missing_info) == 0 else "interviewing"
    assistant_message = interview_result.assistant_message.strip()
    if next_status == "ready_to_build":
        assistant_message = _build_ready_summary(normalized_merged_draft)
    elif "module" in assistant_message.lower():
        assistant_message = (
            "I still need one small clarification before building. "
            "Tell me the main purpose you want this workspace to cover, and I'll translate that into the right setup."
        )

    current_messages.append({
        "id": str(uuid.uuid4()),
        "role": "assistant",
        "content": assistant_message,
    })

    session_record.messages_json = current_messages
    session_record.blueprint_draft_json = normalized_merged_draft
    session_record.missing_info_json = [] if next_status == "ready_to_build" else combined_missing_info
    session_record.status = next_status
    session_record.updated_at = _utcnow()
    session.add(session_record)
    await session.commit()
    await session.refresh(session_record)

    return WorkspaceCreationSessionEnvelope(
        status="success",
        session=_make_session_read(session_record),
    )


def _validate_blueprint_for_build(draft: Dict[str, Any]) -> Tuple[Optional[WorkspaceCreationBlueprint], List[str]]:
    normalized_draft = _normalize_blueprint_draft(draft)
    missing_info = _collect_blocking_missing_info(normalized_draft)
    if missing_info:
        return None, missing_info

    try:
        blueprint = WorkspaceCreationBlueprint.model_validate(normalized_draft)
    except Exception:
        return None, ["The workspace draft is still inconsistent. Refine the conversation before building."]

    return blueprint, []


async def build_session_workspace(
    session: AsyncSession,
    session_id: str,
) -> WorkspaceCreationBuildResponse:
    session_record = await _get_session_or_raise(session, session_id)
    blueprint, missing_info = _validate_blueprint_for_build(
        session_record.blueprint_draft_json or _build_initial_blueprint_draft()
    )

    if blueprint is None:
        session_record.status = "failed"
        session_record.missing_info_json = _unique_strings(missing_info)
        session_record.updated_at = _utcnow()
        session.add(session_record)
        await session.commit()
        await session.refresh(session_record)
        return WorkspaceCreationBuildResponse(
            status="failed",
            session=_make_session_read(session_record),
            error_message="The workspace still needs a bit more definition before it can be built.",
        )

    session_record.status = "building"
    session_record.updated_at = _utcnow()
    session.add(session_record)
    await session.flush()

    try:
        workspace = await build_workspace_from_blueprint(session, blueprint)
    except Exception as exc:
        logger.exception("Workspace creation build failed: %s", exc)
        await session.rollback()
        failed_session = await session.get(WorkspaceCreationSession, session_id)
        if failed_session is not None:
            failed_session.status = "failed"
            failed_session.updated_at = _utcnow()
            session.add(failed_session)
            await session.commit()
            await session.refresh(failed_session)
            return WorkspaceCreationBuildResponse(
                status="failed",
                session=_make_session_read(failed_session),
                error_message="The workspace could not be built. You can adjust the plan and try again.",
            )
        raise

    completed_session = await session.get(WorkspaceCreationSession, session_id)
    if completed_session is None:
        raise ValueError("Workspace creation session disappeared during build.")

    completed_session.status = "completed"
    completed_session.created_workspace_id = workspace.id
    completed_session.missing_info_json = []
    completed_session.updated_at = _utcnow()
    session.add(completed_session)
    await session.commit()
    await session.refresh(completed_session)

    return WorkspaceCreationBuildResponse(
        status="completed",
        session=_make_session_read(completed_session),
        workspace=workspace,
    )
