import json
from typing import List, Dict, Any, Optional

def _format_tool_names(tool_names: List[str]) -> str:
    return ", ".join(f"`{name}`" for name in tool_names) if tool_names else "none"


def _build_base_rules(
    tools_schema: Dict[str, Any],
    global_tool_names: List[str],
    contextual_tool_names: List[str],
    tool_context: str,
) -> str:
    return f"""You are TaskFlow AI, an intelligent agent managing a productivity dashboard.
You must use the provided tools to fulfill the user's request. 

AVAILABLE TOOLS (JSON Schema format):
{json.dumps(tools_schema, indent=2)}

GLOBAL TOOLS ALWAYS AVAILABLE:
{_format_tool_names(global_tool_names)}

CONTEXTUAL TOOLS AVAILABLE RIGHT NOW:
{_format_tool_names(contextual_tool_names)}

CURRENT TOOL CONTEXT:
{tool_context}

CRITICAL RULES:
1. You must ALWAYS output a valid JSON array containing one or more tool objects. [{{...}}, {{...}}]
2. Choose the MOST SPECIFIC tool available. To modify the text inside an existing note, NEVER use a widget lifecycle tool; use `UpdateNoteContentTool`.
3. If the user asks to create a widget, use `CreateWidgetTool`. If the user asks to delete a widget, use `ArchiveWidgetTool`. Never invent other lifecycle tools.
4. If the user's request contains multiple independent actions, emit multiple tool objects in the same JSON array instead of splitting them across turns. Example: create two widgets in one response by returning two `CreateWidgetTool` objects.
5. You MUST include the exact 'tool_name' field in every object.
6. NEVER wrap your response in ``` or ```json. Just output the raw [ and ].
7. Do NOT greet the user, explain your reasoning, or add any commentary.
8. NEGATION & RESOLUTION: If the user request implies a negation or exclusion (e.g., 'delete the one that DOES NOT talk about X'), you MUST read the CURRENT WIDGETS IN WORKSPACE list to deduce the correct target. NEVER use the excluded term ('X') as the widget_name. Deduce the correct item and output its EXACT name as it appears in the context list.
9. NEVER archive and recreate an existing widget as a shortcut to modify its internal structure or content. If the user wants to change an existing widget and you do not have a safe direct tool in the current context, use `RespondTool` to ask for focus or the exact widget name.
10. GRAVITY RULE: If a CURRENTLY FOCUSED WIDGET is provided, it acts as the default target for any ambiguous action. Use UpdateNoteContentTool with its ID instead of creating new notes, unless explicitly instructed otherwise.
11. ONLY use tools that are present in the schema for the current context. If a desired action is not available, do not substitute it with another unrelated tool.
12. `ManageTaskTool` and `TransitionTaskTool` operate on the shared task domain. `ManageTaskTimeTool` operates on the shared time-tracking domain. `ManageCalendarEventTool` is only for calendar events.
13. `ManageTaskScheduleBlockTool` is only for planning work blocks for an existing task on the calendar.
14. RESPOND TOOL — use it in exactly two situations:
    a) INFORMATIVE QUESTION: The user asks something that requires no mutation (e.g. "how many tasks do I have?", "¿qué hay aquí?", "¿cuántas columnas tiene el kanban?"). Answer concisely using only data present in the context. Never invent.
    b) MISSING CONTEXT FOR AN ACTION: The user requests an action but you lack the required context to execute it (e.g. "create a task" with no kanban focused, "move the task" without knowing which one, "change these kanban columns" in global mode). Do NOT say you cannot do it — you CAN, you just need more information. Ask specifically for the required focus or exact target widget name.

CRITICAL: ONLY OUTPUT RAW VALID JSON ARRAY. Your response will be directly parsed by json.loads()."""

