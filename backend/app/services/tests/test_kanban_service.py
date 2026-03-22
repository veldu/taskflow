from app.services import kanban_service


def test_normalize_board_config_preserves_tag_catalog_under_v2_contract():
    config = kanban_service.normalize_board_config(
        {
            "columnOrder": ["col-1"],
            "columns": {
                "col-1": {"title": "Todo"},
            },
            "tagCatalog": [
                {"id": "tag-1", "label": "Urgente", "color": "#ef4444"},
                {"id": "", "label": "Backend", "color": ""},
                {"id": "dup", "label": "urgente", "color": "#000000"},
            ],
        }
    )

    assert config["version"] == 2
    assert config["columnOrder"] == ["col-1"]
    assert config["columns"]["col-1"]["title"] == "Todo"
    assert [tag["label"] for tag in config["tagCatalog"]] == ["Urgente", "Backend"]
    assert config["tagCatalog"][1]["color"] == "#38bdf8"
