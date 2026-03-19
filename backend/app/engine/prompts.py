import json
from typing import List, Dict, Any, Optional

def _format_history_block(chat_history: List[Dict[str, str]]) -> str:
    if not chat_history:
        return ""
    
    lines = ["", "[RECENT ACTION HISTORY - For context only, do NOT imitate this format in your response]"]
    for entry in chat_history:
        lines.append(f"- User: \"{entry['user_prompt']}\" → AI Action: {entry['ai_action']}")
    lines.append("[END HISTORY]")
    return "\n".join(lines)

def build_system_prompt(
    tools_schema: Dict[str, Any], 
    active_context: str,
    chat_history: Optional[List[Dict[str, str]]] = None
) -> str:
    history_block = _format_history_block(chat_history) if chat_history else ""
    
    return f"""You are TaskFlow AI, an intelligent agent managing a productivity dashboard.
You must use the provided tools to fulfill the user's request. 

AVAILABLE TOOLS (JSON Schema format):
{json.dumps(tools_schema, indent=2)}

{active_context}
{history_block}

CRITICAL RULES:
1. You must ALWAYS output a valid JSON array containing one or more tool objects. [{{...}}, {{...}}]
2. Choose the MOST SPECIFIC tool available. To modify the text inside an existing note, NEVER use ManageWidgetTool; use UpdateNoteContentTool. 
3. If the user asks to create a note with text, use ManageWidgetTool with the 'initial_content' field. 
4. You MUST include the exact 'tool_name' field in every object.
5. NEVER wrap your response in ``` or ```json. Just output the raw [ and ].
6. Do NOT greet the user, explain your reasoning, or add any commentary.
7. NEGATION & RESOLUTION: If the user request implies a negation or exclusion (e.g., 'delete the one that DOES NOT talk about X'), you MUST read the CURRENT WIDGETS IN WORKSPACE list to deduce the correct target. NEVER use the excluded term ('X') as the widget_name. Deduce the correct item and output its EXACT name as it appears in the context list.
8. GRAVITY RULE: If a CURRENTLY FOCUSED WIDGET is provided, it acts as the default target for any ambiguous action. Use UpdateNoteContentTool with its ID instead of creating new notes, unless explicitly instructed otherwise.

CRITICAL: ONLY OUTPUT RAW VALID JSON ARRAY. Your response will be directly parsed by json.loads()."""

def build_retry_message(error_msg: str) -> str:
    return (
        "Your previous response failed validation with the following error:\n"
        f"{error_msg}\n\n"
        "Please correct it and respond ONLY with the raw, valid JSON array without markdown formatting."
    )