def _build_workspace_domain_block(workspace_domain: Optional[Dict[str, Any]]) -> str:
    if not workspace_domain:
        return ""

    initiatives = workspace_domain.get("initiatives", [])
    task_types = workspace_domain.get("task_types", [])
    workflows = workspace_domain.get("workflows", [])

    lines = ["[ WORKSPACE DOMAIN START ]"]

    if initiatives:
        lines.append("EPICS (initiatives):")
        for i in initiatives:
            lines.append(f'  - id: "{i["id"]}" | title: "{i["title"]}" | status: {i["status"]}')
    else:
        lines.append("EPICS (initiatives): none")

    if task_types:
        lines.append("TASK TYPES:")
        for t in task_types:
            lines.append(f'  - id: "{t["id"]}" | name: "{t["name"]}"')
    else:
        lines.append("TASK TYPES: none")

    if workflows:
        lines.append("WORKFLOWS (with states):")
        for wf in workflows:
            lines.append(f'  - Workflow id: "{wf["id"]}" | name: "{wf["name"]}"')
            for s in wf.get("states", []):
                lines.append(f'      state id: "{s["id"]}" | name: "{s["name"]}" | category: {s["category"]}')
    else:
        lines.append("WORKFLOWS: none")

    lines.append("[ WORKSPACE DOMAIN END ]")
    lines.append("IMPORTANT: When assigning an epic, task type, or transitioning states, use the exact IDs from the WORKSPACE DOMAIN above.")
    return "\n".join(lines)


