import React from 'react';
import { WidgetContainer } from '../../components/ui/WidgetContainer';
import { type WidgetInstance } from '../../types/widget';

interface SmartGridProps {
  widgets: WidgetInstance[];
  onLayoutChange?: (layout: any[]) => void;
}

export const SmartGrid: React.FC<SmartGridProps> = ({ widgets }) => {
  return (
    // Contenedor principal con CSS Grid
    <div className="mx-auto w-[1400px] p-4">
      <div className="grid grid-cols-12 gap-4">
        
        {widgets.map((w) => {
          // Asignamos un ancho en columnas (col-span) según el tamaño
          const colSpan = 
            w.defaultSize === 'LARGE' ? 'col-span-12' : 
            w.defaultSize === 'MEDIUM' ? 'col-span-6' : 'col-span-3';

          return (
            <div key={w.id} className={`${colSpan} min-h-[200px]`}>
              <WidgetContainer 
                title={w.title}
                onClose={() => console.log("Cerrar", w.id)}
              >
                <div className="p-4 text-slate-600">
                  <p className="font-bold">{w.type}</p>
                  <p className="text-sm">Tamaño: {w.defaultSize}</p>
                </div>
              </WidgetContainer>
            </div>
          );
        })}

      </div>
    </div>
  );
};