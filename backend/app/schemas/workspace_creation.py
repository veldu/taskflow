from datetime import datetime
from typing import Any, Dict, List, Literal, Optional, Union, Annotated

from pydantic import BaseModel, Field, Discriminator
from sqlmodel import SQLModel

from app.schemas.workspace import WorkspaceRead


WorkspaceCreationStatus = Literal[
    "interviewing",
    "ready_to_build",
    "building",
    "completed",
    "failed",
    "discarded",
]

WorkspaceCreationInterviewReadiness = Literal["needs_more_info", "ready_for_strategy"]
WorkspaceCreationStrategyPattern = Literal[
    "discovery_plus_delivery",
    "single_execution_flow",
    "client_pipeline",
    "software_product",
    "content_creation",
    "operations_sop",
    "research_project",
    "personal_productivity",
]
WorkspaceCreationInternalPhase = Literal["interview", "strategy_synthesis", "freeze", "build"]
WorkspaceCreationDetailLevel = Literal["low", "medium", "high"]
WorkspaceCreationNextAction = Literal["none", "start_build", "proposal_ready", "needs_revision"]
WorkspaceCreationPresentationMode = Literal["question", "proposal"]
WorkspaceCreationMessageIntent = Literal[
    "provide_context",
    "answer_followup",
    "close_context",
    "confirm_build",
    "request_changes",
    "reject_proposal",
    "preference_update",
    "unclear",
]
WorkspaceCreationPreferenceDecision = Literal["include", "exclude", "unchanged"]
WorkspaceCreationPreferenceState = Literal["include", "exclude", "unspecified"]
WorkspaceCreationContextChipKind = Literal[
    "workspace_goal",
    "work_type",
    "primary_job",
    "friction",
    "actor",
    "source_of_truth",
    "preference",
    "archetype",
]
WorkspaceCreationContextPatchAction = Literal["update_chip", "remove_chip"]


class WorkspaceCreationMessage(BaseModel):
    id: str
    role: Literal["system", "user", "assistant"]
    content: str


class WorkspaceCreationPresentation(BaseModel):
    mode: WorkspaceCreationPresentationMode = "question"
    headline: str = ""
    supporting_lines: List[str] = Field(default_factory=list)


class WorkspaceCreationContextChip(BaseModel):
    id: str
    kind: WorkspaceCreationContextChipKind
    label: str
    value: str
    editable: bool = True
    removable: bool = True


class WorkspaceSeedPolicy(BaseModel):
    include_example_tasks: bool = True
    include_guidance_notes: bool = True


class WorkspaceCreationIntentProfile(BaseModel):
    workspace_name: str = ""
    workspace_goal: str = ""
    work_type: str = ""
    primary_job: str = ""
    frictions: List[str] = Field(default_factory=list)
    actors: List[str] = Field(default_factory=list)
    phases: List[str] = Field(default_factory=list)
    source_of_truth: str = ""
    detail_level: WorkspaceCreationDetailLevel = "medium"
    needs_planning: bool = False
    needs_time_tracking: bool = False
    needs_traceability: bool = False
    needs_discovery: bool = False
    needs_delivery: bool = False
    needs_content_publishing: bool = False
    needs_recurring_process: bool = False
    needs_deadlines: bool = False
    is_time_sensitive: bool = False
    is_billable: bool = False
    is_solo: bool = False
    signals: List[str] = Field(default_factory=list)
    seed_policy: WorkspaceSeedPolicy = Field(default_factory=WorkspaceSeedPolicy)


class WorkspaceCreationStrategySynthesis(BaseModel):
    archetype: Optional[WorkspaceCreationStrategyPattern] = None
    matched_archetype: Optional[WorkspaceCreationStrategyPattern] = None
    confidence: float = 0.0
    fallback_reason: str = ""
    source_of_truth: str = ""
    strategic_rationale_internal: str = ""
    structure_decisions: List[str] = Field(default_factory=list)
    user_proposal: str = ""
    blueprint_seed: Dict[str, Any] = Field(default_factory=dict)


class WorkspaceCreationFreezeState(BaseModel):
    proposal_ready: bool = False
    defaults_applied: bool = False
    validated: bool = False
    user_confirmed: bool = False
    phase: WorkspaceCreationInternalPhase = "interview"