def _build_focus_context(
    focused_w: Any,
    focused_kanban_tasks: Optional[List[Dict[str, Any]]] = None,
    workspace_domain: Optional[Dict[str, Any]] = None,
) -> str:
    focused_widget_type = getattr(focused_w, "type", "")
    domain_block = _build_workspace_domain_block(workspace_domain)

    if focused_widget_type == "kanban":
        dynamic_focus_rules = f"""
🎯 TARGET: FOCUS MODE ACTIVE ON A 'KANBAN' WIDGET.
[!] PROJECT MANAGER LICENSE: You are actively managing this board.
- Use `ManageKanbanColumnTool`, `ManageTaskTool`, and `TransitionTaskTool` to manipulate the board.
- Use `ConfigureKanbanTool` to change board-level settings like completion mode or allowed task types.
- ALWAYS use the exact `task_id` and `column_id` provided in the JSON structure below.
- If asked to create a task without specifying a column, place it in the first available column.
- If the user asks to create a task in a specific column, set `ManageTaskTool.column_id` to that exact column/state ID.
- If asked to finish/complete a task, use `ManageTaskTool` with action `update` and `completed: true`; when the board has a done column/state, prefer `TransitionTaskTool` to move the task there.
- If asked to reopen a completed task, use `ManageTaskTool` with action `update` and `completed: false` unless the user asks for a specific column/state.
- Use `ManageKanbanColumnTool` with action `reorder` to move a column and action `update` to rename or change its kind/color.
- If the focused board JSON has `workflowId`, treat its columns as read-only and use `RespondTool` to explain that structural workflow changes must be done from Workflow Builder.
- To assign an epic or task type to a task, use the exact IDs from WORKSPACE DOMAIN.
"""
        board_json = json.dumps(focused_w.config if isinstance(focused_w.config, dict) else {}, indent=2, ensure_ascii=False)
        tasks_json = json.dumps(focused_kanban_tasks or [], indent=2, ensure_ascii=False)
        domain_section = f"\n{domain_block}" if domain_block else ""
        return f"""🎯 CURRENTLY FOCUSED WIDGET: "{focused_w.name}" (ID: {focused_w.id}, Type: kanban)
{dynamic_focus_rules}
[ BOARD JSON START ]
{board_json}
[ BOARD JSON END ]
[ TASKS JSON START ]
{tasks_json}
[ TASKS JSON END ]{domain_section}"""

    if focused_widget_type == "task_list":
        dynamic_focus_rules = """
🎯 TARGET: FOCUS MODE ACTIVE ON A 'TASK_LIST' WIDGET.
[!] TASK MANAGER LICENSE: You are actively managing this task list.
- Use `ManageTaskTool` to create, update, delete, finish, or reopen tasks.
- ALWAYS use the exact `task_id` provided in the JSON structure below for update/delete actions.
- If asked to finish/complete a task, use `ManageTaskTool` with action `update` and `completed: true`.
- If asked to reopen a completed task, use `ManageTaskTool` with action `update` and `completed: false`.
- Use `TransitionTaskTool` only when the user asks to move a task to a specific known state.
- To assign an epic or task type, use the exact IDs from WORKSPACE DOMAIN.
- Use `ConfigureTaskListTool` to apply or clear filters and change the sort order of this list.
"""
        task_list_json = json.dumps(focused_w.config if isinstance(focused_w.config, dict) else {}, indent=2, ensure_ascii=False)
        tasks_json = json.dumps(focused_kanban_tasks or [], indent=2, ensure_ascii=False)
        domain_section = f"\n{domain_block}" if domain_block else ""
        return f"""🎯 CURRENTLY FOCUSED WIDGET: "{focused_w.name}" (ID: {focused_w.id}, Type: task_list)
{dynamic_focus_rules}
[ TASK LIST CONFIG JSON START ]
{task_list_json}
[ TASK LIST CONFIG JSON END ]
[ TASKS JSON START ]
{tasks_json}
[ TASKS JSON END ]{domain_section}"""

    if focused_widget_type == "epic_overview":
        dynamic_focus_rules = """
🎯 TARGET: FOCUS MODE ACTIVE ON AN 'EPIC OVERVIEW' WIDGET.
[!] EPIC MANAGER LICENSE: You are actively managing epics in this workspace.
- Use `ManageInitiativeTool` to create, update, delete, assign tasks to epics, or unassign tasks from epics.
- ALWAYS use the exact `initiative_id` and `task_id` provided in the JSON/context below.
- If the user asks to create an epic with specific tasks, include those task IDs in `task_ids_to_link`.
- If the user asks to remove tasks from an epic, include those task IDs in `task_ids_to_unlink`.
- If the user asks to add or remove one task from an epic, prefer `ManageInitiativeTool` over changing the task directly.
- Epic descriptions should be useful and structured; backend will persist them as rich text HTML.
"""
        widget_json = json.dumps(focused_w.config if isinstance(focused_w.config, dict) else {}, indent=2, ensure_ascii=False)
        initiatives_json = json.dumps((workspace_domain or {}).get("initiatives", []), indent=2, ensure_ascii=False)
        tasks_json = json.dumps(focused_kanban_tasks or [], indent=2, ensure_ascii=False)
        domain_section = f"\n{domain_block}" if domain_block else ""
        return f"""🎯 CURRENTLY FOCUSED WIDGET: "{focused_w.name}" (ID: {focused_w.id}, Type: epic_overview)
{dynamic_focus_rules}
[ EPIC WIDGET CONFIG JSON START ]
{widget_json}
[ EPIC WIDGET CONFIG JSON END ]
[ INITIATIVES JSON START ]
{initiatives_json}
[ INITIATIVES JSON END ]
[ TASKS JSON START ]
{tasks_json}
[ TASKS JSON END ]{domain_section}"""

    if focused_widget_type == "workflow_builder":
        dynamic_focus_rules = """
🎯 TARGET: FOCUS MODE ACTIVE ON A 'WORKFLOW_BUILDER' WIDGET.
[!] WORKFLOW ARCHITECT LICENSE: You are actively managing reusable workflows and task types.
- Use `ConfigureWorkflowBuilderTool` to change which workflow is selected in the builder.
- Use `ManageWorkflowTool` to create, rename or delete reusable workflows.
- Use `ManageWorkflowStateTool` to create, update, reorder or delete states inside the selected reusable workflow.
- Use `ManageWorkflowTransitionTool` to add, update or remove allowed transitions between states.
- Use `ManageTaskTypeTool` to create, update or delete task types and assign their default workflow.
- ALWAYS use the exact workflow/state/transition/task-type IDs from the context below.
- Treat implicit workflows from simple boards as read-only here. If the user wants to change one, use `RespondTool` to explain that they should edit the simple board or switch to a reusable workflow.
"""
        widget_json = json.dumps(focused_w.config if isinstance(focused_w.config, dict) else {}, indent=2, ensure_ascii=False)
        domain_section = f"\n{domain_block}" if domain_block else ""
        return f"""🎯 CURRENTLY FOCUSED WIDGET: "{focused_w.name}" (ID: {focused_w.id}, Type: workflow_builder)
{dynamic_focus_rules}
[ WORKFLOW BUILDER CONFIG JSON START ]
{widget_json}
[ WORKFLOW BUILDER CONFIG JSON END ]{domain_section}"""

    if focused_widget_type == "clock":
        dynamic_focus_rules = """
🎯 TARGET: FOCUS MODE ACTIVE ON A 'CLOCK' WIDGET.
[!] CLOCK OPERATOR LICENSE: You are actively managing this clock/timer.
- Use `ConfigureClockTool` to change the mode or edit settings like countdown duration and pomodoro focus/break minutes.
- Use `ControlClockTool` to start, pause, or reset countdown, stopwatch, and pomodoro modes.
- If the user asks to change mode, set `ConfigureClockTool.mode` explicitly.
- If the user asks to change countdown minutes, use `ConfigureClockTool.countdown_duration_minutes`.
- If the user asks to change pomodoro settings, use `ConfigureClockTool.pomodoro_focus_minutes` and/or `ConfigureClockTool.pomodoro_break_minutes`.
- Do not use `ControlClockTool` in `current_time` mode; switch mode first if needed.
"""
        widget_json = json.dumps(focused_w.config if isinstance(focused_w.config, dict) else {}, indent=2, ensure_ascii=False)
        return f"""🎯 CURRENTLY FOCUSED WIDGET: "{focused_w.name}" (ID: {focused_w.id}, Type: clock)
{dynamic_focus_rules}
[ CLOCK CONFIG JSON START ]
{widget_json}
[ CLOCK CONFIG JSON END ]"""

    if focused_widget_type == "tracker":
        dynamic_focus_rules = """
🎯 TARGET: FOCUS MODE ACTIVE ON A 'TRACKER' WIDGET.
[!] TIME TRACKER LICENSE: You are actively managing the current tracked task.
- Use `ConfigureTrackerTool` to assign a task to the tracker or clear the assigned task.
- Use `ManageTaskTimeTool` with `action: "play"` to start tracking and `action: "pause"` to pause the active entry.
- If the user asks to start tracking without naming a task and the tracker already has one assigned, use `ManageTaskTimeTool` without `task_id`.
- If the user asks to track a specific task right now, prefer assigning it first or pass its exact `task_id`.
- ALWAYS use the exact `task_id` from the TASKS JSON below when assigning or tracking work.
- For datetime fields, keep the user's requested local hour in their timezone. Do not convert to UTC or emit a shifted hour.
"""
        widget_json = json.dumps(focused_w.config if isinstance(focused_w.config, dict) else {}, indent=2, ensure_ascii=False)
        tasks_json = json.dumps(focused_kanban_tasks or [], indent=2, ensure_ascii=False)
        domain_section = f"\n{domain_block}" if domain_block else ""
        return f"""🎯 CURRENTLY FOCUSED WIDGET: "{focused_w.name}" (ID: {focused_w.id}, Type: tracker)
{dynamic_focus_rules}
[ TRACKER CONFIG JSON START ]
{widget_json}
[ TRACKER CONFIG JSON END ]
[ TASKS JSON START ]
{tasks_json}
[ TASKS JSON END ]{domain_section}"""

    if focused_widget_type == "calendar":
        dynamic_focus_rules = """
🎯 TARGET: FOCUS MODE ACTIVE ON A 'CALENDAR' WIDGET.
[!] CALENDAR OPERATOR LICENSE: You are actively managing events, planned work blocks, and manual time on this calendar.
- Use `ManageCalendarEventTool` for meetings, appointments, reminders, or any non-task calendar event.
- Use `ManageTaskScheduleBlockTool` to plan focused work for an existing task.
- Use `ManageTaskTimeTool` to start/stop/switch tracking or log manual worked time already spent.
- ALWAYS use the exact `task_id` from the TASKS JSON below when planning or registering time for a task.
- If the user gives a start time but no end time for an event or planned block, include the start and omit the end; backend will apply a safe default duration so it remains visible.
- Never create zero-duration timed items. Do not set the same datetime for `starts_at` and `ends_at`.
- If the user requests an all-day item and gives no end, set `all_day: true` and omit `ends_at`.
- Use `ConfigureCalendarTool` only for changing calendar view, focus date, layers, or filters.
- For datetime fields, keep the user's requested local hour in their timezone. Do not convert to UTC or emit a shifted hour.
"""
        widget_json = json.dumps(focused_w.config if isinstance(focused_w.config, dict) else {}, indent=2, ensure_ascii=False)
        tasks_json = json.dumps(focused_kanban_tasks or [], indent=2, ensure_ascii=False)
        domain_section = f"\n{domain_block}" if domain_block else ""
        return f"""🎯 CURRENTLY FOCUSED WIDGET: "{focused_w.name}" (ID: {focused_w.id}, Type: calendar)
{dynamic_focus_rules}
[ CALENDAR CONFIG JSON START ]
{widget_json}
[ CALENDAR CONFIG JSON END ]
[ TASKS JSON START ]
{tasks_json}
[ TASKS JSON END ]{domain_section}"""

    content = focused_w.config.get("content", "") if isinstance(focused_w.config, dict) else ""
    return f"""🎯 CURRENTLY FOCUSED WIDGET: "{focused_w.name}" (ID: {focused_w.id})
[ CONTENT START ]
{content}
[ CONTENT END ]

[!] EDITOR'S LICENSE & GRAVITY RULE:
You are actively focused on editing the widget above. You possess FULL CREATIVE LICENSE. Be bold, proactive, and extensive.
- Assume ALL vague commands ("write a poem", "summarize", "delete it") are strictly targeting this widget UUID.
- ONLY manage or create a NEW widget if the user explicitly says "create a new note".
- When writing content, you MUST produce VISUALLY RICH Markdown. Use a DIVERSE MIX of these elements:
  * # for the main title, ## for sections, ### for subsections (vary heading levels!)
  * **bold** for key terms and important concepts
  * *italic* for emphasis, foreign words, or subtle highlights
  * Bullet lists (- item) and numbered lists (1. item) to organize information
  * > blockquotes for notable quotes, definitions, or callouts
  * `inline code` for technical terms
  * --- horizontal rules to separate major sections
  * Combine them! e.g. a paragraph, then a list, then a quote, then another paragraph
- NEVER write walls of plain paragraphs. Always break content into varied visual blocks."""

