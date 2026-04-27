import type { KanbanWidgetConfig, TaskWorkflowState } from '../../types/widget';
import type { WorkflowEntity, WorkflowStateEntity } from '../../types/workflow';

export const getWorkflowStateLabel = (state: WorkflowStateEntity): string => state.name;

export const getWorkflowKind = (state: WorkflowStateEntity): TaskWorkflowState['kind'] =>
  state.category;

export const getWorkflowBoardColumns = (workflow: WorkflowEntity): KanbanWidgetConfig['columns'] =>
  Object.fromEntries(
    workflow.states.map((state) => [state.id, {
      id: state.id,
      title: getWorkflowStateLabel(state),
      color: state.color,
      kind: getWorkflowKind(state),
    }]),
  );

export const buildKanbanConfigFromWorkflow = (
  workflow: WorkflowEntity,
  baseConfig: KanbanWidgetConfig,
): KanbanWidgetConfig => ({
  ...baseConfig,
  workflowId: workflow.id,
  workflowBinding: 'shared',
  columnOrder: workflow.states
    .slice()
    .sort((left, right) => left.position - right.position)
    .map((state) => state.id),
  columns: getWorkflowBoardColumns(workflow),
});
