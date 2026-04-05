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

export interface WorkspaceCreationMessage {
  id: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface WorkspaceCreationSession {
  id: string;
  status: WorkspaceCreationStatus;
  messages: WorkspaceCreationMessage[];
  blueprint_draft: Record<string, unknown>;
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
