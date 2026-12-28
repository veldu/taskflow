from __future__ import annotations

import uuid
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.ext.asyncio import AsyncSession
from sqlmodel import select

from app.core.clock import utcnow
from app.db.models import WorkspaceCreationSession
from app.schemas.workspace_creation import (
    WorkspaceCreationBuildResponse,
    WorkspaceCreationInterviewResult,
    WorkspaceCreationSessionEnvelope,
)
from app.services import workspace_service

from .baseline import (
    _build_modules_for_archetype,
    _build_user_proposal,
    _finalize_strategy_result,
    _synthesize_strategy_from_draft,
)
from .builder import build_workspace_from_blueprint
from .context_patches import (
    _apply_context_patch_to_draft,
    _apply_targeted_module_patch,
    _detect_targeted_module_request,
    _extract_blueprint_for_build,
    _freeze_blueprint,
)
from .draft import (
    ACTIVE_SESSION_STATUSES,
    FALLBACK_STRATEGY_PATTERN,
    _apply_classifier_preferences,
    _build_classification_state_summary,
    _build_empty_blueprint,
    _build_follow_up_message,
    _build_initial_creation_draft,
    _build_initial_system_message,
    _collect_intent_missing_info,
    _deep_merge,
    _infer_obvious_intent_patch,
    _intent_has_strategy_minimum,
    _make_session_read,
    _normalize_conversation_state,
    _normalize_creation_draft,
    _normalize_enrichment_meta,
    _normalize_freeze_state,
    _normalize_intent_profile,
    _normalize_strategy_synthesis,
    _normalize_text,
    _release_create_model_after_request,
    _sanitize_missing_info_for_ui,
    _should_force_strategy_synthesis,
    _unique_strings,
    logger,
)
from .enrichment import (
    _generate_enriched_modules_with_meta,
    _generate_interview_result,
    _generate_strategy_result,
    _retry_pending_enrichment_families_in_draft,
)
from .intent_classifier import classify_workspace_creation_user_intent


async def _recalculate_session_draft_after_context_patch(
    draft: Dict[str, Any],
    current_status: str,
) -> Tuple[Dict[str, Any], str, str, List[str]]:
    next_draft = _normalize_creation_draft(draft)
    intent = next_draft.get("intent_profile", {})
    prior_conversation_state = next_draft.get("conversation_state", {})
    prior_freeze_state = next_draft.get("freeze_state", {})
    language_hint = _normalize_text(prior_conversation_state.get("last_language_hint"))
    missing_info = _sanitize_missing_info_for_ui(_collect_intent_missing_info(intent))
    next_status = "interviewing"
    next_action = "none"

    if _intent_has_strategy_minimum(intent):
        strategy = _synthesize_strategy_from_draft(intent, next_draft.get("strategy_synthesis", {}))
        base_modules = _build_modules_for_archetype(
            strategy.get("archetype") or FALLBACK_STRATEGY_PATTERN,
            intent,
            strategy,
        )
        enriched_modules, enrichment_meta = await _generate_enriched_modules_with_meta(
            intent,
            strategy,
            base_modules,
            language_hint=language_hint,
        )
        blueprint, freeze_state, blocking_missing_info = _freeze_blueprint(
            intent,
            strategy,
            prior_freeze_state,
            enriched_modules=enriched_modules,
            excluded_types=next_draft.get("user_excluded_module_types") or [],
        )
        next_draft["strategy_synthesis"] = strategy
        next_draft["blueprint"] = blueprint
        next_draft["freeze_state"] = freeze_state
        next_draft["conversation_state"] = _normalize_conversation_state({
            **prior_conversation_state,
            "enrichment_meta": enrichment_meta,
        })

        if not blocking_missing_info and freeze_state.get("proposal_ready") and freeze_state.get("validated"):
            next_status = "ready_to_build"
            next_action = "proposal_ready"
            missing_info = []
        else:
            next_status = "interviewing"
            next_action = "needs_revision" if current_status == "ready_to_build" else "none"
            missing_info = blocking_missing_info
    else:
        next_draft["strategy_synthesis"] = _normalize_strategy_synthesis({})
        next_draft["blueprint"] = _build_empty_blueprint(intent.get("seed_policy"))
        next_draft["freeze_state"] = _normalize_freeze_state({
            "proposal_ready": False,
            "defaults_applied": False,
            "validated": False,
            "user_confirmed": False,
            "phase": "interview",
        })
        next_draft["conversation_state"] = _normalize_conversation_state({
            **prior_conversation_state,
            "enrichment_meta": _normalize_enrichment_meta({}),
        })
        next_action = "needs_revision" if current_status == "ready_to_build" else "none"

    next_draft["conversation_state"] = _normalize_conversation_state({
        **prior_conversation_state,
        **next_draft.get("conversation_state", {}),
        "proposal_revision_requested": bool(prior_conversation_state.get("proposal_revision_requested", False)) or current_status == "ready_to_build",
        "build_confirmed": False,
        "last_next_action": next_action,
    })

    return next_draft, next_status, next_action, missing_info


