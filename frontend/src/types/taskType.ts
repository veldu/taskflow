export interface TaskTypeEntity {
  id: string;
  workspace_id: string;
  name: string;
  icon: string;
  color: string;
  default_workflow_id: string | null;
  created_at: string;
  updated_at: string;
}
