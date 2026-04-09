import React, { useEffect, useState } from 'react';
import { motion, useMotionValue } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import { AlertModal } from '../../components/ui/AlertModal';
import { WidgetContainer } from '../../components/ui/WidgetContainer';
import { useWidgetStore } from '../../store/useWidgetStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { DEFAULT_WORKSPACE_ZOOM } from './workspaceZoom';
import type { WidgetConfigUpdate, WidgetInstance, WidgetLayout } from '../../types/widget';
import { ChecklistWidget, ChecklistWidgetSettings } from '../ChecklistWidget/ChecklistWidget';
import { CalendarWidget } from '../CalendarWidget/CalendarWidget';
import { ClockWidget, ClockWidgetSettings } from '../ClockWidget/ClockWidget';
import { KanbanWidget } from '../KanbanWidget/KanbanWidget';
import { NotesWidget } from '../NotesWidget/NotesWidget';
import { TaskListWidget } from '../TaskListWidget/TaskListWidget';
import { TrackerWidget } from '../TrackerWidget/TrackerWidget';
import { WorkflowBuilderWidget } from '../workflows/WorkflowBuilderWidget';

const getWidgetConfigRecord = (config: WidgetInstance['config']): Record<string, unknown> =>
  config && typeof config === 'object' ? { ...config } : {};

interface WorkspaceWidgetCardProps {
  widget: WidgetInstance;
  onWidgetMove?: (id: string, layout: WidgetLayout) => void;
  onWidgetConfigUpdate?: (id: string, newConfig: WidgetConfigUpdate) => void;
  onWidgetMinimize?: (id: string) => void;
  getViewportCenter?: () => { x: number; y: number } | null;
}

