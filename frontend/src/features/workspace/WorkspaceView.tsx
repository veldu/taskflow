// Ruta: /frontend/src/features/workspace/WorkspaceView.tsx

import React from "react";
import { WorkspaceCanvas } from "./WorkspaceCanvas";
import { WorkspaceRenderer } from "./WorkspaceRenderer";
import { useWorkspaceStore } from "../../store/useWorkspaceStore";
import { useWidgetStore } from "../../store/useWidgetStore";

interface WorkspaceViewProps {
  onViewportCenterChange?: (center: { x: number; y: number }) => void;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({ onViewportCenterChange }) => {
  const activeWorkspace = useWorkspaceStore((state) =>
    state.workspaces.find((ws) => ws.id === state.activeWorkspaceId)
  );

  const moveWidget = useWidgetStore((state) => state.moveWidget);
  const updateWidgetConfig = useWidgetStore((state) => state.updateWidgetConfig);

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
