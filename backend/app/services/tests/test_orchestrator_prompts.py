from datetime import datetime, timezone

from app.engine.prompts import build_system_prompt
from app.features.orchestrator.support import build_temporal_context


def test_build_temporal_context_uses_selected_timezone():
    context = build_temporal_context(
        "Europe/Madrid",
        now_utc=datetime(2026, 4, 12, 10, 30, tzinfo=timezone.utc),
    )

    assert context["timezone"] == "Europe/Madrid"
    assert context["local_date"] == "2026-04-12"
    assert context["local_time"] == "12:30"
    assert context["local_weekday"] == "Sunday"
    assert context["local_datetime_iso"].endswith("+02:00")


def test_build_system_prompt_includes_temporal_context_rules():
    prompt = build_system_prompt(
        {"title": "tools"},
        widgets=[],
        tool_context="global",
        global_tool_names=["CreateWidgetTool"],
        contextual_tool_names=[],
        temporal_context={
            "timezone": "Europe/Madrid",
            "local_date": "2026-04-12",
            "local_time": "12:30",
            "local_weekday": "Sunday",
            "local_datetime_iso": "2026-04-12T12:30:00+02:00",
            "utc_datetime_iso": "2026-04-12T10:30:00Z",
        },
    )

    assert "CURRENT USER TEMPORAL CONTEXT" in prompt
    assert "Europe/Madrid" in prompt
    assert "Interpret temporal expressions" in prompt
    assert "GLOBAL TOOLS ALWAYS AVAILABLE" in prompt
    assert "multiple independent actions" in prompt
    assert "CreateWidgetTool" in prompt
