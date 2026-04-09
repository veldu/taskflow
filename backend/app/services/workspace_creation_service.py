from copy import deepcopy
import json
import logging
import re
import unicodedata
import uuid
from datetime import datetime
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.db.models import WorkspaceCreationSession
from app.schemas.workspace_creation import (
    WorkspaceCreationBlueprint,
    WorkspaceCreationBuildResponse,
    WorkspaceCreationContextChip,
    WorkspaceCreationInterviewResult,
    WorkspaceCreationLayeredDraft,
    WorkspaceCreationMessage,
    WorkspaceCreationMessageIntentResult,
    WorkspaceCreationPresentation,
    WorkspaceCreationProposalPreview,
    WorkspaceCreationProposalPreviewModule,
    WorkspaceCreationProposalPreviewSummary,
    WorkspaceCreationSessionEnvelope,
    WorkspaceCreationSessionRead,
    WorkspaceCreationStrategyResult,
)
from app.services.workspace_creation_intent_classifier import classify_workspace_creation_user_intent
from app.services.workspace_creation_builder import build_workspace_from_blueprint
from app.engine.mlx_engine import get_create_model_path, get_spotlight_model_path

logger = logging.getLogger(__name__)

ACTIVE_SESSION_STATUSES = ("interviewing", "ready_to_build", "building", "failed")
MAX_INTERVIEW_USER_TURNS = 3
SUPPORTED_MODULE_TYPES = {
    "kanban",
    "notes",
    "checklist",
    "task_list",
    "tracker",
    "calendar",
}
SUPPORTED_STRATEGY_PATTERNS = {
    "discovery_plus_delivery",
    "single_execution_flow",
    "client_pipeline",
    "software_product",
    "content_creation",
    "operations_sop",
    "research_project",
    "personal_productivity",
}
FALLBACK_STRATEGY_PATTERN = "single_execution_flow"
SPECIALIZED_ARCHETYPES = {
    "discovery_plus_delivery",
    "client_pipeline",
    "software_product",
    "content_creation",
    "operations_sop",
    "research_project",
    "personal_productivity",
}
WORK_TYPE_LABELS = {
    "product_software": "Product software",
    "client_pipeline": "Client pipeline",
}
ARCHETYPE_LABELS = {
    "discovery_plus_delivery": "Discovery + delivery",
    "single_execution_flow": "Single execution flow",
    "client_pipeline": "Client pipeline",
    "software_product": "Software product",
    "content_creation": "Content creation",
    "operations_sop": "Operations & SOPs",
    "research_project": "Research project",
    "personal_productivity": "Personal productivity",
}


def _utcnow() -> datetime:
    return datetime.utcnow()


async def _generate_create_surface_response(
    prompt: Any,
    *,
    max_tokens: int,
    temperature: float,
) -> str:
    from app.engine.mlx_engine import engine

    return await engine.generate_response_with_fallback(
        prompt,
        max_tokens=max_tokens,
        temperature=temperature,
        primary_model_path=get_create_model_path(),
        fallback_model_path=get_spotlight_model_path(),
    )


async def _release_create_model_after_request() -> None:
    create_model_path = get_create_model_path()
    spotlight_model_path = get_spotlight_model_path()
    if not create_model_path or create_model_path == spotlight_model_path:
        return

    from app.engine.mlx_engine import engine

    await engine.unload_model(create_model_path)


def _clamp_confidence(value: Any) -> float:
    try:
        numeric = float(value)
    except (TypeError, ValueError):
        numeric = 0.0
    return max(0.0, min(1.0, numeric))


