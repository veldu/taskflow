// Ruta: /frontend/src/features/workspace/WorkspaceRenderer.tsx
import React from 'react';
import { motion } from 'framer-motion';
import { WidgetContainer } from '../../components/ui/WidgetContainer';
import { type WidgetInstance } from '../../types/widget';

interface WorkspaceRendererProps {
  widgets: WidgetInstance[];
  onWidgetMove?: (id: string, newX: number, newY: number) => void; 
}

export const WorkspaceRenderer: React.FC<WorkspaceRendererProps> = ({ widgets, onWidgetMove }) => {
  return (
    <>
      {widgets.map((w) => {
        const x = w.layout?.x || 0;
        const y = w.layout?.y || 0;
        const width = w.layout?.w || 400;
        const height = w.layout?.h || 500;

        return (
          <motion.div 
            key={w.id} 
            // 1. Activamos el drag
            drag 
            // 2. Evitamos que siga deslizándose al soltar (como el hielo)
            dragMomentum={false} 
            // 3. Posicionamiento animado por hardware
            initial={{ x, y }}
            animate={{ x, y }}
            // 4. Capturamos la nueva posición al soltar el ratón
            onDragEnd={(event, info) => {
              if (onWidgetMove) {
                // info.offset es la distancia que el usuario ha arrastrado en este movimiento
                onWidgetMove(w.id, x + info.offset.x, y + info.offset.y);
              }
            }}
            style={{
              position: 'absolute',
              width,
              height,
              zIndex: w.layout?.zIndex || 10,
            }}
          >
            <WidgetContainer 
              title={w.title} 
              onClose={() => console.log("Cerrar widget:", w.id)}
            >
               {/* RENDERIZADO DINÁMICO */}
               {w.type === 'kanban' && <div className="p-4">[Componente Kanban]</div>}
               {w.type === 'notes' && <div className="p-4">[Componente Editor]</div>}
            </WidgetContainer>
          </motion.div>
        );
      })}
    </>
  );
};