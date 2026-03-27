// Ruta: /frontend/src/features/workspace/WorkspaceRenderer.tsx
import React from 'react';
import type { WidgetInstance, WidgetLayout } from '../../types/widget';
import { WorkspaceWidgetCard } from './WorkspaceWidgetCard';

interface WorkspaceRendererProps {
  widgets: WidgetInstance[];
  onWidgetMove?: (id: string, layout: WidgetLayout) => void;
  onWidgetConfigUpdate?: (id: string, newConfig: any) => void;
}

const WorkspaceRendererComponent: React.FC<WorkspaceRendererProps> = ({ widgets, onWidgetMove, onWidgetConfigUpdate }) => {
  return (
    <>
      {widgets.map((widget) => (
        <WorkspaceWidgetCard
          key={widget.id}
          widget={widget}
          onWidgetMove={onWidgetMove}
          onWidgetConfigUpdate={onWidgetConfigUpdate}
        />
      ))}
    </>
  );
};

export const WorkspaceRenderer = React.memo(WorkspaceRendererComponent);
