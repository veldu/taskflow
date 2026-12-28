from __future__ import annotations

import json
import logging
import re
import uuid
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional, Tuple

from app.db.models import WorkspaceCreationSession
from app.llm import LLMModelRole, llm_service
from app.schemas.workspace_creation import (
    WorkspaceCreationBlueprint,
    WorkspaceCreationContextChip,
    WorkspaceCreationInterviewResult,
    WorkspaceCreationLayeredDraft,
    WorkspaceCreationMessage,
    WorkspaceCreationMessageIntentResult,
    WorkspaceCreationPresentation,
    WorkspaceCreationProposalPreview,
    WorkspaceCreationProposalPreviewModule,
    WorkspaceCreationProposalPreviewSummary,
    WorkspaceCreationSessionRead,
    WorkspaceCreationStrategyResult,
)

logger = logging.getLogger(__name__)

ACTIVE_SESSION_STATUSES = ("interviewing", "ready_to_build", "building", "failed")
MAX_INTERVIEW_USER_TURNS = 5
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
ENRICHMENT_FAMILY_ORDER = ["kanban", "checklist", "task_list", "calendar", "notes"]
ENRICHMENT_OUTPUT_KEYS = {
    "kanban": "kanbans",
    "notes": "notes",
    "checklist": "checklists",
    "calendar": "calendars",
    "tracker": "trackers",
    "task_list": "task_lists",
}
GENERIC_CONTENT_PHRASES = {
    "this workspace is designed to",
    "this workspace is built to",
    "this workspace helps",
    "keep work aligned",
    "keep active work aligned",
    "keep the team aligned",
    "keep priorities visible",
    "source of truth for current work",
    "move from planning into execution quickly",
}
INTERNAL_CONTENT_TERMS = {
    "widget",
    "widgets",
    "module",
    "modules",
    "layout_role",
    "blueprint",
    "create with ai",
}
ENGLISH_STOPWORDS = {
    "the", "and", "for", "with", "into", "from", "that", "this", "what", "your", "their",
    "team", "work", "workspace", "need", "needs", "should", "will", "have", "keep", "track",
    "through", "before", "after", "each", "once", "over", "under", "more", "less", "only",
}
SPANISH_STOPWORDS = {
    "que", "para", "con", "sin", "una", "uno", "del", "las", "los", "por", "como", "este",
    "esta", "trabajo", "workspace", "necesito", "quiero", "debe", "deben", "tener", "hacer",
    "entre", "desde", "hasta", "cada", "solo", "claro", "flujo", "equipo",
}
LANGUAGE_MARKERS = {
    "en": [" the ", " and ", " with ", " from ", " current ", " sprint ", " backlog "],
    "es": [" el ", " la ", " los ", " las ", " con ", " para ", " entre ", " sprint ", " backlog "],
}
ARCHETYPE_DOMAIN_VOCAB: Dict[str, List[str]] = {
    "software_product": [
        "backlog", "sprint", "release", "story", "acceptance criteria", "review", "traceability",
    ],
    "discovery_plus_delivery": [
        "requirements", "design", "handoff", "delivery", "scope", "definition",
    ],
    "content_creation": [
        "editorial", "publish", "publication", "draft", "review", "calendar", "brief",
    ],
    "operations_sop": [
        "process", "run", "handoff", "trigger", "exception", "owner", "checklist",
    ],
    "research_project": [
        "sources", "analysis", "findings", "synthesis", "method", "literature",
    ],
    "personal_productivity": [
        "focus", "weekly review", "horizon", "commitments", "today", "this week",
    ],
    "client_pipeline": [
        "lead", "qualified", "proposal", "handoff", "follow-up", "client",
    ],
    "single_execution_flow": [
        "next step", "review", "execution", "priorities",
    ],
}
ARCHETYPE_OPERATIONAL_TONES = {
    "software_product": "delivery_rhythm",
    "discovery_plus_delivery": "handoff_clarity",
    "content_creation": "editorial_coordination",
    "operations_sop": "repeatable_execution",
    "research_project": "evidence_synthesis",
    "personal_productivity": "focus_management",
    "client_pipeline": "pipeline_follow_through",
    "single_execution_flow": "clear_execution",
}
GENERIC_NOTES_HEADINGS = {
    "workspace intent",
    "how work flows",
    "source of truth",
    "objetivo del workspace",
    "como fluye el trabajo",
    "fuente de verdad",
}

SOFTWARE_WORK_PATTERN = re.compile(
    r"\b("
    r"software|code|coding|developer|development|engineering|engineer|backend|frontend|full[\s-]?stack|"
    r"api|app|web app|mobile app|repository|repo|pull request|feature|bug|testing|qa|sprint|"
    r"desarrollador|desarrollo|ingenier[ií]a|programaci[oó]n|aplicaci[oó]n|despliegue|deploy|"
    r"c[oó]digo|pruebas|funcionalidad|microservicio|arquitectura de software"
    r")\b",
    flags=re.IGNORECASE,
)