class WorkspaceCreationConversationPreferences(BaseModel):
    seed_examples: WorkspaceCreationPreferenceState = "unspecified"
    guidance_notes: WorkspaceCreationPreferenceState = "unspecified"


class WorkspaceCreationConversationState(BaseModel):
    last_user_intent: WorkspaceCreationMessageIntent = "unclear"
    last_classifier_confidence: float = 0.0
    last_language_hint: str = ""
    preference_flags: WorkspaceCreationConversationPreferences = Field(default_factory=WorkspaceCreationConversationPreferences)
    interview_closed_by_user: bool = False
    proposal_revision_requested: bool = False
    build_confirmed: bool = False
    last_next_action: WorkspaceCreationNextAction = "none"


class WorkspaceCreationLayeredDraft(BaseModel):
    intent_profile: WorkspaceCreationIntentProfile = Field(default_factory=WorkspaceCreationIntentProfile)
    strategy_synthesis: WorkspaceCreationStrategySynthesis = Field(default_factory=WorkspaceCreationStrategySynthesis)
    blueprint: Dict[str, Any] = Field(default_factory=dict)
    freeze_state: WorkspaceCreationFreezeState = Field(default_factory=WorkspaceCreationFreezeState)
    conversation_state: WorkspaceCreationConversationState = Field(default_factory=WorkspaceCreationConversationState)
    user_excluded_module_types: List[str] = Field(default_factory=list)


class WorkspaceCreationModuleBase(BaseModel):
    module_type: str
    name: str
    purpose: str = ""
    layout_role: str = "supporting"


class WorkspaceCreationSeedTask(BaseModel):
    title: str
    description: str = ""
    column_name: Optional[str] = None


class WorkspaceCreationKanbanColumn(BaseModel):
    title: str
    kind: Literal["pending", "active", "done", "cancelled"] = "pending"
    color: Optional[str] = None


class WorkspaceCreationKanbanPayload(BaseModel):
    transition_mode: Literal["flexible", "strict"] = "flexible"
    columns: List[WorkspaceCreationKanbanColumn] = Field(default_factory=list)
    tasks: List[WorkspaceCreationSeedTask] = Field(default_factory=list)


class WorkspaceCreationKanbanModule(WorkspaceCreationModuleBase):
    module_type: Literal["kanban"]
    payload: WorkspaceCreationKanbanPayload = Field(default_factory=WorkspaceCreationKanbanPayload)


class WorkspaceCreationNoteSection(BaseModel):
    heading: str
    body_markdown: str


class WorkspaceCreationNotesPayload(BaseModel):
    sections: List[WorkspaceCreationNoteSection] = Field(default_factory=list)


class WorkspaceCreationNotesModule(WorkspaceCreationModuleBase):
    module_type: Literal["notes"]
    payload: WorkspaceCreationNotesPayload = Field(default_factory=WorkspaceCreationNotesPayload)


class WorkspaceCreationChecklistItem(BaseModel):
    label: str
    completed: bool = False


class WorkspaceCreationChecklistPayload(BaseModel):
    items: List[WorkspaceCreationChecklistItem] = Field(default_factory=list)


class WorkspaceCreationChecklistModule(WorkspaceCreationModuleBase):
    module_type: Literal["checklist"]
    payload: WorkspaceCreationChecklistPayload = Field(default_factory=WorkspaceCreationChecklistPayload)


class WorkspaceCreationTaskListFilters(BaseModel):
    workflowIds: List[str] = Field(default_factory=list)
    taskTypeIds: List[str] = Field(default_factory=list)
    initiativeIds: List[str] = Field(default_factory=list)
    stateTypes: List[str] = Field(default_factory=list)
    stateId: Optional[str] = None
    tagIds: List[str] = Field(default_factory=list)
    completion: Literal["all", "open", "completed"] = "all"
    date: Literal["all", "overdue", "today", "this_week", "unscheduled"] = "all"


class WorkspaceCreationTaskListPayload(BaseModel):
    linked_module_name: Optional[str] = None
    sort: Literal["created_desc", "due_date_asc"] = "due_date_asc"
    filters: WorkspaceCreationTaskListFilters = Field(default_factory=WorkspaceCreationTaskListFilters)


