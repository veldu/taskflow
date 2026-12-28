"""Esquema inicial.

También adopta bases de datos anteriores a las migraciones: crea lo que falte y
añade las columnas que versiones antiguas no tenían.

Revision ID: 0001
Revises:
"""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


LEGACY_COLUMNS = {
    "kanbantask": {"tags": "JSON NOT NULL DEFAULT '[]'", "due_date": "DATE"},
    "task": {
        "completed": "BOOLEAN NOT NULL DEFAULT 0",
        "completed_at": "DATETIME",
        "estimate_minutes": "INTEGER",
        "tracked_minutes": "INTEGER NOT NULL DEFAULT 0",
        "task_type_id": "TEXT",
        "initiative_id": "TEXT",
    },
    "chathistory": {"assistant_response": "TEXT"},
}


def _add_missing_legacy_columns() -> None:
    inspector = sa.inspect(op.get_bind())
    existing_tables = set(inspector.get_table_names())
    for table, columns in LEGACY_COLUMNS.items():
        if table not in existing_tables:
            continue
        existing_columns = {column["name"] for column in inspector.get_columns(table)}
        for name, definition in columns.items():
            if name not in existing_columns:
                op.execute(f"ALTER TABLE {table} ADD COLUMN {name} {definition}")


def upgrade() -> None:
    _add_missing_legacy_columns()
    op.create_table(
        "appsetting",
        sa.Column("key", sa.String(), nullable=False),
        sa.Column("value", sa.String(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("key"),
        if_not_exists=True,
    )
    op.create_table(
        "workspace",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("description", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column("is_pinned", sa.Boolean(), nullable=False),
        sa.Column("metadata_config", sa.JSON(), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index("ix_workspace_name", "workspace", ["name"], if_not_exists=True)
    op.create_table(
        "chathistory",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.String(), nullable=False),
        sa.Column("user_prompt", sa.String(), nullable=False),
        sa.Column("ai_action", sa.String(), nullable=False),
        sa.Column("assistant_response", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspace.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index(
        "ix_chathistory_workspace_id",
        "chathistory",
        ["workspace_id"],
        if_not_exists=True,
    )
    op.create_table(
        "event",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.String(), nullable=False),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("description", sa.String(), nullable=False),
        sa.Column("starts_at", sa.DateTime(), nullable=False),
        sa.Column("ends_at", sa.DateTime(), nullable=False),
        sa.Column("all_day", sa.Boolean(), nullable=False),
        sa.Column("timezone", sa.String(), nullable=False),
        sa.Column("color", sa.String(), nullable=True),
        sa.Column("location", sa.String(), nullable=True),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspace.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index("ix_event_all_day", "event", ["all_day"], if_not_exists=True)
    op.create_index("ix_event_ends_at", "event", ["ends_at"], if_not_exists=True)
    op.create_index("ix_event_starts_at", "event", ["starts_at"], if_not_exists=True)
    op.create_index("ix_event_status", "event", ["status"], if_not_exists=True)
    op.create_index(
        "ix_event_workspace_id", "event", ["workspace_id"], if_not_exists=True
    )
    op.create_table(
        "initiative",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.String(), nullable=False),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("description", sa.String(), nullable=False),
        sa.Column("color", sa.String(), nullable=True),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("target_date", sa.Date(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspace.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index(
        "ix_initiative_status", "initiative", ["status"], if_not_exists=True
    )
    op.create_index(
        "ix_initiative_target_date", "initiative", ["target_date"], if_not_exists=True
    )
    op.create_index(
        "ix_initiative_workspace_id", "initiative", ["workspace_id"], if_not_exists=True
    )
    op.create_table(
        "widget",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.String(), nullable=False),
        sa.Column("type", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("layout", sa.JSON(), nullable=True),
        sa.Column("config", sa.JSON(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.Column("is_archived", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspace.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index(
        "ix_widget_is_archived", "widget", ["is_archived"], if_not_exists=True
    )
    op.create_index("ix_widget_type", "widget", ["type"], if_not_exists=True)
    op.create_index(
        "ix_widget_workspace_id", "widget", ["workspace_id"], if_not_exists=True
    )
    op.create_table(
        "workflow",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspace.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index(
        "ix_workflow_workspace_id", "workflow", ["workspace_id"], if_not_exists=True
    )
    op.create_table(
        "workspacecreationsession",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("messages_json", sa.JSON(), nullable=True),
        sa.Column("blueprint_draft_json", sa.JSON(), nullable=True),
        sa.Column("missing_info_json", sa.JSON(), nullable=True),
        sa.Column("created_workspace_id", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["created_workspace_id"],
            ["workspace.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index(
        "ix_workspacecreationsession_created_workspace_id",
        "workspacecreationsession",
        ["created_workspace_id"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_workspacecreationsession_status",
        "workspacecreationsession",
        ["status"],
        if_not_exists=True,
    )
    op.create_table(
        "workspacetag",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.String(), nullable=False),
        sa.Column("label", sa.String(), nullable=False),
        sa.Column("color", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspace.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index(
        "ix_workspacetag_label", "workspacetag", ["label"], if_not_exists=True
    )
    op.create_index(
        "ix_workspacetag_workspace_id",
        "workspacetag",
        ["workspace_id"],
        if_not_exists=True,
    )
    op.create_table(
        "kanbantask",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.String(), nullable=False),
        sa.Column("board_widget_id", sa.String(), nullable=False),
        sa.Column("column_id", sa.String(), nullable=False),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("description", sa.String(), nullable=False),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("tags", sa.JSON(), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["board_widget_id"],
            ["widget.id"],
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspace.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index(
        "ix_kanbantask_board_widget_id",
        "kanbantask",
        ["board_widget_id"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_kanbantask_column_id", "kanbantask", ["column_id"], if_not_exists=True
    )
    op.create_index(
        "ix_kanbantask_due_date", "kanbantask", ["due_date"], if_not_exists=True
    )
    op.create_index(
        "ix_kanbantask_position", "kanbantask", ["position"], if_not_exists=True
    )
    op.create_index(
        "ix_kanbantask_workspace_id", "kanbantask", ["workspace_id"], if_not_exists=True
    )
    op.create_table(
        "tasktype",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("icon", sa.String(), nullable=False),
        sa.Column("color", sa.String(), nullable=False),
        sa.Column("default_workflow_id", sa.String(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["default_workflow_id"],
            ["workflow.id"],
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspace.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index(
        "ix_tasktype_default_workflow_id",
        "tasktype",
        ["default_workflow_id"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_tasktype_workspace_id", "tasktype", ["workspace_id"], if_not_exists=True
    )
    op.create_table(
        "workflowstate",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("workflow_id", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("color", sa.String(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("category", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["workflow_id"],
            ["workflow.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index(
        "ix_workflowstate_position", "workflowstate", ["position"], if_not_exists=True
    )
    op.create_index(
        "ix_workflowstate_workflow_id",
        "workflowstate",
        ["workflow_id"],
        if_not_exists=True,
    )
    op.create_table(
        "task",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.String(), nullable=False),
        sa.Column("workflow_id", sa.String(), nullable=False),
        sa.Column("current_state_id", sa.String(), nullable=False),
        sa.Column("task_type_id", sa.String(), nullable=True),
        sa.Column("initiative_id", sa.String(), nullable=True),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("description", sa.String(), nullable=False),
        sa.Column("completed", sa.Boolean(), nullable=False),
        sa.Column("completed_at", sa.DateTime(), nullable=True),
        sa.Column("due_date", sa.Date(), nullable=True),
        sa.Column("tags", sa.JSON(), nullable=True),
        sa.Column("estimate_minutes", sa.Integer(), nullable=True),
        sa.Column("tracked_minutes", sa.Integer(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["current_state_id"],
            ["workflowstate.id"],
        ),
        sa.ForeignKeyConstraint(
            ["initiative_id"],
            ["initiative.id"],
        ),
        sa.ForeignKeyConstraint(
            ["task_type_id"],
            ["tasktype.id"],
        ),
        sa.ForeignKeyConstraint(
            ["workflow_id"],
            ["workflow.id"],
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspace.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index("ix_task_completed", "task", ["completed"], if_not_exists=True)
    op.create_index(
        "ix_task_current_state_id", "task", ["current_state_id"], if_not_exists=True
    )
    op.create_index("ix_task_due_date", "task", ["due_date"], if_not_exists=True)
    op.create_index(
        "ix_task_initiative_id", "task", ["initiative_id"], if_not_exists=True
    )
    op.create_index("ix_task_position", "task", ["position"], if_not_exists=True)
    op.create_index(
        "ix_task_task_type_id", "task", ["task_type_id"], if_not_exists=True
    )
    op.create_index("ix_task_workflow_id", "task", ["workflow_id"], if_not_exists=True)
    op.create_index(
        "ix_task_workspace_id", "task", ["workspace_id"], if_not_exists=True
    )
    op.create_table(
        "workflowtransition",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("workflow_id", sa.String(), nullable=False),
        sa.Column("from_state_id", sa.String(), nullable=False),
        sa.Column("to_state_id", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["from_state_id"],
            ["workflowstate.id"],
        ),
        sa.ForeignKeyConstraint(
            ["to_state_id"],
            ["workflowstate.id"],
        ),
        sa.ForeignKeyConstraint(
            ["workflow_id"],
            ["workflow.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index(
        "ix_workflowtransition_from_state_id",
        "workflowtransition",
        ["from_state_id"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_workflowtransition_to_state_id",
        "workflowtransition",
        ["to_state_id"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_workflowtransition_workflow_id",
        "workflowtransition",
        ["workflow_id"],
        if_not_exists=True,
    )
    op.create_table(
        "taskscheduleblock",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.String(), nullable=False),
        sa.Column("task_id", sa.String(), nullable=False),
        sa.Column("starts_at", sa.DateTime(), nullable=False),
        sa.Column("ends_at", sa.DateTime(), nullable=False),
        sa.Column("all_day", sa.Boolean(), nullable=False),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("source", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["task_id"],
            ["task.id"],
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspace.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index(
        "ix_taskscheduleblock_all_day",
        "taskscheduleblock",
        ["all_day"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_taskscheduleblock_ends_at",
        "taskscheduleblock",
        ["ends_at"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_taskscheduleblock_source",
        "taskscheduleblock",
        ["source"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_taskscheduleblock_starts_at",
        "taskscheduleblock",
        ["starts_at"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_taskscheduleblock_status",
        "taskscheduleblock",
        ["status"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_taskscheduleblock_task_id",
        "taskscheduleblock",
        ["task_id"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_taskscheduleblock_workspace_id",
        "taskscheduleblock",
        ["workspace_id"],
        if_not_exists=True,
    )
    op.create_table(
        "tasktimeentry",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("workspace_id", sa.String(), nullable=False),
        sa.Column("task_id", sa.String(), nullable=False),
        sa.Column("started_at", sa.DateTime(), nullable=False),
        sa.Column("ended_at", sa.DateTime(), nullable=True),
        sa.Column("source", sa.String(), nullable=False),
        sa.Column("notes", sa.String(), nullable=False),
        sa.Column("metadata", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(
            ["task_id"],
            ["task.id"],
        ),
        sa.ForeignKeyConstraint(
            ["workspace_id"],
            ["workspace.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        if_not_exists=True,
    )
    op.create_index(
        "ix_tasktimeentry_ended_at", "tasktimeentry", ["ended_at"], if_not_exists=True
    )
    op.create_index(
        "ix_tasktimeentry_source", "tasktimeentry", ["source"], if_not_exists=True
    )
    op.create_index(
        "ix_tasktimeentry_started_at",
        "tasktimeentry",
        ["started_at"],
        if_not_exists=True,
    )
    op.create_index(
        "ix_tasktimeentry_task_id", "tasktimeentry", ["task_id"], if_not_exists=True
    )
    op.create_index(
        "ix_tasktimeentry_workspace_id",
        "tasktimeentry",
        ["workspace_id"],
        if_not_exists=True,
    )


def downgrade() -> None:
    raise NotImplementedError("La versión inicial no se puede revertir.")