async def _get_session_or_raise(
    session: AsyncSession,
    session_id: str,
) -> WorkspaceCreationSession:
    session_record = await session.get(WorkspaceCreationSession, session_id)
    if session_record is None:
        raise ValueError("Workspace creation session not found.")
    return session_record


async def get_or_create_active_session(
    session: AsyncSession,
) -> WorkspaceCreationSessionEnvelope:
    statement = (
        select(WorkspaceCreationSession)
        .where(WorkspaceCreationSession.status.in_(ACTIVE_SESSION_STATUSES))
        .order_by(WorkspaceCreationSession.updated_at.desc(), WorkspaceCreationSession.created_at.desc())
    )
    result = await session.execute(statement)
    active_session = result.scalars().first()

    if active_session is None:
        now = utcnow()
        active_session = WorkspaceCreationSession(
            status="interviewing",
            messages_json=[_build_initial_system_message()],
            blueprint_draft_json=_build_initial_creation_draft(),
            missing_info_json=[
                "Tell me the main outcome this workspace should support day to day.",
            ],
            created_at=now,
            updated_at=now,
        )
        session.add(active_session)
        await session.commit()
        await session.refresh(active_session)

    return WorkspaceCreationSessionEnvelope(
        status="success",
        session=_make_session_read(active_session),
    )


async def discard_session(
    session: AsyncSession,
    session_id: str,
) -> WorkspaceCreationSessionEnvelope:
    session_record = await _get_session_or_raise(session, session_id)
    session_record.status = "discarded"
    session_record.updated_at = utcnow()
    session.add(session_record)
    await session.commit()
    await session.refresh(session_record)
    return WorkspaceCreationSessionEnvelope(
        status="success",
        session=_make_session_read(session_record),
    )


async def patch_session_context(
    session: AsyncSession,
    session_id: str,
    action: str,
    chip_id: str,
    value: Optional[str] = None,
) -> WorkspaceCreationSessionEnvelope:
    try:
        session_record = await _get_session_or_raise(session, session_id)
        if session_record.status in {"completed", "discarded", "building"}:
            return WorkspaceCreationSessionEnvelope(
                status="error",
                session=_make_session_read(session_record),
                error_message="This workspace creation session cannot be edited right now.",
            )

        try:
            patched_draft = _apply_context_patch_to_draft(
                session_record.blueprint_draft_json or _build_initial_creation_draft(),
                action=action,
                chip_id=chip_id,
                value=value,
            )
            next_draft, next_status, next_action, missing_info = await _recalculate_session_draft_after_context_patch(
                patched_draft,
                session_record.status,
            )
        except ValueError as exc:
            return WorkspaceCreationSessionEnvelope(
                status="error",
                session=_make_session_read(session_record),
                error_message=str(exc),
            )

        session_record.blueprint_draft_json = next_draft
        session_record.missing_info_json = [] if next_status == "ready_to_build" else missing_info
        session_record.status = next_status
        session_record.updated_at = utcnow()
        session.add(session_record)
        await session.commit()
        await session.refresh(session_record)

        return WorkspaceCreationSessionEnvelope(
            status="success",
            session=_make_session_read(session_record),
            next_action=next_action,
        )
    finally:
        await _release_create_model_after_request()


