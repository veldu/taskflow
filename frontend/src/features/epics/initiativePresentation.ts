import type { InitiativeEntity } from '../../types/temporal';
import type { TaskEntity } from '../../types/widget';
import { isTaskCompleted } from '../tasks/taskWorkflowUtils';

type InitiativeCounts = {
  completedTaskCount: number;
  totalTaskCount: number;
  totalEstimateMinutes: number;
  totalTrackedMinutes: number;
};

const buildInitiativeCounts = (tasks: TaskEntity[]): Map<string, InitiativeCounts> => {
  const counts = new Map<string, InitiativeCounts>();

  tasks.forEach((task) => {
    if (!task.initiative_id) {
      return;
    }

    const current = counts.get(task.initiative_id) ?? {
      completedTaskCount: 0,
      totalTaskCount: 0,
      totalEstimateMinutes: 0,
      totalTrackedMinutes: 0,
    };

    current.totalTaskCount += 1;
    current.totalEstimateMinutes += task.estimate_minutes ?? 0;
    current.totalTrackedMinutes += task.tracked_minutes ?? 0;
    if (isTaskCompleted(task)) {
      current.completedTaskCount += 1;
    }

    counts.set(task.initiative_id, current);
  });

  return counts;
};

export const deriveInitiativePresentations = (
  initiatives: InitiativeEntity[],
  tasks: TaskEntity[],
): InitiativeEntity[] => {
  const countsByInitiativeId = buildInitiativeCounts(tasks);

  return initiatives.map((initiative) => {
    const counts = countsByInitiativeId.get(initiative.id) ?? {
      completedTaskCount: 0,
      totalTaskCount: 0,
      totalEstimateMinutes: 0,
      totalTrackedMinutes: 0,
    };
    const progress = counts.totalTaskCount > 0
      ? counts.completedTaskCount / counts.totalTaskCount
      : 0;
    const status = counts.totalTaskCount > 0
      && counts.completedTaskCount === counts.totalTaskCount
      && initiative.status === 'active'
      ? 'completed'
      : initiative.status;

    return {
      ...initiative,
      status,
      progress,
      total_task_count: counts.totalTaskCount,
      completed_task_count: counts.completedTaskCount,
      total_estimate_minutes: counts.totalEstimateMinutes,
      total_tracked_minutes: counts.totalTrackedMinutes,
    };
  });
};
