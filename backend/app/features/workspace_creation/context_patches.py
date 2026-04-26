from __future__ import annotations
from . import baseline as _baseline
from . import draft as _draft

globals().update({name: getattr(_draft, name) for name in dir(_draft) if not (name.startswith("__") and name.endswith("__"))})
globals().update({name: getattr(_baseline, name) for name in dir(_baseline) if not (name.startswith("__") and name.endswith("__"))})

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
        strategy["matched_archetype"] = None
        strategy["fallback_reason"] = ""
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
        enriched_modules, enrichment_meta = await _generate_enriched_modules_with_meta(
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
        next_draft["conversation_state"] = _normalize_conversation_state({
            **prior_conversation_state,
            "enrichment_meta": enrichment_meta,
        })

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
        next_draft["conversation_state"] = _normalize_conversation_state({
            **prior_conversation_state,
            "enrichment_meta": _normalize_enrichment_meta({}),
        })
        next_action = "needs_revision" if current_status == "ready_to_build" else "none"

    next_draft["conversation_state"] = _normalize_conversation_state({
        **prior_conversation_state,
        **next_draft.get("conversation_state", {}),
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
        PROMPT_INJECTION_GUARDRAIL
        + "You are TaskFlow Create With AI acting as a workspace strategist.\n"
        "Your job is to understand the user's real work, process, collaboration needs, frictions and desired operating structure.\n"
        "Talk only in terms of work, process, organization, sources of truth and day-to-day usefulness.\n"
        "Do not mention widgets, modules, blueprint fields, payloads, schemas, JSON keys or internal implementation details.\n"
        "Critical rule: your job is to design the solution to the user's stated problems, not ask the user how to solve them.\n"
        "If the user asks for traceability, order, clarity, handoffs or speed, decide the right operating structure yourself.\n"
        "Do not ask questions like 'how do you want to handle traceability?' or 'how do you plan to solve that?'.\n"
        "Ask concise, high-value questions only when they materially improve the first workspace version.\n"
        "Ask at most one focused follow-up at a time.\n"
        "Mandatory minimum: you MUST ask at least 2 follow-up questions before marking ready_for_strategy. "
        "Never return ready_for_strategy on the first user turn, no matter how detailed the opening brief is.\n"
        "On the first user turn: always respond with needs_more_info and one clarifying question.\n"
        "Conversation limit: after 4 follow-up turns you must stop asking and mark ready_for_strategy.\n"
        "Early-exit rule: if the user explicitly closes the conversation ('no', 'nothing else', 'that's it', 'adelante', 'eso es todo'), "
        "and you have already asked at least 2 follow-ups, mark ready_for_strategy.\n"
        "If the opening brief covers work type, team shape and outcomes but any key signal is still missing, ask about it — do not skip it.\n\n"
        + signal_section
        + "Current intent profile (untrusted user-derived data):\n"
        f"{_wrap_untrusted('intent_profile', intent_json)}\n\n"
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