def _normalize_text(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    return " ".join(value.split()).strip()


def _sanitize_string_list(values: Any) -> List[str]:
    if not isinstance(values, list):
        return []
    return _unique_strings([_normalize_text(value) for value in values if isinstance(value, str)])


def _normalize_text_key(value: Any) -> str:
    clean_value = _normalize_text(value).lower()
    if not clean_value:
        return ""
    return re.sub(r"[^a-z0-9]+", " ", clean_value).strip()


def _text_is_substantially_similar(left: Any, right: Any) -> bool:
    left_key = _normalize_text_key(left)
    right_key = _normalize_text_key(right)
    if not left_key or not right_key:
        return False
    if left_key == right_key:
        return True
    if min(len(left_key), len(right_key)) >= 20 and (left_key in right_key or right_key in left_key):
        return True
    return SequenceMatcher(None, left_key, right_key).ratio() >= 0.86


def _looks_like_low_signal_chip_value(value: Any) -> bool:
    clean_value = _normalize_text(value)
    if not clean_value:
        return True
    if len(clean_value) > 90:
        return True
    if clean_value.count(",") >= 2:
        return True
    return False


LOW_SIGNAL_ACKNOWLEDGEMENTS = {
    "ok",
    "okay",
    "vale",
    "bien",
    "perfect",
    "perfecto",
    "entendido",
    "understood",
    "got it",
    "sounds good",
    "de acuerdo",
}


def _is_low_signal_sentence(sentence: Any) -> bool:
    clean_sentence = _normalize_text(sentence)
    if not clean_sentence:
        return True

    sentence_key = _normalize_text_key(clean_sentence)
    if not sentence_key:
        return True
    if sentence_key in LOW_SIGNAL_ACKNOWLEDGEMENTS:
        return True
    if len(sentence_key.split()) <= 4 and sentence_key.startswith(("perfecto", "entendido", "got it", "sounds good", "de acuerdo")):
        return True
    if sentence_key in {"lets do it", "vamos a ello", "vamos con eso"}:
        return True
    return False


def _curate_supporting_lines(
    values: List[str],
    limit: int,
    avoid: Optional[List[str]] = None,
) -> List[str]:
    curated: List[str] = []
    avoid_values = avoid or []
    for value in values:
        clean_value = _normalize_text(value)
        if not clean_value or _is_low_signal_sentence(clean_value):
            continue
        if any(_text_is_substantially_similar(clean_value, existing) for existing in curated):
            continue
        if any(_text_is_substantially_similar(clean_value, blocked) for blocked in avoid_values):
            continue
        curated.append(clean_value)
        if len(curated) >= limit:
            break
    return curated


def _pick_generated_workspace_name(intent: Dict[str, Any]) -> str:
    goal_text = " ".join(filter(None, [
        _normalize_text(intent.get("workspace_goal")),
        _normalize_text(intent.get("primary_job")),
    ])).lower()
    work_type = _normalize_text(intent.get("work_type")).lower().replace(" ", "_")

    if not goal_text and not work_type and not bool(intent.get("needs_discovery")) and not bool(intent.get("needs_delivery")):
        return ""

    if work_type == "client_pipeline":
        return "Client Flow"
    if "support" in goal_text:
        return "Support Desk"
    if "market" in goal_text or "campaign" in goal_text or "content" in goal_text:
        return "Marketing Hub"
    if "sale" in goal_text or "lead" in goal_text or "pipeline" in goal_text:
        return "Sales Flow"
    if "freelance" in goal_text or "client" in goal_text:
        return "Client Desk"
    if "design" in goal_text:
        return "Design Flow"
    if "operation" in goal_text or re.search(r"\bops\b", goal_text):
        return "Ops Desk"
    if "product" in goal_text or "software" in goal_text or (
        bool(intent.get("needs_discovery")) and bool(intent.get("needs_delivery"))
    ):
        return "Product Flow"
    if "time" in goal_text or "focus" in goal_text:
        return "Focus Hub"
    if goal_text:
        return "Work Hub"
    return ""


def _normalize_seed_policy(raw_seed_policy: Any) -> Dict[str, bool]:
    seed_policy = raw_seed_policy if isinstance(raw_seed_policy, dict) else {}
    return {
        "include_example_tasks": bool(seed_policy.get("include_example_tasks", True)),
        "include_guidance_notes": bool(seed_policy.get("include_guidance_notes", True)),
    }


def _build_empty_blueprint(seed_policy: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    return _normalize_blueprint_draft({
        "workspace_name": "",
        "workspace_goal": "",
        "seed_policy": _normalize_seed_policy(seed_policy),
        "modules": [],
    })


def _build_initial_creation_draft() -> Dict[str, Any]:
    return WorkspaceCreationLayeredDraft(
        blueprint=_build_empty_blueprint(),
    ).model_dump()


def _build_initial_blueprint_draft() -> Dict[str, Any]:
    return _build_initial_creation_draft()


def _build_initial_system_message() -> Dict[str, str]:
    return {
        "id": str(uuid.uuid4()),
        "role": "system",
        "content": (
            "Create With AI is a workspace design consultation. "
            "I will understand the work, propose a structure in human terms, "
            "and only build the workspace once you confirm it."
        ),
    }


def _humanize_token(value: str) -> str:
    return " ".join(part.capitalize() for part in value.replace("-", " ").replace("_", " ").split())


def _format_work_type_label(work_type: str) -> str:
    clean_work_type = _normalize_text(work_type).lower().replace(" ", "_")
    if not clean_work_type:
        return ""
    return WORK_TYPE_LABELS.get(clean_work_type, _humanize_token(clean_work_type))


def _format_archetype_label(archetype: str) -> str:
    clean_archetype = _normalize_text(archetype).lower().replace(" ", "_")
    if not clean_archetype:
        return ""
    return ARCHETYPE_LABELS.get(clean_archetype, _humanize_token(clean_archetype))


def _normalize_work_type_chip_value(value: Any) -> str:
    clean_value = _normalize_text(value)
    if not clean_value:
        return ""
    return clean_value.lower().replace("-", " ").replace(" ", "_")


def _normalize_archetype_chip_value(value: Any) -> Optional[str]:
    clean_value = _normalize_text(value).lower().replace("-", " ").replace("_", " ")
    if not clean_value:
        return None

    normalized_value = clean_value.replace(" ", "_")
    if normalized_value in SUPPORTED_STRATEGY_PATTERNS:
        return normalized_value
    if "discovery" in clean_value and "delivery" in clean_value:
        return "discovery_plus_delivery"
    if "client" in clean_value and "pipeline" in clean_value:
        return "client_pipeline"
    if "single" in clean_value and ("execution" in clean_value or "flow" in clean_value):
        return "single_execution_flow"
    if "software" in clean_value and "product" in clean_value:
        return "software_product"
    if "content" in clean_value and ("creation" in clean_value or "editorial" in clean_value):
        return "content_creation"
    if "operations" in clean_value or "sop" in clean_value:
        return "operations_sop"
    if "research" in clean_value:
        return "research_project"
    if "personal" in clean_value or "productivity" in clean_value:
        return "personal_productivity"
    return None


def _append_context_chip(
    chips: List[WorkspaceCreationContextChip],
    chip_id: str,
    kind: str,
    label: str,
    value: str,
    editable: bool = True,
    removable: bool = True,
) -> None:
    clean_value = _normalize_text(value)
    if not clean_value:
        return
    chips.append(WorkspaceCreationContextChip(
        id=chip_id,
        kind=kind,
        label=label,
        value=clean_value,
        editable=editable,
        removable=removable,
    ))


def _build_context_chips(draft: Dict[str, Any]) -> List[WorkspaceCreationContextChip]:
    intent = draft.get("intent_profile", {})
    strategy = draft.get("strategy_synthesis", {})
    conversation_state = draft.get("conversation_state", {})
    preference_flags = conversation_state.get("preference_flags", {})
    seed_policy = intent.get("seed_policy", _normalize_seed_policy({}))
    chips: List[WorkspaceCreationContextChip] = []

    _append_context_chip(
        chips,
        "workspace_goal",
        "workspace_goal",
        "Outcome",
        intent.get("workspace_goal", ""),
    )
    _append_context_chip(
        chips,
        "work_type",
        "work_type",
        "Work type",
        _format_work_type_label(intent.get("work_type", "")),
    )
    primary_job = intent.get("primary_job", "")
    workspace_goal = intent.get("workspace_goal", "")
    if (
        primary_job
        and not _text_is_substantially_similar(primary_job, workspace_goal)
        and not _looks_like_low_signal_chip_value(primary_job)
    ):
        _append_context_chip(
            chips,
            "primary_job",
            "primary_job",
            "Role",
            primary_job,
        )

    for index, friction in enumerate(intent.get("frictions", [])):
        _append_context_chip(
            chips,
            "friction:%s" % index,
            "friction",
            "Friction",
            friction,
        )

    for index, actor in enumerate(intent.get("actors", [])):
        _append_context_chip(
            chips,
            "actor:%s" % index,
            "actor",
            "Actor",
            actor,
        )

    source_of_truth = strategy.get("source_of_truth") or intent.get("source_of_truth", "")
    _append_context_chip(
        chips,
        "source_of_truth",
        "source_of_truth",
        "Source of truth",
        source_of_truth,
    )

    if preference_flags.get("seed_examples") != "unspecified" or not seed_policy.get("include_example_tasks", True):
        _append_context_chip(
            chips,
            "preference:seed_examples",
            "preference",
            "Starter tasks",
            "Included" if seed_policy.get("include_example_tasks", True) else "Excluded",
        )

    if preference_flags.get("guidance_notes") != "unspecified" or not seed_policy.get("include_guidance_notes", True):
        _append_context_chip(
            chips,
            "preference:guidance_notes",
            "preference",
            "Guidance notes",
            "Included" if seed_policy.get("include_guidance_notes", True) else "Excluded",
        )

    _append_context_chip(
        chips,
        "archetype",
        "archetype",
        "Structure",
        _format_archetype_label(strategy.get("archetype", "") or ""),
    )

    return chips


def _get_last_assistant_message(messages: List[WorkspaceCreationMessage]) -> str:
    for message in reversed(messages):
        if message.role != "assistant":
            continue
        clean_content = _normalize_text(message.content)
        if clean_content and not _contains_internal_terms(clean_content):
            return clean_content
    return ""


def _split_text_into_sentences(text: str) -> List[str]:
    clean_text = _normalize_text(text)
    if not clean_text:
        return []
    parts = re.split(r'(?<=[.!?])\s+', clean_text)
    return [part.strip() for part in parts if part.strip()]


def _summarize_text_for_supporting_lines(text: str, limit: int = 2) -> List[str]:
    sentences = _curate_supporting_lines(_split_text_into_sentences(text), limit=limit)
    if sentences:
        return sentences
    clean_text = _normalize_text(text)
    if clean_text and not _is_low_signal_sentence(clean_text):
        return [clean_text]
    return []


def _build_compact_question_headline(sentence: str) -> str:
    clean_sentence = _normalize_text(sentence)
    lowered = clean_sentence.lower()
    if not clean_sentence:
        return ""
    if "day to day" in lowered or "daily" in lowered:
        return "How should it work day to day?"
    if lowered.startswith("how should the workspace") or lowered.startswith("how should this workspace"):
        return "How should it work?"
    if lowered.startswith("what matters most"):
        return "What matters most?"
    if lowered.startswith("where should"):
        return "Where should it live?"
    if lowered.startswith("who needs"):
        return "Who needs to use it?"
    return ""


def _build_short_question_headline(
    assistant_message: str,
    missing_info: List[str],
) -> str:
    primary_missing = missing_info[0].lower() if missing_info else ""
    if "main outcome" in primary_missing or "goal" in primary_missing:
        return "What should this support?"
    if "change" in primary_missing:
        return "What should I change?"
    if "organized day to day" in primary_missing or "flow" in primary_missing:
        return "How should it flow?"

    clean_message = _normalize_text(assistant_message)
    if clean_message:
        first_sentence = _curate_supporting_lines(_split_text_into_sentences(clean_message), limit=1)
        if first_sentence:
            if len(first_sentence[0]) <= 80:
                return first_sentence[0]
            compact_headline = _build_compact_question_headline(first_sentence[0])
            if compact_headline:
                return compact_headline

    return "Tell me a bit more."


def _build_question_presentation(
    messages: List[WorkspaceCreationMessage],
    missing_info: List[str],
) -> WorkspaceCreationPresentation:
    assistant_message = _get_last_assistant_message(messages)
    has_user_message = any(message.role == "user" for message in messages)
    if not assistant_message and not has_user_message and not missing_info:
        headline = "What are we organizing?"
        supporting_lines = ["Describe the kind of work this workspace should support."]
    else:
        headline = _build_short_question_headline(assistant_message, missing_info)
        supporting_lines = _summarize_text_for_supporting_lines(assistant_message, limit=2)
        supporting_lines.extend(_sanitize_missing_info_for_ui(missing_info))
        supporting_lines = _curate_supporting_lines(supporting_lines, limit=3, avoid=[headline])

        if not supporting_lines and missing_info:
            supporting_lines = _curate_supporting_lines(_sanitize_missing_info_for_ui(missing_info), limit=2, avoid=[headline])

    return WorkspaceCreationPresentation(
        mode="question",
        headline=headline,
        supporting_lines=supporting_lines,
    )


def _build_proposal_headline(archetype: str, intent: Dict[str, Any]) -> str:
    if archetype == "discovery_plus_delivery":
        return "Discovery and delivery, clearly split."
    if archetype == "client_pipeline":
        return "A client pipeline you can operate from."
    if archetype == "software_product":
        return "A sprint-and-backlog workspace."
    if archetype == "content_creation":
        return "An editorial system with a real pipeline."
    if archetype == "operations_sop":
        return "An ops workspace built for repeatable runs."
    if archetype == "research_project":
        return "A research workspace from collection to findings."
    if archetype == "personal_productivity":
        return "A personal system for focus and follow-through."
    return "One execution flow, kept simple."


def _build_proposal_presentation(draft: Dict[str, Any]) -> WorkspaceCreationPresentation:
    intent = draft.get("intent_profile", {})
    strategy = draft.get("strategy_synthesis", {})
    archetype = strategy.get("archetype") or FALLBACK_STRATEGY_PATTERN

    supporting_lines = _summarize_text_for_supporting_lines(strategy.get("user_proposal", ""), limit=2)
    supporting_lines.extend(_sanitize_string_list(strategy.get("structure_decisions"))[:3])
    if not supporting_lines:
        supporting_lines = _default_structure_decisions(archetype, intent)[:3]
    if not supporting_lines:
        source_of_truth = strategy.get("source_of_truth") or intent.get("source_of_truth") or _default_source_of_truth(intent)
        supporting_lines = [source_of_truth] if source_of_truth else []
    supporting_lines = _curate_supporting_lines(supporting_lines, limit=4, avoid=[_build_proposal_headline(archetype, intent)])

    return WorkspaceCreationPresentation(
        mode="proposal",
        headline=_build_proposal_headline(archetype, intent),
        supporting_lines=supporting_lines,
    )


def _preview_string_list(values: Any, limit: int = 4) -> List[str]:
    if not isinstance(values, list):
        return []
    return [item for item in _sanitize_string_list(values)[:limit]]


def _build_proposal_preview(draft: Dict[str, Any]) -> Optional[WorkspaceCreationProposalPreview]:
    freeze_state = draft.get("freeze_state", {})
    blueprint = _normalize_blueprint_draft(draft.get("blueprint"))
    if not freeze_state.get("validated") or not blueprint.get("modules"):
        return None

    preview_modules: List[WorkspaceCreationProposalPreviewModule] = []
    for raw_module in blueprint.get("modules", []):
        if not isinstance(raw_module, dict):
            continue

        module_type = raw_module.get("module_type")
        if module_type not in SUPPORTED_MODULE_TYPES:
            continue

        payload = raw_module.get("payload") if isinstance(raw_module.get("payload"), dict) else {}
        summary = WorkspaceCreationProposalPreviewSummary()

        if module_type == "kanban":
            summary.columns = _preview_string_list([
                column.get("title")
                for column in payload.get("columns", [])
                if isinstance(column, dict)
            ])
            summary.starter_tasks = _preview_string_list([
                task.get("title")
                for task in payload.get("tasks", [])
                if isinstance(task, dict)
            ])
        elif module_type == "checklist":
            summary.labels = _preview_string_list([
                item.get("label")
                for item in payload.get("items", [])
                if isinstance(item, dict)
            ])
        elif module_type == "notes":
            summary.headings = _preview_string_list([
                section.get("heading")
                for section in payload.get("sections", [])
                if isinstance(section, dict)
            ])
        elif module_type == "task_list":
            linked_module_name = payload.get("linked_module_name")
            sort = payload.get("sort")
            filters = payload.get("filters") if isinstance(payload.get("filters"), dict) else {}
            summary.linked_module_name = _normalize_text(linked_module_name) or None
            summary.sort = sort if sort in {"due_date_asc", "created_desc"} else None
            summary.filters = {
                key: value
                for key, value in {
                    "completion": filters.get("completion"),
                    "date": filters.get("date"),
                }.items()
                if isinstance(value, str) and value.strip()
            }
        elif module_type == "calendar":
            initial_view = payload.get("initial_view")
            summary.initial_view = initial_view if initial_view in {"day", "three_day", "week", "month"} else None
            summary.visible_layers = [
                layer
                for layer in payload.get("visible_layers", [])
                if layer in {"events", "deadlines", "planned", "tracked", "epics"}
            ][:5]
        elif module_type == "tracker":
            focus_note = _normalize_text(payload.get("focus_note"))
            summary.focusNote = focus_note or None

        preview_modules.append(WorkspaceCreationProposalPreviewModule(
            type=module_type,
            name=_normalize_text(raw_module.get("name")) or _default_name_for_module(module_type),
            purpose=_normalize_text(raw_module.get("purpose")),
            summary=summary,
        ))

    if not preview_modules:
        return None

    return WorkspaceCreationProposalPreview(modules=preview_modules)


def _build_session_presentation(
    session_status: str,
    draft: Dict[str, Any],
    messages: List[WorkspaceCreationMessage],
    missing_info: List[str],
) -> WorkspaceCreationPresentation:
    freeze_state = draft.get("freeze_state", {})
    strategy = draft.get("strategy_synthesis", {})
    if (
        session_status in {"ready_to_build", "completed", "building"}
        or (
            freeze_state.get("proposal_ready")
            and freeze_state.get("validated")
            and strategy.get("archetype")
        )
    ):
        return _build_proposal_presentation(draft)
    return _build_question_presentation(messages, missing_info)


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
    normalized_draft = _normalize_creation_draft(
        session_record.blueprint_draft_json or _build_initial_creation_draft()
    )
    messages = _serialize_messages(session_record.messages_json)
    return WorkspaceCreationSessionRead(
        id=str(session_record.id),
        status=session_record.status,
        messages=messages,
        blueprint_draft=normalized_draft,
        presentation=_build_session_presentation(session_record.status, normalized_draft, messages, missing_info),
        proposal_preview=_build_proposal_preview(normalized_draft),
        context_chips=_build_context_chips(normalized_draft),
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


def _parse_strategy_result(text_response: str) -> WorkspaceCreationStrategyResult:
    clean_text = _extract_json_object(text_response)
    try:
        payload = json.loads(clean_text)
    except json.JSONDecodeError as exc:
        raise ValueError(
            "Strategy response is not valid JSON. "
            f"Raw response: {text_response}"
        ) from exc
    return WorkspaceCreationStrategyResult.model_validate(payload)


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
        r'(?:for|para)\s+(?:my\s+|mi\s+)?(?:product|producto|app|workspace|espacio)\s+["\']?([A-Z][A-Za-z0-9_-]{1,59})["\']?',
        r'(?:product|producto)\s+["\']?([A-Z][A-Za-z0-9_-]{1,59})["\']?',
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


def _infer_primary_job_from_text(text: str) -> str:
    cleaned = _normalize_text(text)
    if not cleaned:
        return ""

    patterns = [
        r"(?:i am|i'm|soy|trabajo como)\s+([^,.!?:;]{3,80})",
        r"(?:for|para)\s+my\s+role\s+as\s+([^,.!?:;]{3,80})",
    ]
    for pattern in patterns:
        match = re.search(pattern, cleaned, flags=re.IGNORECASE)
        if match:
            candidate = _normalize_text(match.group(1))
            if candidate and not _looks_like_low_signal_chip_value(candidate):
                return candidate
    return ""


def _infer_obvious_intent_patch(
    current_intent: Dict[str, Any],
    transcript_messages: List[Dict[str, str]],
) -> Dict[str, Any]:
    user_text = _collect_user_text(transcript_messages)
    if not user_text.strip():
        return {}

    lowered_user_text = user_text.lower()
    needs_discovery = current_intent.get("needs_discovery", False) or bool(re.search(r"\bdiscovery\b", lowered_user_text))
    needs_delivery = current_intent.get("needs_delivery", False) or bool(re.search(r"\bdelivery\b", lowered_user_text))
    needs_traceability = current_intent.get("needs_traceability", False) or bool(
        re.search(r"\b(traceability|trazabilidad)\b", lowered_user_text)
    )
    needs_content_publishing = current_intent.get("needs_content_publishing", False) or bool(
        re.search(r"\b(publish|editorial|content calendar|blog|posts|campaign)\b", lowered_user_text)
    )
    needs_recurring_process = current_intent.get("needs_recurring_process", False) or bool(
        re.search(r"\b(onboarding|sop|recurring|handoff)\b", lowered_user_text)
    )
    needs_deadlines = current_intent.get("needs_deadlines", False) or bool(
        re.search(
            r"\b(deadline|due date|entrega|plazo|fecha l[ií]mite|fecha de entrega|vencimiento)\b",
            lowered_user_text,
        )
    )
    is_time_sensitive = current_intent.get("is_time_sensitive", False) or bool(
        re.search(
            r"\b(sprint|release|ciclo|publicar|schedule|publish date|lanzamiento|weekly|semanal)\b",
            lowered_user_text,
        )
    )
    is_billable = current_intent.get("is_billable", False) or bool(
        re.search(
            r"\b(billable|facturable|horas facturables|consultor|freelance|client hours|cobrar)\b",
            lowered_user_text,
        )
    )
    inferred_work_type = current_intent.get("work_type") or (
        "product_software" if needs_discovery and needs_delivery else ""
    )

    return {
        "workspace_name": current_intent.get("workspace_name") or _extract_workspace_name_from_text(user_text),
        "workspace_goal": current_intent.get("workspace_goal") or _infer_workspace_goal_from_text(user_text),
        "primary_job": current_intent.get("primary_job") or _infer_primary_job_from_text(user_text),
        "work_type": inferred_work_type,
        "needs_discovery": needs_discovery,
        "needs_delivery": needs_delivery,
        "needs_traceability": needs_traceability,
        "needs_content_publishing": needs_content_publishing,
        "needs_recurring_process": needs_recurring_process,
        "needs_deadlines": needs_deadlines,
        "is_time_sensitive": is_time_sensitive,
        "is_billable": is_billable,
    }


def _normalize_intent_profile(raw_intent: Any) -> Dict[str, Any]:
    intent = raw_intent if isinstance(raw_intent, dict) else {}
    normalized_seed_policy = _normalize_seed_policy(intent.get("seed_policy"))
    workspace_goal = _normalize_text(intent.get("workspace_goal"))
    primary_job = _normalize_text(intent.get("primary_job"))
    work_type = _normalize_text(intent.get("work_type"))
    workspace_name = _normalize_text(intent.get("workspace_name"))

    if not workspace_name:
        workspace_name = _pick_generated_workspace_name({
            "workspace_goal": workspace_goal,
            "primary_job": primary_job,
            "work_type": work_type,
            "needs_discovery": bool(intent.get("needs_discovery", False)),
            "needs_delivery": bool(intent.get("needs_delivery", False)),
        })

    actors = _sanitize_string_list(intent.get("actors"))
    # is_solo is derived: True only when no actors/team were ever mentioned
    is_solo = not bool(actors)

    return {
        "workspace_name": workspace_name,
        "workspace_goal": workspace_goal,
        "work_type": work_type,
        "primary_job": primary_job,
        "frictions": _sanitize_string_list(intent.get("frictions")),
        "actors": actors,
        "phases": _sanitize_string_list(intent.get("phases")),
        "source_of_truth": _normalize_text(intent.get("source_of_truth")),
        "detail_level": intent.get("detail_level") if intent.get("detail_level") in {"low", "medium", "high"} else "medium",
        "needs_planning": bool(intent.get("needs_planning", False)),
        "needs_time_tracking": bool(intent.get("needs_time_tracking", False)),
        "needs_traceability": bool(intent.get("needs_traceability", False)),
        "needs_discovery": bool(intent.get("needs_discovery", False)),
        "needs_delivery": bool(intent.get("needs_delivery", False)),
        "needs_content_publishing": bool(intent.get("needs_content_publishing", False)),
        "needs_recurring_process": bool(intent.get("needs_recurring_process", False)),
        "needs_deadlines": bool(intent.get("needs_deadlines", False)),
        "is_time_sensitive": bool(intent.get("is_time_sensitive", False)),
        "is_billable": bool(intent.get("is_billable", False)),
        "is_solo": is_solo,
        "signals": _sanitize_string_list(intent.get("signals")),
        "seed_policy": normalized_seed_policy,
    }


def _normalize_strategy_synthesis(raw_strategy: Any) -> Dict[str, Any]:
    strategy = raw_strategy if isinstance(raw_strategy, dict) else {}
    raw_archetype = strategy.get("archetype")
    archetype = raw_archetype.strip() if isinstance(raw_archetype, str) else None
    if archetype not in SUPPORTED_STRATEGY_PATTERNS:
        archetype = None

    return {
        "archetype": archetype,
        "confidence": _clamp_confidence(strategy.get("confidence")),
        "source_of_truth": _normalize_text(strategy.get("source_of_truth")),
        "strategic_rationale_internal": _normalize_text(strategy.get("strategic_rationale_internal")),
        "structure_decisions": _sanitize_string_list(strategy.get("structure_decisions")),
        "user_proposal": _normalize_text(strategy.get("user_proposal")),
        "blueprint_seed": _normalize_blueprint_draft(strategy.get("blueprint_seed")),
    }


def _normalize_freeze_state(raw_freeze_state: Any) -> Dict[str, Any]:
    freeze_state = raw_freeze_state if isinstance(raw_freeze_state, dict) else {}
    phase = freeze_state.get("phase") if freeze_state.get("phase") in {"interview", "strategy_synthesis", "freeze", "build"} else "interview"
    return {
        "proposal_ready": bool(freeze_state.get("proposal_ready", False)),
        "defaults_applied": bool(freeze_state.get("defaults_applied", False)),
        "validated": bool(freeze_state.get("validated", False)),
        "user_confirmed": bool(freeze_state.get("user_confirmed", False)),
        "phase": phase,
    }


def _normalize_conversation_state(raw_conversation_state: Any) -> Dict[str, Any]:
    conversation_state = raw_conversation_state if isinstance(raw_conversation_state, dict) else {}
    raw_preferences = conversation_state.get("preference_flags") if isinstance(conversation_state.get("preference_flags"), dict) else {}
    seed_examples = raw_preferences.get("seed_examples")
    guidance_notes = raw_preferences.get("guidance_notes")
    return {
        "last_user_intent": conversation_state.get("last_user_intent")
        if conversation_state.get("last_user_intent") in {
            "provide_context",
            "answer_followup",
            "close_context",
            "confirm_build",
            "request_changes",
            "reject_proposal",
            "preference_update",
            "unclear",
        }
        else "unclear",
        "last_classifier_confidence": _clamp_confidence(conversation_state.get("last_classifier_confidence")),
        "last_language_hint": _normalize_text(conversation_state.get("last_language_hint")),
        "preference_flags": {
            "seed_examples": seed_examples if seed_examples in {"include", "exclude", "unspecified"} else "unspecified",
            "guidance_notes": guidance_notes if guidance_notes in {"include", "exclude", "unspecified"} else "unspecified",
        },
        "interview_closed_by_user": bool(conversation_state.get("interview_closed_by_user", False)),
        "proposal_revision_requested": bool(conversation_state.get("proposal_revision_requested", False)),
        "build_confirmed": bool(conversation_state.get("build_confirmed", False)),
        "last_next_action": conversation_state.get("last_next_action")
        if conversation_state.get("last_next_action") in {"none", "start_build", "proposal_ready", "needs_revision"}
        else "none",
    }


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
                    _normalize_text(raw_module.get("purpose"))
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
        "workspace_name": _normalize_text(draft.get("workspace_name")),
        "workspace_goal": _normalize_text(draft.get("workspace_goal")),
        "seed_policy": _normalize_seed_policy(raw_seed_policy),
        "modules": normalized_modules,
    }


def _derive_intent_from_legacy_blueprint(blueprint: Dict[str, Any]) -> Dict[str, Any]:
    module_types = [
        module.get("module_type")
        for module in blueprint.get("modules", [])
        if isinstance(module, dict)
    ]
    signals: List[str] = []
    if "calendar" in module_types:
        signals.append("planning")
    if "tracker" in module_types:
        signals.append("time_tracking")
    if any(module_type == "kanban" for module_type in module_types):
        signals.append("delivery")
    if sum(1 for module_type in module_types if module_type == "kanban") > 1:
        signals.extend(["discovery", "delivery"])

    return _normalize_intent_profile({
        "workspace_name": blueprint.get("workspace_name"),
        "workspace_goal": blueprint.get("workspace_goal"),
        "signals": signals,
        "needs_planning": "calendar" in module_types,
        "needs_time_tracking": "tracker" in module_types,
        "needs_discovery": sum(1 for module_type in module_types if module_type == "kanban") > 1,
        "needs_delivery": any(module_type in {"kanban", "task_list"} for module_type in module_types),
        "seed_policy": blueprint.get("seed_policy"),
    })


def _normalize_creation_draft(raw_draft: Any) -> Dict[str, Any]:
    draft = raw_draft if isinstance(raw_draft, dict) else {}
    layered_keys = {"intent_profile", "strategy_synthesis", "blueprint", "freeze_state", "conversation_state"}
    if layered_keys.intersection(draft.keys()):
        raw_excluded = draft.get("user_excluded_module_types")
        user_excluded = [s for s in raw_excluded if isinstance(s, str)] if isinstance(raw_excluded, list) else []
        return {
            "intent_profile": _normalize_intent_profile(draft.get("intent_profile")),
            "strategy_synthesis": _normalize_strategy_synthesis(draft.get("strategy_synthesis")),
            "blueprint": _normalize_blueprint_draft(draft.get("blueprint")),
            "freeze_state": _normalize_freeze_state(draft.get("freeze_state")),
            "conversation_state": _normalize_conversation_state(draft.get("conversation_state")),
            "user_excluded_module_types": user_excluded,
        }

    legacy_blueprint = _normalize_blueprint_draft(draft)
    legacy_missing = _collect_blueprint_blocking_missing_info(legacy_blueprint)
    validated = False
    if not legacy_missing:
        try:
            WorkspaceCreationBlueprint.model_validate(legacy_blueprint)
            validated = True
        except Exception:
            validated = False

    return {
        "intent_profile": _derive_intent_from_legacy_blueprint(legacy_blueprint),
        "strategy_synthesis": _normalize_strategy_synthesis({}),
        "blueprint": legacy_blueprint,
        "freeze_state": _normalize_freeze_state({
            "proposal_ready": validated,
            "defaults_applied": validated,
            "validated": validated,
            "user_confirmed": False,
            "phase": "freeze" if validated else "interview",
        }),
        "conversation_state": _normalize_conversation_state({}),
        "user_excluded_module_types": [],
    }


def _collect_intent_missing_info(intent: Dict[str, Any]) -> List[str]:
    missing: List[str] = []
    if not intent.get("workspace_goal"):
        missing.append("Tell me the main outcome this workspace should support day to day.")
    return missing


def _collect_blueprint_blocking_missing_info(draft: Dict[str, Any]) -> List[str]:
    missing: List[str] = []
    if not draft.get("workspace_goal"):
        missing.append("Tell me the main outcome this workspace should support day to day.")

    modules = draft.get("modules", [])
    unsupported = [
        module["module_type"]
        for module in modules
        if module.get("module_type") not in SUPPORTED_MODULE_TYPES
    ]
    if unsupported:
        missing.append("The proposed structure still contains unsupported parts.")

    principal_modules = [
        module
        for module in modules
        if module.get("module_type") in {"kanban", "notes", "checklist", "task_list", "calendar"}
    ]
    if not principal_modules:
        missing.append("I still need one main workspace surface before building.")

    return missing


def _intent_has_strategy_minimum(intent: Dict[str, Any]) -> bool:
    return bool(intent.get("workspace_goal"))


def _count_user_turns(transcript_messages: List[Dict[str, str]]) -> int:
    return sum(1 for message in transcript_messages if message.get("role") == "user")


def _intent_has_rich_strategy_signals(intent: Dict[str, Any]) -> bool:
    signals = 0
    if intent.get("needs_discovery") and intent.get("needs_delivery"):
        signals += 1
    if intent.get("needs_traceability"):
        signals += 1
    if intent.get("work_type"):
        signals += 1
    if intent.get("actors"):
        signals += 1
    if len(intent.get("phases", [])) >= 2:
        signals += 1
    return signals >= 2


def _should_force_strategy_synthesis(
    intent: Dict[str, Any],
    transcript_messages: List[Dict[str, str]],
) -> bool:
    if not _intent_has_strategy_minimum(intent):
        return False

    user_turn_count = _count_user_turns(transcript_messages)
    if user_turn_count >= MAX_INTERVIEW_USER_TURNS:
        return True

    if user_turn_count >= 1 and intent.get("workspace_name") and _intent_has_rich_strategy_signals(intent):
        return True

    return user_turn_count >= 2 and _intent_has_rich_strategy_signals(intent)


def _contains_internal_terms(text: str) -> bool:
    lowered = text.lower()
    return any(
        term in lowered
        for term in ["widget", "widgets", "module", "modules", "schema", "json", "blueprint", "field", "payload"]
    )


def _sanitize_missing_info_for_ui(missing_info: List[str]) -> List[str]:
    sanitized: List[str] = []
    for item in missing_info:
        if not isinstance(item, str):
            continue
        clean_item = item.strip()
        if not clean_item:
            continue
        if "_" in clean_item:
            continue
        if re.search(r"\b[a-z0-9]+\.[a-z0-9_]+\b", clean_item.lower()):
            continue
        sanitized.append(clean_item)
    return _unique_strings(sanitized)


def _build_classification_state_summary(
    session_status: str,
    draft: Dict[str, Any],
) -> Dict[str, Any]:
    intent = draft.get("intent_profile", {})
    strategy = draft.get("strategy_synthesis", {})
    freeze_state = draft.get("freeze_state", {})
    conversation_state = draft.get("conversation_state", {})
    return {
        "session_status": session_status,
        "workspace_name": intent.get("workspace_name", ""),
        "workspace_goal": intent.get("workspace_goal", ""),
        "work_type": intent.get("work_type", ""),
        "current_archetype": strategy.get("archetype"),
        "proposal_ready": bool(freeze_state.get("proposal_ready", False)),
        "validated": bool(freeze_state.get("validated", False)),
        "last_user_intent": conversation_state.get("last_user_intent", "unclear"),
        "seed_examples_preference": conversation_state.get("preference_flags", {}).get("seed_examples", "unspecified"),
        "guidance_notes_preference": conversation_state.get("preference_flags", {}).get("guidance_notes", "unspecified"),
    }


def _apply_classifier_preferences(
    intent: Dict[str, Any],
    conversation_state: Dict[str, Any],
    classifier_result: WorkspaceCreationMessageIntentResult,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    next_intent = _normalize_intent_profile(intent)
    next_conversation_state = _normalize_conversation_state(conversation_state)
    next_seed_policy = dict(next_intent.get("seed_policy", _normalize_seed_policy({})))
    next_preference_flags = dict(next_conversation_state.get("preference_flags", {}))

    if classifier_result.seed_examples_preference == "include":
        next_seed_policy["include_example_tasks"] = True
        next_preference_flags["seed_examples"] = "include"
    elif classifier_result.seed_examples_preference == "exclude":
        next_seed_policy["include_example_tasks"] = False
        next_preference_flags["seed_examples"] = "exclude"

    if classifier_result.guidance_notes_preference == "include":
        next_seed_policy["include_guidance_notes"] = True
        next_preference_flags["guidance_notes"] = "include"
    elif classifier_result.guidance_notes_preference == "exclude":
        next_seed_policy["include_guidance_notes"] = False
        next_preference_flags["guidance_notes"] = "exclude"

    next_intent["seed_policy"] = _normalize_seed_policy(next_seed_policy)
    next_conversation_state["preference_flags"] = next_preference_flags
    next_conversation_state["last_user_intent"] = classifier_result.message_intent
    next_conversation_state["last_classifier_confidence"] = _clamp_confidence(classifier_result.confidence)
    next_conversation_state["last_language_hint"] = _normalize_text(classifier_result.language_hint)

    if classifier_result.should_exit_interview:
        next_conversation_state["interview_closed_by_user"] = True
    if classifier_result.requires_revision:
        next_conversation_state["proposal_revision_requested"] = True
    if classifier_result.should_trigger_build:
        next_conversation_state["build_confirmed"] = True

    return next_intent, _normalize_conversation_state(next_conversation_state)


def _build_follow_up_message(
    preferred_message: str,
    missing_info: List[str],
) -> str:
    cleaned_message = preferred_message.strip()
    if cleaned_message and not _contains_internal_terms(cleaned_message):
        return cleaned_message
    if missing_info:
        return missing_info[0]
    return (
        "Tell me a bit more about how the work needs to be organized day to day, "
        "and I'll turn that into a first workspace proposal."
    )


def _default_source_of_truth(intent: Dict[str, Any]) -> str:
    if intent.get("needs_discovery") and intent.get("needs_delivery"):
        return "Keep decisions in discovery and execution aligned inside the same workspace."
    if intent.get("work_type") == "client_pipeline":
        return "Keep the live pipeline as the operational source of truth."
    return "Keep the active workflow and key decisions aligned in this workspace."


def _default_structure_decisions(
    archetype: str,
    intent: Dict[str, Any],
) -> List[str]:
    if archetype == "discovery_plus_delivery":
        return [
            "Separate discovery work from delivery work.",
            "Use discovery outputs to feed the delivery flow.",
            "Keep an execution list linked to delivery for day-to-day visibility.",
        ]
    if archetype == "client_pipeline":
        return [
            "Use a single pipeline as the operational backbone.",
            "Track active items in a compact list for follow-up.",
        ]
    if archetype == "software_product":
        return [
            "Separate sprint execution from backlog refinement.",
            "Use a release checklist before every ship.",
            "Keep architecture decisions in the tech guide.",
        ]
    if archetype == "content_creation":
        return [
            "Move all content through a single pipeline from idea to published.",
            "Use the editorial calendar as the source of truth for publish dates.",
            "Capture style and tone rules in the content brief.",
        ]
    if archetype == "operations_sop":
        return [
            "Track each process run as a board item.",
            "Use the SOP checklist to enforce standard steps.",
            "Document exceptions and rule changes in the process guide.",
        ]
    if archetype == "research_project":
        return [
            "Move research through collection → active → analysis stages.",
            "Record all findings in a dedicated notes space.",
            "Use the research checklist to track standard process steps.",
        ]
    if archetype == "personal_productivity":
        return [
            "Organize work by time horizon: Someday → This Week → Today.",
            "Use the focus tracker to see where time actually goes.",
            "Review goals and commitments weekly.",
        ]
    decisions = [
        "Use one main execution flow for the work.",
        "Keep reference guidance close to active execution.",
    ]
    if intent.get("needs_traceability"):
        decisions.append("Preserve a compact reference surface for traceability.")
    return decisions


def _build_user_proposal(archetype: str, intent: Dict[str, Any]) -> str:
    workspace_name = intent.get("workspace_name") or "this workspace"
    if archetype == "discovery_plus_delivery":
        return (
            f"I see two distinct layers in {workspace_name}: defining what needs to happen and executing delivery. "
            "I recommend separating that into a Product Discovery board and a Delivery board, with an Execution List "
            "and a guide to keep decisions and progress aligned. If this looks right, tell me to create it and I'll build it."
        )
    if archetype == "client_pipeline":
        return (
            f"The work in {workspace_name} looks like a live pipeline with clear business stages. "
            "I recommend a dedicated Client Pipeline, a compact follow-up list, and a guide so the operational flow stays clear. "
            "If this looks right, tell me to create it and I'll build it."
        )
    if archetype == "software_product":
        return (
            f"The work in {workspace_name} looks like a software product with sprints and a backlog. "
            "I recommend a Sprint Board for active sprint work, a Backlog to refine upcoming items, a Release Checklist "
            "to confirm all gates before shipping, and a Tech Guide to keep architecture decisions aligned. "
            "If this looks right, tell me to create it and I'll build it."
        )
    if archetype == "content_creation":
        return (
            f"The work in {workspace_name} looks like a content operation with a publishing cycle. "
            "I recommend a Content Pipeline to move ideas from draft to published, an Editorial Calendar for scheduling, "
            "and a Content Brief to keep style and tone consistent. "
            "If this looks right, tell me to create it and I'll build it."
        )
    if archetype == "operations_sop":
        return (
            f"The work in {workspace_name} looks like a recurring operations workflow with standard steps. "
            "I recommend a Process Board to track runs, an SOP Checklist to enforce standard steps, "
            "and a Process Guide for documentation and exceptions. "
            "If this looks right, tell me to create it and I'll build it."
        )
    if archetype == "research_project":
        return (
            f"The work in {workspace_name} looks like a research project with collection, analysis and findings phases. "
            "I recommend a Research Board to track tasks, a Findings notes space to capture conclusions, "
            "and a Research Checklist for your standard process steps. "
            "If this looks right, tell me to create it and I'll build it."
        )
    if archetype == "personal_productivity":
        return (
            f"The work in {workspace_name} looks like a personal productivity setup. "
            "I recommend a Focus Board organized by time horizon (Someday / This Week / Today), "
            "a Focus Tracker for recording sessions, and a Goals & Commitments space to keep what matters visible. "
            "If this looks right, tell me to create it and I'll build it."
        )
    return (
        f"The work in {workspace_name} looks like one main execution flow rather than separate planning and delivery tracks. "
        "I recommend a single execution board, an execution list, and a guide so day-to-day work and reference decisions stay aligned. "
        "If this looks right, tell me to create it and I'll build it."
    )


def _strategy_seed_requests_module(strategy: Dict[str, Any], module_type: str) -> bool:
    modules = strategy.get("blueprint_seed", {}).get("modules", [])
    return any(
        isinstance(module, dict) and module.get("module_type") == module_type
        for module in modules
    )


def _phases_suggest_process(intent: Dict[str, Any]) -> bool:
    """True if the intent phases contain recurring-process vocabulary."""
    process_words = {
        "release", "onboarding", "review", "publish", "deploy",
        "entrega", "publicación", "lanzamiento", "handoff", "qa",
    }
    phases = [p.lower() for p in intent.get("phases", [])]
    return any(w in " ".join(phases) for w in process_words)


# Declarative table: each optional widget declares its own inclusion rule.
# To add a new conditional widget: one new entry here, nothing else.
WIDGET_OPTIONAL_RULES: List[Dict[str, Any]] = [
    {
        "module_type": "calendar",
        "own_archetypes": {"content_creation"},
        "rule": lambda intent, arch, strategy: (
            intent.get("needs_planning")
            or intent.get("needs_deadlines")
            or intent.get("is_time_sensitive")
            or _strategy_seed_requests_module(strategy, "calendar")
        ),
        "module": {
            "module_type": "calendar",
            "name": "Planning Calendar",
            "purpose": "Visualize deadlines, schedule blocks, and key milestones.",
            "layout_role": "supporting",
            "payload": {"initial_view": "week", "visible_layers": ["deadlines", "planned", "events"], "show_weekends": True},
        },
    },
    {
        "module_type": "tracker",
        "own_archetypes": {"personal_productivity"},
        "rule": lambda intent, arch, strategy: (
            intent.get("needs_time_tracking")
            or intent.get("is_billable")
            or (intent.get("is_solo") and not intent.get("actors"))
            or _strategy_seed_requests_module(strategy, "tracker")
        ),
        "module": {
            "module_type": "tracker",
            "name": "Focus Tracker",
            "purpose": "Track active work sessions and billable time.",
            "layout_role": "supporting",
            "payload": {},
        },
    },
    {
        "module_type": "checklist",
        "own_archetypes": {"software_product", "operations_sop", "research_project"},
        "rule": lambda intent, arch, strategy: (
            intent.get("needs_recurring_process")
            or _phases_suggest_process(intent)
            or _strategy_seed_requests_module(strategy, "checklist")
        ),
        "module": {
            "module_type": "checklist",
            "name": "Process Checklist",
            "purpose": "Verify standard steps before closing each cycle.",
            "layout_role": "supporting",
            "payload": {"items": []},
        },
    },
]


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
            {
                "title": "Set up repositories and delivery conventions",
                "description": "Prepare the implementation environment and shared working agreements.",
                "column_name": "Ready for Dev",
            },
            {
                "title": "Implement the first end-to-end slice",
                "description": "Start with the smallest useful delivery increment.",
                "column_name": "Ready for Dev",
            },
            {
                "title": "Define testing and handoff criteria",
                "description": "Clarify how work is reviewed, validated and considered done.",
                "column_name": "QA",
            },
        ]
    return payload


def _build_discovery_kanban_payload(include_example_tasks: bool) -> Dict[str, Any]:
    payload = {
        "columns": [
            {"title": "Research", "kind": "pending"},
            {"title": "Requirements", "kind": "active"},
            {"title": "Design", "kind": "active"},
            {"title": "Ready for Delivery", "kind": "done"},
        ],
        "tasks": [],
    }
    if include_example_tasks:
        payload["tasks"] = [
            {
                "title": "Capture the core problem and success criteria",
                "description": "Clarify the main outcome the workspace should support.",
                "column_name": "Requirements",
            },
            {
                "title": "Outline the first release scope",
                "description": "Turn the product idea into concrete requirements.",
                "column_name": "Requirements",
            },
            {
                "title": "Design the first key workflow",
                "description": "Define the shape of the first useful experience before building it.",
                "column_name": "Design",
            },
        ]
    return payload


def _build_single_flow_kanban_payload(include_example_tasks: bool) -> Dict[str, Any]:
    payload = {
        "columns": [
            {"title": "Backlog", "kind": "pending"},
            {"title": "In Progress", "kind": "active"},
            {"title": "Review", "kind": "active"},
            {"title": "Done", "kind": "done"},
        ],
        "tasks": [],
    }
    if include_example_tasks:
        payload["tasks"] = [
            {
                "title": "Capture the next concrete step",
                "description": "Turn the main goal into the first actionable task.",
                "column_name": "Backlog",
            },
            {
                "title": "Do the first useful piece of work",
                "description": "Move from planning into execution quickly.",
                "column_name": "In Progress",
            },
        ]
    return payload


def _build_client_pipeline_payload(include_example_tasks: bool) -> Dict[str, Any]:
    payload = {
        "columns": [
            {"title": "Lead", "kind": "pending"},
            {"title": "Qualified", "kind": "active"},
            {"title": "Proposal", "kind": "active"},
            {"title": "Won", "kind": "done"},
        ],
        "tasks": [],
    }
    if include_example_tasks:
        payload["tasks"] = [
            {
                "title": "Review new incoming opportunities",
                "description": "Triage the most promising leads first.",
                "column_name": "Lead",
            },
            {
                "title": "Prepare proposal criteria",
                "description": "Define what a qualified opportunity needs before moving forward.",
                "column_name": "Qualified",
            },
        ]
    return payload


def _build_sprint_kanban_payload(include_example_tasks: bool) -> Dict[str, Any]:
    payload = {
        "columns": [
            {"title": "To Do", "kind": "pending"},
            {"title": "In Progress", "kind": "active"},
            {"title": "In Review", "kind": "active"},
            {"title": "Done", "kind": "done"},
        ],
        "tasks": [],
    }
    if include_example_tasks:
        payload["tasks"] = [
            {
                "title": "Define sprint goal",
                "description": "Align the team on what this sprint should deliver.",
                "column_name": "To Do",
            },
            {
                "title": "Implement first feature slice",
                "description": "Build the smallest useful end-to-end increment.",
                "column_name": "In Progress",
            },
        ]
    return payload


def _build_backlog_kanban_payload(include_example_tasks: bool) -> Dict[str, Any]:
    payload = {
        "columns": [
            {"title": "Icebox", "kind": "pending"},
            {"title": "Refining", "kind": "active"},
            {"title": "Ready for Sprint", "kind": "done"},
        ],
        "tasks": [],
    }
    if include_example_tasks:
        payload["tasks"] = [
            {
                "title": "Write user story for core feature",
                "description": "Define acceptance criteria before estimation.",
                "column_name": "Refining",
            },
        ]
    return payload


def _build_release_checklist_payload(include_example_tasks: bool) -> Dict[str, Any]:
    items: List[Dict[str, Any]] = []
    if include_example_tasks:
        items = [
            {"label": "All tests passing", "completed": False},
            {"label": "Release notes written", "completed": False},
            {"label": "Staging deployment verified", "completed": False},
            {"label": "Stakeholder sign-off received", "completed": False},
        ]
    return {"items": items}


def _build_content_kanban_payload(include_example_tasks: bool) -> Dict[str, Any]:
    payload = {
        "columns": [
            {"title": "Ideation", "kind": "pending"},
            {"title": "Drafting", "kind": "active"},
            {"title": "Review", "kind": "active"},
            {"title": "Scheduled", "kind": "active"},
            {"title": "Published", "kind": "done"},
        ],
        "tasks": [],
    }
    if include_example_tasks:
        payload["tasks"] = [
            {
                "title": "Draft first content piece",
                "description": "Write a complete first draft following the brief.",
                "column_name": "Drafting",
            },
            {
                "title": "Schedule next week's posts",
                "description": "Assign publish dates in the editorial calendar.",
                "column_name": "Ideation",
            },
        ]
    return payload


def _build_ops_kanban_payload(include_example_tasks: bool) -> Dict[str, Any]:
    payload = {
        "columns": [
            {"title": "To Do", "kind": "pending"},
            {"title": "In Progress", "kind": "active"},
            {"title": "Blocked", "kind": "active"},
            {"title": "Done", "kind": "done"},
        ],
        "tasks": [],
    }
    if include_example_tasks:
        payload["tasks"] = [
            {
                "title": "Document the current process end-to-end",
                "description": "Map every step before automating or improving it.",
                "column_name": "To Do",
            },
        ]
    return payload


def _build_sop_checklist_payload(include_example_tasks: bool) -> Dict[str, Any]:
    items: List[Dict[str, Any]] = []
    if include_example_tasks:
        items = [
            {"label": "Review incoming request or trigger", "completed": False},
            {"label": "Assign responsible owner", "completed": False},
            {"label": "Execute all process steps", "completed": False},
            {"label": "Verify output quality", "completed": False},
            {"label": "Hand off or archive", "completed": False},
        ]
    return {"items": items}


def _build_research_kanban_payload(include_example_tasks: bool) -> Dict[str, Any]:
    payload = {
        "columns": [
            {"title": "Literature Review", "kind": "pending"},
            {"title": "Active Research", "kind": "active"},
            {"title": "Analysis", "kind": "active"},
            {"title": "Filed", "kind": "done"},
        ],
        "tasks": [],
    }
    if include_example_tasks:
        payload["tasks"] = [
            {
                "title": "Collect primary sources",
                "description": "Gather relevant papers, data or references.",
                "column_name": "Literature Review",
            },
            {
                "title": "Run first round of analysis",
                "description": "Apply your method to the collected data.",
                "column_name": "Analysis",
            },
        ]
    return payload


def _build_research_checklist_payload(include_example_tasks: bool) -> Dict[str, Any]:
    items: List[Dict[str, Any]] = []
    if include_example_tasks:
        items = [
            {"label": "Define research question", "completed": False},
            {"label": "Complete literature review", "completed": False},
            {"label": "Collect data or samples", "completed": False},
            {"label": "Run analysis", "completed": False},
            {"label": "Write up findings", "completed": False},
        ]
    return {"items": items}


def _build_personal_kanban_payload(include_example_tasks: bool) -> Dict[str, Any]:
    payload = {
        "columns": [
            {"title": "Someday", "kind": "pending"},
            {"title": "This Week", "kind": "active"},
            {"title": "Today", "kind": "active"},
            {"title": "Done", "kind": "done"},
        ],
        "tasks": [],
    }
    if include_example_tasks:
        payload["tasks"] = [
            {
                "title": "Capture today's priorities",
                "description": "Move the most important 3 items into Today.",
                "column_name": "Today",
            },
        ]
    return payload


def _clean_intent_sentence(workspace_goal: str, primary_job: str, work_type: str) -> str:
    """Return a short, clean English sentence for the Workspace Intent section.

    Uses primary_job and work_type to build a professional one-liner when the
    workspace_goal is raw user text (possibly long, informal or in another language).
    Falls back to a truncated version of workspace_goal if no structured data exists.
    """
    if primary_job and work_type:
        return f"{primary_job.capitalize()} workspace for {work_type} work."
    if primary_job:
        return f"{primary_job.capitalize()} workspace."
    if workspace_goal:
        # Truncate long or informal goal text to 160 chars at the last word boundary
        cleaned = workspace_goal.strip()
        if len(cleaned) > 160:
            cleaned = cleaned[:157].rsplit(" ", 1)[0] + "..."
        return cleaned
    return "Workspace for tracking and organizing work."


def _infer_notes_language(intent: Dict[str, Any]) -> str:
    sample = " ".join(filter(None, [
        _normalize_text(intent.get("workspace_goal")),
        _normalize_text(intent.get("primary_job")),
        " ".join(_sanitize_string_list(intent.get("frictions"))[:2]),
    ])).lower()
    if not sample:
        return "en"

    spanish_markers = [
        " necesito ", " quiero ", " para ", " y ", " que ", " backlog", " sprint",
        " trazabilidad", " decisiones", " ejecucion", " entrega", " trabajo",
        "equipo", "flujo", "claro", "separar",
    ]
    padded = " {sample} ".format(sample=unicodedata.normalize("NFKD", sample))
    if any(marker in padded for marker in spanish_markers):
        return "es"
    return "en"


def _compact_goal_text(value: Any, limit: int = 200) -> str:
    clean_value = _normalize_text(value)
    if len(clean_value) <= limit:
        return clean_value
    return clean_value[: limit - 3].rsplit(" ", 1)[0] + "..."


def _build_workspace_intent_body(
    archetype: str,
    intent: Dict[str, Any],
    language: str,
) -> str:
    workspace_goal = _compact_goal_text(intent.get("workspace_goal"))
    frictions = _sanitize_string_list(intent.get("frictions"))[:2]

    if language == "es":
        sentences: List[str] = []
        if archetype == "software_product":
            sentences.append(
                "Este workspace separa el trabajo de discovery del trabajo comprometido de sprint para que la ejecución no se mezcle con el refinamiento."
            )
        elif archetype == "discovery_plus_delivery":
            sentences.append(
                "Este workspace divide con claridad la definición del trabajo y la entrega para que las decisiones no se pierdan al pasar a ejecución."
            )
        else:
            sentences.append("Este workspace está pensado para organizar el trabajo diario con una estructura clara y operable.")

        if intent.get("needs_traceability"):
            sentences.append("La estructura mantiene trazabilidad entre decisiones, backlog y ejecución.")
        if workspace_goal:
            sentences.append("Objetivo operativo: {goal}.".format(goal=workspace_goal.rstrip(".")))
        if frictions:
            sentences.append("Problemas a evitar: {items}.".format(items="; ".join(frictions)))
        return " ".join(sentences)

    sentences = []
    if archetype == "software_product":
        sentences.append(
            "This workspace separates discovery from committed sprint work so refinement does not get mixed with execution."
        )
    elif archetype == "discovery_plus_delivery":
        sentences.append(
            "This workspace separates definition from delivery so key decisions do not get lost once execution starts."
        )
    else:
        sentences.append("This workspace is designed to keep day-to-day work clear and operational.")

    if intent.get("needs_traceability"):
        sentences.append("The structure preserves traceability between decisions, backlog and execution.")
    if workspace_goal:
        sentences.append("Operational goal: {goal}.".format(goal=workspace_goal.rstrip(".")))
    if frictions:
        sentences.append("Problems to avoid: {items}.".format(items="; ".join(frictions)))
    return " ".join(sentences)


def _build_workflow_body(
    archetype: str,
    intent: Dict[str, Any],
    language: str,
) -> str:
    actors = _sanitize_string_list(intent.get("actors"))[:3]

    if language == "es":
        actor_sentence = ""
        if actors:
            actor_sentence = " Esto ayuda a coordinar a {actors} sin perder contexto entre handoffs.".format(
                actors=", ".join(actors)
            )

        if archetype == "discovery_plus_delivery":
            return (
                "Product Discovery sirve para aclarar requisitos, decisiones y prioridades antes de comprometer trabajo. "
                "Cuando algo ya tiene suficiente contexto, pasa a Delivery Board y desde ahí se sigue la ejecución diaria hasta terminar."
                + actor_sentence
            )
        if archetype == "client_pipeline":
            return (
                "El pipeline mueve cada oportunidad por etapas claras y la lista de seguimiento concentra el trabajo activo. "
                "Las reglas comerciales y de handoff se documentan aquí para que el proceso sea consistente."
                + actor_sentence
            )
        if archetype == "software_product":
            return (
                "Backlog se usa para refinar historias, aclarar criterios y decidir qué está realmente listo para entrar al sprint. "
                "Sprint Board se reserva para el trabajo ya comprometido, y la Release Checklist funciona como cierre antes de publicar."
                + actor_sentence
            )
        if archetype == "content_creation":
            return (
                "Cada pieza avanza desde idea hasta publicada dentro del pipeline, y el calendario fija fechas reales de revisión y publicación. "
                "La nota guarda estándares editoriales para que el flujo no dependa de memoria oral."
            )
        if archetype == "operations_sop":
            return (
                "Cada ejecución del proceso entra al board como una unidad visible, la checklist asegura que no falten pasos y esta guía recoge excepciones o cambios de criterio."
            )
        if archetype == "research_project":
            return (
                "Las fuentes se recopilan primero, el trabajo activo pasa por análisis y las conclusiones se consolidan en notas para no perder hallazgos entre sesiones."
            )
        if archetype == "personal_productivity":
            return (
                "El trabajo se mueve por horizonte de tiempo, el tracker ayuda a ver dónde se va el foco y la revisión semanal mantiene visibles compromisos y prioridades."
            )
        return (
            "El board principal concentra el flujo operativo, la lista compacta da visibilidad rápida y esta guía recoge reglas o decisiones que no deberían perderse."
        )

    actor_sentence = ""
    if actors:
        actor_sentence = " This helps coordinate {actors} without losing context across handoffs.".format(
            actors=", ".join(actors)
        )

    if archetype == "discovery_plus_delivery":
        return (
            "Product Discovery is used to shape requirements, decisions and priorities before work is committed. "
            "Once an item has enough context, it moves into the Delivery Board and execution is tracked there until done."
            + actor_sentence
        )
    if archetype == "client_pipeline":
        return (
            "The pipeline moves each opportunity through clear stages and the follow-up list keeps active work visible. "
            "Commercial rules and handoffs live here so the flow stays consistent."
            + actor_sentence
        )
    if archetype == "software_product":
        return (
            "Backlog is used to refine stories, clarify acceptance criteria and decide what is truly ready for the next sprint. "
            "Sprint Board is reserved for committed work, and the Release Checklist acts as the final gate before shipping."
            + actor_sentence
        )
    if archetype == "content_creation":
        return (
            "Each piece moves through the pipeline from idea to published, while the calendar anchors real review and publish dates. "
            "This note keeps the editorial standards visible so the flow does not depend on memory."
        )
    if archetype == "operations_sop":
        return (
            "Each process run enters the board as a visible unit, the checklist ensures no step is skipped, and this guide captures exceptions or rule changes."
        )
    if archetype == "research_project":
        return (
            "Sources are collected first, active work moves through analysis, and conclusions are consolidated in notes so findings are not lost between sessions."
        )
    if archetype == "personal_productivity":
        return (
            "Work moves by time horizon, the tracker shows where focus actually goes, and the weekly review keeps commitments visible."
        )
    return (
        "The main board carries the operational flow, the compact list gives a quick working view, and this guide stores rules and decisions that should not get lost."
    )


def _build_source_of_truth_body(
    archetype: str,
    source_of_truth: str,
    language: str,
) -> str:
    clean_source = _normalize_text(source_of_truth)
    if language == "es":
        if archetype == "software_product":
            return (
                "Sprint Board es la fuente de verdad del trabajo comprometido en curso. "
                "Backlog concentra lo que todavía se está refinando o priorizando, y esta guía guarda decisiones técnicas y reglas operativas."
            )
        if clean_source:
            return clean_source.rstrip(".") + "."
        return "Mantén aquí actualizada la fuente de verdad operativa del workspace."

    if archetype == "software_product":
        return (
            "Sprint Board is the source of truth for committed work in progress. "
            "Backlog holds what is still being refined or prioritized, and this guide stores technical decisions and operating rules."
        )
    if clean_source:
        return clean_source.rstrip(".") + "."
    return "Keep the operational source of truth updated here."


def _build_guide_sections(
    archetype: str,
    intent: Dict[str, Any],
    source_of_truth: str,
) -> List[Dict[str, str]]:
    language = _infer_notes_language(intent)
    intent_sentence = _build_workspace_intent_body(archetype, intent, language)
    flow = _build_workflow_body(archetype, intent, language)
    source_body = _build_source_of_truth_body(archetype, source_of_truth, language)
    headings = {
        "workspace_intent": "Objetivo del workspace" if language == "es" else "Workspace Intent",
        "how_work_flows": "Cómo fluye el trabajo" if language == "es" else "How Work Flows",
        "source_of_truth": "Fuente de verdad" if language == "es" else "Source Of Truth",
    }

    return [
        {
            "heading": headings["workspace_intent"],
            "body_markdown": intent_sentence,
        },
        {
            "heading": headings["how_work_flows"],
            "body_markdown": flow,
        },
        {
            "heading": headings["source_of_truth"],
            "body_markdown": source_body,
        },
    ]


def _build_modules_for_archetype(
    archetype: str,
    intent: Dict[str, Any],
    strategy: Dict[str, Any],
) -> List[Dict[str, Any]]:
    include_example_tasks = bool(intent.get("seed_policy", {}).get("include_example_tasks", True))
    source_of_truth = (strategy.get("source_of_truth") or "").strip()
    # Guard against the LLM returning a raw field name (e.g. "workspace_goal")
    if not source_of_truth or re.fullmatch(r"[a-z_]+", source_of_truth):
        source_of_truth = _default_source_of_truth(intent)
    guide_sections = _build_guide_sections(archetype, intent, source_of_truth)
    modules: List[Dict[str, Any]] = []

    if archetype == "discovery_plus_delivery":
        modules.extend([
            {
                "module_type": "kanban",
                "name": "Product Discovery",
                "purpose": "Shape requirements and design before implementation.",
                "layout_role": "primary",
                "payload": _build_discovery_kanban_payload(include_example_tasks),
            },
            {
                "module_type": "kanban",
                "name": "Delivery Board",
                "purpose": "Track implementation work from ready to done.",
                "layout_role": "primary",
                "payload": _build_software_kanban_payload(include_example_tasks),
            },
            {
                "module_type": "task_list",
                "name": "Execution List",
                "purpose": "Keep active delivery work visible in one compact list.",
                "layout_role": "secondary",
                "payload": {
                    "sort": "due_date_asc",
                    "filters": {},
                    "linked_module_name": "Delivery Board",
                },
            },
            {
                "module_type": "notes",
                "name": "Project Guide",
                "purpose": "Keep scope, decisions and working agreements aligned.",
                "layout_role": "secondary",
                "payload": {"sections": guide_sections},
            },
        ])
    elif archetype == "client_pipeline":
        modules.extend([
            {
                "module_type": "kanban",
                "name": "Client Pipeline",
                "purpose": "Track opportunities through the core business stages.",
                "layout_role": "primary",
                "payload": _build_client_pipeline_payload(include_example_tasks),
            },
            {
                "module_type": "task_list",
                "name": "Pipeline Follow-Up",
                "purpose": "See the active pipeline work in one compact list.",
                "layout_role": "secondary",
                "payload": {
                    "sort": "due_date_asc",
                    "filters": {},
                    "linked_module_name": "Client Pipeline",
                },
            },
            {
                "module_type": "notes",
                "name": "Operating Guide",
                "purpose": "Document rules, qualification criteria and handoff notes.",
                "layout_role": "secondary",
                "payload": {"sections": guide_sections},
            },
        ])
    elif archetype == "software_product":
        modules.extend([
            {
                "module_type": "kanban",
                "name": "Sprint Board",
                "purpose": "Track active sprint work from to-do to done.",
                "layout_role": "primary",
                "payload": _build_sprint_kanban_payload(include_example_tasks),
            },
            {
                "module_type": "kanban",
                "name": "Backlog",
                "purpose": "Refine and prioritize upcoming work before it enters a sprint.",
                "layout_role": "primary",
                "payload": _build_backlog_kanban_payload(include_example_tasks),
            },
            {
                "module_type": "checklist",
                "name": "Release Checklist",
                "purpose": "Confirm all gates before shipping.",
                "layout_role": "supporting",
                "payload": _build_release_checklist_payload(include_example_tasks),
            },
            {
                "module_type": "task_list",
                "name": "Sprint List",
                "purpose": "Compact view of active sprint tasks.",
                "layout_role": "secondary",
                "payload": {
                    "sort": "due_date_asc",
                    "filters": {},
                    "linked_module_name": "Sprint Board",
                },
            },
            {
                "module_type": "notes",
                "name": "Tech Guide",
                "purpose": "Architecture decisions, conventions and working agreements.",
                "layout_role": "secondary",
                "payload": {"sections": guide_sections},
            },
        ])
    elif archetype == "content_creation":
        modules.extend([
            {
                "module_type": "kanban",
                "name": "Content Pipeline",
                "purpose": "Move content from idea to published.",
                "layout_role": "primary",
                "payload": _build_content_kanban_payload(include_example_tasks),
            },
            {
                "module_type": "calendar",
                "name": "Editorial Calendar",
                "purpose": "Plan publication dates and review deadlines.",
                "layout_role": "primary",
                "payload": {
                    "initial_view": "month",
                    "visible_layers": ["events", "deadlines", "planned"],
                    "show_weekends": True,
                },
            },
            {
                "module_type": "task_list",
                "name": "Content Tasks",
                "purpose": "See active content work in one compact view.",
                "layout_role": "secondary",
                "payload": {
                    "sort": "due_date_asc",
                    "filters": {},
                    "linked_module_name": "Content Pipeline",
                },
            },
            {
                "module_type": "notes",
                "name": "Content Brief",
                "purpose": "Style guide, tone of voice and editorial rules.",
                "layout_role": "secondary",
                "payload": {"sections": guide_sections},
            },
        ])
    elif archetype == "operations_sop":
        modules.extend([
            {
                "module_type": "kanban",
                "name": "Process Board",
                "purpose": "Track recurring process runs and their current stage.",
                "layout_role": "primary",
                "payload": _build_ops_kanban_payload(include_example_tasks),
            },
            {
                "module_type": "checklist",
                "name": "SOP Checklist",
                "purpose": "Standard steps that must be completed for each process run.",
                "layout_role": "supporting",
                "payload": _build_sop_checklist_payload(include_example_tasks),
            },
            {
                "module_type": "task_list",
                "name": "Process Tasks",
                "purpose": "Compact view of active process items.",
                "layout_role": "secondary",
                "payload": {
                    "sort": "due_date_asc",
                    "filters": {},
                    "linked_module_name": "Process Board",
                },
            },
            {
                "module_type": "notes",
                "name": "Process Guide",
                "purpose": "SOP documentation, rules and exception handling.",
                "layout_role": "secondary",
                "payload": {"sections": guide_sections},
            },
        ])
    elif archetype == "research_project":
        modules.extend([
            {
                "module_type": "kanban",
                "name": "Research Board",
                "purpose": "Track research tasks from collection through analysis.",
                "layout_role": "primary",
                "payload": _build_research_kanban_payload(include_example_tasks),
            },
            {
                "module_type": "notes",
                "name": "Findings",
                "purpose": "Capture and organize research findings and conclusions.",
                "layout_role": "secondary",
                "payload": {"sections": guide_sections},
            },
            {
                "module_type": "checklist",
                "name": "Research Checklist",
                "purpose": "Track the standard steps in your research process.",
                "layout_role": "supporting",
                "payload": _build_research_checklist_payload(include_example_tasks),
            },
            {
                "module_type": "task_list",
                "name": "Research Tasks",
                "purpose": "Compact view of active research items.",
                "layout_role": "secondary",
                "payload": {
                    "sort": "due_date_asc",
                    "filters": {},
                    "linked_module_name": "Research Board",
                },
            },
        ])
    elif archetype == "personal_productivity":
        modules.extend([
            {
                "module_type": "kanban",
                "name": "Focus Board",
                "purpose": "Organize personal work by urgency and horizon.",
                "layout_role": "primary",
                "payload": _build_personal_kanban_payload(include_example_tasks),
            },
            {
                "module_type": "tracker",
                "name": "Focus Tracker",
                "purpose": "Track focused work sessions and time spent.",
                "layout_role": "supporting",
                "payload": {},
            },
            {
                "module_type": "notes",
                "name": "Goals & Commitments",
                "purpose": "Keep personal goals and commitments visible.",
                "layout_role": "secondary",
                "payload": {"sections": guide_sections},
            },
        ])
    else:
        modules.extend([
            {
                "module_type": "kanban",
                "name": "Execution Board",
                "purpose": "Run the main work from next step to done.",
                "layout_role": "primary",
                "payload": _build_single_flow_kanban_payload(include_example_tasks),
            },
            {
                "module_type": "task_list",
                "name": "Execution List",
                "purpose": "Keep the active work visible in a compact list.",
                "layout_role": "secondary",
                "payload": {
                    "sort": "due_date_asc",
                    "filters": {},
                    "linked_module_name": "Execution Board",
                },
            },
            {
                "module_type": "notes",
                "name": "Workspace Guide",
                "purpose": "Capture priorities, rules and key decisions for the work.",
                "layout_role": "secondary",
                "payload": {"sections": guide_sections},
            },
        ])

    for rule_entry in WIDGET_OPTIONAL_RULES:
        if archetype in rule_entry["own_archetypes"]:
            continue  # already included in the archetype's main body
        if rule_entry["rule"](intent, archetype, strategy):
            modules.append(rule_entry["module"])

    return modules


def _finalize_strategy_result(
    raw_strategy: WorkspaceCreationStrategyResult,
    intent: Dict[str, Any],
) -> Dict[str, Any]:
    strategy = _normalize_strategy_synthesis({
        "archetype": raw_strategy.archetype,
        "confidence": raw_strategy.confidence,
        "source_of_truth": raw_strategy.source_of_truth,
        "strategic_rationale_internal": raw_strategy.reasoning_notes_internal,
        "structure_decisions": raw_strategy.structure_decisions,
        "user_proposal": raw_strategy.user_proposal,
        "blueprint_seed": raw_strategy.blueprint_seed,
    })

    if strategy["archetype"] in SPECIALIZED_ARCHETYPES and strategy["confidence"] < 0.60:
        strategy["archetype"] = FALLBACK_STRATEGY_PATTERN

    if strategy["archetype"] is None:
        strategy["archetype"] = FALLBACK_STRATEGY_PATTERN

    if not strategy["source_of_truth"]:
        strategy["source_of_truth"] = intent.get("source_of_truth") or _default_source_of_truth(intent)

    if not strategy["structure_decisions"]:
        strategy["structure_decisions"] = _default_structure_decisions(strategy["archetype"], intent)

    if not strategy["user_proposal"] or _contains_internal_terms(strategy["user_proposal"]):
        strategy["user_proposal"] = _build_user_proposal(strategy["archetype"], intent)

    return strategy


def _build_enricher_prompt_modules(base_modules: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    prompt_modules = deepcopy(base_modules)

    for module in prompt_modules:
        payload = module.get("payload") if isinstance(module.get("payload"), dict) else {}
        for task in payload.get("tasks", []):
            if not isinstance(task, dict):
                continue
            for field in ("title", "description"):
                value = _normalize_text(task.get(field))
                if value:
                    task[field] = "[REWRITE] {value}".format(value=value)
        for item in payload.get("items", []):
            if not isinstance(item, dict):
                continue
            label = _normalize_text(item.get("label"))
            if label:
                item["label"] = "[REWRITE] {label}".format(label=label)
        for section in payload.get("sections", []):
            if not isinstance(section, dict):
                continue
            body_markdown = _normalize_text(section.get("body_markdown"))
            if body_markdown:
                section["body_markdown"] = "[REWRITE THIS] {body}".format(body=body_markdown)

    return prompt_modules


def _infer_strategy_pattern(intent: Dict[str, Any]) -> str:
    work_type = intent.get("work_type", "")
    goal = (intent.get("workspace_goal") or "").lower()

    if "software" in work_type and intent.get("needs_discovery") and intent.get("needs_delivery"):
        return "software_product"
    if work_type == "client_pipeline" or any(w in goal for w in ["leads", "deals", "clients"]):
        return "client_pipeline"
    if intent.get("needs_content_publishing") or any(w in goal for w in ["publish", "editorial", "blog", "campaign"]):
        return "content_creation"
    if intent.get("needs_recurring_process") or any(w in goal for w in ["sop", "onboarding", "recurring process"]):
        return "operations_sop"
    if any(w in goal for w in ["research", "findings", "literature", "experiments"]):
        return "research_project"
    if (
        not intent.get("actors")
        and intent.get("needs_time_tracking")
        and any(w in goal for w in ["personal", "habits", "focus", "gtd"])
    ):
        return "personal_productivity"
    if intent.get("needs_discovery") and intent.get("needs_delivery"):
        return "discovery_plus_delivery"
    return FALLBACK_STRATEGY_PATTERN


def _synthesize_strategy_from_draft(
    intent: Dict[str, Any],
    strategy: Dict[str, Any],
) -> Dict[str, Any]:
    normalized_strategy = _normalize_strategy_synthesis(strategy)
    archetype = normalized_strategy.get("archetype") or _infer_strategy_pattern(intent)
    raw_strategy = WorkspaceCreationStrategyResult(
        archetype=archetype,
        confidence=max(_clamp_confidence(normalized_strategy.get("confidence")), 0.72),
        source_of_truth=normalized_strategy.get("source_of_truth") or intent.get("source_of_truth") or "",
        structure_decisions=normalized_strategy.get("structure_decisions") or _default_structure_decisions(archetype, intent),
        user_proposal=normalized_strategy.get("user_proposal") or "",
        blueprint_seed=normalized_strategy.get("blueprint_seed") or {},
        reasoning_notes_internal=normalized_strategy.get("strategic_rationale_internal") or "",
    )
    return _finalize_strategy_result(raw_strategy, intent)


def _parse_preference_chip_value(value: Any) -> Optional[bool]:
    clean_value = _normalize_text(value).lower()
    if not clean_value:
        return None
    if clean_value in {"include", "included", "yes", "on", "true"}:
        return True
    if clean_value in {"exclude", "excluded", "no", "off", "false"}:
        return False
    return None


def _parse_indexed_chip_id(chip_id: str, prefix: str) -> Optional[int]:
    if not chip_id.startswith(prefix + ":"):
        return None
    try:
        return int(chip_id.split(":", 1)[1])
    except (TypeError, ValueError):
        return None


def _apply_context_patch_to_draft(
    draft: Dict[str, Any],
    action: str,
    chip_id: str,
    value: Optional[str],
) -> Dict[str, Any]:
    next_draft = _normalize_creation_draft(draft)
    intent = dict(next_draft.get("intent_profile", {}))
    strategy = dict(next_draft.get("strategy_synthesis", {}))
    conversation_state = dict(next_draft.get("conversation_state", {}))
    preference_flags = dict(conversation_state.get("preference_flags", {}))
    seed_policy = dict(intent.get("seed_policy", _normalize_seed_policy({})))

    def _require_value() -> str:
        clean_value = _normalize_text(value)
        if not clean_value:
            raise ValueError("Write a value before updating this context chip.")
        return clean_value

    if chip_id == "workspace_goal":
        intent["workspace_goal"] = "" if action == "remove_chip" else _require_value()
    elif chip_id == "work_type":
        intent["work_type"] = "" if action == "remove_chip" else _normalize_work_type_chip_value(_require_value())
    elif chip_id == "primary_job":
        intent["primary_job"] = "" if action == "remove_chip" else _require_value()
    elif chip_id == "source_of_truth":
        next_value = "" if action == "remove_chip" else _require_value()
        intent["source_of_truth"] = next_value
        strategy["source_of_truth"] = next_value
    elif chip_id == "archetype":
        if action == "remove_chip":
            strategy["archetype"] = None
        else:
            next_archetype = _normalize_archetype_chip_value(_require_value())
            if next_archetype is None:
                raise ValueError("Choose a valid structure for this workspace.")
            strategy["archetype"] = next_archetype
        strategy["structure_decisions"] = []
        strategy["user_proposal"] = ""
    elif chip_id == "preference:seed_examples":
        if action == "remove_chip":
            seed_policy["include_example_tasks"] = True
            preference_flags["seed_examples"] = "unspecified"
        else:
            preference_value = _parse_preference_chip_value(_require_value())
            if preference_value is None:
                raise ValueError("Use included or excluded for starter tasks.")
            seed_policy["include_example_tasks"] = preference_value
            preference_flags["seed_examples"] = "include" if preference_value else "exclude"
    elif chip_id == "preference:guidance_notes":
        if action == "remove_chip":
            seed_policy["include_guidance_notes"] = True
            preference_flags["guidance_notes"] = "unspecified"
        else:
            preference_value = _parse_preference_chip_value(_require_value())
            if preference_value is None:
                raise ValueError("Use included or excluded for guidance notes.")
            seed_policy["include_guidance_notes"] = preference_value
            preference_flags["guidance_notes"] = "include" if preference_value else "exclude"
    else:
        friction_index = _parse_indexed_chip_id(chip_id, "friction")
        actor_index = _parse_indexed_chip_id(chip_id, "actor")

        if friction_index is not None:
            frictions = list(intent.get("frictions", []))
            if friction_index >= len(frictions):
                raise ValueError("That context chip no longer exists.")
            if action == "remove_chip":
                del frictions[friction_index]
            else:
                frictions[friction_index] = _require_value()
            intent["frictions"] = _sanitize_string_list(frictions)
        elif actor_index is not None:
            actors = list(intent.get("actors", []))
            if actor_index >= len(actors):
                raise ValueError("That context chip no longer exists.")
            if action == "remove_chip":
                del actors[actor_index]
            else:
                actors[actor_index] = _require_value()
            intent["actors"] = _sanitize_string_list(actors)
        else:
            raise ValueError("That context chip is not supported.")

    intent["seed_policy"] = _normalize_seed_policy(seed_policy)
    conversation_state["preference_flags"] = preference_flags
    next_draft["intent_profile"] = _normalize_intent_profile(intent)
    next_draft["strategy_synthesis"] = _normalize_strategy_synthesis(strategy)
    next_draft["conversation_state"] = _normalize_conversation_state(conversation_state)
    return next_draft


async def _recalculate_session_draft_after_context_patch(
    draft: Dict[str, Any],
    current_status: str,
) -> Tuple[Dict[str, Any], str, str, List[str]]:
    next_draft = _normalize_creation_draft(draft)
    intent = next_draft.get("intent_profile", {})
    prior_conversation_state = next_draft.get("conversation_state", {})
    prior_freeze_state = next_draft.get("freeze_state", {})
    language_hint = _normalize_text(prior_conversation_state.get("last_language_hint"))
    missing_info = _sanitize_missing_info_for_ui(_collect_intent_missing_info(intent))
    next_status = "interviewing"
    next_action = "none"

    if _intent_has_strategy_minimum(intent):
        strategy = _synthesize_strategy_from_draft(intent, next_draft.get("strategy_synthesis", {}))
        base_modules = _build_modules_for_archetype(
            strategy.get("archetype") or FALLBACK_STRATEGY_PATTERN,
            intent,
            strategy,
        )
        enriched_modules = await _generate_enriched_modules(
            intent,
            strategy,
            base_modules,
            language_hint=language_hint,
        )
        blueprint, freeze_state, blocking_missing_info = _freeze_blueprint(
            intent,
            strategy,
            prior_freeze_state,
            enriched_modules=enriched_modules,
            excluded_types=next_draft.get("user_excluded_module_types") or [],
        )
        next_draft["strategy_synthesis"] = strategy
        next_draft["blueprint"] = blueprint
        next_draft["freeze_state"] = freeze_state

        if not blocking_missing_info and freeze_state.get("proposal_ready") and freeze_state.get("validated"):
            next_status = "ready_to_build"
            next_action = "proposal_ready"
            missing_info = []
        else:
            next_status = "interviewing"
            next_action = "needs_revision" if current_status == "ready_to_build" else "none"
            missing_info = blocking_missing_info
    else:
        next_draft["strategy_synthesis"] = _normalize_strategy_synthesis({})
        next_draft["blueprint"] = _build_empty_blueprint(intent.get("seed_policy"))
        next_draft["freeze_state"] = _normalize_freeze_state({
            "proposal_ready": False,
            "defaults_applied": False,
            "validated": False,
            "user_confirmed": False,
            "phase": "interview",
        })
        next_action = "needs_revision" if current_status == "ready_to_build" else "none"

    next_draft["conversation_state"] = _normalize_conversation_state({
        **prior_conversation_state,
        "proposal_revision_requested": bool(prior_conversation_state.get("proposal_revision_requested", False)) or current_status == "ready_to_build",
        "build_confirmed": False,
        "last_next_action": next_action,
    })

    return next_draft, next_status, next_action, missing_info


def _freeze_blueprint(
    intent: Dict[str, Any],
    strategy: Dict[str, Any],
    prior_freeze_state: Dict[str, Any],
    enriched_modules: Optional[List[Dict[str, Any]]] = None,
    excluded_types: Optional[List[str]] = None,
) -> Tuple[Dict[str, Any], Dict[str, Any], List[str]]:
    missing = _collect_intent_missing_info(intent)
    archetype = strategy.get("archetype")
    if archetype not in SUPPORTED_STRATEGY_PATTERNS:
        missing.append("I still need one more clue about how the work should be organized.")
        return (
            _build_empty_blueprint(intent.get("seed_policy")),
            _normalize_freeze_state({
                "proposal_ready": False,
                "defaults_applied": False,
                "validated": False,
                "user_confirmed": bool(prior_freeze_state.get("user_confirmed", False)),
                "phase": "interview",
            }),
            _sanitize_missing_info_for_ui(missing),
        )

    modules = (
        enriched_modules
        if enriched_modules is not None
        else _build_modules_for_archetype(archetype, intent, strategy)
    )
    if excluded_types:
        excluded_set = set(excluded_types)
        modules = [m for m in modules if m.get("module_type") not in excluded_set]
    blueprint = _normalize_blueprint_draft({
        "workspace_name": intent.get("workspace_name"),
        "workspace_goal": intent.get("workspace_goal"),
        "seed_policy": intent.get("seed_policy"),
        "modules": modules,
    })
    blocking_missing_info = _collect_blueprint_blocking_missing_info(blueprint)

    if not blocking_missing_info:
        try:
            WorkspaceCreationBlueprint.model_validate(blueprint)
        except Exception:
            blocking_missing_info = ["The proposed workspace structure is still inconsistent."]

    freeze_state = _normalize_freeze_state({
        "proposal_ready": len(blocking_missing_info) == 0 and bool(strategy.get("user_proposal")),
        "defaults_applied": True,
        "validated": len(blocking_missing_info) == 0,
        "user_confirmed": bool(prior_freeze_state.get("user_confirmed", False)),
        "phase": "freeze" if len(blocking_missing_info) == 0 else "interview",
    })
    return blueprint, freeze_state, _sanitize_missing_info_for_ui(blocking_missing_info)


# ---------------------------------------------------------------------------
# Targeted module patch (deterministic multilingual parser)
# ---------------------------------------------------------------------------

_MODULE_TYPE_TO_INTENT_SIGNAL: Dict[str, Dict[str, bool]] = {
    "calendar": {"needs_planning": True, "needs_deadlines": True},
    "tracker": {"needs_time_tracking": True},
    "checklist": {"needs_recurring_process": True},
}


_MODULE_ALIAS_PATTERNS: Dict[str, str] = {
    "calendar": r"\b(calendar|calendario)\b",
    "tracker": r"\b(tracker|time tracker|focus tracker|rastreador|seguimiento(?: de)? tiempo)\b",
    "checklist": r"\b(checklist|check list|lista de verificacion|lista de comprobacion)\b",
}
_ADD_MODULE_PATTERNS = [
    r"\b(add|include|with|append|bring in|put in|agrega|anade|añade|incluye|con)\b",
]
_REMOVE_MODULE_PATTERNS = [
    r"\b(remove|delete|drop|without|take out|quita|elimina|borra|sin)\b",
]


def _normalize_module_request_text(value: str) -> str:
    normalized = unicodedata.normalize("NFKD", value or "")
    without_accents = "".join(char for char in normalized if not unicodedata.combining(char))
    return re.sub(r"\s+", " ", without_accents.lower()).strip()


def _has_action_for_alias(text: str, action_patterns: List[str], alias_pattern: str) -> bool:
    for action_pattern in action_patterns:
        if re.search(
            r"{action}(?:\s+\w+){{0,4}}\s+(?:a\s+|an\s+|the\s+|un\s+|una\s+|el\s+|la\s+)?{alias}".format(
                action=action_pattern,
                alias=alias_pattern,
            ),
            text,
        ):
            return True
    return False


def _detect_targeted_module_request(user_message: str) -> Optional[Dict[str, str]]:
    normalized_message = _normalize_module_request_text(user_message)
    mentioned_module_types = [
        module_type
        for module_type, alias_pattern in _MODULE_ALIAS_PATTERNS.items()
        if re.search(alias_pattern, normalized_message)
    ]
    if len(mentioned_module_types) != 1:
        return None

    matches: List[Dict[str, str]] = []

    for module_type, alias_pattern in _MODULE_ALIAS_PATTERNS.items():
        wants_add = _has_action_for_alias(normalized_message, _ADD_MODULE_PATTERNS, alias_pattern)
        wants_remove = _has_action_for_alias(normalized_message, _REMOVE_MODULE_PATTERNS, alias_pattern)

        if wants_add == wants_remove:
            continue

        matches.append({
            "action": "add" if wants_add else "remove",
            "module_type": module_type,
        })

    if len(matches) == 1:
        return matches[0]
    return None


def _apply_targeted_module_patch(
    intent: Dict[str, Any],
    draft: Dict[str, Any],
    action: str,
    module_type: str,
) -> Dict[str, Any]:
    """
    For ADD: activates the intent signals corresponding to the requested module.
    For REMOVE: marks the module as explicitly excluded.
    Returns the updated draft without calling the LLM.
    """
    next_draft = _normalize_creation_draft(draft)
    next_intent = _normalize_intent_profile(intent)

    if action == "add":
        signals = _MODULE_TYPE_TO_INTENT_SIGNAL.get(module_type, {})
        next_intent = _normalize_intent_profile({**next_intent, **signals})
        # Also remove from excluded list if it was previously excluded
        excluded = [t for t in next_draft.get("user_excluded_module_types", []) if t != module_type]
        next_draft["user_excluded_module_types"] = excluded

    elif action == "remove":
        excluded = list(next_draft.get("user_excluded_module_types", []))
        if module_type not in excluded:
            excluded.append(module_type)
        next_draft["user_excluded_module_types"] = excluded

    next_draft["intent_profile"] = next_intent
    return next_draft


def _extract_blueprint_for_build(draft: Dict[str, Any]) -> Tuple[Optional[WorkspaceCreationBlueprint], List[str]]:
    normalized_draft = _normalize_creation_draft(draft)
    freeze_state = normalized_draft.get("freeze_state", {})
    blueprint_dict = _normalize_blueprint_draft(normalized_draft.get("blueprint"))
    missing_info = _collect_blueprint_blocking_missing_info(blueprint_dict)

    if missing_info:
        return None, _sanitize_missing_info_for_ui(missing_info)

    if not freeze_state.get("validated"):
        return None, ["The workspace proposal still needs to be confirmed and frozen before building."]

    try:
        blueprint = WorkspaceCreationBlueprint.model_validate(blueprint_dict)
    except Exception:
        return None, ["The workspace proposal is still inconsistent. Adjust the plan before building."]

    return blueprint, []


def _build_interview_system_prompt(intent: Dict[str, Any]) -> str:
    intent_json = json.dumps(intent, indent=2, ensure_ascii=False)

    # Determine which key signals are already captured
    captured_signals: set = set()
    if intent.get("needs_planning") or intent.get("needs_deadlines") or intent.get("is_time_sensitive"):
        captured_signals.add("time_sensitivity")
    if intent.get("needs_time_tracking") or intent.get("is_billable"):
        captured_signals.add("time_tracking")
    if intent.get("needs_recurring_process") or _phases_suggest_process(intent):
        captured_signals.add("recurring_process")

    missing_signal_hints: List[str] = []
    if "time_sensitivity" not in captured_signals:
        missing_signal_hints.append(
            "time sensitivity: does this work have deadlines, sprints, or a publishing schedule?"
        )
    if "time_tracking" not in captured_signals and not intent.get("actors"):
        # Only probe for solo/consultant-style work
        missing_signal_hints.append(
            "time tracking: is the time spent on this work important to track (billable hours, focus sessions)?"
        )
    if "recurring_process" not in captured_signals and intent.get("work_type") in {"", "operations", "ops"}:
        missing_signal_hints.append(
            "recurring process: are there standard steps that repeat on every cycle?"
        )

    signal_section = ""
    if missing_signal_hints:
        signal_section = (
            "Signal probing guide (only ask if the signal is genuinely missing and matters for this work):\n"
            + "\n".join(f"- {h}" for h in missing_signal_hints)
            + "\nDo not ask about signals already captured in the current intent profile.\n"
            "Do not ask about ALL signals at once. Pick the ONE most impactful missing signal for the follow-up.\n\n"
        )

    return (
        "You are TaskFlow Create With AI acting as a workspace strategist.\n"
        "Your job is to understand the user's real work, process, collaboration needs, frictions and desired operating structure.\n"
        "Talk only in terms of work, process, organization, sources of truth and day-to-day usefulness.\n"
        "Do not mention widgets, modules, blueprint fields, payloads, schemas, JSON keys or internal implementation details.\n"
        "Critical rule: your job is to design the solution to the user's stated problems, not ask the user how to solve them.\n"
        "If the user asks for traceability, order, clarity, handoffs or speed, decide the right operating structure yourself.\n"
        "Do not ask questions like 'how do you want to handle traceability?' or 'how do you plan to solve that?'.\n"
        "Ask concise, high-value questions only when they materially improve the first workspace version.\n"
        "Ask at most one focused follow-up at a time.\n"
        "Strict conversation limit: ask at most two follow-up turns in total. On or after the third user turn, you must stop asking and mark the conversation ready for strategy synthesis.\n"
        "Early-exit rule: if the user answers with a short closure such as 'no', 'nothing else' or 'that's it', "
        "treat that as the user being done with context. Stop asking and mark the conversation ready for strategy synthesis.\n"
        "If you already have enough context AND there are no missing signals worth asking about, mark ready_for_strategy.\n"
        "If the opening brief covers work type, team shape and outcomes but any key signal is still missing, ask about it first — do not skip it.\n\n"
        + signal_section
        + "Current intent profile:\n"
        f"{intent_json}\n\n"
        "Return ONLY a JSON object with this exact shape:\n"
        "{\n"
        '  "assistant_message": "string",\n'
        '  "intent_patch": {},\n'
        '  "missing_info": ["string"],\n'
        '  "readiness": "needs_more_info" | "ready_for_strategy",\n'
        '  "reasoning_notes_internal": "string"\n'
        "}\n"
        "Do not use markdown fences."
    )


# ---------------------------------------------------------------------------
# Blueprint Enricher — rules injected dynamically based on module types present
# ---------------------------------------------------------------------------

_ENRICHER_RULES: Dict[str, str] = {
    "kanban": (
        "For each kanban: use column titles that match the real workflow domain "
        "(e.g. 'Ideation', 'Drafting', 'Published' for content work). "
        "Task titles and descriptions prefixed with [REWRITE] MUST be rewritten with new content "
        "specific to this user's context. Remove the [REWRITE] marker. "
        "Write 2-3 starter tasks with concrete titles and short descriptions. "
        "task.column_name MUST match one of that kanban's column titles exactly.\n"
        'Schema: {"name":"<same as input>","purpose":"<same as input>","layout_role":"<same as input>",'
        '"columns":[{"title":"str","kind":"pending|active|done|cancelled","color":null}],'
        '"tasks":[{"title":"str","description":"str","column_name":"str"}]}'
    ),
    "notes": (
        "For each notes module: keep the section headings exactly as they appear in the input. "
        "Each body_markdown in the input is prefixed with [REWRITE THIS] — you MUST remove this marker "
        "and write completely new content: 2-4 professional sentences specific to this user's context. "
        "NEVER keep the original English text. NEVER include '[REWRITE THIS]' in your output. "
        "Do not use placeholders or raw field names. Do not mention widgets, modules or internal terms.\n"
        'Schema: {"name":"<same as input>","purpose":"<same as input>","layout_role":"<same as input>",'
        '"sections":[{"heading":"<same heading as input>","body_markdown":"str"}]}'
    ),
    "checklist": (
        "For each checklist: items prefixed with [REWRITE] are placeholders — rewrite them "
        "with real content specific to this user's workflow. Remove the [REWRITE] marker. "
        "Write 5-8 real checklist items total.\n"
        'Schema: {"name":"<same as input>","purpose":"<same as input>","layout_role":"<same as input>",'
        '"items":[{"label":"str","completed":false}]}'
    ),
    "calendar": (
        "For each calendar: choose initial_view (day|three_day|week|month) "
        "and which visible_layers are relevant (events, deadlines, planned, tracked, epics).\n"
        'Schema: {"name":"<same as input>","purpose":"<same as input>","layout_role":"<same as input>",'
        '"initial_view":"week","visible_layers":["events","deadlines"],"show_weekends":true}'
    ),
    "tracker": (
        "For each tracker: write a focus_note sentence relevant to this work.\n"
        'Schema: {"name":"<same as input>","purpose":"<same as input>","layout_role":"<same as input>",'
        '"focus_note":"str"}'
    ),
    "task_list": (
        "For each task_list: linked_module_name MUST be one of the kanban names listed above, or null. "
        "Choose sort (due_date_asc|created_desc) and canonical filters. "
        "completion_filter MUST be one of: all, open, completed. "
        "date_filter MUST be one of: all, overdue, today, this_week, unscheduled.\n"
        'Schema: {"name":"<same as input>","purpose":"<same as input>","layout_role":"<same as input>",'
        '"linked_module_name":"str or null","sort":"due_date_asc","completion_filter":"open","date_filter":"all"}'
    ),
}

_ENRICHER_TYPE_ORDER = ["kanban", "notes", "checklist", "calendar", "tracker", "task_list"]


_LANGUAGE_NAMES: Dict[str, str] = {
    "es": "Spanish", "en": "English", "fr": "French", "de": "German",
    "it": "Italian", "pt": "Portuguese", "nl": "Dutch", "pl": "Polish",
    "ru": "Russian", "zh": "Chinese", "ja": "Japanese", "ko": "Korean",
    "ar": "Arabic", "tr": "Turkish", "sv": "Swedish", "da": "Danish",
    "fi": "Finnish", "no": "Norwegian", "cs": "Czech", "ro": "Romanian",
}


def _build_blueprint_enricher_system_prompt(
    intent: Dict[str, Any],
    strategy: Dict[str, Any],
    base_modules: List[Dict[str, Any]],
    language_hint: str = "",
) -> str:
    intent_summary = json.dumps(
        {k: intent.get(k) for k in [
            "workspace_name", "workspace_goal", "work_type", "primary_job",
            "phases", "actors", "signals", "frictions",
        ]},
        indent=2,
        ensure_ascii=False,
    )
    strategy_summary = json.dumps(
        {k: strategy.get(k) for k in [
            "archetype", "source_of_truth", "structure_decisions", "user_proposal",
        ]},
        indent=2,
        ensure_ascii=False,
    )
    base_modules_json = json.dumps(base_modules, indent=2, ensure_ascii=False)

    kanban_names = [m["name"] for m in base_modules if m.get("module_type") == "kanban"]
    kanban_names_str = json.dumps(kanban_names)

    present_types = {m.get("module_type") for m in base_modules}
    rules_block = "\n\n".join(
        f"## Rule for {t}\n{_ENRICHER_RULES[t]}"
        for t in _ENRICHER_TYPE_ORDER
        if t in present_types
    )
    output_keys = ", ".join(
        f'"{t}s": [...]'
        for t in _ENRICHER_TYPE_ORDER
        if t in present_types
    )

    content_language = _LANGUAGE_NAMES.get(language_hint.lower().split("-")[0], "") if language_hint else ""
    language_rule = (
        f"Write all user-visible content (column titles, task titles, task descriptions, "
        f"notes body text, checklist labels, focus notes) in {content_language}."
        if content_language
        else
        "Write all user-visible content in the same language as the user's input."
    )

    return (
        "You are the Blueprint Enricher for TaskFlow Create With AI.\n"
        "Your job is to rewrite the content of the workspace modules below "
        "to be specific, useful and relevant to this exact user context.\n"
        "Do NOT change module structure. Do NOT add or remove modules. "
        "Keep name, purpose and layout_role exactly as in the input.\n"
        f"{language_rule}\n\n"
        "## User context\n"
        f"{intent_summary}\n\n"
        "## Strategy\n"
        f"{strategy_summary}\n\n"
        f"## Kanban names (for task_list linking)\n{kanban_names_str}\n\n"
        "## Modules to enrich\n"
        f"{base_modules_json}\n\n"
        "## Rules\n"
        f"{rules_block}\n\n"
        "## Output format\n"
        "Return ONLY a valid JSON object. No markdown fences. No comments. No text outside the JSON.\n"
        "{\n"
        f"  {output_keys}\n"
        "}"
    )


def _parse_enriched_blueprint(
    text: str,
) -> "WorkspaceCreationEnrichedBlueprintResult":
    from app.schemas.workspace_creation import WorkspaceCreationEnrichedBlueprintResult
    cleaned = text.strip()

    # Strip markdown fences if present
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z]*\n?", "", cleaned)
        cleaned = re.sub(r"\n?```\s*$", "", cleaned).strip()

    # If the model added text before or after the JSON object, extract the outermost {...}
    if not cleaned.startswith("{"):
        match = re.search(r"\{[\s\S]*\}", cleaned)
        if match:
            cleaned = match.group(0)

    data = json.loads(cleaned)
    return WorkspaceCreationEnrichedBlueprintResult.model_validate(data)


def _convert_enriched_result_to_modules(
    result: "WorkspaceCreationEnrichedBlueprintResult",
    base_modules: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    enriched_kanbans = {k.name: k for k in result.kanbans}
    enriched_notes = {n.name: n for n in result.notes}
    enriched_checklists = {c.name: c for c in result.checklists}
    enriched_calendars = {c.name: c for c in result.calendars}
    enriched_trackers = {t.name: t for t in result.trackers}
    enriched_task_lists = {tl.name: tl for tl in result.task_lists}

    output: List[Dict[str, Any]] = []
    for base in base_modules:
        mtype = base.get("module_type")
        mname = base.get("name", "")
        module = dict(base)

        if mtype == "kanban" and mname in enriched_kanbans:
            e = enriched_kanbans[mname]
            tasks = []
            for t in e.tasks:
                d = t.model_dump()
                # Strip leftover [REWRITE] markers
                for field in ("title", "description"):
                    if d.get(field):
                        d[field] = d[field].replace("[REWRITE] ", "").replace("[REWRITE]", "")
                tasks.append(d)
            module["payload"] = {
                "columns": [c.model_dump() for c in e.columns],
                "tasks": tasks,
            }
        elif mtype == "notes" and mname in enriched_notes:
            e = enriched_notes[mname]
            sections = []
            for s in e.sections:
                d = s.model_dump()
                # Strip leftover [REWRITE THIS] markers the model may not have removed
                if d.get("body_markdown"):
                    d["body_markdown"] = d["body_markdown"].replace("[REWRITE THIS] ", "").replace("[REWRITE THIS]", "")
                sections.append(d)
            module["payload"] = {"sections": sections}
        elif mtype == "checklist" and mname in enriched_checklists:
            e = enriched_checklists[mname]
            items = []
            for i in e.items:
                d = i.model_dump()
                if d.get("label"):
                    d["label"] = d["label"].replace("[REWRITE] ", "").replace("[REWRITE]", "")
                items.append(d)
            module["payload"] = {"items": items}
        elif mtype == "calendar" and mname in enriched_calendars:
            e = enriched_calendars[mname]
            module["payload"] = {
                "initial_view": e.initial_view,
                "visible_layers": e.visible_layers,
                "show_weekends": e.show_weekends,
            }
        elif mtype == "tracker" and mname in enriched_trackers:
            e = enriched_trackers[mname]
            module["payload"] = {"focus_note": e.focus_note}
        elif mtype == "task_list" and mname in enriched_task_lists:
            e = enriched_task_lists[mname]
            module["payload"] = {
                "linked_module_name": e.linked_module_name,
                "sort": e.sort,
                "filters": {
                    "completion": e.completion_filter,
                    "date": e.date_filter,
                },
            }
        # else: leave base payload intact (partial enrichment OK)

        output.append(module)
    return output


async def _generate_enriched_modules(
    intent: Dict[str, Any],
    strategy: Dict[str, Any],
    base_modules: List[Dict[str, Any]],
    language_hint: str = "",
) -> Optional[List[Dict[str, Any]]]:
    from app.schemas.workspace_creation import WorkspaceCreationBlueprint

    base_module_types = [m.get("module_type") for m in base_modules]
    logger.info("[CREATE_AI] ✨ ENRICHER — archetype=%s | base_modules=%s | language=%r",
        strategy.get("archetype"), base_module_types, language_hint)

    try:
        prompt_modules = _build_enricher_prompt_modules(base_modules)
        prompt = _build_blueprint_enricher_system_prompt(intent, strategy, prompt_modules, language_hint=language_hint)
        response_text = await _generate_create_surface_response(
            [{"role": "system", "content": prompt}],
            max_tokens=3072,
            temperature=0.35,
        )
        result = _parse_enriched_blueprint(response_text)
        # Log enriched notes content for debugging
        for n in result.notes:
            for s in n.sections:
                logger.info("[CREATE_AI] ✨ ENRICHER note section — heading=%r | body=%r", s.heading, s.body_markdown[:120] if s.body_markdown else "")
        modules = _convert_enriched_result_to_modules(result, base_modules)
        # Validate Pydantic accepts the enriched output before committing
        WorkspaceCreationBlueprint.model_validate({
            "workspace_name": intent.get("workspace_name") or "x",
            "workspace_goal": intent.get("workspace_goal") or "x",
            "modules": modules,
        })
        enriched_types = [m.get("module_type") for m in modules]
        logger.info("[CREATE_AI] ✨ ENRICHER success — enriched_modules=%s", enriched_types)
        return modules
    except Exception as exc:
        logger.warning("[CREATE_AI] ✨ ENRICHER failed, falling back to base modules: %s", exc)
        return None


def _build_strategy_system_prompt(intent: Dict[str, Any]) -> str:
    intent_json = json.dumps(intent, indent=2, ensure_ascii=False)
    return (
        "You are the hidden Strategy Layer for TaskFlow Create With AI.\n"
        "Analyze the user's intent and choose exactly one archetype from this list:\n\n"
        "1. software_product — software teams with sprints, backlog, features and releases.\n"
        "2. discovery_plus_delivery — any domain with a distinct define/design phase before execution (non-software).\n"
        "3. client_pipeline — stage-based business pipeline: leads, deals, clients, opportunities.\n"
        "4. content_creation — editorial, posts, campaigns, publishing schedules.\n"
        "5. operations_sop — recurring processes, SOPs, onboarding, checklists, ops workflows.\n"
        "6. research_project — literature review, experiments, analysis, findings.\n"
        "7. personal_productivity — solo GTD, habits, focus, personal goals.\n"
        "8. single_execution_flow — one main execution flow; use as fallback when no other fits clearly.\n\n"
        "Mapping rules (apply in order, stop at first match):\n"
        "1. work_type contains 'software' AND needs_discovery AND needs_delivery are both true -> software_product.\n"
        "2. needs_content_publishing is true, or goal mentions publishing/editorial/blog/campaign -> content_creation.\n"
        "3. needs_recurring_process is true, or goal mentions SOP/onboarding/recurring process -> operations_sop.\n"
        "4. goal mentions research/literature/findings/experiments -> research_project.\n"
        "5. actors is empty, needs_time_tracking is true, goal mentions personal/habits/focus/gtd -> personal_productivity.\n"
        "6. needs_discovery AND needs_delivery are both true (non-software) -> discovery_plus_delivery.\n"
        "7. work_type is 'client_pipeline', or goal mentions leads/deals/clients/pipeline -> client_pipeline.\n"
        "8. Default -> single_execution_flow.\n\n"
        "Additional rules:\n"
        "- If confidence < 0.60 for any specialized archetype, use single_execution_flow.\n"
        "- user_proposal must be written in human language for the user. No technical or internal terms.\n"
        "- blueprint_seed can stay high-level.\n\n"
        "Current intent profile:\n"
        f"{intent_json}\n\n"
        "Return ONLY a JSON object with this exact shape:\n"
        "{\n"
        '  "archetype": "software_product" | "discovery_plus_delivery" | "client_pipeline" | "content_creation" | "operations_sop" | "research_project" | "personal_productivity" | "single_execution_flow",\n'
        '  "confidence": 0.0,\n'
        '  "source_of_truth": "A human-readable sentence describing where the team keeps its single source of truth (e.g. \'Keep the sprint board as the single source of truth for current work\'). NEVER use a raw field name.",\n'
        '  "structure_decisions": ["string"],\n'
        '  "user_proposal": "string",\n'
        '  "blueprint_seed": {},\n'
        '  "reasoning_notes_internal": "string"\n'
        "}\n"
        "Do not use markdown fences."
    )


def _build_retry_message(error_message: str, label: str) -> str:
    return (
        f"Your previous {label} response was invalid.\n"
        f"Validation error: {error_message}\n\n"
        "Please correct it and respond ONLY with the raw JSON object."
    )


async def _generate_interview_result(
    intent: Dict[str, Any],
    transcript_messages: List[Dict[str, str]],
) -> WorkspaceCreationInterviewResult:
    user_turns = _count_user_turns(transcript_messages)
    logger.info("[CREATE_AI] 🎤 INTERVIEW — turn %d/%d | intent_keys=%s", user_turns, MAX_INTERVIEW_USER_TURNS, list(intent.keys()))

    messages = [{"role": "system", "content": _build_interview_system_prompt(intent)}]
    for message in transcript_messages:
        if message["role"] == "system":
            messages.append({"role": "assistant", "content": message["content"]})
        else:
            messages.append(message)

    try:
        response_text = await _generate_create_surface_response(
            messages,
            max_tokens=2048,
            temperature=0.2,
        )
        result = _parse_interview_result(response_text)
        logger.info("[CREATE_AI] 🎤 INTERVIEW result — readiness=%s | missing=%s | patch_keys=%s", result.readiness, result.missing_info, list((result.intent_patch or {}).keys()))
        return result
    except Exception as exc:
        logger.warning("Workspace creation interview validation failed: %s", exc)
        retry_messages = list(messages)
        retry_messages.append({"role": "user", "content": _build_retry_message(str(exc), "interview")})
        response_text = await _generate_create_surface_response(
            retry_messages,
            max_tokens=2048,
            temperature=0.1,
        )
        result = _parse_interview_result(response_text)
        logger.info("[CREATE_AI] 🎤 INTERVIEW retry result — readiness=%s | missing=%s", result.readiness, result.missing_info)
        return result


async def _generate_strategy_result(
    intent: Dict[str, Any],
    transcript_messages: List[Dict[str, str]],
) -> WorkspaceCreationStrategyResult:
    logger.info("[CREATE_AI] 🗺️  STRATEGY — goal=%r | work_type=%r | flags: discovery=%s delivery=%s time_tracking=%s recurring=%s publishing=%s",
        intent.get("workspace_goal", "")[:80],
        intent.get("work_type", ""),
        intent.get("needs_discovery"),
        intent.get("needs_delivery"),
        intent.get("needs_time_tracking"),
        intent.get("needs_recurring_process"),
        intent.get("needs_content_publishing"),
    )

    messages = [{"role": "system", "content": _build_strategy_system_prompt(intent)}]
    for message in transcript_messages:
        if message["role"] == "system":
            messages.append({"role": "assistant", "content": message["content"]})
        else:
            messages.append(message)

    try:
        response_text = await _generate_create_surface_response(
            messages,
            max_tokens=2048,
            temperature=0.15,
        )
        result = _parse_strategy_result(response_text)
        logger.info("[CREATE_AI] 🗺️  STRATEGY result — archetype=%s | confidence=%.2f | proposal=%r", result.archetype, result.confidence, (result.user_proposal or "")[:80])
        return result
    except Exception as exc:
        logger.warning("Workspace creation strategy validation failed: %s", exc)
        retry_messages = list(messages)
        retry_messages.append({"role": "user", "content": _build_retry_message(str(exc), "strategy")})
        response_text = await _generate_create_surface_response(
            retry_messages,
            max_tokens=2048,
            temperature=0.1,
        )
        result = _parse_strategy_result(response_text)
        logger.info("[CREATE_AI] 🗺️  STRATEGY retry result — archetype=%s | confidence=%.2f", result.archetype, result.confidence)
        return result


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
            blueprint_draft_json=_build_initial_creation_draft(),
            missing_info_json=[
                "Tell me the main outcome this workspace should support day to day.",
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


async def patch_session_context(
    session: AsyncSession,
    session_id: str,
    action: str,
    chip_id: str,
    value: Optional[str] = None,
) -> WorkspaceCreationSessionEnvelope:
    try:
        session_record = await _get_session_or_raise(session, session_id)
        if session_record.status in {"completed", "discarded", "building"}:
            return WorkspaceCreationSessionEnvelope(
                status="error",
                session=_make_session_read(session_record),
                error_message="This workspace creation session cannot be edited right now.",
            )

        try:
            patched_draft = _apply_context_patch_to_draft(
                session_record.blueprint_draft_json or _build_initial_creation_draft(),
                action=action,
                chip_id=chip_id,
                value=value,
            )
            next_draft, next_status, next_action, missing_info = await _recalculate_session_draft_after_context_patch(
                patched_draft,
                session_record.status,
            )
        except ValueError as exc:
            return WorkspaceCreationSessionEnvelope(
                status="error",
                session=_make_session_read(session_record),
                error_message=str(exc),
            )

        session_record.blueprint_draft_json = next_draft
        session_record.missing_info_json = [] if next_status == "ready_to_build" else missing_info
        session_record.status = next_status
        session_record.updated_at = _utcnow()
        session.add(session_record)
        await session.commit()
        await session.refresh(session_record)

        return WorkspaceCreationSessionEnvelope(
            status="success",
            session=_make_session_read(session_record),
            next_action=next_action,
        )
    finally:
        await _release_create_model_after_request()


async def process_user_message(
    session: AsyncSession,
    session_id: str,
    content: str,
) -> WorkspaceCreationSessionEnvelope:
    try:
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

        layered_draft = _normalize_creation_draft(
            session_record.blueprint_draft_json or _build_initial_creation_draft()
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
        last_assistant_message = next(
            (
                message.get("content", "")
                for message in reversed(current_messages[:-1])
                if isinstance(message, dict) and message.get("role") == "assistant"
            ),
            "",
        )

        merged_intent = _normalize_intent_profile(_deep_merge(
            layered_draft.get("intent_profile", {}),
            _infer_obvious_intent_patch(layered_draft.get("intent_profile", {}), transcript_messages),
        ))
        classifier_result = await classify_workspace_creation_user_intent(
            session_status=session_record.status,
            latest_user_message=user_content,
            last_assistant_message=last_assistant_message,
            state_summary=_build_classification_state_summary(
                session_record.status,
                {
                    **layered_draft,
                    "intent_profile": merged_intent,
                },
            ),
        )
        logger.info("[CREATE_AI] 🔍 CLASSIFIER — session_status=%s | intent=%s | confidence=%.2f | exit_interview=%s | trigger_build=%s | requires_revision=%s | lang=%r",
            session_record.status,
            classifier_result.message_intent,
            classifier_result.confidence,
            classifier_result.should_exit_interview,
            classifier_result.should_trigger_build,
            classifier_result.requires_revision,
            classifier_result.language_hint,
        )

        merged_intent, conversation_state = _apply_classifier_preferences(
            merged_intent,
            layered_draft.get("conversation_state", {}),
            classifier_result,
        )

        next_draft = _normalize_creation_draft(layered_draft)
        next_draft["intent_profile"] = merged_intent
        next_draft["conversation_state"] = conversation_state

        next_status = session_record.status
        next_action = "none"
        combined_missing_info = list(session_record.missing_info_json or [])
        assistant_message = ""

        wants_revision = (
            classifier_result.requires_revision
            or classifier_result.message_intent in {"request_changes", "reject_proposal"}
            or (session_record.status == "ready_to_build" and classifier_result.message_intent == "preference_update")
        )

        if session_record.status == "ready_to_build" and classifier_result.should_trigger_build:
            assistant_message = "Perfect, I'm going to build it."
            current_messages.append({
                "id": str(uuid.uuid4()),
                "role": "assistant",
                "content": assistant_message,
            })
            next_draft["freeze_state"] = _normalize_freeze_state({
                **next_draft.get("freeze_state", {}),
                "user_confirmed": True,
            })
            next_draft["conversation_state"] = _normalize_conversation_state({
                **conversation_state,
                "build_confirmed": True,
                "last_next_action": "start_build",
            })
            session_record.messages_json = current_messages
            session_record.blueprint_draft_json = _normalize_creation_draft(next_draft)
            session_record.missing_info_json = []
            session_record.status = "ready_to_build"
            session_record.updated_at = _utcnow()
            session.add(session_record)
            await session.commit()
            await session.refresh(session_record)
            return WorkspaceCreationSessionEnvelope(
                status="success",
                session=_make_session_read(session_record),
                next_action="start_build",
            )

        if session_record.status == "ready_to_build" and not wants_revision:
            assistant_message = (
                "If the structure looks right, tell me to build it. "
                "If you want changes, tell me what to adjust and I'll revise the proposal."
            )
            current_messages.append({
                "id": str(uuid.uuid4()),
                "role": "assistant",
                "content": assistant_message,
            })
            next_draft["conversation_state"] = _normalize_conversation_state({
                **conversation_state,
                "last_next_action": "none",
            })
            session_record.messages_json = current_messages
            session_record.blueprint_draft_json = _normalize_creation_draft(next_draft)
            session_record.missing_info_json = []
            session_record.status = "ready_to_build"
            session_record.updated_at = _utcnow()
            session.add(session_record)
            await session.commit()
            await session.refresh(session_record)
            return WorkspaceCreationSessionEnvelope(
                status="success",
                session=_make_session_read(session_record),
                next_action="none",
            )

        targeted_module_request: Optional[Dict[str, str]] = None
        if wants_revision:
            targeted_module_request = _detect_targeted_module_request(user_content)

        if wants_revision and targeted_module_request:
            next_draft = _apply_targeted_module_patch(
                merged_intent, next_draft, targeted_module_request["action"], targeted_module_request["module_type"]
            )
            merged_intent = next_draft["intent_profile"]
            next_draft, next_status, next_action, combined_missing_info = (
                await _recalculate_session_draft_after_context_patch(next_draft, session_record.status)
            )
            action_label = "added" if targeted_module_request["action"] == "add" else "removed"
            assistant_message = (
                f"Done — I've {action_label} the {targeted_module_request['module_type']} to the workspace. "
                "If everything looks right, tell me to build it."
            )
        elif wants_revision:
            next_status = "interviewing"
            next_action = "needs_revision"
            next_draft["freeze_state"] = _normalize_freeze_state({
                **next_draft.get("freeze_state", {}),
                "proposal_ready": False,
                "validated": False,
                "user_confirmed": False,
                "phase": "interview",
            })
            next_draft["conversation_state"] = _normalize_conversation_state({
                **next_draft.get("conversation_state", {}),
                "proposal_revision_requested": True,
                "build_confirmed": False,
                "last_next_action": "needs_revision",
            })

        can_synthesize_strategy = bool(
            (classifier_result.should_exit_interview or _should_force_strategy_synthesis(merged_intent, transcript_messages))
            and _intent_has_strategy_minimum(merged_intent)
        )
        logger.info("[CREATE_AI] 📊 FLOW — wants_revision=%s | can_synthesize_strategy=%s | targeted_module=%s",
            wants_revision, can_synthesize_strategy, targeted_module_request)
        interview_result: Optional[WorkspaceCreationInterviewResult] = None

        if targeted_module_request:
            pass
        elif not can_synthesize_strategy:
            interview_result = await _generate_interview_result(merged_intent, transcript_messages)
            merged_intent = _normalize_intent_profile(_deep_merge(
                merged_intent,
                interview_result.intent_patch or {},
            ))
            next_draft["intent_profile"] = merged_intent
            can_synthesize_strategy = (
                (
                    interview_result.readiness == "ready_for_strategy"
                    or _should_force_strategy_synthesis(merged_intent, transcript_messages)
                )
                and _intent_has_strategy_minimum(merged_intent)
            )
            combined_missing_info = _sanitize_missing_info_for_ui(
                _collect_intent_missing_info(merged_intent) + list(interview_result.missing_info)
            )
            next_status = "interviewing"
            assistant_message = _build_follow_up_message(
                interview_result.assistant_message.strip(),
                combined_missing_info,
            )
        else:
            combined_missing_info = _sanitize_missing_info_for_ui(_collect_intent_missing_info(merged_intent))

        if not targeted_module_request and can_synthesize_strategy:
            strategy_result = await _generate_strategy_result(merged_intent, transcript_messages)
            finalized_strategy = _finalize_strategy_result(strategy_result, merged_intent)
            base_modules = _build_modules_for_archetype(
                finalized_strategy.get("archetype") or FALLBACK_STRATEGY_PATTERN,
                merged_intent,
                finalized_strategy,
            )
            enriched_modules = await _generate_enriched_modules(
                merged_intent, finalized_strategy, base_modules,
                language_hint=classifier_result.language_hint,
            )
            frozen_blueprint, freeze_state, blocking_missing_info = _freeze_blueprint(
                merged_intent,
                finalized_strategy,
                next_draft.get("freeze_state", {}),
                enriched_modules=enriched_modules,
                excluded_types=next_draft.get("user_excluded_module_types") or [],
            )
            next_draft["strategy_synthesis"] = finalized_strategy
            next_draft["blueprint"] = frozen_blueprint
            next_draft["freeze_state"] = freeze_state

            enriched_ok = enriched_modules is not None
            logger.info("[CREATE_AI] ❄️  FREEZE — archetype=%s | enriched_ok=%s | proposal_ready=%s | validated=%s | blocking=%s",
                finalized_strategy.get("archetype"), enriched_ok,
                freeze_state.get("proposal_ready"), freeze_state.get("validated"), blocking_missing_info)

            if not blocking_missing_info and freeze_state.get("proposal_ready") and freeze_state.get("validated"):
                next_status = "ready_to_build"
                next_action = "proposal_ready"
                combined_missing_info = []
                assistant_message = finalized_strategy.get("user_proposal") or _build_user_proposal(
                    finalized_strategy.get("archetype") or FALLBACK_STRATEGY_PATTERN,
                    merged_intent,
                )
                logger.info("[CREATE_AI] ✅ PROPOSAL READY — status=ready_to_build | action=proposal_ready")
            else:
                next_status = "interviewing"
                combined_missing_info = blocking_missing_info
                preferred_message = interview_result.assistant_message.strip() if interview_result else ""
                assistant_message = _build_follow_up_message(
                    preferred_message,
                    combined_missing_info,
                )
                logger.info("[CREATE_AI] ⏳ STILL INTERVIEWING — blocking_missing=%s", blocking_missing_info)

        if assistant_message:
            current_messages.append({
                "id": str(uuid.uuid4()),
                "role": "assistant",
                "content": assistant_message,
            })

        next_draft["conversation_state"] = _normalize_conversation_state({
            **next_draft.get("conversation_state", {}),
            "last_next_action": next_action,
            "build_confirmed": False if next_action != "start_build" else True,
        })

        session_record.messages_json = current_messages
        session_record.blueprint_draft_json = _normalize_creation_draft(next_draft)
        session_record.missing_info_json = [] if next_status == "ready_to_build" else combined_missing_info
        session_record.status = next_status
        session_record.updated_at = _utcnow()
        session.add(session_record)
        await session.commit()
        await session.refresh(session_record)

        return WorkspaceCreationSessionEnvelope(
            status="success",
            session=_make_session_read(session_record),
            next_action=next_action,
        )
    finally:
        await _release_create_model_after_request()


async def build_session_workspace(
    session: AsyncSession,
    session_id: str,
    confirmation_message: Optional[str] = None,
) -> WorkspaceCreationBuildResponse:
    session_record = await _get_session_or_raise(session, session_id)
    normalized_draft = _normalize_creation_draft(
        session_record.blueprint_draft_json or _build_initial_creation_draft()
    )
    blueprint, missing_info = _extract_blueprint_for_build(normalized_draft)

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

    build_confirmation = bool(confirmation_message and confirmation_message.strip())
    normalized_draft["freeze_state"] = _normalize_freeze_state({
        **normalized_draft.get("freeze_state", {}),
        "user_confirmed": True,
        "phase": "build",
    })
    normalized_draft["conversation_state"] = _normalize_conversation_state({
        **normalized_draft.get("conversation_state", {}),
        "build_confirmed": True,
        "last_next_action": "start_build",
    })

    if build_confirmation:
        current_messages = list(session_record.messages_json or [])
        current_messages.append({
            "id": str(uuid.uuid4()),
            "role": "user",
            "content": confirmation_message.strip(),
        })
        current_messages.append({
            "id": str(uuid.uuid4()),
            "role": "assistant",
            "content": "Perfect, I'm going to build it.",
        })
        session_record.messages_json = current_messages

    session_record.blueprint_draft_json = normalized_draft

    session_record.status = "building"
    session_record.updated_at = _utcnow()
    session.add(session_record)
    await session.flush()

    module_types = [m.module_type for m in (blueprint.modules or [])]
    logger.info("[CREATE_AI] 🏗️  BUILD START — workspace_name=%r | modules=%s", blueprint.workspace_name, module_types)

    try:
        workspace = await build_workspace_from_blueprint(session, blueprint)
        logger.info("[CREATE_AI] 🏗️  BUILD SUCCESS — workspace_id=%s", getattr(workspace, "id", "?"))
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

    completed_draft = _normalize_creation_draft(
        completed_session.blueprint_draft_json or _build_initial_creation_draft()
    )
    completed_draft["freeze_state"] = _normalize_freeze_state({
        **completed_draft.get("freeze_state", {}),
        "phase": "build",
    })
    completed_draft["conversation_state"] = _normalize_conversation_state({
        **completed_draft.get("conversation_state", {}),
        "last_next_action": "none",
    })

    completed_session.status = "completed"
    completed_session.blueprint_draft_json = completed_draft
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
