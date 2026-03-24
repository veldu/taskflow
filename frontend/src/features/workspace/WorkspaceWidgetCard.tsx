import React, { useEffect, useState } from 'react';
import { motion, useDragControls, useMotionValue } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import { AlertModal } from '../../components/ui/AlertModal';
import { WidgetContainer } from '../../components/ui/WidgetContainer';
import { useWidgetStore } from '../../store/useWidgetStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import type { WidgetInstance, WidgetLayout } from '../../types/widget';
import { ChecklistWidget, ChecklistWidgetSettings } from '../ChecklistWidget/ChecklistWidget';
import { ClockWidget, ClockWidgetSettings } from '../ClockWidget/ClockWidget';
import { KanbanWidget } from '../KanbanWidget/KanbanWidget';
import { NotesWidget } from '../NotesWidget/NotesWidget';
import { TaskListWidget } from '../TaskListWidget/TaskListWidget';
import { TrackerWidget } from '../TrackerWidget/TrackerWidget';

interface WorkspaceWidgetCardProps {
  widget: WidgetInstance;
  onWidgetMove?: (id: string, layout: WidgetLayout) => void;
  onWidgetConfigUpdate?: (id: string, newConfig: any) => void;
}

const renderWidgetContent = (
  widget: WidgetInstance,
  onWidgetConfigUpdate?: (id: string, newConfig: any) => void,
) => {
  if (widget.type === 'notes') {
    return (
      <NotesWidget
        widgetId={widget.id}
        content={widget.config?.content ?? ''}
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
        widgetId={widget.id}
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

  return null;
};

const renderWidgetSettings = (
  widget: WidgetInstance,
  onWidgetConfigUpdate?: (id: string, newConfig: any) => void,
) => {
  if (widget.type === 'kanban') {
    return (
      <KanbanWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
        renderSettings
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

export const WorkspaceWidgetCard: React.FC<WorkspaceWidgetCardProps> = ({
  widget,
  onWidgetMove,
  onWidgetConfigUpdate,
}) => {
  const controls = useDragControls();
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const setFocusedWidgetId = useWorkspaceUIStore((state) => state.setFocusedWidgetId);
  const archiveWidget = useWidgetStore((state) => state.archiveWidget);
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

  return (
    <>
      <motion.div
        key={widget.id}
        data-workspace-widget-root="true"
        drag
        dragControls={controls}
        dragListener={false}
        dragMomentum={false}
        dragElastic={0}
        dragPropagation={false}
        initial={false}
        onPointerDownCapture={() => setFocusedWidgetId(widget.id)}
        onDragEnd={() => {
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
          settingsContent={renderWidgetSettings(widget, onWidgetConfigUpdate)}
          settingsLabel="Widget settings"
          emptySettingsMessage="No settings available for the current widget mode."
          onClose={() => setIsDeleteModalOpen(true)}
          onPointerDownHeader={(event) => {
            event.stopPropagation();
            event.preventDefault();
            controls.start(event);
          }}
        >
          {renderWidgetContent(widget, onWidgetConfigUpdate)}
        </WidgetContainer>
      </motion.div>

      <AlertModal
        isOpen={isDeleteModalOpen}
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
