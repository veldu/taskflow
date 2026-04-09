from __future__ import annotations
import sys
from . import workspace_creation_draft as _draft
from . import workspace_creation_preview as _preview
from . import workspace_creation_notes as _notes
from . import workspace_creation_strategy as _strategy
from . import workspace_creation_baseline as _baseline
from . import workspace_creation_context_patches as _context_patches
from . import workspace_creation_enrichment as _enrichment
from . import workspace_creation_flow as _flow

globals().update({name: getattr(_draft, name) for name in dir(_draft) if not (name.startswith("__") and name.endswith("__"))})
globals().update({name: getattr(_preview, name) for name in dir(_preview) if not (name.startswith("__") and name.endswith("__"))})
globals().update({name: getattr(_notes, name) for name in dir(_notes) if not (name.startswith("__") and name.endswith("__"))})
globals().update({name: getattr(_strategy, name) for name in dir(_strategy) if not (name.startswith("__") and name.endswith("__"))})
globals().update({name: getattr(_baseline, name) for name in dir(_baseline) if not (name.startswith("__") and name.endswith("__"))})
globals().update({name: getattr(_context_patches, name) for name in dir(_context_patches) if not (name.startswith("__") and name.endswith("__"))})
globals().update({name: getattr(_enrichment, name) for name in dir(_enrichment) if not (name.startswith("__") and name.endswith("__"))})
globals().update({name: getattr(_flow, name) for name in dir(_flow) if not (name.startswith("__") and name.endswith("__"))})

_ORIGINAL_GENERATE_INTERVIEW_RESULT = _enrichment._generate_interview_result
_ORIGINAL_GENERATE_STRATEGY_RESULT = _enrichment._generate_strategy_result
_ORIGINAL_RUN_FAMILY_ENRICHER = _enrichment._run_family_enricher
_ORIGINAL_GENERATE_ENRICHED_MODULES_WITH_META = _enrichment._generate_enriched_modules_with_meta
_ORIGINAL_RETRY_PENDING_ENRICHMENT_FAMILIES_IN_DRAFT = _enrichment._retry_pending_enrichment_families_in_draft
_ORIGINAL_GET_OR_CREATE_ACTIVE_SESSION = _flow.get_or_create_active_session
_ORIGINAL_DISCARD_SESSION = _flow.discard_session
_ORIGINAL_PATCH_SESSION_CONTEXT = _flow.patch_session_context
_ORIGINAL_PROCESS_USER_MESSAGE = _flow.process_user_message
_ORIGINAL_BUILD_SESSION_WORKSPACE = _flow.build_session_workspace

setattr(_draft, "_default_structure_decisions", _baseline._default_structure_decisions)


def _sync_workspace_creation_overrides() -> None:
    current_module = sys.modules[__name__]
    wrapper_to_original = {
        "_generate_interview_result": (_WRAPPER_GENERATE_INTERVIEW_RESULT, _ORIGINAL_GENERATE_INTERVIEW_RESULT),
        "_generate_strategy_result": (_WRAPPER_GENERATE_STRATEGY_RESULT, _ORIGINAL_GENERATE_STRATEGY_RESULT),
        "_run_family_enricher": (_WRAPPER_RUN_FAMILY_ENRICHER, _ORIGINAL_RUN_FAMILY_ENRICHER),
        "_generate_enriched_modules_with_meta": (_WRAPPER_GENERATE_ENRICHED_MODULES_WITH_META, _ORIGINAL_GENERATE_ENRICHED_MODULES_WITH_META),
        "_retry_pending_enrichment_families_in_draft": (_WRAPPER_RETRY_PENDING_ENRICHMENT_FAMILIES_IN_DRAFT, _ORIGINAL_RETRY_PENDING_ENRICHMENT_FAMILIES_IN_DRAFT),
    }
    shared_names = [
        "classify_workspace_creation_user_intent",
        "_generate_create_surface_response",
        "_generate_interview_result",
        "_generate_strategy_result",
        "_generate_enriched_modules_with_meta",
        "_retry_pending_enrichment_families_in_draft",
        "_run_family_enricher",
        "_release_create_model_after_request",
        "build_workspace_from_blueprint",
    ]
    for target_module in (_context_patches, _enrichment, _flow, _baseline):
        for name in shared_names:
            if hasattr(current_module, name):
                current_value = getattr(current_module, name)
                if name in wrapper_to_original:
                    wrapper_value, original_value = wrapper_to_original[name]
                    setattr(target_module, name, original_value if current_value is wrapper_value else current_value)
                else:
                    setattr(target_module, name, current_value)


async def _generate_interview_result(*args, **kwargs):
    _sync_workspace_creation_overrides()
    return await _ORIGINAL_GENERATE_INTERVIEW_RESULT(*args, **kwargs)


async def _generate_strategy_result(*args, **kwargs):
    _sync_workspace_creation_overrides()
    return await _ORIGINAL_GENERATE_STRATEGY_RESULT(*args, **kwargs)


async def _run_family_enricher(*args, **kwargs):
    _sync_workspace_creation_overrides()
    return await _ORIGINAL_RUN_FAMILY_ENRICHER(*args, **kwargs)


async def _generate_enriched_modules_with_meta(*args, **kwargs):
    _sync_workspace_creation_overrides()
    return await _ORIGINAL_GENERATE_ENRICHED_MODULES_WITH_META(*args, **kwargs)


async def _retry_pending_enrichment_families_in_draft(*args, **kwargs):
    _sync_workspace_creation_overrides()
    return await _ORIGINAL_RETRY_PENDING_ENRICHMENT_FAMILIES_IN_DRAFT(*args, **kwargs)


async def get_or_create_active_session(*args, **kwargs):
    _sync_workspace_creation_overrides()
    return await _ORIGINAL_GET_OR_CREATE_ACTIVE_SESSION(*args, **kwargs)


async def discard_session(*args, **kwargs):
    _sync_workspace_creation_overrides()
    return await _ORIGINAL_DISCARD_SESSION(*args, **kwargs)


async def patch_session_context(*args, **kwargs):
    _sync_workspace_creation_overrides()
    return await _ORIGINAL_PATCH_SESSION_CONTEXT(*args, **kwargs)


async def process_user_message(*args, **kwargs):
    _sync_workspace_creation_overrides()
    return await _ORIGINAL_PROCESS_USER_MESSAGE(*args, **kwargs)


async def build_session_workspace(*args, **kwargs):
    _sync_workspace_creation_overrides()
    return await _ORIGINAL_BUILD_SESSION_WORKSPACE(*args, **kwargs)


_WRAPPER_GENERATE_INTERVIEW_RESULT = _generate_interview_result
_WRAPPER_GENERATE_STRATEGY_RESULT = _generate_strategy_result
_WRAPPER_RUN_FAMILY_ENRICHER = _run_family_enricher
_WRAPPER_GENERATE_ENRICHED_MODULES_WITH_META = _generate_enriched_modules_with_meta
_WRAPPER_RETRY_PENDING_ENRICHMENT_FAMILIES_IN_DRAFT = _retry_pending_enrichment_families_in_draft
