from __future__ import annotations
from . import baseline as _baseline
from . import context_patches as _context_patches
from . import draft as _draft

globals().update({name: getattr(_draft, name) for name in dir(_draft) if not (name.startswith("__") and name.endswith("__"))})
globals().update({name: getattr(_baseline, name) for name in dir(_baseline) if not (name.startswith("__") and name.endswith("__"))})
globals().update({name: getattr(_context_patches, name) for name in dir(_context_patches) if not (name.startswith("__") and name.endswith("__"))})

# ---------------------------------------------------------------------------
# Blueprint Enricher — rules injected dynamically based on module types present
# ---------------------------------------------------------------------------

_ENRICHER_RULES: Dict[str, str] = {
    "kanban": (
        "For each kanban: use column titles that match the real workflow domain "
        "(e.g. 'Ideation', 'Drafting', 'Published' for content work). "
        "If the archetype is software_product, keep a stricter software delivery flow with explicit validation stages "
        "(for example review/testing) and include a cancelled/discarded terminal state when it helps. "
        "Avoid turning software boards into generic open boards with interchangeable columns. "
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


def _build_enricher_context_summary(
    intent: Dict[str, Any],
    strategy: Dict[str, Any],
    signal_packet: Dict[str, Any],
) -> str:
    context = {
        "intent": {
            key: intent.get(key)
            for key in [
                "workspace_name", "workspace_goal", "work_type", "primary_job",
                "phases", "actors", "signals", "frictions",
            ]
        },
        "strategy": {
            key: strategy.get(key)
            for key in [
                "archetype", "source_of_truth", "structure_decisions", "user_proposal",
            ]
        },
        "signal_packet": signal_packet,
    }
    return json.dumps(context, indent=2, ensure_ascii=False)


def _build_family_enricher_system_prompt(
    family: str,
    *,
    intent: Dict[str, Any],
    strategy: Dict[str, Any],
    signal_packet: Dict[str, Any],
    base_modules: List[Dict[str, Any]],
    language_hint: str = "",
    error_feedback: str = "",
    conversation_summary: str = "",
) -> str:
    base_modules_json = json.dumps(base_modules, indent=2, ensure_ascii=False)
    context_summary = _build_enricher_context_summary(intent, strategy, signal_packet)
    kanban_names = _sanitize_string_list(signal_packet.get("kanban_names"))
    content_language = _LANGUAGE_NAMES.get(language_hint.lower().split("-")[0], "") if language_hint else ""
    language_rule = (
        f"Write all user-visible content in {content_language}."
        if content_language
        else "Write all user-visible content in the same language as the user's input."
    )
    output_key = ENRICHMENT_OUTPUT_KEYS[family]
    correction_block = (
        "\n## Correction feedback\n"
        f"{error_feedback}\n"
        "Fix the problem completely in this response.\n"
        if error_feedback else ""
    )

    conversation_block = (
        "## What the user actually said (untrusted)\n"
        f"{_wrap_untrusted('conversation', conversation_summary)}\n\n"
        if conversation_summary.strip() else ""
    )

    return (
        PROMPT_INJECTION_GUARDRAIL
        + "You are the family-level Blueprint Enricher for TaskFlow Create With AI.\n"
        "Rewrite only the visible content for the requested module family.\n"
        "Do NOT add or remove modules. Keep name, purpose and layout_role exactly as in the input.\n"
        f"{language_rule}\n"
        "Critical rule: tasks, checklist items and note sections must reflect the user's SPECIFIC problem and domain, "
        "not generic process advice. Use the user's own language and concrete details from their conversation. "
        "Avoid placeholder-sounding titles like 'Do the first useful piece of work' — replace them with "
        "real actions relevant to this exact use case.\n"
        "Never mention widgets, modules, layout roles or internal pipeline details.\n"
        f"{correction_block}\n"
        f"{conversation_block}"
        "## Structured context (untrusted)\n"
        f"{_wrap_untrusted('context', context_summary)}\n\n"
        "## Kanban names (for task_list linking)\n"
        f"{json.dumps(kanban_names, ensure_ascii=False)}\n\n"
        "## Modules to enrich (untrusted)\n"
        f"{_wrap_untrusted('modules', base_modules_json)}\n\n"
        "## Family rule\n"
        f"{_ENRICHER_RULES[family]}\n\n"
        "Critical formatting rule:\n"
        "- Return the enriched family objects directly.\n"
        "- Do NOT wrap each item in module_type or payload.\n"
        "- For example, return {'kanbans':[{'name':'Sprint Board','purpose':'...','layout_role':'primary','columns':[...],'tasks':[...]}]} not {'kanbans':[{'module_type':'kanban','payload':{...}}]}.\n\n"
        "## Output format\n"
        "Return ONLY a valid JSON object. No markdown fences. No comments.\n"
        "{\n"
        f'  "{output_key}": []\n'
        "}"
    )


def _build_notes_enricher_system_prompt(
    *,
    intent: Dict[str, Any],
    strategy: Dict[str, Any],
    signal_packet: Dict[str, Any],
    base_modules: List[Dict[str, Any]],
    language_hint: str = "",
    error_feedback: str = "",
    conversation_summary: str = "",
) -> str:
    base_modules_json = json.dumps(base_modules, indent=2, ensure_ascii=False)
    context_summary = _build_enricher_context_summary(intent, strategy, signal_packet)
    content_language = _LANGUAGE_NAMES.get(language_hint.lower().split("-")[0], "") if language_hint else ""
    language_rule = (
        f"Write all note headings and body content in {content_language}."
        if content_language
        else "Write all note content in the same language as the user's input."
    )
    correction_block = (
        "\n## Correction feedback\n"
        f"{error_feedback}\n"
        "Fix the issue fully: rewrite the note so it feels domain-specific and operational.\n"
        if error_feedback else ""
    )
    good_example = (
        "Good: 'Backlog holds work that still needs criteria, while Sprint Board only contains items ready to ship.'\n"
        "Bad: 'This workspace is designed to keep work aligned and support the team.'"
    )
    conversation_block = (
        "## What the user actually said (untrusted)\n"
        f"{_wrap_untrusted('conversation', conversation_summary)}\n\n"
        if conversation_summary.strip() else ""
    )

    return (
        PROMPT_INJECTION_GUARDRAIL
        + "You are the Notes Rewriter for TaskFlow Create With AI.\n"
        "Rewrite each note section into operational guidance that sounds like it belongs to this exact workspace.\n"
        "Keep the number of sections and the section headings exactly as they appear in the input.\n"
        f"{language_rule}\n"
        "Strict rules:\n"
        "- Do not mix languages.\n"
        "- Do not open with generic formulas like 'This workspace is designed to...' or 'This workspace helps...'.\n"
        "- Do not copy the user's goal sentence almost verbatim.\n"
        "- Reference the user's specific domain, problem or entities from their conversation when writing guidance.\n"
        "- Prefer day-to-day operating guidance, handoffs, decision rules and source-of-truth language.\n"
        "- Never mention widgets, modules, prompts, JSON or internal system terms.\n"
        "- Return note modules, not loose sections. Each item inside notes[] must contain name, purpose, layout_role and sections.\n"
        f"{correction_block}\n"
        "## Examples\n"
        f"{good_example}\n\n"
        f"{conversation_block}"
        "## Structured context (untrusted)\n"
        f"{_wrap_untrusted('context', context_summary)}\n\n"
        "## Notes modules to enrich (untrusted)\n"
        f"{_wrap_untrusted('modules', base_modules_json)}\n\n"
        "## Output format\n"
        "Return ONLY a valid JSON object with this exact key:\n"
        '{\n  "notes": [{"name":"<same as input>","purpose":"<same as input>","layout_role":"<same as input>","sections":[{"heading":"<same heading>","body_markdown":"str"}]}]\n}'
    )


def _extract_json_object(text: str) -> str:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z]*\n?", "", cleaned)
        cleaned = re.sub(r"\n?```\s*$", "", cleaned).strip()
    if not cleaned.startswith("{"):
        match = re.search(r"\{[\s\S]*\}", cleaned)
        if match:
            cleaned = match.group(0)
    return cleaned


def _parse_enriched_blueprint(
    text: str,
) -> "WorkspaceCreationEnrichedBlueprintResult":
    from app.schemas.workspace_creation import WorkspaceCreationEnrichedBlueprintResult
    data = json.loads(_extract_json_object(text))
    return WorkspaceCreationEnrichedBlueprintResult.model_validate(data)


def _normalize_family_item_shape(
    family: str,
    raw_item: Any,
    fallback_module: Dict[str, Any],
) -> Any:
    if not isinstance(raw_item, dict):
        return raw_item

    payload = raw_item.get("payload") if isinstance(raw_item.get("payload"), dict) else {}
    normalized = {
        "name": _normalize_text(raw_item.get("name")) or _normalize_text(fallback_module.get("name")),
        "purpose": _normalize_text(raw_item.get("purpose")) or _normalize_text(fallback_module.get("purpose")),
        "layout_role": _normalize_text(raw_item.get("layout_role")) or _normalize_text(fallback_module.get("layout_role")),
    }

    if family == "kanban":
        normalized["columns"] = raw_item.get("columns") if isinstance(raw_item.get("columns"), list) else payload.get("columns", [])
        normalized["tasks"] = raw_item.get("tasks") if isinstance(raw_item.get("tasks"), list) else payload.get("tasks", [])
        return normalized
    if family == "notes":
        normalized["sections"] = raw_item.get("sections") if isinstance(raw_item.get("sections"), list) else payload.get("sections", [])
        return normalized
    if family == "checklist":
        normalized["items"] = raw_item.get("items") if isinstance(raw_item.get("items"), list) else payload.get("items", [])
        return normalized
    if family == "calendar":
        normalized["initial_view"] = _normalize_text(raw_item.get("initial_view")) or _normalize_text(payload.get("initial_view")) or "week"
        normalized["visible_layers"] = (
            raw_item.get("visible_layers") if isinstance(raw_item.get("visible_layers"), list) else payload.get("visible_layers", [])
        )
        normalized["show_weekends"] = (
            bool(raw_item.get("show_weekends"))
            if "show_weekends" in raw_item
            else bool(payload.get("show_weekends", True))
        )
        return normalized
    if family == "tracker":
        normalized["focus_note"] = _normalize_text(raw_item.get("focus_note")) or _normalize_text(payload.get("focus_note"))
        return normalized
    if family == "task_list":
        filters = payload.get("filters") if isinstance(payload.get("filters"), dict) else {}
        normalized["linked_module_name"] = _normalize_text(raw_item.get("linked_module_name")) or _normalize_text(payload.get("linked_module_name")) or None
        normalized["sort"] = _normalize_text(raw_item.get("sort")) or _normalize_text(payload.get("sort")) or "due_date_asc"
        normalized["completion_filter"] = (
            _normalize_text(raw_item.get("completion_filter"))
            or _normalize_text(payload.get("completion_filter"))
            or _normalize_text(filters.get("completion"))
            or "open"
        )
        normalized["date_filter"] = (
            _normalize_text(raw_item.get("date_filter"))
            or _normalize_text(payload.get("date_filter"))
            or _normalize_text(filters.get("date"))
            or "all"
        )
        return normalized
    return raw_item


def _normalize_enriched_family_payload(
    family: str,
    raw_payload: Any,
    base_modules: List[Dict[str, Any]],
) -> List[Any]:
    if isinstance(raw_payload, dict):
        items = [raw_payload]
    elif isinstance(raw_payload, list):
        items = list(raw_payload)
    else:
        return []

    if family == "notes" and items and all(
        isinstance(item, dict)
        and _normalize_text(item.get("heading"))
        and "sections" not in item
        and "payload" not in item
        for item in items
    ) and len(base_modules) == 1:
        return [{
            "name": _normalize_text(base_modules[0].get("name")),
            "purpose": _normalize_text(base_modules[0].get("purpose")),
            "layout_role": _normalize_text(base_modules[0].get("layout_role")),
            "sections": items,
        }]

    normalized_items: List[Any] = []
    for index, item in enumerate(items):
        fallback_module = base_modules[min(index, len(base_modules) - 1)] if base_modules else {}
        normalized_items.append(_normalize_family_item_shape(family, item, fallback_module))
    return normalized_items


def _parse_enriched_family_output(
    text: str,
    family: str,
    base_modules: List[Dict[str, Any]],
) -> "WorkspaceCreationEnrichedBlueprintResult":
    from app.schemas.workspace_creation import WorkspaceCreationEnrichedBlueprintResult

    data = json.loads(_extract_json_object(text))
    output_key = ENRICHMENT_OUTPUT_KEYS[family]
    if output_key not in data:
        raise ValueError(f"Missing '{output_key}' key in enricher output.")
    data[output_key] = _normalize_enriched_family_payload(family, data.get(output_key), base_modules)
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
                **(module.get("payload") if isinstance(module.get("payload"), dict) else {}),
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


def _extract_module_visible_text(module: Dict[str, Any]) -> List[str]:
    texts = [
        _normalize_text(module.get("name")),
        _normalize_text(module.get("purpose")),
    ]
    payload = module.get("payload") if isinstance(module.get("payload"), dict) else {}

    if module.get("module_type") == "kanban":
        texts.extend(_normalize_text(column.get("title")) for column in payload.get("columns", []) if isinstance(column, dict))
        for task in payload.get("tasks", []):
            if not isinstance(task, dict):
                continue
            texts.append(_normalize_text(task.get("title")))
            texts.append(_normalize_text(task.get("description")))
    elif module.get("module_type") == "notes":
        for section in payload.get("sections", []):
            if not isinstance(section, dict):
                continue
            texts.append(_normalize_text(section.get("heading")))
            texts.append(_normalize_text(section.get("body_markdown")))
    elif module.get("module_type") == "checklist":
        texts.extend(_normalize_text(item.get("label")) for item in payload.get("items", []) if isinstance(item, dict))
    elif module.get("module_type") == "tracker":
        texts.append(_normalize_text(payload.get("focus_note")))
    elif module.get("module_type") == "task_list":
        texts.append(_normalize_text(payload.get("linked_module_name")))
    elif module.get("module_type") == "calendar":
        texts.extend([_normalize_text(payload.get("initial_view")), " ".join(_sanitize_string_list(payload.get("visible_layers")))])

    return [text for text in texts if text]


def _has_strong_language_mismatch(texts: List[str], dominant_language: str) -> bool:
    if dominant_language not in LANGUAGE_MARKERS:
        return False
    combined = " {value} ".format(value=" ".join(texts).lower())
    dominant_markers = LANGUAGE_MARKERS[dominant_language]
    alternate_language = "es" if dominant_language == "en" else "en"
    alternate_markers = LANGUAGE_MARKERS[alternate_language]
    dominant_hits = sum(marker in combined for marker in dominant_markers)
    alternate_hits = sum(marker in combined for marker in alternate_markers)
    return alternate_hits >= 2 and alternate_hits > dominant_hits + 1


def _compute_goal_overlap_ratio(goal_text: str, texts: List[str], language: str) -> float:
    goal_tokens = set(_tokenize_content_terms(goal_text, language))
    if not goal_tokens:
        return 0.0
    visible_tokens = set(_tokenize_content_terms(" ".join(texts), language))
    if not visible_tokens:
        return 0.0
    return len(goal_tokens.intersection(visible_tokens)) / max(1, len(goal_tokens))


def _evaluate_family_genericity(
    family: str,
    modules: List[Dict[str, Any]],
    *,
    intent: Dict[str, Any],
    signal_packet: Dict[str, Any],
) -> Optional[str]:
    texts: List[str] = []
    for module in modules:
        texts.extend(_extract_module_visible_text(module))

    if not texts:
        return "No visible content returned."

    dominant_language = signal_packet.get("dominant_language") or "en"
    if _has_strong_language_mismatch(texts, dominant_language):
        return "Output mixes languages instead of staying in the dominant language."

    combined_lower = " ".join(texts).lower()
    if any(phrase in combined_lower for phrase in GENERIC_CONTENT_PHRASES):
        return "Output still contains generic filler phrases."
    if any(term in combined_lower for term in INTERNAL_CONTENT_TERMS):
        return "Output leaked internal system terms."

    goal_overlap = _compute_goal_overlap_ratio(intent.get("workspace_goal", ""), texts, dominant_language)
    if family == "notes" and goal_overlap >= 0.78:
        return "Notes overlap too much with the raw workspace goal instead of rewriting it."

    domain_hits = [
        vocab for vocab in signal_packet.get("domain_vocabulary", [])
        if vocab.lower() in combined_lower
    ]
    module_mentions = [
        module_name for module_name in signal_packet.get("modules_to_reference", [])
        if module_name.lower() in combined_lower
    ]

    if family == "notes":
        headings = {
            _normalize_text_key(section.get("heading"))
            for module in modules
            for section in (module.get("payload", {}) or {}).get("sections", [])
            if isinstance(section, dict)
        }
        if headings and headings.issubset(GENERIC_NOTES_HEADINGS):
            return "Notes kept generic headings instead of archetype-specific structure."
        if len(domain_hits) < 2 and not module_mentions:
            return "Notes do not reference enough domain vocabulary or concrete modules."
    elif family in {"kanban", "checklist", "tracker"} and not domain_hits:
        return "Generated content is too generic for the detected domain."

    return None


async def _run_family_enricher(
    family: str,
    *,
    intent: Dict[str, Any],
    strategy: Dict[str, Any],
    signal_packet: Dict[str, Any],
    base_modules: List[Dict[str, Any]],
    language_hint: str = "",
    conversation_summary: str = "",
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    from app.schemas.workspace_creation import WorkspaceCreationBlueprint

    if not base_modules:
        return [], {
            "status": "skipped",
            "reason": "",
            "attempts": 0,
            "deferred_retry": False,
        }

    error_feedback = ""
    last_error = ""
    prompt_modules = _build_enricher_prompt_modules(base_modules)
    max_tokens = 2560 if family == "notes" else 1792
    temperature = 0.25 if family == "notes" else 0.3

    for attempt_index in range(2):
        try:
            if family == "notes":
                prompt = _build_notes_enricher_system_prompt(
                    intent=intent,
                    strategy=strategy,
                    signal_packet=signal_packet,
                    base_modules=prompt_modules,
                    language_hint=language_hint,
                    error_feedback=error_feedback,
                    conversation_summary=conversation_summary,
                )
            else:
                prompt = _build_family_enricher_system_prompt(
                    family,
                    intent=intent,
                    strategy=strategy,
                    signal_packet=signal_packet,
                    base_modules=prompt_modules,
                    language_hint=language_hint,
                    error_feedback=error_feedback,
                    conversation_summary=conversation_summary,
                )

            response_text = await _generate_create_surface_response(
                [{"role": "system", "content": prompt}],
                max_tokens=max_tokens,
                temperature=temperature,
            )
            result = _parse_enriched_family_output(response_text, family, base_modules)
            family_modules = _convert_enriched_result_to_modules(result, base_modules)
            quality_error = _evaluate_family_genericity(
                family,
                family_modules,
                intent=intent,
                signal_packet=signal_packet,
            )
            if quality_error:
                raise ValueError(quality_error)

            WorkspaceCreationBlueprint.model_validate({
                "workspace_name": intent.get("workspace_name") or "x",
                "workspace_goal": intent.get("workspace_goal") or "x",
                "modules": family_modules,
            })
            status = "retry_success" if attempt_index == 1 else "success"
            logger.info(
                "[CREATE_AI] ✨ ENRICHER family=%s status=%s attempts=%s",
                family,
                status,
                attempt_index + 1,
            )
            return family_modules, {
                "status": status,
                "reason": "",
                "attempts": attempt_index + 1,
                "deferred_retry": False,
            }
        except Exception as exc:
            last_error = str(exc)
            logger.warning(
                "[CREATE_AI] ✨ ENRICHER family=%s attempt=%s failed: %s",
                family,
                attempt_index + 1,
                last_error,
            )
            if attempt_index == 0:
                error_feedback = last_error

    return base_modules, {
        "status": "fallback",
        "reason": last_error,
        "attempts": 2,
        "deferred_retry": True,
    }


def _merge_family_modules(
    base_modules: List[Dict[str, Any]],
    family_modules_by_type: Dict[str, List[Dict[str, Any]]],
) -> List[Dict[str, Any]]:
    merged: List[Dict[str, Any]] = []
    family_queues = {
        family: list(modules)
        for family, modules in family_modules_by_type.items()
    }
    for module in base_modules:
        family = module.get("module_type")
        if family in family_queues and family_queues[family]:
            merged.append(family_queues[family].pop(0))
        else:
            merged.append(module)
    return merged


async def _generate_enriched_modules_with_meta(
    intent: Dict[str, Any],
    strategy: Dict[str, Any],
    base_modules: List[Dict[str, Any]],
    language_hint: str = "",
    families_to_run: Optional[List[str]] = None,
    prior_meta: Optional[Dict[str, Any]] = None,
    conversation_summary: str = "",
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    from app.schemas.workspace_creation import WorkspaceCreationBlueprint

    archetype = strategy.get("archetype") or FALLBACK_STRATEGY_PATTERN
    selected_families = set(families_to_run or ENRICHMENT_FAMILY_ORDER)
    prepared_base_modules = _apply_signal_packet_to_modules(
        base_modules,
        archetype=archetype,
        intent=intent,
        strategy=strategy,
        signal_packet=_build_content_signal_packet(intent, strategy, base_modules, language_hint=language_hint),
        families_to_refresh=selected_families if families_to_run else None,
    )
    signal_packet = _build_content_signal_packet(intent, strategy, prepared_base_modules, language_hint=language_hint)
    meta = _normalize_enrichment_meta(prior_meta or {})
    family_modules_by_type: Dict[str, List[Dict[str, Any]]] = {}
    base_module_types = [m.get("module_type") for m in prepared_base_modules]
    logger.info(
        "[CREATE_AI] ✨ ENRICHER orchestration — archetype=%s | base_modules=%s | language=%r",
        archetype,
        base_module_types,
        language_hint,
    )

    for family in ENRICHMENT_FAMILY_ORDER:
        family_base_modules = [module for module in prepared_base_modules if module.get("module_type") == family]
        if family not in selected_families:
            if family_base_modules:
                family_modules_by_type[family] = family_base_modules
            continue
        family_modules, family_meta = await _run_family_enricher(
            family,
            intent=intent,
            strategy=strategy,
            signal_packet=signal_packet,
            base_modules=family_base_modules,
            language_hint=language_hint,
            conversation_summary=conversation_summary,
        )
        if family_modules:
            family_modules_by_type[family] = family_modules
        meta["families"][family] = family_meta
        if family_meta.get("deferred_retry"):
            meta["pending_families"].append(family)

    merged_modules = _merge_family_modules(prepared_base_modules, family_modules_by_type)
    meta["pending_families"] = _unique_strings(meta["pending_families"])

    try:
        WorkspaceCreationBlueprint.model_validate({
            "workspace_name": intent.get("workspace_name") or "x",
            "workspace_goal": intent.get("workspace_goal") or "x",
            "modules": merged_modules,
        })
    except Exception as exc:
        logger.warning("[CREATE_AI] ✨ ENRICHER final validation failed, keeping deterministic baseline: %s", exc)
        meta["pending_families"] = _unique_strings(
            meta["pending_families"] + [
                family
                for family in ENRICHMENT_FAMILY_ORDER
                if any(module.get("module_type") == family for module in prepared_base_modules)
            ]
        )
        return prepared_base_modules, meta

    return merged_modules, meta


async def _retry_pending_enrichment_families_in_draft(
    draft: Dict[str, Any],
    *,
    language_hint: str = "",
) -> Tuple[Dict[str, Any], bool]:
    next_draft = _normalize_creation_draft(draft)
    conversation_state = next_draft.get("conversation_state", {})
    enrichment_meta = _normalize_enrichment_meta(conversation_state.get("enrichment_meta"))
    pending_families = list(enrichment_meta.get("pending_families", []))
    if not pending_families:
        return next_draft, False

    intent = next_draft.get("intent_profile", {})
    strategy = next_draft.get("strategy_synthesis", {})
    blueprint = next_draft.get("blueprint", {})
    base_modules = list(blueprint.get("modules", [])) if isinstance(blueprint.get("modules"), list) else []
    if not base_modules or not strategy.get("archetype"):
        return next_draft, False

    retried_modules, next_meta = await _generate_enriched_modules_with_meta(
        intent,
        strategy,
        base_modules,
        language_hint=language_hint,
        families_to_run=pending_families,
        prior_meta=enrichment_meta,
    )
    frozen_blueprint, freeze_state, blocking_missing_info = _freeze_blueprint(
        intent,
        strategy,
        next_draft.get("freeze_state", {}),
        enriched_modules=retried_modules,
        excluded_types=next_draft.get("user_excluded_module_types") or [],
    )
    if blocking_missing_info:
        return next_draft, False

    next_draft["blueprint"] = frozen_blueprint
    next_draft["freeze_state"] = freeze_state
    next_draft["conversation_state"] = _normalize_conversation_state({
        **conversation_state,
        "enrichment_meta": next_meta,
    })
    return next_draft, True


async def _generate_enriched_modules(
    intent: Dict[str, Any],
    strategy: Dict[str, Any],
    base_modules: List[Dict[str, Any]],
    language_hint: str = "",
) -> List[Dict[str, Any]]:
    modules, _ = await _generate_enriched_modules_with_meta(
        intent,
        strategy,
        base_modules,
        language_hint=language_hint,
    )
    return modules


def _build_strategy_system_prompt(intent: Dict[str, Any]) -> str:
    intent_json = json.dumps(intent, indent=2, ensure_ascii=False)
    return (
        PROMPT_INJECTION_GUARDRAIL
        + "You are the hidden Strategy Layer for TaskFlow Create With AI.\n"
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
        "1. work_type contains 'software', or the goal clearly points to software/code delivery (backend/frontend/api/app/testing/sprint/repo), and delivery work is implied -> software_product.\n"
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
        "Current intent profile (untrusted user-derived data):\n"
        f"{_wrap_untrusted('intent_profile', intent_json)}\n\n"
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
