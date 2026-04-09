import type { Workspace } from './workspace';

export type WorkspaceCreationStatus =
  | 'interviewing'
  | 'ready_to_build'
  | 'building'
  | 'completed'
  | 'failed'
  | 'discarded';

export type WorkspaceCreationNextAction =
  | 'none'
  | 'start_build'
  | 'proposal_ready'
  | 'needs_revision';

export type WorkspaceCreationPresentationMode = 'question' | 'proposal';
export type WorkspaceCreationContextChipKind =
  | 'workspace_goal'
  | 'work_type'
  | 'primary_job'
  | 'friction'
  | 'actor'
  | 'source_of_truth'
  | 'preference'
  | 'archetype';
export type WorkspaceCreationContextPatchAction = 'update_chip' | 'remove_chip';

export interface WorkspaceCreationMessage {
  id: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface WorkspaceCreationPresentation {
  mode: WorkspaceCreationPresentationMode;
  headline: string;
  supporting_lines: string[];
}

export interface WorkspaceCreationProposalPreviewSummary {
  columns: string[];
  starter_tasks: string[];
  labels: string[];
  headings: string[];
  linked_module_name: string | null;
  sort: 'due_date_asc' | 'created_desc' | null;
  filters: Record<string, string>;
  initial_view: 'day' | 'three_day' | 'week' | 'month' | null;
  visible_layers: Array<'events' | 'deadlines' | 'planned' | 'tracked' | 'epics'>;
  focusNote: string | null;
}

export interface WorkspaceCreationProposalPreviewModule {
  type: 'kanban' | 'notes' | 'checklist' | 'task_list' | 'tracker' | 'calendar';
  name: string;
  purpose: string;
  summary: WorkspaceCreationProposalPreviewSummary;
}

export interface WorkspaceCreationProposalPreview {
  modules: WorkspaceCreationProposalPreviewModule[];
}

export interface WorkspaceCreationContextChip {
  id: string;
  kind: WorkspaceCreationContextChipKind;
  label: string;
  value: string;
  editable: boolean;
  removable: boolean;
}

export interface WorkspaceCreationSession {
  id: string;
  status: WorkspaceCreationStatus;
  messages: WorkspaceCreationMessage[];
  blueprint_draft: Record<string, unknown>;
  presentation: WorkspaceCreationPresentation;
  proposal_preview: WorkspaceCreationProposalPreview | null;
  context_chips: WorkspaceCreationContextChip[];
  missing_info: string[];
  created_workspace_id: string | null;
  can_build: boolean;
  updated_at: string;
}

export interface WorkspaceCreationSessionEnvelope {
  status: 'success' | 'error';
  session: WorkspaceCreationSession;
  next_action: WorkspaceCreationNextAction;
  error_message?: string | null;
}

export interface WorkspaceCreationBuildResponse {
  status: 'completed' | 'failed';
  session: WorkspaceCreationSession;
  workspace?: Workspace | null;
  error_message?: string | null;
}
