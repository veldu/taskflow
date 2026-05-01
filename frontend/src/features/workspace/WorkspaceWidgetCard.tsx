import React, { useCallback, useEffect, useState } from 'react';
import { motion, useMotionValue } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import { AlertModal } from '../../components/ui/AlertModal';
import { WidgetContainer } from '../../components/ui/WidgetContainer';
import { useWidgetStore } from '../../store/useWidgetStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { DEFAULT_WORKSPACE_ZOOM } from './workspaceZoom';
import type { WidgetConfigUpdate, WidgetInstance, WidgetLayout } from '../../types/widget';
import { WIDGET_CATALOG } from '../../lib/widgetCatalog';
import { ChecklistWidget, ChecklistWidgetSettings } from '../ChecklistWidget/ChecklistWidget';
import { EpicWidget, EpicWidgetSettings } from '../epics/EpicWidget';
import { CalendarWidget } from '../CalendarWidget/CalendarWidget';
import { ClockWidget, ClockWidgetSettings } from '../ClockWidget/ClockWidget';
import { KanbanWidget } from '../KanbanWidget/KanbanWidget';
import { normalizeKanbanBoardConfig } from '../KanbanWidget/kanbanContract';
import { NotesWidget } from '../NotesWidget/NotesWidget';
import { TaskListWidget } from '../TaskListWidget/TaskListWidget';
import { TaskListWidgetSettings } from '../TaskListWidget/TaskListWidgetSettings';
import { TrackerWidget } from '../TrackerWidget/TrackerWidget';
import { WorkflowBuilderWidget } from '../workflows/WorkflowBuilderWidget';
import { WorkspaceOverlayLayerProvider } from './WorkspaceOverlayScaleContext';

const getWidgetConfigRecord = (config: WidgetInstance['config']): Record<string, unknown> =>
  config && typeof config === 'object' ? { ...config } : {};

const getWidgetDeleteDescription = (widget: WidgetInstance): string => {
  if (widget.type !== 'kanban') {
    return `"${widget.name}" will be removed from the workspace.`;
  }

  const boardConfig = normalizeKanbanBoardConfig(widget.config);
  if (boardConfig.workflowId) {
    return `"${widget.name}" will be removed from the workspace. Its linked reusable workflow will stay available for other views and boards.`;
  }

  return `"${widget.name}" will be removed from the workspace. Its board-only workflow will also be deleted if nothing still depends on it; if tasks or task types still use it, we'll keep that workflow so your task data does not break.`;
};

interface WorkspaceWidgetCardProps {
  widget: WidgetInstance;
  onWidgetMove?: (id: string, layout: WidgetLayout) => void;
  onWidgetConfigUpdate?: (id: string, newConfig: WidgetConfigUpdate) => void;
  onWidgetMinimize?: (id: string) => void;
  getViewportCenter?: () => { x: number; y: number } | null;
}

type ResizeHandle = 'right' | 'bottom' | 'corner';

type ResizeState = {
  handle: ResizeHandle;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startWidth: number;
  startHeight: number;
};

const clampNumber = (value: number, min: number, max?: number) => {
  const upperBound = max === undefined ? Number.POSITIVE_INFINITY : max;
  return Math.min(Math.max(value, min), upperBound);
};

const hasWidgetInWorkspaceStore = (widgetId: string): boolean =>
  useWorkspaceStore.getState().workspaces.some((workspace) =>
    workspace.widgets.some((candidate) => candidate.id === widgetId));

const getWidgetResizeConfig = (widget: WidgetInstance) => {
  const widgetDefinition = WIDGET_CATALOG.find((candidate) => candidate.type === widget.type);
  const canResize = widgetDefinition?.resizableAxes === 'both';
  const minWidth = widgetDefinition?.minWidth ?? widgetDefinition?.defaultWidth ?? 400;
  const minHeight = widgetDefinition?.minHeight ?? widgetDefinition?.defaultHeight ?? 500;

  return {
    canResize,
    minWidth,
    minHeight,
    maxWidth: undefined as number | undefined,
  };
};

