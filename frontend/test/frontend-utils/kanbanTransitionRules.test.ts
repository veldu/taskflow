import { isKanbanTaskTransitionAllowed } from '../../src/features/KanbanWidget/kanbanTransitionRules';
import type { KanbanTaskEntity } from '../../src/types/widget';

const createTask = (overrides: Partial<KanbanTaskEntity> = {}): KanbanTaskEntity => ({
  id: 'task-1',
  workspace_id: 'workspace-1',
  board_widget_id: 'board-1',
  column_id: 'todo',
  current_state_id: 'todo',
  workflow_id: 'workflow-1',
  task_type_id: null,
  initiative_id: null,
  allowed_transition_state_ids: [],
  title: 'Task',
  description: '',
  completed: false,
  due_date: null,
  tags: [],
  estimate_minutes: null,
  tracked_minutes: 0,
  workflow: {
    id: 'workflow-1',
    column_order: ['todo', 'doing', 'done'],
    columns: {
      todo: { id: 'todo', title: 'To Do', color: '#94a3b8', kind: 'pending' },
      doing: { id: 'doing', title: 'Doing', color: '#60a5fa', kind: 'active' },
      done: { id: 'done', title: 'Done', color: '#34d399', kind: 'done' },
    },
    completion_mode: 'manual',
  },
  position: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

describe('isKanbanTaskTransitionAllowed', () => {
  it('allows any target when the task has no explicit transition restrictions', () => {
    expect(isKanbanTaskTransitionAllowed(createTask(), 'doing')).toBe(true);
    expect(isKanbanTaskTransitionAllowed(createTask(), 'done')).toBe(true);
  });

  it('allows the current state and explicit transition targets', () => {
    const task = createTask({ allowed_transition_state_ids: ['doing'] });

    expect(isKanbanTaskTransitionAllowed(task, 'todo')).toBe(true);
    expect(isKanbanTaskTransitionAllowed(task, 'doing')).toBe(true);
  });

  it('blocks targets that are not listed as direct transitions', () => {
    const task = createTask({ allowed_transition_state_ids: ['doing'] });

    expect(isKanbanTaskTransitionAllowed(task, 'done')).toBe(false);
  });
});
