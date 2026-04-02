// Ruta: /frontend/src/features/workspace/WorkspaceRenderer.tsx
import React from 'react';
import type { WidgetConfigUpdate, WidgetInstance, WidgetLayout } from '../../types/widget';
import { WorkspaceWidgetCard } from './WorkspaceWidgetCard';

interface WorkspaceRendererProps {
  widgets: WidgetInstance[];
  onWidgetMove?: (id: string, layout: WidgetLayout) => void;
  onWidgetConfigUpdate?: (id: string, newConfig: WidgetConfigUpdate) => void;
  onWidgetMinimize?: (id: string) => void;
  getViewportCenter?: () => { x: number; y: number } | null;
}

const WorkspaceRendererComponent: React.FC<WorkspaceRendererProps> = ({
  widgets,
  onWidgetMove,
  onWidgetConfigUpdate,
  onWidgetMinimize,
  getViewportCenter,
}) => {
  return (
    <>
      {widgets.filter((widget) => !widget.layout?.minimized).map((widget) => (
        <WorkspaceWidgetCard
          key={widget.id}
          widget={widget}
          onWidgetMove={onWidgetMove}
          onWidgetConfigUpdate={onWidgetConfigUpdate}
          onWidgetMinimize={onWidgetMinimize}
          getViewportCenter={getViewportCenter}
        />
      ))}
    </>
  );
};

export const WorkspaceRenderer = React.memo(WorkspaceRendererComponent);
