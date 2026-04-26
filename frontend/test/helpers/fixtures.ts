import type { Workspace } from '../../src/types/workspace';
import type { TaskEntity, TaskWorkflow, WidgetInstance, WidgetLayout } from '../../src/types/widget';

const DEFAULT_WORKFLOW: TaskWorkflow = {
  id: 'workflow-1',
  column_order: ['state-pending', 'state-active', 'state-done'],
  columns: {
    'state-pending': {
      id: 'state-pending',
      title: 'Pending',
      color: '#94a3b8',
      kind: 'pending',
    },
    'state-active': {
      id: 'state-active',
      title: 'Active',
      color: '#38bdf8',
      kind: 'active',
    },
    'state-done': {
      id: 'state-done',
      title: 'Done',
      color: '#22c55e',
      kind: 'done',
    },
  },
  completion_mode: 'manual',
};

const DEFAULT_LAYOUT: WidgetLayout = {
  x: 120,
  y: 80,
  w: 420,
  h: 320,
  zIndex: 1,
};

export const createTask = (overrides: Partial<TaskEntity> = {}): TaskEntity => {
  const workflow = overrides.workflow ?? DEFAULT_WORKFLOW;

  return {
    id: overrides.id ?? 'task-1',
    workspace_id: overrides.workspace_id ?? 'workspace-1',
    board_widget_id: overrides.board_widget_id ?? 'board-1',
    column_id: overrides.column_id ?? 'state-pending',
    current_state_id: overrides.current_state_id ?? overrides.column_id ?? 'state-pending',
    workflow_id: overrides.workflow_id ?? workflow.id,
    task_type_id: overrides.task_type_id ?? 'task-type-1',
    initiative_id: overrides.initiative_id ?? null,
    allowed_transition_state_ids: overrides.allowed_transition_state_ids ?? [],
    title: overrides.title ?? 'Task title',
    description: overrides.description ?? '<p>Task description</p>',
    completed: overrides.completed ?? false,
    due_date: overrides.due_date ?? null,
    tags: overrides.tags ?? [],
    estimate_minutes: overrides.estimate_minutes ?? null,
    tracked_minutes: overrides.tracked_minutes ?? 0,
    workflow,
    position: overrides.position ?? 0,
    created_at: overrides.created_at ?? '2026-04-01T09:00:00Z',
    updated_at: overrides.updated_at ?? '2026-04-02T09:00:00Z',
  };
};

export const createWidget = (overrides: Partial<WidgetInstance> = {}): WidgetInstance => ({
  id: overrides.id ?? 'widget-1',
  type: overrides.type ?? 'notes',
  name: overrides.name ?? 'Widget',
  config: overrides.config ?? { content: '<p>Hello</p>' },
  layout: overrides.layout ?? DEFAULT_LAYOUT,
  workspace_id: overrides.workspace_id ?? 'workspace-1',
});

export const createWorkspace = (overrides: Partial<Workspace> = {}): Workspace => ({
  id: overrides.id ?? 'workspace-1',
  name: overrides.name ?? 'Workspace',
  is_pinned: overrides.is_pinned ?? false,
  updated_at: overrides.updated_at ?? '2026-04-02T09:00:00Z',
  widgets: overrides.widgets ?? [createWidget()],
  description: overrides.description,
});
