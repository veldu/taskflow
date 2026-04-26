from datetime import datetime

import pytest

from app.db.models import Workspace, WorkspaceCreationSession
from app.schemas.workspace_creation import (
    WorkspaceCreationInterviewResult,
    WorkspaceCreationMessageIntentResult,
    WorkspaceCreationStrategyResult,
)
from app.features.workspace_creation import intent_classifier as workspace_creation_intent_classifier
from app.features import workspace_creation as workspace_creation_service

_REAL_GENERATE_ENRICHED_MODULES_WITH_META = workspace_creation_service._generate_enriched_modules_with_meta


class _FakeScalarResult:
    def __init__(self, items=None):
        self._items = items or []

    def first(self):
        return self._items[0] if self._items else None


class _FakeExecuteResult:
    def __init__(self, items=None):
        self._scalars = _FakeScalarResult(items=items)
        self._items = items or []

    def scalars(self):
        return self._scalars

    def scalar_one_or_none(self):
        return self._items[0] if self._items else None


class _FakeSession:
    def __init__(self, creation_sessions=None, workspaces=None, commit_side_effects=None):
        self.creation_sessions = creation_sessions or {}
        self.workspaces = workspaces or {}
        self.commits = 0
        self.flushes = 0
        self.rollbacks = 0
        self.commit_side_effects = list(commit_side_effects or [])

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
        if self.commit_side_effects:
            effect = self.commit_side_effects.pop(0)
            if effect is not None:
                raise effect
        self.commits += 1

    async def refresh(self, instance):
        return instance

    async def flush(self):
        self.flushes += 1

    async def rollback(self):
        self.rollbacks += 1
        return None


def _build_classifier_result(**overrides):
    payload = {
        "message_intent": "provide_context",
        "confidence": 0.95,
        "seed_examples_preference": "unchanged",
        "guidance_notes_preference": "unchanged",
        "should_exit_interview": False,
        "should_trigger_build": False,
        "requires_revision": False,
        "language_hint": "",
    }
    payload.update(overrides)
    return WorkspaceCreationMessageIntentResult(**payload)


@pytest.fixture(autouse=True)
def _stub_enricher(monkeypatch):
    async def fake_generate_enriched_modules_with_meta(intent, strategy, base_modules, language_hint="", **_kwargs):
        return base_modules, workspace_creation_service._normalize_enrichment_meta({})

    monkeypatch.setattr(
        workspace_creation_service,
        "_generate_enriched_modules_with_meta",
        fake_generate_enriched_modules_with_meta,
    )


def test_detect_targeted_module_request_supports_multilingual_add_and_remove():
    assert workspace_creation_service._detect_targeted_module_request(
        "Please add a calendar to the proposal.",
    ) == {"action": "add", "module_type": "calendar"}
    assert workspace_creation_service._detect_targeted_module_request(
        "Quita el tracker del workspace.",
    ) == {"action": "remove", "module_type": "tracker"}
    assert workspace_creation_service._detect_targeted_module_request(
        "Incluye una checklist tambien.",
    ) == {"action": "add", "module_type": "checklist"}


def test_detect_targeted_module_request_ignores_unclear_or_conflicting_mentions():
    assert workspace_creation_service._detect_targeted_module_request(
        "I like the calendar view for this kind of workspace.",
    ) is None


def test_classifier_parser_normalizes_unspecified_preferences():
    result = workspace_creation_intent_classifier._parse_classifier_result(
        '{"message_intent":"provide_context","confidence":0.2,"seed_examples_preference":"unspecified","guidance_notes_preference":"unspecified","should_exit_interview":false,"should_trigger_build":false,"requires_revision":false,"language_hint":"es"}'
    )

    assert result.seed_examples_preference == "unchanged"
    assert result.guidance_notes_preference == "unchanged"
    assert workspace_creation_service._detect_targeted_module_request(
        "Add a calendar and remove the checklist.",
    ) is None


@pytest.mark.asyncio
async def test_get_or_create_active_session_creates_initial_system_message():
    session = _FakeSession()

    result = await workspace_creation_service.get_or_create_active_session(session)

    assert result.status == "success"
    assert result.next_action == "none"
    assert result.session.status == "interviewing"
    assert len(result.session.messages) == 1
    assert result.session.messages[0].role == "system"
    assert result.session.can_build is False
    assert result.session.presentation.mode == "question"
    assert result.session.presentation.headline == "What should this support?"
    assert result.session.presentation.supporting_lines == ["Tell me the main outcome this workspace should support day to day."]
    assert result.session.context_chips == []
    assert result.session.missing_info == ["Tell me the main outcome this workspace should support day to day."]
    assert "conversation_state" in result.session.blueprint_draft
    assert session.commits == 1


