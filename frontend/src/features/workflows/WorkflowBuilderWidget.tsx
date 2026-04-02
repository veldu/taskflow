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
    <div className="flex h-full min-h-0 flex-col gap-4">
      <div className="grid gap-3 md:grid-cols-2">
        <div
          className="rounded-[1.5rem] border px-4 py-3"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          <div className="flex items-center gap-3">
            <div className="rounded-2xl border p-3" style={{ borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.24)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)' }}>
              <GitBranch size={18} className="text-[var(--text-primary)]" />
            </div>
            <div>
              <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                Reusable workflows
              </p>
              <p className="mt-1 text-lg font-black text-[var(--text-primary)]">
                {reusableWorkflows.length}
              </p>
            </div>
          </div>
        </div>

        <div
          className="rounded-[1.5rem] border px-4 py-3"
          style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
        >
          <div className="flex items-center gap-3">
            <div className="rounded-2xl border p-3" style={{ borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.24)', background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)' }}>
              <Shapes size={18} className="text-[var(--text-primary)]" />
            </div>
            <div>
              <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                Task types
              </p>
              <p className="mt-1 text-lg font-black text-[var(--text-primary)]">
                {workspaceTaskTypes.length}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        <div className="space-y-5">
          {isWorkspaceDataLoading ? (
            <div
              className="rounded-[1.5rem] border px-4 py-3 text-sm text-[var(--text-secondary)]"
              style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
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
