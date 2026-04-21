import React, { useEffect, useMemo } from 'react';
import type { WorkflowBuilderWidgetConfig } from '../../types/widget';
import type { WorkflowEntity } from '../../types/workflow';
import { useWorkflowStore } from '../../store/useWorkflowStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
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
  const workflowBuilderConfig = useMemo(() => normalizeWorkflowBuilderConfig(config), [config]);
  const visibleWorkflows = useMemo(
    () => workspaceWorkflows,
    [workspaceWorkflows],
  );
  const isWorkspaceDataLoading = Boolean(
    activeWorkspaceId && (workflowsLoading || !workflowsLoaded),
  );
  const selectedWorkflowId = useMemo(() => {
    if (workflowBuilderConfig.selectedWorkflowId && visibleWorkflows.some((workflow) => workflow.id === workflowBuilderConfig.selectedWorkflowId)) {
      return workflowBuilderConfig.selectedWorkflowId;
    }
    return visibleWorkflows[0]?.id ?? null;
  }, [visibleWorkflows, workflowBuilderConfig.selectedWorkflowId]);

  useEffect(() => {
    if (!activeWorkspaceId) {
      return;
    }

    void loadWorkspaceWorkflows(activeWorkspaceId);
  }, [activeWorkspaceId, loadWorkspaceWorkflows]);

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
            workflows={visibleWorkflows}
            selectedWorkflowId={selectedWorkflowId}
            currentBoardWorkflowId={null}
            onSelectWorkflow={(workflowId) => {
              onConfigChange({
                ...workflowBuilderConfig,
                selectedWorkflowId: workflowId,
              });
            }}
          />
        </div>
      </div>
    </div>
  );
};
