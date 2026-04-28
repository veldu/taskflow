from html import escape
from html.parser import HTMLParser
from typing import Any, Dict, List, Optional
from urllib.parse import urlparse


_ALLOWED_TAGS = {
    "a",
    "blockquote",
    "br",
    "code",
    "em",
    "h1",
    "h2",
    "h3",
    "hr",
    "li",
    "ol",
    "p",
    "pre",
    "s",
    "strong",
    "span",
    "u",
    "ul",
}
_VOID_TAGS = {"br", "hr"}
_DANGEROUS_TAGS = {"script", "style", "iframe", "object", "embed"}
_ALLOWED_ATTRS = {
    "a": {"href", "title", "target", "rel"},
    "code": {"class"},
    "pre": {"class"},
    "span": {
        "data-internal-reference-chip",
        "data-target-kind",
        "data-target-id",
        "data-workspace-id",
        "data-label-snapshot",
        "data-type-snapshot",
        "data-widget-type-snapshot",
        "contenteditable",
    },
}


def _sanitize_href(value: str) -> Optional[str]:
    candidate = value.strip()
    if not candidate:
        return None
    parsed = urlparse(candidate)
    if parsed.scheme and parsed.scheme.lower() not in {"http", "https", "mailto", "tel"}:
        return None
    if candidate.startswith(("javascript:", "data:", "vbscript:")):
        return None
    return candidate


def _sanitize_class(value: str) -> Optional[str]:
    tokens = [token.strip() for token in value.split() if token.strip()]
    safe_tokens = [token for token in tokens if token.replace("-", "").replace("_", "").isalnum()]
    if not safe_tokens:
        return None
    return " ".join(safe_tokens[:4])


def _sanitize_attrs(tag: str, attrs: List[tuple[str, Optional[str]]]) -> Dict[str, str]:
    allowed = _ALLOWED_ATTRS.get(tag, set())
    sanitized: Dict[str, str] = {}

    for attr_name, attr_value in attrs:
        if attr_name not in allowed or attr_value is None:
            continue
        if attr_name == "href":
            safe_href = _sanitize_href(attr_value)
            if safe_href:
                sanitized["href"] = safe_href
            continue
        if attr_name == "target":
            if attr_value == "_blank":
                sanitized["target"] = "_blank"
                sanitized["rel"] = "noopener noreferrer"
            continue
        if attr_name == "rel":
            continue
        if attr_name == "class":
            safe_class = _sanitize_class(attr_value)
            if safe_class:
                sanitized["class"] = safe_class
            continue
        if attr_name == "contenteditable":
            if attr_value in {"false", "true"}:
                sanitized["contenteditable"] = attr_value
            continue

        clean_value = attr_value.strip()
        if clean_value:
            sanitized[attr_name] = clean_value

    return sanitized


class _RichTextSanitizer(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self._parts: List[str] = []
        self._dangerous_depth = 0

    def handle_starttag(self, tag: str, attrs: List[tuple[str, Optional[str]]]) -> None:
        normalized_tag = tag.lower()
        if normalized_tag in _DANGEROUS_TAGS:
            self._dangerous_depth += 1
            return
        if self._dangerous_depth > 0 or normalized_tag not in _ALLOWED_TAGS:
            return

        sanitized_attrs = _sanitize_attrs(normalized_tag, attrs)
        attrs_text = "".join(
            ' %s="%s"' % (name, escape(value, quote=True))
            for name, value in sanitized_attrs.items()
        )
        self._parts.append("<%s%s>" % (normalized_tag, attrs_text))

    def handle_endtag(self, tag: str) -> None:
        normalized_tag = tag.lower()
        if normalized_tag in _DANGEROUS_TAGS:
            if self._dangerous_depth > 0:
                self._dangerous_depth -= 1
            return
        if self._dangerous_depth > 0 or normalized_tag not in _ALLOWED_TAGS or normalized_tag in _VOID_TAGS:
            return
        self._parts.append("</%s>" % normalized_tag)

    def handle_startendtag(self, tag: str, attrs: List[tuple[str, Optional[str]]]) -> None:
        normalized_tag = tag.lower()
        if self._dangerous_depth > 0 or normalized_tag not in _ALLOWED_TAGS:
            return
        sanitized_attrs = _sanitize_attrs(normalized_tag, attrs)
        attrs_text = "".join(
            ' %s="%s"' % (name, escape(value, quote=True))
            for name, value in sanitized_attrs.items()
        )
        self._parts.append("<%s%s>" % (normalized_tag, attrs_text))

    def handle_data(self, data: str) -> None:
        if self._dangerous_depth > 0:
            return
        self._parts.append(escape(data))

    def handle_entityref(self, name: str) -> None:
        if self._dangerous_depth > 0:
            return
        self._parts.append("&%s;" % name)

    def handle_charref(self, name: str) -> None:
        if self._dangerous_depth > 0:
            return
        self._parts.append("&#%s;" % name)

    def get_html(self) -> str:
        return "".join(self._parts)


def sanitize_rich_text_html(value: Any) -> str:
    if not isinstance(value, str) or not value:
        return ""

    parser = _RichTextSanitizer()
    parser.feed(value)
    parser.close()
    return parser.get_html()
