import { buildKanbanTaskPreviewLayout, type KanbanTaskDragState } from '../../src/features/KanbanWidget/kanbanDragPreview';
import type { KanbanTaskEntity } from '../../src/types/widget';

const createTask = (
  id: string,
  columnId: string,
  position: number,
): KanbanTaskEntity => ({
  id,
  workspace_id: 'workspace-1',
  board_widget_id: 'board-1',
  column_id: columnId,
  current_state_id: columnId,
  workflow_id: 'workflow-1',
  task_type_id: null,
  initiative_id: null,
  allowed_transition_state_ids: [],
  title: `Task ${id}`,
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
  position,
  created_at: `2026-01-0${position}T00:00:00.000Z`,
  updated_at: `2026-01-0${position}T00:00:00.000Z`,
});

describe('buildKanbanTaskPreviewLayout', () => {
  const baseTasksByColumn = {
    todo: [
      createTask('task-a', 'todo', 1),
      createTask('task-b', 'todo', 2),
      createTask('task-c', 'todo', 3),
    ],
    doing: [createTask('task-d', 'doing', 4)],
    done: [] as KanbanTaskEntity[],
  };

  it('removes the active task from its source column and inserts a placeholder in the target column', () => {
    const dragState: KanbanTaskDragState = {
      activeTaskId: 'task-a',
      activeTask: baseTasksByColumn.todo[0],
      sourceColumnId: 'todo',
      sourceIndex: 0,
      targetColumnId: 'doing',
      targetIndex: 1,
    };

    const result = buildKanbanTaskPreviewLayout(baseTasksByColumn, dragState);

    expect(result.previewTasksByColumn.todo.map((task) => task.id)).toEqual(['task-b', 'task-c']);
    expect(result.previewTasksByColumn.doing.map((task) => task.id)).toEqual(['task-d']);
    expect(result.placeholderColumnId).toBe('doing');
    expect(result.placeholderIndex).toBe(1);
  });

  it('clamps the placeholder index when dragging to an empty column', () => {
    const dragState: KanbanTaskDragState = {
      activeTaskId: 'task-d',
      activeTask: baseTasksByColumn.doing[0],
      sourceColumnId: 'doing',
      sourceIndex: 0,
      targetColumnId: 'done',
      targetIndex: 4,
    };

    const result = buildKanbanTaskPreviewLayout(baseTasksByColumn, dragState);

    expect(result.previewTasksByColumn.doing).toEqual([]);
    expect(result.previewTasksByColumn.done).toEqual([]);
    expect(result.placeholderColumnId).toBe('done');
    expect(result.placeholderIndex).toBe(0);
  });

  it('returns the original structure unchanged when there is no active drag', () => {
    const result = buildKanbanTaskPreviewLayout(baseTasksByColumn, null);

    expect(result.previewTasksByColumn).toBe(baseTasksByColumn);
    expect(result.placeholderColumnId).toBeNull();
    expect(result.placeholderIndex).toBeNull();
  });
});