async def process_user_message(
    session: AsyncSession,
    session_id: str,
    content: str,
) -> WorkspaceCreationSessionEnvelope:
    try:
        session_record = await _get_session_or_raise(session, session_id)
        if session_record.status in {"completed", "discarded"}:
            return WorkspaceCreationSessionEnvelope(
                status="error",
                session=_make_session_read(session_record),
                error_message="This workspace creation session is already closed.",
            )

        user_content = content.strip()
        if not user_content:
            return WorkspaceCreationSessionEnvelope(
                status="error",
                session=_make_session_read(session_record),
                error_message="Write a message before sending it.",
            )

        current_messages = list(session_record.messages_json or [])
        current_messages.append({
            "id": str(uuid.uuid4()),
            "role": "user",
            "content": user_content,
        })

        layered_draft = _normalize_creation_draft(
            session_record.blueprint_draft_json or _build_initial_creation_draft()
        )
        transcript_messages = [
            {
                "role": message.get("role"),
                "content": message.get("content"),
            }
            for message in current_messages
            if isinstance(message, dict)
            and isinstance(message.get("role"), str)
            and isinstance(message.get("content"), str)
        ]
        last_assistant_message = next(
            (
                message.get("content", "")
                for message in reversed(current_messages[:-1])
                if isinstance(message, dict) and message.get("role") == "assistant"
            ),
            "",
        )

        merged_intent = _normalize_intent_profile(_deep_merge(
            layered_draft.get("intent_profile", {}),
            _infer_obvious_intent_patch(layered_draft.get("intent_profile", {}), transcript_messages),
        ))
        classifier_result = await classify_workspace_creation_user_intent(
            session_status=session_record.status,
            latest_user_message=user_content,
            last_assistant_message=last_assistant_message,
            state_summary=_build_classification_state_summary(
                session_record.status,
                {
                    **layered_draft,
                    "intent_profile": merged_intent,
                },
            ),
        )
        logger.info("[CREATE_AI] 🔍 CLASSIFIER — session_status=%s | intent=%s | confidence=%.2f | exit_interview=%s | trigger_build=%s | requires_revision=%s | lang=%r",
            session_record.status,
            classifier_result.message_intent,
            classifier_result.confidence,
            classifier_result.should_exit_interview,
            classifier_result.should_trigger_build,
            classifier_result.requires_revision,
            classifier_result.language_hint,
        )

        merged_intent, conversation_state = _apply_classifier_preferences(
            merged_intent,
            layered_draft.get("conversation_state", {}),
            classifier_result,
        )

        next_draft = _normalize_creation_draft(layered_draft)
        next_draft["intent_profile"] = merged_intent
        next_draft["conversation_state"] = conversation_state

        next_status = session_record.status
        next_action = "none"
        combined_missing_info = list(session_record.missing_info_json or [])
        assistant_message = ""

        wants_revision = (
            classifier_result.requires_revision
            or classifier_result.message_intent in {"request_changes", "reject_proposal"}
            or (session_record.status == "ready_to_build" and classifier_result.message_intent == "preference_update")
        )

        if session_record.status == "ready_to_build" and classifier_result.should_trigger_build:
            assistant_message = "Perfect, I'm going to build it."
            current_messages.append({
                "id": str(uuid.uuid4()),
                "role": "assistant",
                "content": assistant_message,
            })
            next_draft["freeze_state"] = _normalize_freeze_state({
                **next_draft.get("freeze_state", {}),
                "user_confirmed": True,
            })
            next_draft["conversation_state"] = _normalize_conversation_state({
                **conversation_state,
                "build_confirmed": True,
                "last_next_action": "start_build",
            })
            session_record.messages_json = current_messages
            session_record.blueprint_draft_json = _normalize_creation_draft(next_draft)
            session_record.missing_info_json = []
            session_record.status = "ready_to_build"
            session_record.updated_at = utcnow()
            session.add(session_record)
            await session.commit()
            await session.refresh(session_record)
            return WorkspaceCreationSessionEnvelope(
                status="success",
                session=_make_session_read(session_record),
                next_action="start_build",
            )

        if session_record.status == "ready_to_build" and not wants_revision:
            retried_pending_families = False
            pending_families = _normalize_enrichment_meta(
                next_draft.get("conversation_state", {}).get("enrichment_meta")
            ).get("pending_families", [])
            if pending_families and classifier_result.message_intent in {
                "provide_context",
                "answer_followup",
                "preference_update",
                "unclear",
            }:
                next_draft, retried_pending_families = await _retry_pending_enrichment_families_in_draft(
                    next_draft,
                    language_hint=classifier_result.language_hint,
                )
            assistant_message = (
                "If the structure looks right, tell me to build it. "
                "If you want changes, tell me what to adjust and I'll revise the proposal."
            )
            if retried_pending_families:
                assistant_message = (
                    "I refreshed the parts of the proposal that had fallen back. "
                    + assistant_message
                )
            current_messages.append({
                "id": str(uuid.uuid4()),
                "role": "assistant",
                "content": assistant_message,
            })
            next_draft["conversation_state"] = _normalize_conversation_state({
                **conversation_state,
                "last_next_action": "none",
            })
            session_record.messages_json = current_messages
            session_record.blueprint_draft_json = _normalize_creation_draft(next_draft)
            session_record.missing_info_json = []
            session_record.status = "ready_to_build"
            session_record.updated_at = utcnow()
            session.add(session_record)
            await session.commit()
            await session.refresh(session_record)
            return WorkspaceCreationSessionEnvelope(
                status="success",
                session=_make_session_read(session_record),
                next_action="none",
            )

        targeted_module_request: Optional[Dict[str, str]] = None
        if wants_revision:
            targeted_module_request = _detect_targeted_module_request(user_content)

        if wants_revision and targeted_module_request:
            next_draft = _apply_targeted_module_patch(
                merged_intent, next_draft, targeted_module_request["action"], targeted_module_request["module_type"]
            )
            merged_intent = next_draft["intent_profile"]
            next_draft, next_status, next_action, combined_missing_info = (
                await _recalculate_session_draft_after_context_patch(next_draft, session_record.status)
            )
            action_label = "added" if targeted_module_request["action"] == "add" else "removed"
            assistant_message = (
                f"Done — I've {action_label} the {targeted_module_request['module_type']} to the workspace. "
                "If everything looks right, tell me to build it."
            )
        elif wants_revision:
            next_status = "interviewing"
            next_action = "needs_revision"
            next_draft["freeze_state"] = _normalize_freeze_state({
                **next_draft.get("freeze_state", {}),
                "proposal_ready": False,
                "validated": False,
                "user_confirmed": False,
                "phase": "interview",
            })
            next_draft["conversation_state"] = _normalize_conversation_state({
                **next_draft.get("conversation_state", {}),
                "proposal_revision_requested": True,
                "build_confirmed": False,
                "last_next_action": "needs_revision",
            })

        can_synthesize_strategy = bool(
            (classifier_result.should_exit_interview or _should_force_strategy_synthesis(merged_intent, transcript_messages))
            and _intent_has_strategy_minimum(merged_intent)
        )
        logger.info("[CREATE_AI] 📊 FLOW — wants_revision=%s | can_synthesize_strategy=%s | targeted_module=%s",
            wants_revision, can_synthesize_strategy, targeted_module_request)
        interview_result: Optional[WorkspaceCreationInterviewResult] = None

        if targeted_module_request:
            pass
        elif not can_synthesize_strategy:
            interview_result = await _generate_interview_result(merged_intent, transcript_messages)
            merged_intent = _normalize_intent_profile(_deep_merge(
                merged_intent,
                interview_result.intent_patch or {},
            ))
            next_draft["intent_profile"] = merged_intent
            can_synthesize_strategy = (
                (
                    interview_result.readiness == "ready_for_strategy"
                    or _should_force_strategy_synthesis(merged_intent, transcript_messages)
                )
                and _intent_has_strategy_minimum(merged_intent)
            )
            combined_missing_info = _sanitize_missing_info_for_ui(
                _collect_intent_missing_info(merged_intent) + list(interview_result.missing_info)
            )
            next_status = "interviewing"
            assistant_message = _build_follow_up_message(
                interview_result.assistant_message.strip(),
                combined_missing_info,
            )
        else:
            combined_missing_info = _sanitize_missing_info_for_ui(_collect_intent_missing_info(merged_intent))

        if not targeted_module_request and can_synthesize_strategy:
            strategy_result = await _generate_strategy_result(merged_intent, transcript_messages)
            finalized_strategy = _finalize_strategy_result(strategy_result, merged_intent)
            base_modules = _build_modules_for_archetype(
                finalized_strategy.get("archetype") or FALLBACK_STRATEGY_PATTERN,
                merged_intent,
                finalized_strategy,
            )
            enriched_modules, enrichment_meta = await _generate_enriched_modules_with_meta(
                merged_intent, finalized_strategy, base_modules,
                language_hint=classifier_result.language_hint,
                conversation_summary="\n".join(
                    m["content"] for m in transcript_messages
                    if m.get("role") == "user" and isinstance(m.get("content"), str)
                ),
            )
            frozen_blueprint, freeze_state, blocking_missing_info = _freeze_blueprint(
                merged_intent,
                finalized_strategy,
                next_draft.get("freeze_state", {}),
                enriched_modules=enriched_modules,
                excluded_types=next_draft.get("user_excluded_module_types") or [],
            )
            next_draft["strategy_synthesis"] = finalized_strategy
            next_draft["blueprint"] = frozen_blueprint
            next_draft["freeze_state"] = freeze_state
            next_draft["conversation_state"] = _normalize_conversation_state({
                **next_draft.get("conversation_state", {}),
                "enrichment_meta": enrichment_meta,
            })

            logger.info("[CREATE_AI] ❄️  FREEZE — archetype=%s | enriched_ok=%s | proposal_ready=%s | validated=%s | blocking=%s",
                finalized_strategy.get("archetype"), True,
                freeze_state.get("proposal_ready"), freeze_state.get("validated"), blocking_missing_info)

            if not blocking_missing_info and freeze_state.get("proposal_ready") and freeze_state.get("validated"):
                next_status = "ready_to_build"
                next_action = "proposal_ready"
                combined_missing_info = []
                assistant_message = finalized_strategy.get("user_proposal") or _build_user_proposal(
                    finalized_strategy.get("archetype") or FALLBACK_STRATEGY_PATTERN,
                    merged_intent,
                )
                logger.info("[CREATE_AI] ✅ PROPOSAL READY — status=ready_to_build | action=proposal_ready")
            else:
                next_status = "interviewing"
                combined_missing_info = blocking_missing_info
                preferred_message = interview_result.assistant_message.strip() if interview_result else ""
                assistant_message = _build_follow_up_message(
                    preferred_message,
                    combined_missing_info,
                )
                logger.info("[CREATE_AI] ⏳ STILL INTERVIEWING — blocking_missing=%s", blocking_missing_info)

        if assistant_message:
            current_messages.append({
                "id": str(uuid.uuid4()),
                "role": "assistant",
                "content": assistant_message,
            })

        next_draft["conversation_state"] = _normalize_conversation_state({
            **next_draft.get("conversation_state", {}),
            "last_next_action": next_action,
            "build_confirmed": False if next_action != "start_build" else True,
        })

        session_record.messages_json = current_messages
        session_record.blueprint_draft_json = _normalize_creation_draft(next_draft)
        session_record.missing_info_json = [] if next_status == "ready_to_build" else combined_missing_info
        session_record.status = next_status
        session_record.updated_at = utcnow()
        session.add(session_record)
        await session.commit()
        await session.refresh(session_record)

        return WorkspaceCreationSessionEnvelope(
            status="success",
            session=_make_session_read(session_record),
            next_action=next_action,
        )
    finally:
        await _release_create_model_after_request()