class WorkspaceCreationTaskListModule(WorkspaceCreationModuleBase):
    module_type: Literal["task_list"]
    payload: WorkspaceCreationTaskListPayload = Field(default_factory=WorkspaceCreationTaskListPayload)


class WorkspaceCreationTrackerPayload(BaseModel):
    focus_note: Optional[str] = None


class WorkspaceCreationTrackerModule(WorkspaceCreationModuleBase):
    module_type: Literal["tracker"]
    payload: WorkspaceCreationTrackerPayload = Field(default_factory=WorkspaceCreationTrackerPayload)


class WorkspaceCreationCalendarPayload(BaseModel):
    initial_view: Literal["day", "three_day", "week", "month"] = "week"
    visible_layers: List[Literal["events", "deadlines", "planned", "tracked", "epics"]] = Field(
        default_factory=lambda: ["events", "deadlines", "planned", "tracked", "epics"]
    )
    show_weekends: bool = True


class WorkspaceCreationCalendarModule(WorkspaceCreationModuleBase):
    module_type: Literal["calendar"]
    payload: WorkspaceCreationCalendarPayload = Field(default_factory=WorkspaceCreationCalendarPayload)


WorkspaceCreationModule = Annotated[
    Union[
        WorkspaceCreationKanbanModule,
        WorkspaceCreationNotesModule,
        WorkspaceCreationChecklistModule,
        WorkspaceCreationTaskListModule,
        WorkspaceCreationTrackerModule,
        WorkspaceCreationCalendarModule,
    ],
    Discriminator("module_type"),
]


class WorkspaceCreationBlueprint(BaseModel):
    workspace_name: str
    workspace_goal: str
    seed_policy: WorkspaceSeedPolicy = Field(default_factory=WorkspaceSeedPolicy)
    modules: List[WorkspaceCreationModule] = Field(default_factory=list)


class WorkspaceCreationInterviewResult(BaseModel):
    assistant_message: str
    intent_patch: Dict[str, Any] = Field(default_factory=dict)
    missing_info: List[str] = Field(default_factory=list)
    readiness: WorkspaceCreationInterviewReadiness = "needs_more_info"
    reasoning_notes_internal: str = ""


class WorkspaceCreationStrategyResult(BaseModel):
    archetype: Optional[WorkspaceCreationStrategyPattern] = None
    confidence: float = 0.0
    source_of_truth: str = ""
    structure_decisions: List[str] = Field(default_factory=list)
    user_proposal: str = ""
    blueprint_seed: Dict[str, Any] = Field(default_factory=dict)
    reasoning_notes_internal: str = ""


class WorkspaceCreationMessageIntentResult(BaseModel):
    message_intent: WorkspaceCreationMessageIntent = "unclear"
    confidence: float = 0.0
    seed_examples_preference: WorkspaceCreationPreferenceDecision = "unchanged"
    guidance_notes_preference: WorkspaceCreationPreferenceDecision = "unchanged"
    should_exit_interview: bool = False
    should_trigger_build: bool = False
    requires_revision: bool = False
    language_hint: str = ""


# ---------------------------------------------------------------------------
# Enricher result models (internal — only used by workspace_creation_service)
# ---------------------------------------------------------------------------

class _EnrichedKanbanColumn(BaseModel):
    title: str
    kind: Literal["pending", "active", "done", "cancelled"] = "pending"
    color: Optional[str] = None


class _EnrichedKanbanTask(BaseModel):
    title: str
    description: str = ""
    column_name: str = ""


class _EnrichedKanban(BaseModel):
    name: str
    purpose: str
    layout_role: str
    columns: List[_EnrichedKanbanColumn]
    tasks: List[_EnrichedKanbanTask] = Field(default_factory=list)


class _EnrichedNotesSection(BaseModel):
    heading: str
    body_markdown: str


class _EnrichedNotes(BaseModel):
    name: str
    purpose: str
    layout_role: str
    sections: List[_EnrichedNotesSection]


class _EnrichedChecklistItem(BaseModel):
    label: str
    completed: bool = False