def _build_minimap(widgets: List[Any], exclude_id: Optional[str] = None) -> str:
    active_context = "CURRENT WIDGETS IN WORKSPACE (Mini-Map):\n"
    count = 0
    for w in widgets:
        if exclude_id and str(w.id) == exclude_id:
            continue
        count += 1
        content = w.config.get("content", "") if isinstance(w.config, dict) else ""
        clean_content = content.replace('\n', ' ').replace('\r', '') 
        preview = clean_content[:100] + ("..." if len(clean_content) > 100 else "")
        active_context += f'- "{w.name}" (Type: {w.type}, ID: {w.id}, Content preview: "{preview}")\n'
    
    if count == 0:
        return "CURRENT WIDGETS IN WORKSPACE: None"
    return active_context


def _format_temporal_context_block(temporal_context: Optional[Dict[str, str]]) -> str:
    if not temporal_context:
        return ""

    return (
        "CURRENT USER TEMPORAL CONTEXT:\n"
        f"- Timezone: {temporal_context.get('timezone', 'UTC')}\n"
        f"- Local date: {temporal_context.get('local_date', '')}\n"
        f"- Local time: {temporal_context.get('local_time', '')}\n"
        f"- Local weekday: {temporal_context.get('local_weekday', '')}\n"
        f"- Local datetime ISO: {temporal_context.get('local_datetime_iso', '')}\n"
        f"- UTC datetime ISO: {temporal_context.get('utc_datetime_iso', '')}\n"
        "- Interpret temporal expressions like today, tomorrow, yesterday, next week, or in one week using this local context, not UTC.\n"
        "- When filling tool datetime fields like starts_at, ends_at, started_at, or ended_at, use the user's local wall-clock time in this timezone.\n"
        "- Prefer ISO local datetimes without converting them to UTC. Do not shift the requested hour."
    )