const renderWidgetContent = (
  widget: WidgetInstance,
  widgetSize: { width: number; height: number },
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
        widgetWidth={widgetSize.width}
        widgetHeight={widgetSize.height}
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

  if (widget.type === 'epic_overview') {
    return (
      <EpicWidget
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

  if (widget.type === 'epic_overview') {
    return (
      <EpicWidgetSettings
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  if (widget.type === 'task_list') {
    return (
      <TaskListWidgetSettings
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
  const [resizeState, setResizeState] = useState<ResizeState | null>(null);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const activePageId = useWorkspaceUIStore((state) => (
    activeWorkspaceId ? state.activePageIdByWorkspace[activeWorkspaceId] ?? null : null
  ));
  const widgetExists = useWorkspaceStore(useCallback((state) =>
    state.workspaces.some((workspace) => workspace.widgets.some((candidate) => candidate.id === widget.id)), [widget.id]));
  const setFocusedWidgetId = useWorkspaceUIStore((state) => state.setFocusedWidgetId);
  const setViewportTargetWidgetId = useWorkspaceUIStore((state) => state.setViewportTargetWidgetId);
  const archiveWidget = useWidgetStore((state) => state.archiveWidget);
  const bringWidgetToFront = useWidgetStore((state) => state.bringWidgetToFront);
  const renameWidget = useWidgetStore((state) => state.renameWidget);

  const x = widget.layout?.x ?? 0;
  const y = widget.layout?.y ?? 0;
  const width = widget.layout?.w ?? 400;
  const height = widget.layout?.h ?? 500;
  const resizeConfig = getWidgetResizeConfig(widget);

  const xMv = useMotionValue(x);
  const yMv = useMotionValue(y);
  const widthMv = useMotionValue(width);
  const heightMv = useMotionValue(height);
  const cancelActivePointerInteractions = useCallback(() => {
    setDragState(null);
    setResizeState(null);
  }, []);

  useEffect(() => {
    if (widgetExists) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      cancelActivePointerInteractions();
    }, 0);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [cancelActivePointerInteractions, widgetExists]);

  useEffect(() => {
    xMv.set(x);
    yMv.set(y);
    widthMv.set(width);
    heightMv.set(height);
  }, [height, width, x, y, heightMv, widthMv, xMv, yMv]);

  useEffect(() => {
    if (!dragState) {
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerId !== dragState.pointerId) {
        return;
      }

      const currentZoom = activePageId
        ? useWorkspaceUIStore.getState().pageViewportById[activePageId]?.zoom ?? DEFAULT_WORKSPACE_ZOOM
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
      if (!onWidgetMove || !hasWidgetInWorkspaceStore(widget.id)) {
        return;
      }

      onWidgetMove(widget.id, {
        x: xMv.get(),
        y: yMv.get(),
        w: widthMv.get(),
        h: heightMv.get(),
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
  }, [activePageId, dragState, height, heightMv, onWidgetMove, widget.id, widget.layout?.zIndex, width, widthMv, xMv, yMv]);

  useEffect(() => {
    if (!resizeState) {
      return;
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (event.pointerId !== resizeState.pointerId) {
        return;
      }

      const currentZoom = activePageId
        ? useWorkspaceUIStore.getState().pageViewportById[activePageId]?.zoom ?? DEFAULT_WORKSPACE_ZOOM
        : DEFAULT_WORKSPACE_ZOOM;
      const safeZoom = currentZoom > 0 ? currentZoom : 1;
      const deltaX = (event.clientX - resizeState.startClientX) / safeZoom;
      const deltaY = (event.clientY - resizeState.startClientY) / safeZoom;

      if (resizeState.handle === 'right') {
        widthMv.set(clampNumber(
          resizeState.startWidth + deltaX,
          resizeConfig.minWidth,
          resizeConfig.maxWidth,
        ));
        return;
      }

      if (resizeState.handle === 'bottom') {
        heightMv.set(clampNumber(
          resizeState.startHeight + deltaY,
          resizeConfig.minHeight,
        ));
        return;
      }

      const widthScale = (resizeState.startWidth + deltaX) / resizeState.startWidth;
      const heightScale = (resizeState.startHeight + deltaY) / resizeState.startHeight;
      const rawScale = Math.max(widthScale, heightScale);
      const minScale = Math.max(
        resizeConfig.minWidth / resizeState.startWidth,
        resizeConfig.minHeight / resizeState.startHeight,
      );
      const maxScale = resizeConfig.maxWidth === undefined
        ? Number.POSITIVE_INFINITY
        : resizeConfig.maxWidth / resizeState.startWidth;
      const scale = clampNumber(rawScale, minScale, maxScale);

      widthMv.set(clampNumber(
        resizeState.startWidth * scale,
        resizeConfig.minWidth,
        resizeConfig.maxWidth,
      ));
      heightMv.set(clampNumber(
        resizeState.startHeight * scale,
        resizeConfig.minHeight,
      ));
    };

    const finishResize = (pointerId: number) => {
      if (pointerId !== resizeState.pointerId) {
        return;
      }

      setResizeState(null);
      if (!onWidgetMove || !hasWidgetInWorkspaceStore(widget.id)) {
        return;
      }

      onWidgetMove(widget.id, {
        x: xMv.get(),
        y: yMv.get(),
        w: widthMv.get(),
        h: heightMv.get(),
        zIndex: widget.layout?.zIndex ?? 10,
      });
    };

    const handlePointerUp = (event: PointerEvent) => {
      finishResize(event.pointerId);
    };

    const handlePointerCancel = (event: PointerEvent) => {
      finishResize(event.pointerId);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerCancel);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerCancel);
    };
  }, [activePageId, heightMv, onWidgetMove, resizeConfig.maxWidth, resizeConfig.minHeight, resizeConfig.minWidth, resizeState, widget.id, widget.layout?.zIndex, widthMv, xMv, yMv]);

  const startResize = (handle: ResizeHandle) => (event: React.PointerEvent<HTMLDivElement>) => {
    if (!resizeConfig.canResize) {
      return;
    }

    event.stopPropagation();
    event.preventDefault();
    setFocusedWidgetId(widget.id);
    void bringWidgetToFront(widget.id);
    setResizeState({
      handle,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startWidth: widthMv.get(),
      startHeight: heightMv.get(),
    });
  };

  const handleHeaderDoubleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target;
    if (target instanceof HTMLElement && target.closest('button, input, textarea, select, [contenteditable="true"]')) {
      return;
    }

    event.stopPropagation();
    event.preventDefault();
    setFocusedWidgetId(widget.id);
    setViewportTargetWidgetId(widget.id);
    void bringWidgetToFront(widget.id);
  };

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
          width: widthMv,
          height: heightMv,
          zIndex: widget.layout?.zIndex || 10,
          x: xMv,
          y: yMv,
        }}
      >
        <WidgetContainer
          title={widget.name}
          onTitleChange={(name) => renameWidget(widget.id, name)}
          hasSettings={widget.type === 'kanban' || widget.type === 'clock' || widget.type === 'checklist' || widget.type === 'epic_overview' || widget.type === 'task_list'}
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
          onDoubleClickHeader={handleHeaderDoubleClick}
        >
          {renderWidgetContent(widget, { width, height }, onWidgetConfigUpdate, getViewportCenter)}
        </WidgetContainer>

        {resizeConfig.canResize ? (
          <>
            <div
              className="absolute bottom-0 right-0 top-0 z-20 w-3 cursor-ew-resize"
              onPointerDown={startResize('right')}
              role="presentation"
            />
            <div
              className="absolute bottom-0 left-0 right-0 z-20 h-3 cursor-ns-resize"
              onPointerDown={startResize('bottom')}
              role="presentation"
            />
            <div
              className="absolute bottom-0 right-0 z-30 flex h-7 w-7 cursor-nwse-resize items-end justify-end p-1.5"
              onPointerDown={startResize('corner')}
              role="presentation"
            />
          </>
        ) : null}
      </motion.div>

      <WorkspaceOverlayLayerProvider zIndex={1500}>
        <AlertModal
          isOpen={isDeleteModalOpen}
          overlayScale={1}
          onClose={() => setIsDeleteModalOpen(false)}
          onConfirm={async () => {
            setIsDeleteModalOpen(false);
            cancelActivePointerInteractions();
            await archiveWidget(widget.id);
          }}
          title="Delete widget?"
          description={getWidgetDeleteDescription(widget)}
          confirmLabel="Delete widget"
          variant="danger"
          Icon={Trash2}
        />
      </WorkspaceOverlayLayerProvider>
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
