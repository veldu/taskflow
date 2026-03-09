// Ruta: /frontend/src/features/workspace/WorkspaceRenderer.tsx
import React from 'react';
import { motion } from 'framer-motion';
import { WidgetContainer } from '../../components/ui/WidgetContainer';
import { type WidgetInstance } from '../../types/widget';
import { NotesWidget } from '../NotesWidget/NotesWidget';

interface WorkspaceRendererProps {
  widgets: WidgetInstance[];
  onWidgetMove?: (id: string, newX: number, newY: number) => void; 
}

export const WorkspaceRenderer: React.FC<WorkspaceRendererProps> = ({ widgets, onWidgetMove }) => {
  return (
    <>
      {widgets.map((widget) => {
        // Valores por defecto para evitar sustos si el layout viene incompleto
        const x = widget.layout?.x ?? 0;
        const y = widget.layout?.y ?? 0;
        const width = widget.layout?.w ?? 400;
        const height = widget.layout?.h ?? 500;

        return (
          <motion.div 
            key={widget.id} 
            drag 
            dragMomentum={false} 
            // Usamos dragElastic para que se sienta "orgánico" al llegar a los bordes
            dragElastic={0.1}
            initial={false} // Evita animaciones raras al montar el componente
            animate={{ x, y }}
            onDragEnd={(_event, info) => {
              if (onWidgetMove) {
                // info.offset es la distancia total recorrida desde que empezó el drag
                onWidgetMove(widget.id, x + info.offset.x, y + info.offset.y);
              }
            }}
            // Clase para que el cursor cambie solo en el header (definido en WidgetContainer)
            dragListener={false} 
            dragControls={undefined} // En el futuro podemos usar esto para arrastrar solo desde el header
            style={{
              position: 'absolute',
              width,
              height,
              zIndex: widget.layout?.zIndex || 10,
            }}
          >
            <WidgetContainer 
              title={widget.name} // Cambiado widget.title por widget.name para ser fiel a tu modelo
              onClose={() => console.log("Cerrar widget:", widget.id)}
            >
               {/* RENDERIZADO DINÁMICO: Corregido de 'widget' a 'w' */}
               {widget.type === 'notes' && (
                <NotesWidget 
                  widgetId={widget.id} 
                  initialContent={widget.config?.content || ""} 
                />
              )}
              
              {/* Aquí irán apareciendo el resto de widgets */}
            </WidgetContainer>
          </motion.div>
        );
      })}
    </>
  );
};