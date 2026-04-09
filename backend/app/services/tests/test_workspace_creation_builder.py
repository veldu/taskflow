import pytest

from app.schemas.workspace_creation import (
    WorkspaceCreationTaskListFilters,
    WorkspaceCreationTaskListModule,
    WorkspaceCreationTaskListPayload,
    WorkspaceCreationTrackerModule,
    WorkspaceCreationTrackerPayload,
)
from app.features.workspace_creation import builder as workspace_creation_builder


class _FakeBuilderSession:
    def __init__(self):
        self.instances = []
        self.flushes = 0

    def add(self, instance):
        self.instances.append(instance)

    async def flush(self):
        self.flushes += 1

    async def refresh(self, instance):
        return instance


@pytest.mark.asyncio
async def test_create_widget_persists_tracker_focus_note():
    session = _FakeBuilderSession()
    module = WorkspaceCreationTrackerModule(
        module_type="tracker",
        name="Focus Tracker",
        purpose="Track deep work sessions.",
        layout_role="supporting",
        payload=WorkspaceCreationTrackerPayload(focus_note="Protect maker time before meetings."),
    )

    widget = await workspace_creation_builder._create_widget(
        session,
        workspace_id="workspace-1",
        module=module,
        role_index=0,
        workspace_goal="Protect deep work.",
        include_guidance_notes=True,
    )

    assert widget.config["focusNote"] == "Protect maker time before meetings."


@pytest.mark.asyncio
async def test_create_widget_persists_task_list_with_canonical_filters():
    session = _FakeBuilderSession()
    module = WorkspaceCreationTaskListModule(
        module_type="task_list",
        name="Sprint List",
        purpose="See active sprint work.",
        layout_role="secondary",
        payload=WorkspaceCreationTaskListPayload(
            linked_module_name="Sprint Board",
            sort="due_date_asc",
            filters=WorkspaceCreationTaskListFilters(
                completion="open",
                date="this_week",
            ),
        ),
    )

    widget = await workspace_creation_builder._create_widget(
        session,
        workspace_id="workspace-1",
        module=module,
        role_index=0,
        workspace_goal="Run the sprint.",
        include_guidance_notes=True,
    )

    assert widget.config["filters"]["completion"] == "open"
    assert widget.config["filters"]["date"] == "this_week"
