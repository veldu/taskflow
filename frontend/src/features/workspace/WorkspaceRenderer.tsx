// Ruta: /frontend/src/features/workspace/WorkspaceRenderer.tsx
import React from 'react';
import type { WidgetInstance, WidgetLayout } from '../../types/widget';
import { WorkspaceWidgetCard } from './WorkspaceWidgetCard';

interface WorkspaceRendererProps {
  widgets: WidgetInstance[];
  onWidgetMove?: (id: string, layout: WidgetLayout) => void;
  onWidgetConfigUpdate?: (id: string, newConfig: any) => void;
  getViewportCenter?: () => { x: number; y: number } | null;
}

const WorkspaceRendererComponent: React.FC<WorkspaceRendererProps> = ({
  widgets,
  onWidgetMove,
  onWidgetConfigUpdate,
  getViewportCenter,
}) => {
  return (
    <>
      {widgets.map((widget) => (
        <WorkspaceWidgetCard
          key={widget.id}
          widget={widget}
          onWidgetMove={onWidgetMove}
          onWidgetConfigUpdate={onWidgetConfigUpdate}
          getViewportCenter={getViewportCenter}
        />
      ))}
    </>
  );
};

export const WorkspaceRenderer = React.memo(WorkspaceRendererComponent);