class _EnrichedChecklist(BaseModel):
    name: str
    purpose: str
    layout_role: str
    items: List[_EnrichedChecklistItem]


class _EnrichedCalendar(BaseModel):
    name: str
    purpose: str
    layout_role: str
    initial_view: Literal["day", "three_day", "week", "month"] = "week"
    visible_layers: List[str] = Field(
        default_factory=lambda: ["events", "deadlines", "planned", "tracked", "epics"]
    )
    show_weekends: bool = True


class _EnrichedTracker(BaseModel):
    name: str
    purpose: str
    layout_role: str
    focus_note: str = ""


class _EnrichedTaskList(BaseModel):
    name: str
    purpose: str
    layout_role: str
    linked_module_name: Optional[str] = None
    sort: Literal["due_date_asc", "created_desc"] = "due_date_asc"
    completion_filter: Literal["all", "open", "completed"] = "open"
    date_filter: Literal["all", "overdue", "today", "this_week", "unscheduled"] = "all"


class WorkspaceCreationEnrichedBlueprintResult(BaseModel):
    kanbans: List[_EnrichedKanban] = Field(default_factory=list)
    notes: List[_EnrichedNotes] = Field(default_factory=list)
    checklists: List[_EnrichedChecklist] = Field(default_factory=list)
    calendars: List[_EnrichedCalendar] = Field(default_factory=list)
    trackers: List[_EnrichedTracker] = Field(default_factory=list)
    task_lists: List[_EnrichedTaskList] = Field(default_factory=list)


WorkspaceCreationProposalPreviewModuleType = Literal[
    "kanban",
    "notes",
    "checklist",
    "task_list",
    "tracker",
    "calendar",
]


class WorkspaceCreationProposalPreviewSummary(BaseModel):
    columns: List[str] = Field(default_factory=list)
    starter_tasks: List[str] = Field(default_factory=list)
    labels: List[str] = Field(default_factory=list)
    headings: List[str] = Field(default_factory=list)
    linked_module_name: Optional[str] = None
    sort: Optional[Literal["due_date_asc", "created_desc"]] = None
    filters: Dict[str, str] = Field(default_factory=dict)
    initial_view: Optional[Literal["day", "three_day", "week", "month"]] = None
    visible_layers: List[Literal["events", "deadlines", "planned", "tracked", "epics"]] = Field(default_factory=list)
    focusNote: Optional[str] = None


class WorkspaceCreationProposalPreviewModule(BaseModel):
    type: WorkspaceCreationProposalPreviewModuleType
    name: str
    purpose: str = ""
    summary: WorkspaceCreationProposalPreviewSummary = Field(default_factory=WorkspaceCreationProposalPreviewSummary)


class WorkspaceCreationProposalPreview(BaseModel):
    modules: List[WorkspaceCreationProposalPreviewModule] = Field(default_factory=list)


class WorkspaceCreationSessionRead(SQLModel):
    id: str
    status: WorkspaceCreationStatus
    messages: List[WorkspaceCreationMessage]
    blueprint_draft: Dict[str, Any]
    presentation: WorkspaceCreationPresentation = Field(default_factory=WorkspaceCreationPresentation)
    proposal_preview: Optional[WorkspaceCreationProposalPreview] = None
    context_chips: List[WorkspaceCreationContextChip] = Field(default_factory=list)
    missing_info: List[str]
    created_workspace_id: Optional[str] = None
    can_build: bool = False
    updated_at: datetime


class WorkspaceCreationSessionEnvelope(SQLModel):
    status: Literal["success", "error"]
    session: WorkspaceCreationSessionRead
    next_action: WorkspaceCreationNextAction = "none"
    error_message: Optional[str] = None


class WorkspaceCreationMessageRequest(BaseModel):
    content: str


class WorkspaceCreationContextPatchRequest(BaseModel):
    action: WorkspaceCreationContextPatchAction
    chip_id: str
    value: Optional[str] = None


class WorkspaceCreationBuildRequest(BaseModel):
    confirmation_message: Optional[str] = None


class WorkspaceCreationBuildResponse(SQLModel):
    status: Literal["completed", "failed"]
    session: WorkspaceCreationSessionRead
    workspace: Optional[WorkspaceRead] = None
    error_message: Optional[str] = None
