from app.features.orchestrator.support import (
    build_kanban_tags,
    build_widget_config,
    build_widget_layout,
    extract_json,
    get_default_widget_name,
    normalize_legacy_kanban_config,
    parse_tool_call_list,
    render_markdown_to_html,
)


def test_extract_json_reads_embedded_array():
    raw = "respuesta previa\n[{\"tool_name\":\"CreateWidgetTool\",\"widget_type\":\"notes\"}]"
    assert extract_json(raw) == '[{"tool_name":"CreateWidgetTool","widget_type":"notes"}]'


def test_parse_tool_call_list_validates_schema():
    parsed = parse_tool_call_list(
        '[{"tool_name":"CreateWidgetTool","widget_type":"notes"}]'
    )

    assert len(parsed) == 1
    assert parsed[0].tool_name == "CreateWidgetTool"


def test_render_markdown_to_html_supports_tables_and_empty_values():
    assert render_markdown_to_html("") == ""
    assert render_markdown_to_html(None) is None

    html = render_markdown_to_html("| A |\n| - |\n| B |")
    assert "<table>" in html


def test_build_widget_layout_uses_widget_dimensions_and_center():
    layout = build_widget_layout("kanban", {"x": 600, "y": 500})

    assert layout == {"x": -2.5, "y": 120.0, "w": 1205, "h": 760, "zIndex": 100}


def test_widget_defaults_match_type_contracts():
    notes_config = build_widget_config("notes", "<p>hola</p>")
    kanban_config = build_widget_config("kanban")
    custom_kanban_config = build_widget_config("kanban", initial_columns=["Todo", "Doing", "Done"])

    assert get_default_widget_name("clock") == "Nuevo Reloj"
    assert notes_config == {"content": "<p>hola</p>", "content_format": "html"}
    assert kanban_config["version"] == 2
    assert len(kanban_config["columnOrder"]) == 2
    assert [kanban_config["columns"][column_id]["title"] for column_id in kanban_config["columnOrder"]] == [
        "To Do",
        "In Progress",
    ]
    assert [custom_kanban_config["columns"][column_id]["title"] for column_id in custom_kanban_config["columnOrder"]] == [
        "Todo",
        "Doing",
        "Done",
    ]
    assert [custom_kanban_config["columns"][column_id]["kind"] for column_id in custom_kanban_config["columnOrder"]] == [
        "pending",
        "active",
        "pending",
    ]


def test_build_kanban_tags_deduplicates_and_assigns_colors():
    tags = build_kanban_tags(["Urgente", " urgente ", "", "Backend"])

    assert tags is not None
    assert [tag["label"] for tag in tags] == ["Urgente", "Backend"]
    assert all(tag["id"] for tag in tags)
    assert [tag["color"] for tag in tags] == ["#ef4444", "#10b981"]


def test_normalize_legacy_kanban_config_discards_invalid_task_links():
    config = normalize_legacy_kanban_config(
        {
            "tasks": {
                "task-1": {"content": "Write docs", "createdAt": "2026-03-20T10:00:00Z"},
            },
            "columns": {
                "col-1": {"title": "Todo", "taskIds": ["task-1", "missing-task"]},
            },
            "columnOrder": ["col-1"],
        }
    )

    assert config["version"] == 1
    assert config["columns"]["col-1"]["taskIds"] == ["task-1"]
    assert config["tasks"]["task-1"]["content"] == "Write docs"
