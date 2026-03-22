// Ruta: /frontend/src/features/workspace/WorkspaceRenderer.tsx
import React, { useEffect, useState } from 'react';
import { motion, useDragControls, useMotionValue } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import { WidgetContainer } from '../../components/ui/WidgetContainer';
import { AlertModal } from '../../components/ui/AlertModal';
import type { WidgetInstance, WidgetLayout } from '../../types/widget';
import { NotesWidget } from '../NotesWidget/NotesWidget';
import { KanbanWidget } from '../KanbanWidget/KanbanWidget';
import { ChecklistWidget } from '../ChecklistWidget/ChecklistWidget';
import { ClockWidget } from '../ClockWidget/ClockWidget';
import { useWidgetStore } from '../../store/useWidgetStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';

interface WorkspaceRendererProps {
  widgets: WidgetInstance[];
  onWidgetMove?: (id: string, layout: WidgetLayout) => void;
  onWidgetConfigUpdate?: (id: string, newConfig: any) => void;
}

// 1. CREAMOS UN SUBCOMPONENTE PARA CONTROLAR CADA WIDGET INDIVIDUALMENTE
const DraggableWidget = ({ widget, onWidgetMove, onWidgetConfigUpdate }: { widget: WidgetInstance, onWidgetMove?: any, onWidgetConfigUpdate?: (id: string, newConfig: any) => void }) => {
  // Inicializamos el controlador de arrastre de Framer Motion
  const controls = useDragControls();
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const setFocusedWidgetId = useWorkspaceUIStore((state) => state.setFocusedWidgetId);
  const archiveWidget = useWidgetStore((state) => state.archiveWidget);

  const x = widget.layout?.x ?? 0;
  const y = widget.layout?.y ?? 0;
  const width = widget.layout?.w ?? 400;
  const height = widget.layout?.h ?? 500;

  const xMv = useMotionValue(x);
  const yMv = useMotionValue(y);

  // Sincronizamos la posición cuando la prop cambia (p.ej. carga inicial o actualización remota)
  useEffect(() => {
    xMv.set(x);
    yMv.set(y);
  }, [x, y, xMv, yMv]);

  return (
    <>
      <motion.div
        key={widget.id}
        drag
        dragControls={controls} // Conectamos el controlador
        dragListener={false}    // Desactivamos el arrastre por defecto (ahora solo funciona si el controlador lo ordena)
        dragMomentum={false}
        dragElastic={0.1}
        dragPropagation={false}
        initial={false}
        onPointerDownCapture={() => setFocusedWidgetId(widget.id)}
        onDragEnd={(_event, info) => {
          if (onWidgetMove) {
            const newLayout: WidgetLayout = {
              x: x + info.offset.x,
              y: y + info.offset.y,
              w: widget.layout?.w ?? width,
              h: widget.layout?.h ?? height,
              zIndex: widget.layout?.zIndex ?? 10,
            };
            onWidgetMove(widget.id, newLayout);
          }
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
          onClose={() => setIsDeleteModalOpen(true)}
          // Le mandamos la orden de iniciar el arrastre SOLO cuando se clica el header
          onPointerDownHeader={(e) => {
            e.stopPropagation();
            e.preventDefault();
            controls.start(e);
          }}
        >
          {widget.type === 'notes' && (
            <NotesWidget
              widgetId={widget.id}
              content={widget.config?.content ?? ""}
              onContentChange={(content) => onWidgetConfigUpdate?.(widget.id, { content })}
            />
          )}
          {widget.type === 'kanban' && (
            <KanbanWidget
              widgetId={widget.id}
              config={widget.config}
              onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
            />
          )}
          {widget.type === 'checklist' && (
            <ChecklistWidget
              widgetId={widget.id}
              config={widget.config}
              onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
            />
          )}
          {widget.type === 'clock' && (
            <ClockWidget
              widgetId={widget.id}
              config={widget.config}
              onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
            />
          )}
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

// 2. EL RENDERIZADOR PRINCIPAL SIMPLEMENTE HACE EL MAP
export const WorkspaceRenderer: React.FC<WorkspaceRendererProps> = ({ widgets, onWidgetMove, onWidgetConfigUpdate }) => {
  return (
    <>
      {widgets.map((widget) => (
        <DraggableWidget
          key={widget.id}
          widget={widget}
          onWidgetMove={onWidgetMove}
          onWidgetConfigUpdate={onWidgetConfigUpdate}
        />
      ))}
    </>
  );
};