async def _generate_create_surface_response(
    prompt: Any,
    *,
    max_tokens: int,
    temperature: float,
) -> str:
    result = await llm_service.generate_with_fallback(
        prompt,
        max_tokens=max_tokens,
        temperature=temperature,
        primary_role=LLMModelRole.CREATE,
        fallback_role=LLMModelRole.SPOTLIGHT,
    )
    return result.text


async def _release_create_model_after_request() -> None:
    try:
        create_model_name = await llm_service.get_model_name_for_role(LLMModelRole.CREATE)
        spotlight_model_name = await llm_service.get_model_name_for_role(LLMModelRole.SPOTLIGHT)
        if create_model_name == spotlight_model_name:
            return
        await llm_service.release(role=LLMModelRole.CREATE)
    except Exception as exc:
        logger.warning("Failed to release create model after request: %s", exc)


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


def _normalize_enrichment_meta(raw_meta: Any) -> Dict[str, Any]:
    meta = raw_meta if isinstance(raw_meta, dict) else {}
    raw_families = meta.get("families") if isinstance(meta.get("families"), dict) else {}
    families: Dict[str, Dict[str, Any]] = {}

    for family in ENRICHMENT_FAMILY_ORDER:
        raw_family = raw_families.get(family) if isinstance(raw_families.get(family), dict) else {}
        status = raw_family.get("status")
        try:
            attempts = int(raw_family.get("attempts", 0) or 0)
        except (TypeError, ValueError):
            attempts = 0
        families[family] = {
            "status": status if status in {"success", "retry_success", "fallback", "skipped"} else "skipped",
            "reason": _normalize_text(raw_family.get("reason")),
            "attempts": max(0, min(2, attempts)),
            "deferred_retry": bool(raw_family.get("deferred_retry", False)),
        }

    pending_families = [
        family
        for family in meta.get("pending_families", [])
        if isinstance(family, str) and family in ENRICHMENT_FAMILY_ORDER
    ] if isinstance(meta.get("pending_families"), list) else []

    return {
        "families": families,
        "pending_families": _unique_strings(pending_families),
    }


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
    fallback_reason = _normalize_text(strategy.get("fallback_reason"))
    if fallback_reason:
        supporting_lines = [fallback_reason] + supporting_lines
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
    software_signals = bool(SOFTWARE_WORK_PATTERN.search(user_text)) or current_intent.get("work_type") == "product_software"
    needs_discovery = current_intent.get("needs_discovery", False) or bool(re.search(r"\bdiscovery\b", lowered_user_text))
    needs_delivery = (
        current_intent.get("needs_delivery", False)
        or bool(re.search(r"\bdelivery\b", lowered_user_text))
        or software_signals
    )
    needs_traceability = current_intent.get("needs_traceability", False) or bool(
        re.search(r"\b(traceability|trazabilidad)\b", lowered_user_text)
    )
    needs_content_publishing = current_intent.get("needs_content_publishing", False) or bool(
        re.search(
            r"\b(publish|editorial|content calendar|blog|posts|campaign|"
            r"publicar|publicaci[oó]n|calendario editorial|campa[nñ]a|redacci[oó]n|contenido)\b",
            lowered_user_text,
        )
    )
    needs_recurring_process = current_intent.get("needs_recurring_process", False) or bool(
        re.search(
            r"\b(onboarding|sop|recurring|handoff|"
            r"proceso repetitivo|proceso recurrente|runbook|checklist de proceso|procedimiento)\b",
            lowered_user_text,
        )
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
        "product_software" if software_signals else ""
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
    raw_matched_archetype = strategy.get("matched_archetype")
    matched_archetype = raw_matched_archetype.strip() if isinstance(raw_matched_archetype, str) else None
    if matched_archetype not in SUPPORTED_STRATEGY_PATTERNS:
        matched_archetype = None

    return {
        "archetype": archetype,
        "matched_archetype": matched_archetype,
        "confidence": _clamp_confidence(strategy.get("confidence")),
        "fallback_reason": _normalize_text(strategy.get("fallback_reason")),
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
        "enrichment_meta": _normalize_enrichment_meta(conversation_state.get("enrichment_meta")),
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
    return signals >= 3


def _should_force_strategy_synthesis(
    intent: Dict[str, Any],
    transcript_messages: List[Dict[str, str]],
) -> bool:
    if not _intent_has_strategy_minimum(intent):
        return False

    user_turn_count = _count_user_turns(transcript_messages)
    if user_turn_count >= MAX_INTERVIEW_USER_TURNS:
        return True

    # Never force synthesis before the user has had at least 3 turns, regardless of signal richness.
    # This ensures the LLM always asks a minimum of 2 follow-up questions.
    return user_turn_count >= 3 and _intent_has_rich_strategy_signals(intent)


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


def _default_source_of_truth(intent: Dict[str, Any]) -> str:
    if intent.get("needs_discovery") and intent.get("needs_delivery"):
        return "Keep decisions in discovery and execution aligned inside the same workspace."
    if intent.get("work_type") == "client_pipeline":
        return "Keep the live pipeline as the operational source of truth."
    return "Keep the active workflow and key decisions aligned in this workspace."
