import type { KanbanTaskEntity } from '../../types/widget';

const sortKanbanTasks = (tasks: KanbanTaskEntity[]): KanbanTaskEntity[] =>
  [...tasks].sort((left, right) => {
    if (left.column_id !== right.column_id) {
      return left.column_id.localeCompare(right.column_id);
    }
    if (left.position !== right.position) {
      return left.position - right.position;
    }
    return left.created_at.localeCompare(right.created_at);
  });

export const upsertKanbanTask = (
  tasks: KanbanTaskEntity[],
  nextTask: KanbanTaskEntity,
): KanbanTaskEntity[] => {
  const filtered = tasks.filter((task) => task.id !== nextTask.id);
  filtered.push(nextTask);
  return sortKanbanTasks(filtered);
};

export const removeKanbanTask = (tasks: KanbanTaskEntity[], taskId: string): KanbanTaskEntity[] =>
  tasks.filter((task) => task.id !== taskId);

export const applyTaskMoveLocally = (
  tasks: KanbanTaskEntity[],
  taskId: string,
  targetColumnId: string,
  targetIndex: number,
): KanbanTaskEntity[] => {
  const movingTask = tasks.find((task) => task.id === taskId);
  if (!movingTask) {
    return tasks;
  }

  const remainingTasks = tasks.filter((task) => task.id !== taskId);
  const targetColumnTasks = remainingTasks
    .filter((task) => task.column_id === targetColumnId)
    .sort((left, right) => left.position - right.position);

  const clampedIndex = Math.max(0, Math.min(targetIndex, targetColumnTasks.length));
  const previousTask = clampedIndex > 0 ? targetColumnTasks[clampedIndex - 1] : null;
  const nextTask = clampedIndex < targetColumnTasks.length ? targetColumnTasks[clampedIndex] : null;

  let nextPosition = 1000;
  if (previousTask && nextTask) {
    nextPosition = Math.floor((previousTask.position + nextTask.position) / 2);
  } else if (previousTask) {
    nextPosition = previousTask.position + 1000;
  } else if (nextTask) {
    nextPosition = Math.max(1, Math.floor(nextTask.position / 2));
  }

  const updatedTask: KanbanTaskEntity = {
    ...movingTask,
    column_id: targetColumnId,
    current_state_id: targetColumnId,
    position: nextPosition,
    updated_at: new Date().toISOString(),
  };

  return sortKanbanTasks([...remainingTasks, updatedTask]);
};