async def build_session_workspace(
    session: AsyncSession,
    session_id: str,
    confirmation_message: Optional[str] = None,
) -> WorkspaceCreationBuildResponse:
    session_record = await _get_session_or_raise(session, session_id)
    normalized_draft = _normalize_creation_draft(
        session_record.blueprint_draft_json or _build_initial_creation_draft()
    )
    blueprint, missing_info = _extract_blueprint_for_build(normalized_draft)

    if blueprint is None:
        session_record.status = "failed"
        session_record.missing_info_json = _unique_strings(missing_info)
        session_record.updated_at = utcnow()
        session.add(session_record)
        await session.commit()
        await session.refresh(session_record)
        return WorkspaceCreationBuildResponse(
            status="failed",
            session=_make_session_read(session_record),
            error_message="The workspace still needs a bit more definition before it can be built.",
        )

    build_confirmation = bool(confirmation_message and confirmation_message.strip())
    normalized_draft["freeze_state"] = _normalize_freeze_state({
        **normalized_draft.get("freeze_state", {}),
        "user_confirmed": True,
        "phase": "build",
    })
    normalized_draft["conversation_state"] = _normalize_conversation_state({
        **normalized_draft.get("conversation_state", {}),
        "build_confirmed": True,
        "last_next_action": "start_build",
    })

    if build_confirmation:
        current_messages = list(session_record.messages_json or [])
        current_messages.append({
            "id": str(uuid.uuid4()),
            "role": "user",
            "content": confirmation_message.strip(),
        })
        current_messages.append({
            "id": str(uuid.uuid4()),
            "role": "assistant",
            "content": "Perfect, I'm going to build it.",
        })
        session_record.messages_json = current_messages

    session_record.blueprint_draft_json = normalized_draft

    session_record.status = "building"
    session_record.updated_at = utcnow()
    session.add(session_record)
    await session.flush()

    module_types = [m.module_type for m in (blueprint.modules or [])]
    logger.info("[CREATE_AI] 🏗️  BUILD START — workspace_name=%r | modules=%s", blueprint.workspace_name, module_types)

    try:
        workspace = await build_workspace_from_blueprint(session, blueprint)
        logger.info("[CREATE_AI] 🏗️  BUILD SUCCESS — workspace_id=%s", getattr(workspace, "id", "?"))

        completed_session = await session.get(WorkspaceCreationSession, session_id)
        if completed_session is None:
            raise ValueError("Workspace creation session disappeared during build.")

        completed_draft = _normalize_creation_draft(
            completed_session.blueprint_draft_json or _build_initial_creation_draft()
        )
        completed_draft["freeze_state"] = _normalize_freeze_state({
            **completed_draft.get("freeze_state", {}),
            "phase": "build",
        })
        completed_draft["conversation_state"] = _normalize_conversation_state({
            **completed_draft.get("conversation_state", {}),
            "last_next_action": "none",
        })

        completed_session.status = "completed"
        completed_session.blueprint_draft_json = completed_draft
        completed_session.created_workspace_id = workspace.id
        completed_session.missing_info_json = []
        completed_session.updated_at = utcnow()
        session.add(completed_session)
        await session.commit()
        await session.refresh(completed_session)

        persisted_workspace = await workspace_service.get_workspace_or_raise(
            session,
            workspace.id,
            include_widgets=True,
        )
    except Exception as exc:
        logger.exception("Workspace creation build failed: %s", exc)
        await session.rollback()
        failed_session = await session.get(WorkspaceCreationSession, session_id)
        if failed_session is not None:
            failed_session.status = "failed"
            failed_session.updated_at = utcnow()
            session.add(failed_session)
            await session.commit()
            await session.refresh(failed_session)
            return WorkspaceCreationBuildResponse(
                status="failed",
                session=_make_session_read(failed_session),
                error_message="The workspace could not be built. You can adjust the plan and try again.",
            )
        raise

    return WorkspaceCreationBuildResponse(
        status="completed",
        session=_make_session_read(completed_session),
        workspace=persisted_workspace,
    )
