export type WorkflowMode = 'implicit' | 'reusable';
export type WorkflowStateCategory = 'pending' | 'active' | 'done' | 'cancelled';

export interface WorkflowStateEntity {
  id: string;
  workflow_id: string;
  name: string;
  color: string;
  position: number;
  category: WorkflowStateCategory;
  created_at: string;
  updated_at: string;
}

export interface WorkflowTransitionEntity {
  id: string;
  workflow_id: string;
  from_state_id: string;
  to_state_id: string;
  created_at: string;
  updated_at: string;
}

export interface WorkflowEntity {
  id: string;
  workspace_id: string;
  name: string;
  mode: WorkflowMode;
  states: WorkflowStateEntity[];
  transitions: WorkflowTransitionEntity[];
  created_at: string;
  updated_at: string;
}