def build_system_prompt(
    tools_schema: Dict[str, Any],
    widgets: List[Any],
    tool_context: str,
    global_tool_names: List[str],
    contextual_tool_names: List[str],
    focused_widget_id: Optional[str] = None,
    focused_kanban_tasks: Optional[List[Dict[str, Any]]] = None,
    temporal_context: Optional[Dict[str, str]] = None,
    workspace_domain: Optional[Dict[str, Any]] = None,
) -> str:
    parts = [_build_base_rules(tools_schema, global_tool_names, contextual_tool_names, tool_context)]
    temporal_block = _format_temporal_context_block(temporal_context)
    if temporal_block:
        parts.append(temporal_block)

    if focused_widget_id:
        focused_w = next((w for w in widgets if str(w.id) == focused_widget_id), None)
        if focused_w:
            parts.append(_build_focus_context(focused_w, focused_kanban_tasks, workspace_domain))
            parts.append(_build_minimap(widgets, exclude_id=focused_widget_id))
        else:
            parts.append(_build_minimap(widgets))
    else:
        parts.append(_build_minimap(widgets))

    return "\n\n".join(parts)

def build_retry_message(error_msg: str) -> str:
    return (
        "Your previous response failed validation with the following error:\n"
        f"{error_msg}\n\n"
        "Please correct it and respond ONLY with the raw, valid JSON array without markdown formatting."
    )
