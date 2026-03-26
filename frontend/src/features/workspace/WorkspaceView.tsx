// Ruta: /frontend/src/features/workspace/WorkspaceView.tsx

import React from "react";
import { useEffect } from "react";
import { WorkspaceCanvas } from "./WorkspaceCanvas";
import { WorkspaceRenderer } from "./WorkspaceRenderer";
import { useWorkspaceStore } from "../../store/useWorkspaceStore";
import { useTaskStore } from "../../store/useTaskStore";
import { useTaskTypeStore } from "../../store/useTaskTypeStore";
import { useWidgetStore } from "../../store/useWidgetStore";
import { useWorkflowStore } from "../../store/useWorkflowStore";

interface WorkspaceViewProps {
  onViewportCenterChange?: (center: { x: number; y: number }) => void;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({ onViewportCenterChange }) => {
  const activeWorkspace = useWorkspaceStore((state) =>
    state.workspaces.find((ws) => ws.id === state.activeWorkspaceId)
  );

  const moveWidget = useWidgetStore((state) => state.moveWidget);
  const updateWidgetConfig = useWidgetStore((state) => state.updateWidgetConfig);
  const loadWorkspaceTasks = useTaskStore((state) => state.loadWorkspaceTasks);
  const loadWorkspaceTaskTypes = useTaskTypeStore((state) => state.loadWorkspaceTaskTypes);
  const loadWorkspaceWorkflows = useWorkflowStore((state) => state.loadWorkspaceWorkflows);

  useEffect(() => {
    if (!activeWorkspace) {
      return;
    }
    void loadWorkspaceTasks(activeWorkspace.id);
    void loadWorkspaceTaskTypes(activeWorkspace.id);
    void loadWorkspaceWorkflows(activeWorkspace.id);
  }, [activeWorkspace, loadWorkspaceTaskTypes, loadWorkspaceTasks, loadWorkspaceWorkflows]);

  if (!activeWorkspace) return null;


  return (
    <WorkspaceCanvas onViewportCenterChange={onViewportCenterChange}>
      <WorkspaceRenderer 
        widgets={activeWorkspace.widgets}
        onWidgetMove={moveWidget}
        onWidgetConfigUpdate={updateWidgetConfig}
      />
    </WorkspaceCanvas>
  );
};
