// Ruta: /frontend/src/features/workspace/WorkspaceView.tsx

import React from "react";
import { WorkspaceCanvas } from "./WorkspaceCanvas";
import { WorkspaceRenderer } from "./WorkspaceRenderer";
import { useWorkspaceStore } from "../../store/useWorkspaceStore";

export const WorkspaceView: React.FC = () => {
  const activeWorkspace = useWorkspaceStore((state) =>
    state.workspaces.find((ws) => ws.id === state.activeWorkspaceId)
  );

  const moveWidget = useWorkspaceStore((state) => state.moveWidget);
  const updateWidgetConfig = useWorkspaceStore((state) => state.updateWidgetConfig);

  if (!activeWorkspace) return null;


  return (
    <WorkspaceCanvas>
      <WorkspaceRenderer 
        widgets={activeWorkspace.widgets}
        onWidgetMove={moveWidget}
        onWidgetConfigUpdate={updateWidgetConfig}
      />
    </WorkspaceCanvas>
  );
};