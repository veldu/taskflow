import logging
import re
from typing import Optional, Tuple

from app.llm import LLMModelRole, llm_service
from app.schemas.tools import (
    CreateWidgetTool,
    ManageInitiativeTool,
    ManageTaskTool,
    UpdateNoteContentTool,
)

logger = logging.getLogger(__name__)


class RichContentEnricher:
    def __init__(self) -> None:
        self._brief_tokens = (
            "breve",
            "corto",
            "corta",
            "short",
            "brief",
            "conciso",
            "concisa",
            "literal",
            "tal cual",
            "una frase",
            "one line",
        )
        self._richness_tokens = (
            "guia",
            "guía",
            "completa",
            "completo",
            "mas detalle",
            "más detalle",
            "desarrolla",
            "desarrollalo",
            "desarróllalo",
            "amplia",
            "amplía",
            "expand",
            "detailed",
            "richer",
            "creative",
        )

    def _normalize(self, value: Optional[str]) -> str:
        return value.strip() if isinstance(value, str) else ""

    def _requests_brief_output(self, user_prompt: str) -> bool:
        prompt = self._normalize(user_prompt).lower()
        return any(token in prompt for token in self._brief_tokens)

    def _requests_richer_output(self, user_prompt: str) -> bool:
        prompt = self._normalize(user_prompt).lower()
        return any(token in prompt for token in self._richness_tokens)

    def _contains_rich_structure(self, value: str) -> bool:
        text = self._normalize(value)
        if not text:
            return False

        if re.search(r"<[^>]+>", text):
            return True
        if re.search(r"(^|\n)\s{0,3}(#|\- |\* |\d+\. )", text):
            return True
        if text.count("\n") >= 3:
            return True
        return False

    def _contains_deep_structure(self, value: str) -> bool:
        text = self._normalize(value)
        if not text:
            return False

        if re.search(r"<(h1|h2|h3|blockquote|table|ul|ol)[^>]*>", text):
            return True

        heading_count = len(re.findall(r"(^|\n)\s{0,3}#+\s+", text))
        bullet_count = len(re.findall(r"(^|\n)\s{0,3}(\- |\* |\d+\. )", text))
        paragraph_breaks = text.count("\n\n")
        return heading_count >= 1 or bullet_count >= 5 or paragraph_breaks >= 3

    def _is_shallow_structured_text(self, value: str) -> bool:
        text = self._normalize(value)
        if not text:
            return False

        heading_count = len(re.findall(r"(^|\n)\s{0,3}#+\s+", text))
        bullet_count = len(re.findall(r"(^|\n)\s{0,3}(\- |\* |\d+\. )", text))
        paragraph_breaks = text.count("\n\n")

        if heading_count > 0:
            return False

        return bullet_count > 0 and bullet_count <= 6 and paragraph_breaks <= 2 and len(text) <= 420

    def _should_expand(self, target: str, raw_text: str, user_prompt: str) -> bool:
        text = self._normalize(raw_text)
        if not text:
            return False
        if self._requests_brief_output(user_prompt):
            return False

        if target == "task":
            if self._contains_deep_structure(text):
                return self._requests_richer_output(user_prompt) and len(text) <= 700
            return len(text) <= 700

        has_rich_structure = self._contains_rich_structure(text)
        if has_rich_structure and not self._is_shallow_structured_text(text):
            return False

        max_len = 420 if target == "note" else 260
        if len(text) <= max_len:
            return True

        return self._requests_richer_output(user_prompt) and self._is_shallow_structured_text(text)

    def _strip_code_fences(self, value: str) -> str:
        text = self._normalize(value)
        if text.startswith("```"):
            lines = text.splitlines()
            if len(lines) >= 3 and lines[-1].strip() == "```":
                return "\n".join(lines[1:-1]).strip()
        return text

    def _build_messages(
        self,
        target: str,
        user_prompt: str,
        raw_text: str,
        title: Optional[str] = None,
    ) -> Tuple[list, int, float]:
        language_instruction = (
            "Write in the same language as the source text and user request. "
            "Return only raw Markdown without fences."
        )

        if target == "note":
            system_prompt = (
                "You expand rough note content into polished Markdown for TaskFlow. "
                "Keep the original meaning and facts. Be more useful and slightly more creative, "
                "but do not invent specific dates, owners, commitments, metrics, or technical details. "
                "Use a clear structure with short sections or bullet points when it helps. "
                "Aim for substantial but still compact output. "
                f"{language_instruction}"
            )
            max_tokens = 700
            temperature = 0.6
        else:
            system_prompt = (
                "You expand rough task descriptions into concise, useful Markdown for TaskFlow. "
                "Keep the original meaning and facts. Add helpful structure, but do not invent "
                "specific dates, owners, estimates, commitments, or technical decisions. "
                "Prefer a compact structure such as bullets or short sections for goal, scope, and next steps when implied. "
                f"{language_instruction}"
            )
            max_tokens = 420
            temperature = 0.5

        title_line = f"Title: {title}\n" if self._normalize(title) else ""
        user_message = (
            f"User request:\n{self._normalize(user_prompt)}\n\n"
            f"{title_line}"
            f"Draft content:\n{self._normalize(raw_text)}"
        )
        return (
            [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message},
            ],
            max_tokens,
            temperature,
        )

    async def _expand_text(
        self,
        target: str,
        user_prompt: str,
        raw_text: str,
        title: Optional[str] = None,
    ) -> str:
        messages, max_tokens, temperature = self._build_messages(target, user_prompt, raw_text, title=title)
        try:
            response = await llm_service.generate(
                messages,
                role=LLMModelRole.SPOTLIGHT,
                max_tokens=max_tokens,
                temperature=temperature,
            )
            expanded_text = self._strip_code_fences(response.text)
            return expanded_text or raw_text
        except Exception as exc:
            logger.warning("Rich content expansion failed for %s. Falling back to original text. Error: %s", target, exc)
            return raw_text

    async def maybe_expand_tool_content(self, tool: object, user_prompt: str) -> None:
        if isinstance(tool, UpdateNoteContentTool) and tool.action != "clear":
            if self._should_expand("note", tool.content, user_prompt):
                tool.content = await self._expand_text("note", user_prompt, tool.content)
            return

        if isinstance(tool, CreateWidgetTool) and tool.widget_type == "notes":
            if self._should_expand("note", tool.initial_content or "", user_prompt):
                tool.initial_content = await self._expand_text(
                    "note",
                    user_prompt,
                    tool.initial_content or "",
                    title=tool.widget_name,
                )
            return

        if isinstance(tool, ManageTaskTool) and tool.description is not None:
            if self._should_expand("task", tool.description, user_prompt):
                tool.description = await self._expand_text(
                    "task",
                    user_prompt,
                    tool.description,
                    title=tool.title,
                )
            return

        if isinstance(tool, ManageInitiativeTool) and tool.description is not None:
            if self._should_expand("task", tool.description, user_prompt):
                tool.description = await self._expand_text(
                    "task",
                    user_prompt,
                    tool.description,
                    title=tool.title,
                )