const renderWidgetContent = (
  widget: WidgetInstance,
  onWidgetConfigUpdate?: (id: string, newConfig: WidgetConfigUpdate) => void,
  getViewportCenter?: () => { x: number; y: number } | null,
) => {
  if (widget.type === 'notes') {
    const widgetConfig = getWidgetConfigRecord(widget.config);
    return (
      <NotesWidget
        widgetId={widget.id}
        content={typeof widgetConfig.content === 'string' ? widgetConfig.content : ''}
        onContentChange={(content) => onWidgetConfigUpdate?.(widget.id, { content })}
      />
    );
  }

  if (widget.type === 'kanban') {
    return (
      <KanbanWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
        getViewportCenter={getViewportCenter}
      />
    );
  }

  if (widget.type === 'checklist') {
    return (
      <ChecklistWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  if (widget.type === 'clock') {
    return (
      <ClockWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  if (widget.type === 'task_list') {
    return (
      <TaskListWidget
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  if (widget.type === 'tracker') {
    return (
      <TrackerWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  if (widget.type === 'calendar') {
    return (
      <CalendarWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(nextConfig) => onWidgetConfigUpdate?.(widget.id, nextConfig)}
      />
    );
  }

  if (widget.type === 'workflow_builder') {
    return (
      <WorkflowBuilderWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  return null;
};

const renderWidgetSettings = (
  widget: WidgetInstance,
  onWidgetConfigUpdate?: (id: string, newConfig: WidgetConfigUpdate) => void,
  getViewportCenter?: () => { x: number; y: number } | null,
) => {
  if (widget.type === 'kanban') {
    return (
      <KanbanWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
        renderSettings
        getViewportCenter={getViewportCenter}
      />
    );
  }

  if (widget.type === 'clock') {
    return (
      <ClockWidgetSettings
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  if (widget.type === 'checklist') {
    return (
      <ChecklistWidgetSettings
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  return null;
};

const WorkspaceWidgetCardComponent: React.FC<WorkspaceWidgetCardProps> = ({
  widget,
  onWidgetMove,
  onWidgetConfigUpdate,
  onWidgetMinimize,
  getViewportCenter,
}) => {
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [dragState, setDragState] = useState<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  } | null>(null);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const setFocusedWidgetId = useWorkspaceUIStore((state) => state.setFocusedWidgetId);
  const archiveWidget = useWidgetStore((state) => state.archiveWidget);
  const bringWidgetToFront = useWidgetStore((state) => state.bringWidgetToFront);
  const renameWidget = useWidgetStore((state) => state.renameWidget);

  const x = widget.layout?.x ?? 0;
  const y = widget.layout?.y ?? 0;
  const width = widget.layout?.w ?? 400;
  const height = widget.layout?.h ?? 500;

  const xMv = useMotionValue(x);
  const yMv = useMotionValue(y);

  useEffect(() => {
    xMv.set(x);
    yMv.set(y);
  }, [x, y, xMv, yMv]);

  useEffect(() => {
    if (!dragState) {
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerId !== dragState.pointerId) {
        return;
      }

      const currentZoom = activeWorkspaceId
        ? useWorkspaceUIStore.getState().workspaceViewportById[activeWorkspaceId]?.zoom ?? DEFAULT_WORKSPACE_ZOOM
        : DEFAULT_WORKSPACE_ZOOM;
      const safeZoom = currentZoom > 0 ? currentZoom : 1;

      xMv.set(dragState.startX + (event.clientX - dragState.startClientX) / safeZoom);
      yMv.set(dragState.startY + (event.clientY - dragState.startClientY) / safeZoom);
    };

    const finishDrag = (pointerId: number) => {
      if (pointerId !== dragState.pointerId) {
        return;
      }

      setDragState(null);
      if (!onWidgetMove) {
        return;
      }

      onWidgetMove(widget.id, {
        x: xMv.get(),
        y: yMv.get(),
        w: widget.layout?.w ?? width,
        h: widget.layout?.h ?? height,
        zIndex: widget.layout?.zIndex ?? 10,
      });
    };

    const handlePointerUp = (event: PointerEvent) => {
      finishDrag(event.pointerId);
    };

    const handlePointerCancel = (event: PointerEvent) => {
      finishDrag(event.pointerId);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [activeWorkspaceId, dragState, onWidgetMove, widget.id, widget.layout?.h, widget.layout?.w, widget.layout?.zIndex, width, xMv, yMv, height]);

  return (
    <>
      <motion.div
        key={widget.id}
        data-workspace-widget-root="true"
        initial={false}
        onPointerDownCapture={() => {
          setFocusedWidgetId(widget.id);
          void bringWidgetToFront(widget.id);
        }}
        style={{
          position: 'absolute',
          width,
          height,
          zIndex: widget.layout?.zIndex || 10,
          x: xMv,
          y: yMv,
        }}
      >
        <WidgetContainer
          title={widget.name}
          onTitleChange={(name) => renameWidget(widget.id, name)}
          hasSettings={widget.type === 'kanban' || widget.type === 'clock' || widget.type === 'checklist'}
          settingsContent={renderWidgetSettings(widget, onWidgetConfigUpdate, getViewportCenter)}
          settingsLabel="Widget settings"
          emptySettingsMessage="No settings available for the current widget mode."
          onMinimize={() => onWidgetMinimize?.(widget.id)}
          onClose={() => setIsDeleteModalOpen(true)}
          onPointerDownHeader={(event) => {
            event.stopPropagation();
            event.preventDefault();
            setFocusedWidgetId(widget.id);
            setDragState({
              pointerId: event.pointerId,
              startClientX: event.clientX,
              startClientY: event.clientY,
              startX: xMv.get(),
              startY: yMv.get(),
            });
          }}
        >
          {renderWidgetContent(widget, onWidgetConfigUpdate, getViewportCenter)}
        </WidgetContainer>
      </motion.div>

      <AlertModal
        isOpen={isDeleteModalOpen}
        overlayScale={1}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={async () => {
          setIsDeleteModalOpen(false);
          await archiveWidget(widget.id);
        }}
        title="Delete widget?"
        description={`"${widget.name}" will be removed from the workspace.`}
        confirmLabel="Delete widget"
        variant="danger"
        Icon={Trash2}
      />
    </>
  );
};

export const WorkspaceWidgetCard = React.memo(
  WorkspaceWidgetCardComponent,
  (prevProps, nextProps) => (
    prevProps.widget === nextProps.widget
    && prevProps.onWidgetMove === nextProps.onWidgetMove
    && prevProps.onWidgetConfigUpdate === nextProps.onWidgetConfigUpdate
    && prevProps.onWidgetMinimize === nextProps.onWidgetMinimize
    && prevProps.getViewportCenter === nextProps.getViewportCenter
  ),
);
