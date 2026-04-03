import type { KanbanTaskEntity } from '../../types/widget';

export const isKanbanTaskTransitionAllowed = (
  task: KanbanTaskEntity,
  targetStateId: string,
): boolean => {
  const explicitAllowedStateIds = task.allowed_transition_state_ids ?? [];
  if (explicitAllowedStateIds.length === 0) {
    return true;
  }

  return targetStateId === task.current_state_id || explicitAllowedStateIds.includes(targetStateId);
};
