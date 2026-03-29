// Ruta: /frontend/src/features/workspace/WorkspaceView.tsx

import React from "react";
import { useEffect } from "react";
import { MinimizedWidgetRail } from "./MinimizedWidgetRail";
import { WorkspaceCanvas } from "./WorkspaceCanvas";
import { WorkspaceRenderer } from "./WorkspaceRenderer";
import { useWorkspaceStore } from "../../store/useWorkspaceStore";
import { useTaskStore } from "../../store/useTaskStore";
import { useTaskTypeStore } from "../../store/useTaskTypeStore";
import { useWidgetStore } from "../../store/useWidgetStore";
import { useWorkflowStore } from "../../store/useWorkflowStore";
import type { WidgetInstance } from "../../types/widget";

interface WorkspaceViewProps {
  onViewportCenterChange?: (center: { x: number; y: number }) => void;
  getViewportCenter?: () => { x: number; y: number } | null;
}

const EMPTY_WIDGETS: WidgetInstance[] = [];

const WorkspaceViewComponent: React.FC<WorkspaceViewProps> = ({ onViewportCenterChange, getViewportCenter }) => {
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const widgets = useWorkspaceStore((state) => {
    if (!state.activeWorkspaceId) {
      return EMPTY_WIDGETS;
    }

    return state.workspaces.find((workspace) => workspace.id === state.activeWorkspaceId)?.widgets ?? EMPTY_WIDGETS;
  });

  const moveWidget = useWidgetStore((state) => state.moveWidget);
  const minimizeWidget = useWidgetStore((state) => state.minimizeWidget);
  const restoreMinimizedWidget = useWidgetStore((state) => state.restoreMinimizedWidget);
  const updateWidgetConfig = useWidgetStore((state) => state.updateWidgetConfig);
  const loadWorkspaceTasks = useTaskStore((state) => state.loadWorkspaceTasks);
  const loadWorkspaceTaskTypes = useTaskTypeStore((state) => state.loadWorkspaceTaskTypes);
  const loadWorkspaceWorkflows = useWorkflowStore((state) => state.loadWorkspaceWorkflows);

  useEffect(() => {
    if (!activeWorkspaceId) {
      return;
    }
    void loadWorkspaceTasks(activeWorkspaceId);
    void loadWorkspaceTaskTypes(activeWorkspaceId);
    void loadWorkspaceWorkflows(activeWorkspaceId);
  }, [activeWorkspaceId, loadWorkspaceTaskTypes, loadWorkspaceTasks, loadWorkspaceWorkflows]);

  if (!activeWorkspaceId) return null;


  return (
    <div className="relative h-full w-full">
      <WorkspaceCanvas onViewportCenterChange={onViewportCenterChange}>
        <WorkspaceRenderer 
          widgets={widgets}
          onWidgetMove={moveWidget}
          onWidgetConfigUpdate={updateWidgetConfig}
          onWidgetMinimize={minimizeWidget}
          getViewportCenter={getViewportCenter}
        />
      </WorkspaceCanvas>
      <MinimizedWidgetRail widgets={widgets} onRestoreWidget={(widgetId) => void restoreMinimizedWidget(widgetId)} />
    </div>
  );
};

export const WorkspaceView = React.memo(WorkspaceViewComponent);
