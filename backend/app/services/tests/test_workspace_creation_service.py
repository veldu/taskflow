from datetime import datetime

import pytest

from app.db.models import Workspace, WorkspaceCreationSession
from app.schemas.workspace_creation import WorkspaceCreationInterviewResult
from app.services import workspace_creation_service


class _FakeScalarResult:
    def __init__(self, items=None):
        self._items = items or []

    def first(self):
        return self._items[0] if self._items else None


class _FakeExecuteResult:
    def __init__(self, items=None):
        self._scalars = _FakeScalarResult(items=items)

    def scalars(self):
        return self._scalars


class _FakeSession:
    def __init__(self, creation_sessions=None, workspaces=None):
        self.creation_sessions = creation_sessions or {}
        self.workspaces = workspaces or {}
        self.commits = 0
        self.flushes = 0

    async def execute(self, statement):
        sql = str(statement)
        if "FROM workspacecreationsession" in sql:
            active_sessions = [
                session
                for session in self.creation_sessions.values()
                if session.status in workspace_creation_service.ACTIVE_SESSION_STATUSES
            ]
            active_sessions.sort(key=lambda item: item.updated_at, reverse=True)
            return _FakeExecuteResult(active_sessions)
        return _FakeExecuteResult([])

    async def get(self, model, entity_id):
        if model is WorkspaceCreationSession:
            return self.creation_sessions.get(entity_id)
        if model is Workspace:
            return self.workspaces.get(entity_id)
        return None

    def add(self, instance):
        if isinstance(instance, WorkspaceCreationSession):
            self.creation_sessions[instance.id] = instance
        if isinstance(instance, Workspace):
            self.workspaces[instance.id] = instance

    async def commit(self):
        self.commits += 1

    async def refresh(self, instance):
        return instance

    async def flush(self):
        self.flushes += 1

    async def rollback(self):
        return None


@pytest.mark.asyncio
async def test_get_or_create_active_session_creates_initial_system_message():
    session = _FakeSession()

    result = await workspace_creation_service.get_or_create_active_session(session)

    assert result.status == "success"
    assert result.session.status == "interviewing"
    assert len(result.session.messages) == 1
    assert result.session.messages[0].role == "system"
    assert result.session.can_build is False
    assert session.commits == 1


@pytest.mark.asyncio
async def test_process_user_message_merges_blueprint_and_marks_session_ready(monkeypatch):
    now = datetime(2026, 4, 5, 12, 0, 0)
    creation_session = WorkspaceCreationSession(
        id="session-1",
        status="interviewing",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=workspace_creation_service._build_initial_blueprint_draft(),
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-1": creation_session})

    async def fake_generate_interview_result(draft, transcript_messages):
        assert draft["modules"] == []
        assert transcript_messages[-1]["content"] == "I need a sales pipeline workspace."
        return WorkspaceCreationInterviewResult(
            assistant_message="Perfect. I have enough context to build the first version.",
            blueprint_patch={
                "workspace_name": "Sales Pipeline",
                "workspace_goal": "Track leads from first contact to close.",
                "seed_policy": {
                    "include_example_tasks": True,
                    "include_guidance_notes": True,
                },
                "modules": [
                    {
                        "module_type": "kanban",
                        "name": "Deals Board",
                        "purpose": "Track opportunities",
                        "layout_role": "primary",
                        "payload": {
                            "columns": [
                                {"title": "Lead", "kind": "pending"},
                                {"title": "Qualified", "kind": "active"},
                                {"title": "Won", "kind": "done"},
                            ],
                        },
                    },
                ],
            },
            missing_info=[],
            readiness="ready_to_build",
        )

    monkeypatch.setattr(
        workspace_creation_service,
        "_generate_interview_result",
        fake_generate_interview_result,
    )

    result = await workspace_creation_service.process_user_message(
        session,
        "session-1",
        "I need a sales pipeline workspace.",
    )

    assert result.status == "success"
    assert result.session.status == "ready_to_build"
    assert result.session.can_build is True
    assert result.session.blueprint_draft["workspace_name"] == "Sales Pipeline"
    assert result.session.blueprint_draft["modules"][0]["module_type"] == "kanban"
    assert result.session.messages[-1].role == "assistant"


@pytest.mark.asyncio
async def test_build_session_workspace_fails_when_draft_is_incomplete():
    now = datetime(2026, 4, 5, 12, 0, 0)
    creation_session = WorkspaceCreationSession(
        id="session-2",
        status="interviewing",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json={"workspace_name": "", "workspace_goal": "", "modules": []},
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-2": creation_session})

    result = await workspace_creation_service.build_session_workspace(session, "session-2")

    assert result.status == "failed"
    assert result.session.status == "failed"
    assert "Tell me what you want to call the workspace." in result.session.missing_info
    assert result.workspace is None


@pytest.mark.asyncio
async def test_build_session_workspace_marks_session_completed(monkeypatch):
    now = datetime(2026, 4, 5, 12, 0, 0)
    creation_session = WorkspaceCreationSession(
        id="session-3",
        status="ready_to_build",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json={
            "workspace_name": "Studio Ops",
            "workspace_goal": "Coordinate production work.",
            "seed_policy": {
                "include_example_tasks": False,
                "include_guidance_notes": True,
            },
            "modules": [
                {
                    "module_type": "notes",
                    "name": "Ops Guide",
                    "purpose": "Reference",
                    "layout_role": "secondary",
                    "payload": {"sections": []},
                },
            ],
        },
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    built_workspace = Workspace(id="workspace-1", name="Studio Ops", widgets=[])
    session = _FakeSession(
        creation_sessions={"session-3": creation_session},
        workspaces={"workspace-1": built_workspace},
    )

    async def fake_build_workspace_from_blueprint(current_session, blueprint):
        assert blueprint.workspace_name == "Studio Ops"
        return built_workspace

    monkeypatch.setattr(
        workspace_creation_service,
        "build_workspace_from_blueprint",
        fake_build_workspace_from_blueprint,
    )

    result = await workspace_creation_service.build_session_workspace(session, "session-3")

    assert result.status == "completed"
    assert result.workspace.id == "workspace-1"
    assert result.session.status == "completed"
    assert result.session.created_workspace_id == "workspace-1"


@pytest.mark.asyncio
async def test_process_user_message_infers_default_modules_from_natural_language(monkeypatch):
    now = datetime(2026, 4, 5, 12, 0, 0)
    creation_session = WorkspaceCreationSession(
        id="session-4",
        status="interviewing",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=workspace_creation_service._build_initial_blueprint_draft(),
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-4": creation_session})

    async def fake_generate_interview_result(draft, transcript_messages):
        assert draft["workspace_name"] == "Omni"
        assert draft["modules"]
        return WorkspaceCreationInterviewResult(
            assistant_message="Could you define the modules?",
            blueprint_patch={},
            missing_info=[],
            readiness="needs_more_info",
        )

    monkeypatch.setattr(
        workspace_creation_service,
        "_generate_interview_result",
        fake_generate_interview_result,
    )

    result = await workspace_creation_service.process_user_message(
        session,
        "session-4",
        "Both. The workspace name has to be Omni. I need to organize requirements, design, repositories, development, testing and traceability for a software project like Jira.",
    )

    assert result.status == "success"
    assert result.session.status == "ready_to_build"
    assert result.session.can_build is True
    assert result.session.blueprint_draft["workspace_name"] == "Omni"
    module_types = [module["module_type"] for module in result.session.blueprint_draft["modules"]]
    assert "kanban" in module_types
    assert "notes" in module_types
    assert "task_list" in module_types
    assert "module" not in result.session.messages[-1].content.lower()