@pytest.mark.asyncio
async def test_process_user_message_releases_create_model_after_request(monkeypatch):
    now = datetime(2026, 4, 9, 12, 0, 0)
    creation_session = WorkspaceCreationSession(
        id="session-release-create-model",
        status="discarded",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=workspace_creation_service._build_initial_creation_draft(),
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-release-create-model": creation_session})
    calls = []

    async def fake_release_create_model():
        calls.append("released")

    monkeypatch.setattr(
        workspace_creation_service,
        "_release_create_model_after_request",
        fake_release_create_model,
    )

    result = await workspace_creation_service.process_user_message(
        session,
        "session-release-create-model",
        "hello",
    )

    assert result.status == "error"
    assert calls == ["released"]


def test_infer_obvious_intent_patch_does_not_copy_workspace_goal_into_primary_job():
    intent_patch = workspace_creation_service._infer_obvious_intent_patch(
        current_intent={},
        transcript_messages=[
            {
                "id": "user-1",
                "role": "user",
                "content": (
                    "Quiero un workspace para llevar mi estudio freelance: proyectos web, "
                    "entregas con clientes, tareas técnicas y seguimiento de facturas. "
                    "Necesito ver qué está en curso, qué bloquea entregas y qué tengo pendiente esta semana."
                ),
            },
        ],
    )

    assert intent_patch["workspace_goal"]
    assert intent_patch["primary_job"] == ""


def test_infer_obvious_intent_patch_detects_software_delivery_signals():
    intent_patch = workspace_creation_service._infer_obvious_intent_patch(
        current_intent={},
        transcript_messages=[
            {
                "id": "user-1",
                "role": "user",
                "content": (
                    "Quiero un workspace para desarrollar una app con backend, frontend, testing "
                    "y releases por sprint. Necesito ver el flujo técnico y qué está listo para entrar."
                ),
            },
        ],
    )

    assert intent_patch["work_type"] == "product_software"
    assert intent_patch["needs_delivery"] is True


def test_build_question_presentation_filters_low_signal_acknowledgements():
    presentation = workspace_creation_service._build_question_presentation(
        messages=[
            workspace_creation_service.WorkspaceCreationMessage(
                id="assistant-1",
                role="assistant",
                content=(
                    "Perfecto. Perfecto. Entendido. "
                    "How should the workspace handle client work, technical tasks and invoicing day to day?"
                ),
            ),
        ],
        missing_info=[],
    )

    assert presentation.headline == "How should it work day to day?"
    assert presentation.supporting_lines == [
        "How should the workspace handle client work, technical tasks and invoicing day to day?",
    ]


def test_finalize_strategy_result_makes_low_confidence_fallback_explicit_and_consistent():
    finalized = workspace_creation_service._finalize_strategy_result(
        WorkspaceCreationStrategyResult(
            archetype="software_product",
            confidence=0.42,
            source_of_truth="",
            structure_decisions=[
                "Separate sprint execution from backlog refinement.",
                "Use a release checklist before every ship.",
            ],
            user_proposal="This looks like a software product with a sprint board and backlog.",
            blueprint_seed={},
            reasoning_notes_internal="Low confidence specialized match.",
        ),
        {
            "workspace_name": "Shipboard",
            "workspace_goal": "Plan and ship product work",
        },
    )

    assert finalized["archetype"] == "single_execution_flow"
    assert finalized["matched_archetype"] == "software_product"
    assert finalized["fallback_reason"]
    assert "software product" in finalized["fallback_reason"].lower()
    assert finalized["structure_decisions"] == workspace_creation_service._default_structure_decisions(
        "single_execution_flow",
        {"workspace_name": "Shipboard", "workspace_goal": "Plan and ship product work"},
    )
    assert "software product" in finalized["user_proposal"].lower()
    assert "one simpler execution flow" in finalized["user_proposal"].lower()


def test_build_proposal_presentation_surfaces_low_confidence_fallback_reason():
    presentation = workspace_creation_service._build_proposal_presentation({
        "intent_profile": {
            "workspace_goal": "Plan and ship product work",
            "workspace_name": "Shipboard",
        },
        "strategy_synthesis": {
            "archetype": "single_execution_flow",
            "matched_archetype": "software_product",
            "fallback_reason": (
                "I can see signs of a software product setup, but not with enough confidence yet, "
                "so I'm keeping the first proposal as one simpler execution flow."
            ),
            "user_proposal": (
                "I can see signs of a software product setup, but not with enough confidence yet, "
                "so I'm keeping the first proposal as one simpler execution flow."
            ),
        },
    })

    assert presentation.headline == "One execution flow, kept simple."
    assert presentation.supporting_lines
    assert "software product" in presentation.supporting_lines[0].lower()


def test_build_context_chips_omits_duplicate_primary_job():
    draft = workspace_creation_service._build_initial_creation_draft()
    draft["intent_profile"] = {
        **draft["intent_profile"],
        "workspace_goal": "See what is in flight, what is blocking delivery, and what needs attention this week.",
        "primary_job": "See what is in flight, what is blocking delivery, and what needs attention this week.",
    }

    chips = workspace_creation_service._build_context_chips(draft)

    assert any(chip.id == "workspace_goal" for chip in chips)
    assert all(chip.id != "primary_job" for chip in chips)


def test_build_proposal_presentation_uses_only_user_facing_copy_when_available():
    draft = workspace_creation_service._build_initial_creation_draft()
    draft["intent_profile"] = {
        **draft["intent_profile"],
        "workspace_goal": "Separar discovery y delivery y mantener la trazabilidad.",
        "needs_discovery": True,
        "needs_delivery": True,
        "needs_traceability": True,
    }
    draft["strategy_synthesis"] = {
        **draft["strategy_synthesis"],
        "archetype": "discovery_plus_delivery",
        "user_proposal": (
            "Propuesta: Diseñaremos un espacio de trabajo para un producto SaaS B2B que permita "
            "separar claramente las fases de discovery y delivery. "
            "Mantendremos la trazabilidad entre las decisiones y la ejecución."
        ),
        "structure_decisions": [
            "Define a clear separation between discovery and delivery phases.",
            "Maintain traceability between decisions and execution.",
        ],
    }

    presentation = workspace_creation_service._build_proposal_presentation(draft)

    assert presentation.supporting_lines == [
        "Propuesta: Diseñaremos un espacio de trabajo para un producto SaaS B2B que permita separar claramente las fases de discovery y delivery.",
        "Mantendremos la trazabilidad entre las decisiones y la ejecución.",
    ]


@pytest.mark.asyncio
async def test_process_user_message_skips_interview_for_rich_initial_brief(monkeypatch):
    now = datetime(2026, 4, 6, 12, 0, 0)
    creation_session = WorkspaceCreationSession(
        id="session-rich-brief",
        status="interviewing",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=workspace_creation_service._build_initial_creation_draft(),
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-rich-brief": creation_session})

    async def fake_classify(**kwargs):
        return _build_classifier_result(message_intent="provide_context", should_exit_interview=True)

    async def fail_interview(*args, **kwargs):
        raise AssertionError("Interview should be skipped for a rich initial brief.")

    async def fake_generate_strategy_result(intent, transcript_messages):
        assert intent["workspace_name"] == "Omni"
        assert intent["needs_discovery"] is True
        assert intent["needs_delivery"] is True
        assert intent["needs_traceability"] is True
        return WorkspaceCreationStrategyResult(
            archetype="discovery_plus_delivery",
            confidence=0.93,
            source_of_truth="Discovery decisions should feed delivery.",
            structure_decisions=["Separate discovery from delivery."],
            user_proposal="I recommend separate discovery and delivery layers before building.",
            blueprint_seed={},
            reasoning_notes_internal="Rich opening brief.",
        )

    monkeypatch.setattr(workspace_creation_service, "classify_workspace_creation_user_intent", fake_classify)
    monkeypatch.setattr(workspace_creation_service, "_generate_interview_result", fail_interview)
    monkeypatch.setattr(workspace_creation_service, "_generate_strategy_result", fake_generate_strategy_result)

    result = await workspace_creation_service.process_user_message(
        session,
        "session-rich-brief",
        "Quiero crear un workspace para mi producto Omni. Necesito separar discovery y delivery con buena trazabilidad.",
    )

    assert result.next_action == "proposal_ready"
    assert result.session.status == "ready_to_build"
    assert result.session.can_build is True


@pytest.mark.asyncio
async def test_process_user_message_returns_proposal_ready_after_classified_context(monkeypatch):
    now = datetime(2026, 4, 6, 12, 0, 0)
    creation_session = WorkspaceCreationSession(
        id="session-1",
        status="interviewing",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=workspace_creation_service._build_initial_creation_draft(),
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-1": creation_session})

    async def fake_classify(**kwargs):
        return _build_classifier_result(message_intent="provide_context")

    async def fake_generate_interview_result(intent, transcript_messages):
        return WorkspaceCreationInterviewResult(
            assistant_message="I have enough context to propose a strong structure.",
            intent_patch={
                "workspace_name": "Omni",
                "workspace_goal": "Organize requirements, design, development, testing and traceability for product work.",
                "work_type": "product_software",
                "needs_discovery": True,
                "needs_delivery": True,
                "needs_traceability": True,
            },
            missing_info=[],
            readiness="ready_for_strategy",
        )

    async def fake_generate_strategy_result(intent, transcript_messages):
        return WorkspaceCreationStrategyResult(
            archetype="discovery_plus_delivery",
            confidence=0.93,
            source_of_truth="Discovery decisions feed delivery execution.",
            structure_decisions=["Separate discovery from delivery."],
            user_proposal="I recommend separating the work into discovery and delivery before building.",
            blueprint_seed={},
            reasoning_notes_internal="Software work with explicit discovery and delivery phases.",
        )

    monkeypatch.setattr(workspace_creation_service, "classify_workspace_creation_user_intent", fake_classify)
    monkeypatch.setattr(workspace_creation_service, "_generate_interview_result", fake_generate_interview_result)
    monkeypatch.setattr(workspace_creation_service, "_generate_strategy_result", fake_generate_strategy_result)

    result = await workspace_creation_service.process_user_message(
        session,
        "session-1",
        "Quiero un workspace para Omni con requisitos, diseño, desarrollo, testing y trazabilidad.",
    )

    assert result.status == "success"
    assert result.next_action == "proposal_ready"
    assert result.session.status == "ready_to_build"
    assert result.session.can_build is True
    assert result.session.presentation.mode == "proposal"
    assert result.session.presentation.headline == "Discovery and delivery, clearly split."
    assert any(chip.kind == "workspace_goal" for chip in result.session.context_chips)
    assert any(chip.kind == "archetype" for chip in result.session.context_chips)
    assert result.session.blueprint_draft["strategy_synthesis"]["archetype"] == "discovery_plus_delivery"
    assert result.session.blueprint_draft["conversation_state"]["last_user_intent"] == "provide_context"


@pytest.mark.asyncio
async def test_process_user_message_generates_short_workspace_name_when_user_does_not_provide_one(monkeypatch):
    now = datetime(2026, 4, 6, 12, 0, 0)
    creation_session = WorkspaceCreationSession(
        id="session-generated-name",
        status="interviewing",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=workspace_creation_service._build_initial_creation_draft(),
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-generated-name": creation_session})

    async def fake_classify(**kwargs):
        return _build_classifier_result(message_intent="provide_context")

    async def fake_generate_interview_result(intent, transcript_messages):
        return WorkspaceCreationInterviewResult(
            assistant_message="I have enough context to propose a strong structure.",
            intent_patch={
                "workspace_goal": "Manage product discovery and delivery with clear traceability.",
                "work_type": "product_software",
                "needs_discovery": True,
                "needs_delivery": True,
                "needs_traceability": True,
            },
            missing_info=[],
            readiness="ready_for_strategy",
        )

    async def fake_generate_strategy_result(intent, transcript_messages):
        return WorkspaceCreationStrategyResult(
            archetype="discovery_plus_delivery",
            confidence=0.91,
            source_of_truth="Discovery decisions should feed delivery.",
            structure_decisions=["Separate discovery from delivery."],
            user_proposal="I recommend separating the work into discovery and delivery before building.",
            blueprint_seed={},
            reasoning_notes_internal="Generated short workspace name.",
        )

    monkeypatch.setattr(workspace_creation_service, "classify_workspace_creation_user_intent", fake_classify)
    monkeypatch.setattr(workspace_creation_service, "_generate_interview_result", fake_generate_interview_result)
    monkeypatch.setattr(workspace_creation_service, "_generate_strategy_result", fake_generate_strategy_result)

    result = await workspace_creation_service.process_user_message(
        session,
        "session-generated-name",
        "Quiero organizar discovery y delivery con trazabilidad clara.",
    )

    assert result.status == "success"
    assert result.next_action == "proposal_ready"
    assert result.session.status == "ready_to_build"
    assert result.session.can_build is True
    assert result.session.blueprint_draft["intent_profile"]["workspace_name"] == "Product Flow"
    assert result.session.blueprint_draft["blueprint"]["workspace_name"] == "Product Flow"


@pytest.mark.asyncio
async def test_process_user_message_forces_strategy_after_max_interview_turns(monkeypatch):
    now = datetime(2026, 4, 6, 12, 0, 0)
    layered_draft = workspace_creation_service._build_initial_creation_draft()
    layered_draft["intent_profile"] = {
        **layered_draft["intent_profile"],
        "workspace_name": "Omni",
        "workspace_goal": "Organize discovery and delivery for product work.",
        "needs_discovery": True,
        "needs_delivery": True,
        "needs_traceability": True,
    }
    creation_session = WorkspaceCreationSession(
        id="session-max-turns",
        status="interviewing",
        messages_json=[
            workspace_creation_service._build_initial_system_message(),
            {"id": "user-1", "role": "user", "content": "I need a workspace for Omni."},
            {"id": "assistant-1", "role": "assistant", "content": "Who is involved?"},
            {"id": "user-2", "role": "user", "content": "A designer and two developers."},
            {"id": "assistant-2", "role": "assistant", "content": "How does handoff work?"},
        ],
        blueprint_draft_json=layered_draft,
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-max-turns": creation_session})

    async def fake_classify(**kwargs):
        return _build_classifier_result(message_intent="answer_followup")

    async def fail_interview(*args, **kwargs):
        raise AssertionError("Interview should stop after the maximum follow-up turns.")

    async def fake_generate_strategy_result(intent, transcript_messages):
        return WorkspaceCreationStrategyResult(
            archetype="discovery_plus_delivery",
            confidence=0.9,
            source_of_truth="Discovery feeds delivery.",
            structure_decisions=["Separate discovery from delivery."],
            user_proposal="I recommend a discovery and delivery split.",
            blueprint_seed={},
            reasoning_notes_internal="Forced by max turns.",
        )

    monkeypatch.setattr(workspace_creation_service, "classify_workspace_creation_user_intent", fake_classify)
    monkeypatch.setattr(workspace_creation_service, "_generate_interview_result", fail_interview)
    monkeypatch.setattr(workspace_creation_service, "_generate_strategy_result", fake_generate_strategy_result)

    result = await workspace_creation_service.process_user_message(
        session,
        "session-max-turns",
        "One developer tests the other.",
    )

    assert result.next_action == "proposal_ready"
    assert result.session.status == "ready_to_build"


@pytest.mark.asyncio
async def test_process_user_message_uses_classifier_close_context_without_more_interview(monkeypatch):
    now = datetime(2026, 4, 6, 12, 0, 0)
    layered_draft = workspace_creation_service._build_initial_creation_draft()
    layered_draft["intent_profile"] = {
        **layered_draft["intent_profile"],
        "workspace_name": "Omni",
        "workspace_goal": "Coordinate discovery and delivery for product work.",
        "needs_discovery": True,
        "needs_delivery": True,
    }
    creation_session = WorkspaceCreationSession(
        id="session-closure",
        status="interviewing",
        messages_json=[
            workspace_creation_service._build_initial_system_message(),
            {"id": "assistant-1", "role": "assistant", "content": "Anything else you want to clarify?"},
        ],
        blueprint_draft_json=layered_draft,
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-closure": creation_session})

    async def fake_classify(**kwargs):
        return _build_classifier_result(
            message_intent="close_context",
            should_exit_interview=True,
            language_hint="fr",
        )

    async def fail_interview(*args, **kwargs):
        raise AssertionError("Interview should not run once the classifier closes context.")

    async def fake_generate_strategy_result(intent, transcript_messages):
        return WorkspaceCreationStrategyResult(
            archetype="discovery_plus_delivery",
            confidence=0.88,
            source_of_truth="Discovery feeds delivery.",
            structure_decisions=["Separate discovery from delivery."],
            user_proposal="Je te propose de séparer discovery et delivery avant de construire le workspace.",
            blueprint_seed={},
            reasoning_notes_internal="User closed context.",
        )

    monkeypatch.setattr(workspace_creation_service, "classify_workspace_creation_user_intent", fake_classify)
    monkeypatch.setattr(workspace_creation_service, "_generate_interview_result", fail_interview)
    monkeypatch.setattr(workspace_creation_service, "_generate_strategy_result", fake_generate_strategy_result)

    result = await workspace_creation_service.process_user_message(
        session,
        "session-closure",
        "c'est tout",
    )

    assert result.next_action == "proposal_ready"
    assert result.session.status == "ready_to_build"
    assert result.session.blueprint_draft["conversation_state"]["interview_closed_by_user"] is True


@pytest.mark.asyncio
async def test_process_user_message_returns_start_build_for_multilingual_confirmation(monkeypatch):
    now = datetime(2026, 4, 6, 12, 0, 0)
    layered_draft = workspace_creation_service._build_initial_creation_draft()
    layered_draft["intent_profile"] = {
        **layered_draft["intent_profile"],
        "workspace_name": "Omni",
        "workspace_goal": "Coordinate product work.",
    }
    layered_draft["strategy_synthesis"] = {
        **layered_draft["strategy_synthesis"],
        "archetype": "discovery_plus_delivery",
        "confidence": 0.9,
        "user_proposal": "Propuesta lista.",
    }
    layered_draft["blueprint"] = {
        "workspace_name": "Omni",
        "workspace_goal": "Coordinate product work.",
        "seed_policy": {
            "include_example_tasks": True,
            "include_guidance_notes": True,
        },
        "modules": [
            {
                "module_type": "notes",
                "name": "Project Guide",
                "purpose": "Reference",
                "layout_role": "secondary",
                "payload": {"sections": []},
            },
        ],
    }
    layered_draft["freeze_state"] = {
        "proposal_ready": True,
        "defaults_applied": True,
        "validated": True,
        "user_confirmed": False,
        "phase": "freeze",
    }

    creation_session = WorkspaceCreationSession(
        id="session-build",
        status="ready_to_build",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=layered_draft,
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-build": creation_session})

    async def fake_classify(**kwargs):
        return _build_classifier_result(
            message_intent="confirm_build",
            should_trigger_build=True,
            language_hint="mixed",
        )

    monkeypatch.setattr(workspace_creation_service, "classify_workspace_creation_user_intent", fake_classify)

    result = await workspace_creation_service.process_user_message(
        session,
        "session-build",
        "Perfecto, go ahead.",
    )

    assert result.next_action == "start_build"
    assert result.session.status == "ready_to_build"
    assert result.session.messages[-1].content == "Perfect, I'm going to build it."
    assert result.session.blueprint_draft["conversation_state"]["build_confirmed"] is True


@pytest.mark.asyncio
async def test_process_user_message_moves_to_revision_path_when_classifier_requests_changes(monkeypatch):
    now = datetime(2026, 4, 6, 12, 0, 0)
    layered_draft = workspace_creation_service._build_initial_creation_draft()
    layered_draft["intent_profile"] = {
        **layered_draft["intent_profile"],
        "workspace_name": "Omni",
        "workspace_goal": "Coordinate product work.",
    }
    layered_draft["strategy_synthesis"] = {
        **layered_draft["strategy_synthesis"],
        "archetype": "single_execution_flow",
        "confidence": 0.9,
        "user_proposal": "Proposal ready.",
    }
    layered_draft["blueprint"] = {
        "workspace_name": "Omni",
        "workspace_goal": "Coordinate product work.",
        "seed_policy": {
            "include_example_tasks": True,
            "include_guidance_notes": True,
        },
        "modules": [
            {
                "module_type": "notes",
                "name": "Workspace Guide",
                "purpose": "Reference",
                "layout_role": "secondary",
                "payload": {"sections": []},
            },
        ],
    }
    layered_draft["freeze_state"] = {
        "proposal_ready": True,
        "defaults_applied": True,
        "validated": True,
        "user_confirmed": False,
        "phase": "freeze",
    }
    creation_session = WorkspaceCreationSession(
        id="session-revise",
        status="ready_to_build",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=layered_draft,
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-revise": creation_session})

    async def fake_classify(**kwargs):
        return _build_classifier_result(
            message_intent="request_changes",
            requires_revision=True,
        )

    async def fake_generate_interview_result(intent, transcript_messages):
        return WorkspaceCreationInterviewResult(
            assistant_message="Tell me what you want to change and I'll revise the structure.",
            intent_patch={},
            missing_info=["Tell me what you want to change."],
            readiness="needs_more_info",
        )

    monkeypatch.setattr(workspace_creation_service, "classify_workspace_creation_user_intent", fake_classify)
    monkeypatch.setattr(workspace_creation_service, "_generate_interview_result", fake_generate_interview_result)

    result = await workspace_creation_service.process_user_message(
        session,
        "session-revise",
        "Change the proposal.",
    )

    assert result.next_action == "needs_revision"
    assert result.session.status == "interviewing"
    assert result.session.can_build is False
    assert result.session.blueprint_draft["conversation_state"]["proposal_revision_requested"] is True


@pytest.mark.asyncio
async def test_process_user_message_preserves_seed_examples_when_user_closes_context(monkeypatch):
    now = datetime(2026, 4, 6, 12, 0, 0)
    layered_draft = workspace_creation_service._build_initial_creation_draft()
    layered_draft["intent_profile"] = {
        **layered_draft["intent_profile"],
        "workspace_name": "Omni",
        "workspace_goal": "Coordinate Jira-like product work with starter tasks.",
        "seed_policy": {
            "include_example_tasks": True,
            "include_guidance_notes": True,
        },
        "needs_discovery": True,
        "needs_delivery": True,
    }
    creation_session = WorkspaceCreationSession(
        id="session-seeds",
        status="interviewing",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=layered_draft,
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-seeds": creation_session})

    async def fake_classify(**kwargs):
        return _build_classifier_result(
            message_intent="close_context",
            should_exit_interview=True,
        )

    async def fake_generate_strategy_result(intent, transcript_messages):
        return WorkspaceCreationStrategyResult(
            archetype="discovery_plus_delivery",
            confidence=0.94,
            source_of_truth="Keep discovery and delivery linked.",
            structure_decisions=["Separate discovery from delivery."],
            user_proposal="Proposal with starter tasks.",
            blueprint_seed={},
            reasoning_notes_internal="Starter tasks requested earlier.",
        )

    monkeypatch.setattr(workspace_creation_service, "classify_workspace_creation_user_intent", fake_classify)
    monkeypatch.setattr(workspace_creation_service, "_generate_strategy_result", fake_generate_strategy_result)

    result = await workspace_creation_service.process_user_message(
        session,
        "session-seeds",
        "no",
    )

    blueprint = result.session.blueprint_draft["blueprint"]
    kanban_modules = [module for module in blueprint["modules"] if module["module_type"] == "kanban"]

    assert result.session.status == "ready_to_build"
    assert blueprint["seed_policy"]["include_example_tasks"] is True
    assert kanban_modules
    assert all(module["payload"]["tasks"] for module in kanban_modules)


@pytest.mark.asyncio
async def test_process_user_message_disables_seed_examples_from_classifier_preference(monkeypatch):
    now = datetime(2026, 4, 6, 12, 0, 0)
    creation_session = WorkspaceCreationSession(
        id="session-no-seeds",
        status="interviewing",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=workspace_creation_service._build_initial_creation_draft(),
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-no-seeds": creation_session})

    async def fake_classify(**kwargs):
        return _build_classifier_result(
            message_intent="preference_update",
            seed_examples_preference="exclude",
        )

    async def fake_generate_interview_result(intent, transcript_messages):
        return WorkspaceCreationInterviewResult(
            assistant_message="I have enough context to propose the structure.",
            intent_patch={
                "workspace_name": "Quiet Space",
                "workspace_goal": "Track recurring work without seeded starter tasks.",
            },
            missing_info=[],
            readiness="ready_for_strategy",
        )

    async def fake_generate_strategy_result(intent, transcript_messages):
        return WorkspaceCreationStrategyResult(
            archetype="single_execution_flow",
            confidence=0.9,
            source_of_truth="Keep active work aligned.",
            structure_decisions=["Use one main execution flow."],
            user_proposal="A simple execution workspace without starter tasks.",
            blueprint_seed={},
            reasoning_notes_internal="No example tasks requested.",
        )

    monkeypatch.setattr(workspace_creation_service, "classify_workspace_creation_user_intent", fake_classify)
    monkeypatch.setattr(workspace_creation_service, "_generate_interview_result", fake_generate_interview_result)
    monkeypatch.setattr(workspace_creation_service, "_generate_strategy_result", fake_generate_strategy_result)

    result = await workspace_creation_service.process_user_message(
        session,
        "session-no-seeds",
        "No example tasks, please.",
    )

    blueprint = result.session.blueprint_draft["blueprint"]
    kanban_modules = [module for module in blueprint["modules"] if module["module_type"] == "kanban"]

    assert result.session.status == "ready_to_build"
    assert blueprint["seed_policy"]["include_example_tasks"] is False
    assert all(module["payload"]["tasks"] == [] for module in kanban_modules)


@pytest.mark.asyncio
async def test_process_user_message_fallback_without_enricher_keeps_blueprint_clean(monkeypatch):
    now = datetime(2026, 4, 9, 11, 0, 0)
    layered_draft = workspace_creation_service._build_initial_creation_draft()
    layered_draft["intent_profile"] = {
        **layered_draft["intent_profile"],
        "workspace_name": "Ops Desk",
        "workspace_goal": "Run customer onboarding with clear handoffs.",
        "needs_recurring_process": True,
    }
    creation_session = WorkspaceCreationSession(
        id="session-clean-fallback",
        status="interviewing",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=layered_draft,
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-clean-fallback": creation_session})

    async def fake_classify(**kwargs):
        return _build_classifier_result(
            message_intent="close_context",
            should_exit_interview=True,
        )

    async def fake_generate_strategy_result(intent, transcript_messages):
        return WorkspaceCreationStrategyResult(
            archetype="operations_sop",
            confidence=0.93,
            source_of_truth="Keep onboarding runs aligned in one place.",
            structure_decisions=["Track each onboarding run end to end."],
            user_proposal="I recommend a board, checklist and guide for onboarding runs.",
            blueprint_seed={},
            reasoning_notes_internal="Ops flow.",
        )

    async def fake_generate_enriched_modules_with_meta(intent, strategy, base_modules, language_hint="", **_kwargs):
        meta = workspace_creation_service._normalize_enrichment_meta({})
        meta["families"]["notes"] = {
            "status": "fallback",
            "reason": "notes failed",
            "attempts": 2,
            "deferred_retry": True,
        }
        meta["pending_families"] = ["notes"]
        return base_modules, meta

    monkeypatch.setattr(workspace_creation_service, "classify_workspace_creation_user_intent", fake_classify)
    monkeypatch.setattr(workspace_creation_service, "_generate_strategy_result", fake_generate_strategy_result)
    monkeypatch.setattr(workspace_creation_service, "_generate_enriched_modules_with_meta", fake_generate_enriched_modules_with_meta)

    result = await workspace_creation_service.process_user_message(
        session,
        "session-clean-fallback",
        "eso es todo",
    )

    serialized_blueprint = str(result.session.blueprint_draft["blueprint"])

    assert result.session.status == "ready_to_build"
    assert "[REWRITE" not in serialized_blueprint
    assert "[REWRITE THIS]" not in serialized_blueprint
    enrichment_meta = result.session.blueprint_draft["conversation_state"]["enrichment_meta"]
    assert enrichment_meta["pending_families"] == ["notes"]
    assert enrichment_meta["families"]["notes"]["status"] == "fallback"


@pytest.mark.asyncio
async def test_patch_session_context_reenriches_visible_content(monkeypatch):
    now = datetime(2026, 4, 9, 11, 30, 0)
    layered_draft = workspace_creation_service._build_initial_creation_draft()
    layered_draft["intent_profile"] = {
        **layered_draft["intent_profile"],
        "workspace_name": "Ops Desk",
        "workspace_goal": "Run customer onboarding with clear handoffs.",
    }
    layered_draft["strategy_synthesis"] = {
        **layered_draft["strategy_synthesis"],
        "archetype": "single_execution_flow",
        "confidence": 0.88,
        "source_of_truth": "Keep onboarding work aligned in one place.",
        "structure_decisions": ["Use one main execution flow."],
        "user_proposal": "Proposal ready.",
    }
    layered_draft["blueprint"] = {
        "workspace_name": "Ops Desk",
        "workspace_goal": "Run customer onboarding with clear handoffs.",
        "seed_policy": {
            "include_example_tasks": True,
            "include_guidance_notes": True,
        },
        "modules": [
            {
                "module_type": "notes",
                "name": "Workspace Guide",
                "purpose": "Capture onboarding rules and decisions.",
                "layout_role": "secondary",
                "payload": {
                    "sections": [
                        {
                            "heading": "Workspace Intent",
                            "body_markdown": "Old content.",
                        },
                    ],
                },
            },
        ],
    }
    layered_draft["freeze_state"] = {
        "proposal_ready": True,
        "defaults_applied": True,
        "validated": True,
        "user_confirmed": False,
        "phase": "freeze",
    }
    layered_draft["conversation_state"] = {
        **layered_draft["conversation_state"],
        "last_language_hint": "en",
    }

    creation_session = WorkspaceCreationSession(
        id="session-reenrich",
        status="ready_to_build",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=layered_draft,
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-reenrich": creation_session})

    async def fake_generate_enriched_modules_with_meta(intent, strategy, base_modules, language_hint="", **_kwargs):
        enriched_modules = []
        for module in base_modules:
            next_module = dict(module)
            if module.get("module_type") == "notes":
                next_module["payload"] = {
                    "sections": [
                        {
                            "heading": "Workspace Intent",
                            "body_markdown": "Updated for customer onboarding with approvals.",
                        },
                    ],
                }
            enriched_modules.append(next_module)
        return enriched_modules, workspace_creation_service._normalize_enrichment_meta({})

    monkeypatch.setattr(workspace_creation_service, "_generate_enriched_modules_with_meta", fake_generate_enriched_modules_with_meta)

    result = await workspace_creation_service.patch_session_context(
        session,
        "session-reenrich",
        action="update_chip",
        chip_id="workspace_goal",
        value="Run customer onboarding with approvals.",
    )

    notes_module = next(
        module for module in result.session.blueprint_draft["blueprint"]["modules"]
        if module["module_type"] == "notes"
    )

    assert result.session.status == "ready_to_build"
    assert "Updated for customer onboarding with approvals." in notes_module["payload"]["sections"][0]["body_markdown"]
    assert "[REWRITE" not in notes_module["payload"]["sections"][0]["body_markdown"]
    assert result.session.proposal_preview is not None


def test_build_modules_for_archetype_creates_archetype_specific_spanish_notes():
    intent = workspace_creation_service._normalize_intent_profile({
        "workspace_goal": "Separar discovery y delivery, mantener trazabilidad y decidir qué entra al sprint.",
        "needs_discovery": True,
        "needs_delivery": True,
        "needs_traceability": True,
        "work_type": "product_software",
    })
    strategy = {
        "archetype": "software_product",
        "source_of_truth": "Sprint Board y Backlog sostienen la verdad operativa.",
    }

    modules = workspace_creation_service._build_modules_for_archetype("software_product", intent, strategy)
    notes_module = next(module for module in modules if module["module_type"] == "notes")
    headings = [section["heading"] for section in notes_module["payload"]["sections"]]
    body = " ".join(section["body_markdown"] for section in notes_module["payload"]["sections"])

    assert headings == ["Entrada al sprint", "Cadencia de entrega", "Reglas del workflow", "Fuente de verdad"]
    assert "Este workspace separa el trabajo de discovery" in body
    assert "Ready for Dev" in body
    assert "Discarded" in body
    assert "This workspace is designed to" not in body


def test_evaluate_family_genericity_rejects_generic_notes():
    signal_packet = {
        "dominant_language": "en",
        "domain_vocabulary": ["backlog", "sprint", "release"],
        "modules_to_reference": ["Sprint Board", "Backlog"],
    }
    modules = [
        {
            "module_type": "notes",
            "name": "Tech Guide",
            "purpose": "Keep the team aligned.",
            "layout_role": "secondary",
            "payload": {
                "sections": [
                    {
                        "heading": "Workspace Intent",
                        "body_markdown": "This workspace is designed to keep work aligned and support the team.",
                    },
                ],
            },
        },
    ]

    reason = workspace_creation_service._evaluate_family_genericity(
        "notes",
        modules,
        intent={"workspace_goal": "Keep sprint work and backlog aligned."},
        signal_packet=signal_packet,
    )

    assert reason is not None
    assert "generic" in reason.lower()


def test_parse_enriched_family_output_normalizes_module_wrappers_and_loose_note_sections():
    kanban_result = workspace_creation_service._parse_enriched_family_output(
        '{"kanbans":[{"module_type":"kanban","payload":{"columns":[{"title":"To Do","kind":"pending"}],"tasks":[{"title":"Ship onboarding slice","description":"Use the first sprint slice.","column_name":"To Do"}]}}]}',
        "kanban",
        [
            {
                "module_type": "kanban",
                "name": "Sprint Board",
                "purpose": "Track active sprint work.",
                "layout_role": "primary",
                "payload": {},
            },
        ],
    )
    notes_result = workspace_creation_service._parse_enriched_family_output(
        '{"notes":[{"heading":"Entrada al sprint","body_markdown":"Backlog prepara criterios antes de mover trabajo a Sprint Board."},{"heading":"Cadencia de entrega","body_markdown":"Sprint Board concentra el trabajo comprometido y la release checklist cierra el envío."},{"heading":"Fuente de verdad","body_markdown":"Sprint Board y Backlog sostienen la referencia operativa."}]}',
        "notes",
        [
            {
                "module_type": "notes",
                "name": "Tech Guide",
                "purpose": "Architecture decisions and working agreements.",
                "layout_role": "secondary",
                "payload": {},
            },
        ],
    )

    assert kanban_result.kanbans[0].name == "Sprint Board"
    assert kanban_result.kanbans[0].columns[0].title == "To Do"
    assert notes_result.notes[0].name == "Tech Guide"
    assert len(notes_result.notes[0].sections) == 3


@pytest.mark.asyncio
async def test_run_family_enricher_retries_notes_after_generic_first_pass(monkeypatch):
    signal_packet = {
        "dominant_language": "en",
        "domain_vocabulary": ["backlog", "sprint", "release"],
        "entities_to_reference": ["Sprint Board", "Backlog"],
        "modules_to_reference": ["Sprint Board", "Backlog"],
        "kanban_names": ["Sprint Board", "Backlog"],
        "focus_anchor": "feature delivery",
        "operational_tone": "delivery_rhythm",
        "banned_phrases": [],
    }
    base_modules = [
        {
            "module_type": "notes",
            "name": "Tech Guide",
            "purpose": "Architecture decisions, conventions and working agreements.",
            "layout_role": "secondary",
            "payload": {
                "sections": [
                    {"heading": "Entry To Sprint", "body_markdown": "Backlog clarifies what is ready before Sprint Board takes it."},
                    {"heading": "Delivery Rhythm", "body_markdown": "Sprint Board runs committed work and Release Checklist closes the release."},
                    {"heading": "Source Of Truth", "body_markdown": "Sprint Board is the source of truth for committed work."},
                ],
            },
        },
    ]
    responses = iter([
        '{"notes":[{"name":"Tech Guide","purpose":"Architecture decisions, conventions and working agreements.","layout_role":"secondary","sections":[{"heading":"Entry To Sprint","body_markdown":"This workspace is designed to keep work aligned."},{"heading":"Delivery Rhythm","body_markdown":"This workspace helps the team."},{"heading":"Source Of Truth","body_markdown":"Keep work aligned."}]}]}',
        '{"notes":[{"name":"Tech Guide","purpose":"Architecture decisions, conventions and working agreements.","layout_role":"secondary","sections":[{"heading":"Entry To Sprint","body_markdown":"Backlog keeps story detail and acceptance criteria visible before anything moves into Sprint Board."},{"heading":"Delivery Rhythm","body_markdown":"Sprint Board is reserved for committed work, and the Release Checklist closes the final release gate."},{"heading":"Source Of Truth","body_markdown":"Sprint Board is the live source of truth for committed work while Backlog stays focused on refinement."}]}]}',
    ])

    async def fake_generate_create_surface_response(prompt, *, max_tokens, temperature):
        return next(responses)

    monkeypatch.setattr(
        workspace_creation_service,
        "_generate_create_surface_response",
        fake_generate_create_surface_response,
    )

    modules, meta = await workspace_creation_service._run_family_enricher(
        "notes",
        intent={"workspace_name": "Product Flow", "workspace_goal": "Separate backlog refinement from sprint execution."},
        strategy={"archetype": "software_product", "source_of_truth": "Sprint Board is the source of truth."},
        signal_packet=signal_packet,
        base_modules=base_modules,
        language_hint="en",
    )

    assert meta["status"] == "retry_success"
    assert meta["attempts"] == 2
    assert "Sprint Board" in modules[0]["payload"]["sections"][0]["body_markdown"]


@pytest.mark.asyncio
async def test_generate_enriched_modules_with_meta_keeps_partial_success_when_notes_fail(monkeypatch):
    base_modules = [
        {
            "module_type": "kanban",
            "name": "Sprint Board",
            "purpose": "Track active sprint work.",
            "layout_role": "primary",
            "payload": {
                "columns": [{"title": "To Do", "kind": "pending"}],
                "tasks": [{"title": "Define sprint goal", "description": "Align the team.", "column_name": "To Do"}],
            },
        },
        {
            "module_type": "notes",
            "name": "Tech Guide",
            "purpose": "Keep decisions visible.",
            "layout_role": "secondary",
            "payload": {
                "sections": [{"heading": "Entry To Sprint", "body_markdown": "Base body."}],
            },
        },
    ]

    async def fake_run_family_enricher(family, **kwargs):
        if family == "kanban":
            return [
                {
                    **base_modules[0],
                    "payload": {
                        "columns": [{"title": "To Do", "kind": "pending"}],
                        "tasks": [{"title": "Align sprint around onboarding", "description": "Use the first slice.", "column_name": "To Do"}],
                    },
                },
            ], {
                "status": "success",
                "reason": "",
                "attempts": 1,
                "deferred_retry": False,
            }
        if family == "notes":
            return [base_modules[1]], {
                "status": "fallback",
                "reason": "generic notes",
                "attempts": 2,
                "deferred_retry": True,
            }
        return [], {
            "status": "skipped",
            "reason": "",
            "attempts": 0,
            "deferred_retry": False,
        }

    monkeypatch.setattr(workspace_creation_service, "_run_family_enricher", fake_run_family_enricher)

    modules, meta = await _REAL_GENERATE_ENRICHED_MODULES_WITH_META(
        intent={"workspace_name": "Product Flow", "workspace_goal": "Ship onboarding improvements."},
        strategy={"archetype": "software_product", "source_of_truth": "Sprint Board is the source of truth."},
        base_modules=base_modules,
        language_hint="en",
    )

    kanban_module = next(module for module in modules if module["module_type"] == "kanban")
    notes_module = next(module for module in modules if module["module_type"] == "notes")

    assert kanban_module["payload"]["tasks"][0]["title"] == "Align sprint around onboarding"
    assert notes_module["payload"]["sections"][0]["body_markdown"]
    assert meta["families"]["kanban"]["status"] == "success"
    assert meta["families"]["notes"]["status"] == "fallback"
    assert meta["pending_families"] == ["notes"]


@pytest.mark.asyncio
async def test_retry_pending_enrichment_families_in_draft_retries_only_pending_family(monkeypatch):
    layered_draft = workspace_creation_service._build_initial_creation_draft()
    layered_draft["intent_profile"] = {
        **layered_draft["intent_profile"],
        "workspace_name": "Product Flow",
        "workspace_goal": "Separate refinement from sprint execution.",
        "needs_discovery": True,
        "needs_delivery": True,
        "work_type": "product_software",
    }
    layered_draft["strategy_synthesis"] = {
        **layered_draft["strategy_synthesis"],
        "archetype": "software_product",
        "confidence": 0.95,
        "source_of_truth": "Sprint Board is the source of truth.",
        "structure_decisions": ["Keep backlog and sprint separate."],
        "user_proposal": "Proposal ready.",
    }
    layered_draft["blueprint"] = {
        "workspace_name": "Product Flow",
        "workspace_goal": "Separate refinement from sprint execution.",
        "seed_policy": {
            "include_example_tasks": True,
            "include_guidance_notes": True,
        },
        "modules": [
            {
                "module_type": "kanban",
                "name": "Sprint Board",
                "purpose": "Track active sprint work.",
                "layout_role": "primary",
                "payload": {
                    "columns": [{"title": "To Do", "kind": "pending"}],
                    "tasks": [{"title": "Define sprint goal", "description": "Align the sprint.", "column_name": "To Do"}],
                },
            },
            {
                "module_type": "notes",
                "name": "Tech Guide",
                "purpose": "Keep decisions visible.",
                "layout_role": "secondary",
                "payload": {
                    "sections": [{"heading": "Entry To Sprint", "body_markdown": "Existing note body."}],
                },
            },
        ],
    }
    layered_draft["freeze_state"] = {
        "proposal_ready": True,
        "defaults_applied": True,
        "validated": True,
        "user_confirmed": False,
        "phase": "freeze",
    }
    layered_draft["conversation_state"] = {
        **layered_draft["conversation_state"],
        "enrichment_meta": {
            "families": {
                "kanban": {"status": "fallback", "reason": "shape error", "attempts": 2, "deferred_retry": True},
                "notes": {"status": "success", "reason": "", "attempts": 1, "deferred_retry": False},
            },
            "pending_families": ["kanban"],
        },
    }

    async def fake_generate_enriched_modules_with_meta(intent, strategy, base_modules, language_hint="", families_to_run=None, prior_meta=None):
        assert families_to_run == ["kanban"]
        next_modules = []
        for module in base_modules:
            if module["module_type"] == "kanban":
                next_modules.append({
                    **module,
                    "payload": {
                        "columns": [{"title": "To Do", "kind": "pending"}],
                        "tasks": [{"title": "Ship onboarding slice", "description": "Use Sprint Board for committed work.", "column_name": "To Do"}],
                    },
                })
            else:
                next_modules.append(module)
        next_meta = workspace_creation_service._normalize_enrichment_meta(prior_meta)
        next_meta["families"]["kanban"] = {
            "status": "retry_success",
            "reason": "",
            "attempts": 2,
            "deferred_retry": False,
        }
        next_meta["pending_families"] = []
        return next_modules, next_meta

    monkeypatch.setattr(
        workspace_creation_service,
        "_generate_enriched_modules_with_meta",
        fake_generate_enriched_modules_with_meta,
    )

    next_draft, changed = await workspace_creation_service._retry_pending_enrichment_families_in_draft(
        layered_draft,
        language_hint="en",
    )

    kanban_module = next(module for module in next_draft["blueprint"]["modules"] if module["module_type"] == "kanban")
    assert changed is True
    assert kanban_module["payload"]["tasks"][0]["title"] == "Ship onboarding slice"
    assert next_draft["conversation_state"]["enrichment_meta"]["pending_families"] == []


def test_make_session_read_includes_proposal_preview():
    now = datetime(2026, 4, 9, 12, 0, 0)
    session_record = WorkspaceCreationSession(
        id="session-preview",
        status="ready_to_build",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json={
            **workspace_creation_service._build_initial_creation_draft(),
            "strategy_synthesis": {
                "archetype": "content_creation",
                "confidence": 0.91,
                "source_of_truth": "Use the calendar as the source of truth.",
                "structure_decisions": ["Keep publishing dates visible."],
                "user_proposal": "Proposal ready.",
                "blueprint_seed": {},
            },
            "blueprint": {
                "workspace_name": "Content Hub",
                "workspace_goal": "Plan and publish content.",
                "seed_policy": {
                    "include_example_tasks": True,
                    "include_guidance_notes": True,
                },
                "modules": [
                    {
                        "module_type": "calendar",
                        "name": "Editorial Calendar",
                        "purpose": "Track publish dates.",
                        "layout_role": "primary",
                        "payload": {
                            "initial_view": "month",
                            "visible_layers": ["events", "deadlines", "planned"],
                            "show_weekends": True,
                        },
                    },
                    {
                        "module_type": "tracker",
                        "name": "Focus Tracker",
                        "purpose": "Track deep work.",
                        "layout_role": "supporting",
                        "payload": {"focus_note": "Protect writing time for the next draft."},
                    },
                ],
            },
            "freeze_state": {
                "proposal_ready": True,
                "defaults_applied": True,
                "validated": True,
                "user_confirmed": False,
                "phase": "freeze",
            },
        },
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )

    session_read = workspace_creation_service._make_session_read(session_record)

    assert session_read.proposal_preview is not None
    assert session_read.proposal_preview.modules[0].summary.initial_view == "month"
    assert session_read.proposal_preview.modules[1].summary.focusNote == "Protect writing time for the next draft."


@pytest.mark.asyncio
async def test_process_user_message_handles_unclear_ready_state_without_build(monkeypatch):
    now = datetime(2026, 4, 6, 12, 0, 0)
    layered_draft = workspace_creation_service._build_initial_creation_draft()
    layered_draft["intent_profile"] = {
        **layered_draft["intent_profile"],
        "workspace_name": "Omni",
        "workspace_goal": "Coordinate product work.",
    }
    layered_draft["strategy_synthesis"] = {
        **layered_draft["strategy_synthesis"],
        "archetype": "single_execution_flow",
        "confidence": 0.9,
        "user_proposal": "Proposal ready.",
    }
    layered_draft["blueprint"] = {
        "workspace_name": "Omni",
        "workspace_goal": "Coordinate product work.",
        "seed_policy": {
            "include_example_tasks": True,
            "include_guidance_notes": True,
        },
        "modules": [
            {
                "module_type": "notes",
                "name": "Workspace Guide",
                "purpose": "Reference",
                "layout_role": "secondary",
                "payload": {"sections": []},
            },
        ],
    }
    layered_draft["freeze_state"] = {
        "proposal_ready": True,
        "defaults_applied": True,
        "validated": True,
        "user_confirmed": False,
        "phase": "freeze",
    }
    creation_session = WorkspaceCreationSession(
        id="session-unclear",
        status="ready_to_build",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=layered_draft,
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-unclear": creation_session})

    async def fake_classify(**kwargs):
        return _build_classifier_result(
            message_intent="unclear",
            confidence=0.31,
        )

    monkeypatch.setattr(workspace_creation_service, "classify_workspace_creation_user_intent", fake_classify)

    result = await workspace_creation_service.process_user_message(
        session,
        "session-unclear",
        "maybe",
    )

    assert result.next_action == "none"
    assert result.session.status == "ready_to_build"
    assert result.session.messages[-1].content.startswith("If the structure looks right")


@pytest.mark.asyncio
async def test_build_session_workspace_marks_button_started_build_as_confirmed(monkeypatch):
    now = datetime(2026, 4, 6, 12, 0, 0)
    layered_draft = workspace_creation_service._build_initial_creation_draft()
    layered_draft["blueprint"] = {
        "workspace_name": "Omni",
        "workspace_goal": "Coordinate product work.",
        "seed_policy": {
            "include_example_tasks": True,
            "include_guidance_notes": True,
        },
        "modules": [
            {
                "module_type": "notes",
                "name": "Project Guide",
                "purpose": "Reference",
                "layout_role": "secondary",
                "payload": {"sections": []},
            },
        ],
    }
    layered_draft["freeze_state"] = {
        "proposal_ready": True,
        "defaults_applied": True,
        "validated": True,
        "user_confirmed": False,
        "phase": "freeze",
    }
    creation_session = WorkspaceCreationSession(
        id="session-button-build",
        status="ready_to_build",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=layered_draft,
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    built_workspace = Workspace(id="workspace-button", name="Omni", widgets=[])
    session = _FakeSession(
        creation_sessions={"session-button-build": creation_session},
        workspaces={"workspace-button": built_workspace},
    )

    async def fake_build_workspace_from_blueprint(current_session, blueprint):
        assert blueprint.workspace_name == "Omni"
        return built_workspace

    monkeypatch.setattr(
        workspace_creation_service,
        "build_workspace_from_blueprint",
        fake_build_workspace_from_blueprint,
    )
    async def fake_get_workspace_or_raise(current_session, workspace_id, include_widgets=False):
        assert workspace_id == "workspace-button"
        return built_workspace
    monkeypatch.setattr(
        workspace_creation_service.workspace_service,
        "get_workspace_or_raise",
        fake_get_workspace_or_raise,
    )

    result = await workspace_creation_service.build_session_workspace(session, "session-button-build")

    assert result.status == "completed"
    assert result.session.blueprint_draft["freeze_state"]["user_confirmed"] is True
    assert result.session.blueprint_draft["conversation_state"]["build_confirmed"] is True


@pytest.mark.asyncio
async def test_build_session_workspace_supports_legacy_blueprint_sessions(monkeypatch):
    now = datetime(2026, 4, 6, 12, 0, 0)
    creation_session = WorkspaceCreationSession(
        id="session-legacy",
        status="ready_to_build",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json={
            "workspace_name": "Legacy Space",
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
    built_workspace = Workspace(id="workspace-2", name="Legacy Space", widgets=[])
    session = _FakeSession(
        creation_sessions={"session-legacy": creation_session},
        workspaces={"workspace-2": built_workspace},
    )

    async def fake_build_workspace_from_blueprint(current_session, blueprint):
        assert blueprint.workspace_name == "Legacy Space"
        return built_workspace

    monkeypatch.setattr(
        workspace_creation_service,
        "build_workspace_from_blueprint",
        fake_build_workspace_from_blueprint,
    )
    async def fake_get_workspace_or_raise(current_session, workspace_id, include_widgets=False):
        assert workspace_id == "workspace-2"
        return built_workspace
    monkeypatch.setattr(
        workspace_creation_service.workspace_service,
        "get_workspace_or_raise",
        fake_get_workspace_or_raise,
    )

    result = await workspace_creation_service.build_session_workspace(session, "session-legacy")

    assert result.status == "completed"
    assert result.workspace.id == "workspace-2"
    assert "conversation_state" in result.session.blueprint_draft
    assert result.session.blueprint_draft["blueprint"]["workspace_name"] == "Legacy Space"


@pytest.mark.asyncio
async def test_build_session_workspace_marks_session_failed_when_final_commit_breaks(monkeypatch):
    now = datetime(2026, 4, 6, 12, 0, 0)
    layered_draft = workspace_creation_service._build_initial_creation_draft()
    layered_draft["blueprint"] = {
        "workspace_name": "Ops Space",
        "workspace_goal": "Coordinate operations.",
        "seed_policy": {
            "include_example_tasks": True,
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
    }
    layered_draft["freeze_state"] = {
        "proposal_ready": True,
        "defaults_applied": True,
        "validated": True,
        "user_confirmed": False,
        "phase": "freeze",
    }
    creation_session = WorkspaceCreationSession(
        id="session-final-commit-fails",
        status="ready_to_build",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=layered_draft,
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    built_workspace = Workspace(id="workspace-zombie", name="Ops Space", widgets=[])
    session = _FakeSession(
        creation_sessions={"session-final-commit-fails": creation_session},
        workspaces={"workspace-zombie": built_workspace},
        commit_side_effects=[RuntimeError("db write failed"), None],
    )

    async def fake_build_workspace_from_blueprint(current_session, blueprint):
        assert blueprint.workspace_name == "Ops Space"
        return built_workspace

    monkeypatch.setattr(
        workspace_creation_service,
        "build_workspace_from_blueprint",
        fake_build_workspace_from_blueprint,
    )

    result = await workspace_creation_service.build_session_workspace(session, "session-final-commit-fails")

    assert result.status == "failed"
    assert result.session.status == "failed"
    assert result.error_message == "The workspace could not be built. You can adjust the plan and try again."
    assert session.rollbacks == 1


@pytest.mark.asyncio
async def test_patch_session_context_removes_workspace_goal_and_returns_to_question_mode():
    now = datetime(2026, 4, 6, 12, 0, 0)
    layered_draft = workspace_creation_service._build_initial_creation_draft()
    layered_draft["intent_profile"] = {
        **layered_draft["intent_profile"],
        "workspace_name": "Omni",
        "workspace_goal": "Coordinate product work.",
        "work_type": "product_software",
    }
    layered_draft["strategy_synthesis"] = {
        **layered_draft["strategy_synthesis"],
        "archetype": "single_execution_flow",
        "confidence": 0.9,
        "source_of_truth": "Keep work aligned in one place.",
        "structure_decisions": ["Use one main execution flow."],
        "user_proposal": "Proposal ready.",
    }
    layered_draft["blueprint"] = {
        "workspace_name": "Omni",
        "workspace_goal": "Coordinate product work.",
        "seed_policy": {
            "include_example_tasks": True,
            "include_guidance_notes": True,
        },
        "modules": [
            {
                "module_type": "notes",
                "name": "Workspace Guide",
                "purpose": "Reference",
                "layout_role": "secondary",
                "payload": {"sections": []},
            },
        ],
    }
    layered_draft["freeze_state"] = {
        "proposal_ready": True,
        "defaults_applied": True,
        "validated": True,
        "user_confirmed": False,
        "phase": "freeze",
    }

    creation_session = WorkspaceCreationSession(
        id="session-chip-remove",
        status="ready_to_build",
        messages_json=[workspace_creation_service._build_initial_system_message()],
        blueprint_draft_json=layered_draft,
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-chip-remove": creation_session})

    result = await workspace_creation_service.patch_session_context(
        session,
        "session-chip-remove",
        action="remove_chip",
        chip_id="workspace_goal",
    )

    assert result.status == "success"
    assert result.next_action == "needs_revision"
    assert result.session.status == "interviewing"
    assert result.session.can_build is False
    assert result.session.presentation.mode == "question"
    assert result.session.presentation.headline == "What should this support?"
    assert all(chip.id != "workspace_goal" for chip in result.session.context_chips)


@pytest.mark.asyncio
async def test_patch_session_context_updates_preference_chip_and_rebuilds_context():
    now = datetime(2026, 4, 6, 12, 0, 0)
    layered_draft = workspace_creation_service._build_initial_creation_draft()
    layered_draft["intent_profile"] = {
        **layered_draft["intent_profile"],
        "workspace_name": "Omni",
        "workspace_goal": "Coordinate product work.",
        "seed_policy": {
            "include_example_tasks": True,
            "include_guidance_notes": True,
        },
    }

    creation_session = WorkspaceCreationSession(
        id="session-chip-update",
        status="interviewing",
        messages_json=[
            workspace_creation_service._build_initial_system_message(),
            {"id": "assistant-1", "role": "assistant", "content": "What matters most in the day-to-day flow?"},
        ],
        blueprint_draft_json=layered_draft,
        missing_info_json=[],
        created_at=now,
        updated_at=now,
    )
    session = _FakeSession(creation_sessions={"session-chip-update": creation_session})

    result = await workspace_creation_service.patch_session_context(
        session,
        "session-chip-update",
        action="update_chip",
        chip_id="preference:seed_examples",
        value="excluded",
    )

    assert result.status == "success"
    assert result.session.blueprint_draft["intent_profile"]["seed_policy"]["include_example_tasks"] is False
    assert any(
        chip.id == "preference:seed_examples" and chip.value == "Excluded"
        for chip in result.session.context_chips
    )
