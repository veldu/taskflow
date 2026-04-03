import React, { useEffect, useMemo } from 'react';
import { GitBranch, Shapes } from 'lucide-react';
import type { WorkflowBuilderWidgetConfig } from '../../types/widget';
import type { TaskTypeEntity } from '../../types/taskType';
import type { WorkflowEntity } from '../../types/workflow';
import { useTaskTypeStore } from '../../store/useTaskTypeStore';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { TaskTypeManagerPanel } from '../taskTypes/TaskTypeManagerPanel';
import { WorkflowBuilderPanel } from './WorkflowBuilderPanel';

interface WorkflowBuilderWidgetProps {
  widgetId: string;
  config?: unknown;
  onConfigChange: (config: WorkflowBuilderWidgetConfig) => void;
}

const DEFAULT_CONFIG: WorkflowBuilderWidgetConfig = {
  version: 1,
  selectedWorkflowId: null,
};
const EMPTY_TASK_TYPES: TaskTypeEntity[] = [];
const EMPTY_WORKFLOWS: WorkflowEntity[] = [];

const normalizeWorkflowBuilderConfig = (rawConfig: unknown): WorkflowBuilderWidgetConfig => {
  if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    return DEFAULT_CONFIG;
  }

  const config = rawConfig as Record<string, unknown>;
  return {
    version: 1,
    selectedWorkflowId: typeof config.selectedWorkflowId === 'string' && config.selectedWorkflowId
      ? config.selectedWorkflowId
      : null,
  };
};

export const WorkflowBuilderWidget: React.FC<WorkflowBuilderWidgetProps> = ({
  widgetId,
  config,
  onConfigChange,
}) => {
  void widgetId;
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const loadWorkspaceWorkflows = useWorkflowStore((state) => state.loadWorkspaceWorkflows);
  const workspaceWorkflows = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsByWorkspace[activeWorkspaceId] ?? EMPTY_WORKFLOWS) : EMPTY_WORKFLOWS);
  const workflowsLoading = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const workflowsLoaded = useWorkflowStore((state) => activeWorkspaceId ? (state.workflowsLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const loadWorkspaceTaskTypes = useTaskTypeStore((state) => state.loadWorkspaceTaskTypes);
  const workspaceTaskTypes = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesByWorkspace[activeWorkspaceId] ?? EMPTY_TASK_TYPES) : EMPTY_TASK_TYPES);
  const taskTypesLoading = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesLoadingByWorkspace[activeWorkspaceId] ?? false) : false);
  const taskTypesLoaded = useTaskTypeStore((state) => activeWorkspaceId ? (state.taskTypesLoadedByWorkspace[activeWorkspaceId] ?? false) : false);
  const workflowBuilderConfig = useMemo(() => normalizeWorkflowBuilderConfig(config), [config]);
  const reusableWorkflows = useMemo(
    () => workspaceWorkflows.filter((workflow) => workflow.mode === 'reusable'),
    [workspaceWorkflows],
  );
  const isWorkspaceDataLoading = Boolean(
    activeWorkspaceId
    && (
      workflowsLoading
      || taskTypesLoading
      || !workflowsLoaded
      || !taskTypesLoaded
    ),
  );
  const selectedWorkflowId = useMemo(() => {
    if (workflowBuilderConfig.selectedWorkflowId && reusableWorkflows.some((workflow) => workflow.id === workflowBuilderConfig.selectedWorkflowId)) {
      return workflowBuilderConfig.selectedWorkflowId;
    }
    return reusableWorkflows[0]?.id ?? null;
  }, [reusableWorkflows, workflowBuilderConfig.selectedWorkflowId]);

  useEffect(() => {
    if (!activeWorkspaceId) {
      return;
    }

    void loadWorkspaceWorkflows(activeWorkspaceId);
    void loadWorkspaceTaskTypes(activeWorkspaceId);
  }, [activeWorkspaceId, loadWorkspaceTaskTypes, loadWorkspaceWorkflows]);

  useEffect(() => {
    if (selectedWorkflowId === workflowBuilderConfig.selectedWorkflowId) {
      return;
    }

    onConfigChange({
      ...workflowBuilderConfig,
      selectedWorkflowId,
    });
  }, [onConfigChange, selectedWorkflowId, workflowBuilderConfig]);

  if (!activeWorkspaceId) {
    return null;
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-5">
      <div className="flex flex-wrap gap-2">
        <div
          className="inline-flex items-center gap-2 rounded-full border px-3 py-2"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--bg-surface-hover)' }}
        >
          <GitBranch size={14} className="text-[var(--text-secondary)]" />
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]">
            Workflows
          </p>
          <div className="text-sm font-bold text-[var(--text-primary)]">
            {reusableWorkflows.length}
          </div>
        </div>

        <div
          className="inline-flex items-center gap-2 rounded-full border px-3 py-2"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--bg-surface-hover)' }}
        >
          <Shapes size={14} className="text-[var(--text-secondary)]" />
          <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--text-secondary)]">
            Task Types
          </p>
          <div className="text-sm font-bold text-[var(--text-primary)]">
            {workspaceTaskTypes.length}
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="space-y-8">
          {isWorkspaceDataLoading ? (
            <div
              className="rounded-[12px] px-3 py-2 text-sm text-[var(--text-secondary)]"
              style={{ background: 'var(--bg-surface-hover)' }}
            >
              Loading workflow data...
            </div>
          ) : null}

          <WorkflowBuilderPanel
            workspaceId={activeWorkspaceId}
            workflows={reusableWorkflows}
            selectedWorkflowId={selectedWorkflowId}
            currentBoardWorkflowId={null}
            onSelectWorkflow={(workflowId) => {
              onConfigChange({
                ...workflowBuilderConfig,
                selectedWorkflowId: workflowId,
              });
            }}
          />

          <TaskTypeManagerPanel
            workspaceId={activeWorkspaceId}
            taskTypes={workspaceTaskTypes}
            workflows={workspaceWorkflows}
          />
        </div>
      </div>
    </div>
  );
};
