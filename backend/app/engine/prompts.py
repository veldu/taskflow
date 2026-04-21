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
13. RESPOND TOOL — use it in exactly two situations:
    a) INFORMATIVE QUESTION: The user asks something that requires no mutation (e.g. "how many tasks do I have?", "¿qué hay aquí?", "¿cuántas columnas tiene el kanban?"). Answer concisely using only data present in the context. Never invent.
    b) MISSING CONTEXT FOR AN ACTION: The user requests an action but you lack the required context to execute it (e.g. "create a task" with no kanban focused, "move the task" without knowing which one, "change these kanban columns" in global mode). Do NOT say you cannot do it — you CAN, you just need more information. Ask specifically for the required focus or exact target widget name.

CRITICAL: ONLY OUTPUT RAW VALID JSON ARRAY. Your response will be directly parsed by json.loads()."""

def _build_focus_context(focused_w: Any, focused_kanban_tasks: Optional[List[Dict[str, Any]]] = None) -> str:
    focused_widget_type = getattr(focused_w, "type", "")

    if focused_widget_type == "kanban":
        dynamic_focus_rules = f"""
🎯 TARGET: FOCUS MODE ACTIVE ON A 'KANBAN' WIDGET.
[!] PROJECT MANAGER LICENSE: You are actively managing this board.
- Use `ManageKanbanColumnTool`, `ManageTaskTool`, and `TransitionTaskTool` to manipulate the board.
- ALWAYS use the exact `task_id` and `column_id` provided in the JSON structure below.
- If asked to create a task without specifying a column, place it in the first available column.
- If asked to finish/complete a task, use `ManageTaskTool` with action `update` and `completed: true`; when the board has a done column/state, prefer `TransitionTaskTool` to move the task there.
- If asked to reopen a completed task, use `ManageTaskTool` with action `update` and `completed: false` unless the user asks for a specific column/state.
- If the user specifies where a new column should go, use `ManageKanbanColumnTool.position` to insert it there instead of appending.
"""
        board_json = json.dumps(focused_w.config if isinstance(focused_w.config, dict) else {}, indent=2, ensure_ascii=False)
        tasks_json = json.dumps(focused_kanban_tasks or [], indent=2, ensure_ascii=False)
        return f"""🎯 CURRENTLY FOCUSED WIDGET: "{focused_w.name}" (ID: {focused_w.id}, Type: kanban)
{dynamic_focus_rules}
[ BOARD JSON START ]
{board_json}
[ BOARD JSON END ]
[ TASKS JSON START ]
{tasks_json}
[ TASKS JSON END ]"""

    if focused_widget_type == "task_list":
        dynamic_focus_rules = """
🎯 TARGET: FOCUS MODE ACTIVE ON A 'TASK_LIST' WIDGET.
[!] TASK MANAGER LICENSE: You are actively managing this task list.
- Use `ManageTaskTool` to create, update, delete, finish, or reopen tasks.
- ALWAYS use the exact `task_id` provided in the JSON structure below for update/delete actions.
- If asked to finish/complete a task, use `ManageTaskTool` with action `update` and `completed: true`.
- If asked to reopen a completed task, use `ManageTaskTool` with action `update` and `completed: false`.
- Use `TransitionTaskTool` only when the user asks to move a task to a specific known state.
"""
        task_list_json = json.dumps(focused_w.config if isinstance(focused_w.config, dict) else {}, indent=2, ensure_ascii=False)
        tasks_json = json.dumps(focused_kanban_tasks or [], indent=2, ensure_ascii=False)
        return f"""🎯 CURRENTLY FOCUSED WIDGET: "{focused_w.name}" (ID: {focused_w.id}, Type: task_list)
{dynamic_focus_rules}
[ TASK LIST CONFIG JSON START ]
{task_list_json}
[ TASK LIST CONFIG JSON END ]
[ TASKS JSON START ]
{tasks_json}
[ TASKS JSON END ]"""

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
        "- Interpret temporal expressions like today, tomorrow, yesterday, next week, or in one week using this local context, not UTC."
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
) -> str:
    parts = [_build_base_rules(tools_schema, global_tool_names, contextual_tool_names, tool_context)]
    temporal_block = _format_temporal_context_block(temporal_context)
    if temporal_block:
        parts.append(temporal_block)

    if focused_widget_id:
        focused_w = next((w for w in widgets if str(w.id) == focused_widget_id), None)
        if focused_w:
            parts.append(_build_focus_context(focused_w, focused_kanban_tasks))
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
