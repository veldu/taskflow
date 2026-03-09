import React, { useState, useEffect } from "react";
import { WorkspaceCanvas } from "./WorkspaceCanvas";
import { WorkspaceRenderer } from "./WorkspaceRenderer";
import { type WidgetInstance } from "../../types/widget";

interface WorkspaceViewProps {
  workspaceId: string;
}

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({ workspaceId }) => {
  const [widgets, setWidgets] = useState<WidgetInstance[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // 1. CARGA REAL DESDE SQLITE
  useEffect(() => {
    const fetchWorkspaceData = async () => {
      if (!workspaceId) return;
      
      setIsLoading(true);
      try {
        console.log(`Cargando widgets reales del workspace: ${workspaceId}`);
        const res = await fetch(`http://localhost:8000/api/workspaces/${workspaceId}`);
        
        if (!res.ok) throw new Error("Error obteniendo los datos del workspace");
        
        const data = await res.json();
        // El backend devuelve el workspace con su array de widgets
        setWidgets(data.widgets || []);
      } catch (error) {
        console.error("Fallo al cargar widgets:", error);
        setWidgets([]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchWorkspaceData();
  }, [workspaceId]);

  // 2. MUTACIÓN ATÓMICA (Ya funciona con IDs reales)
  const handleWidgetMove = async (widgetId: string, newX: number, newY: number) => {
    const targetWidget = widgets.find(w => w.id === widgetId);
    if (!targetWidget) return;

    const updatedLayout = {
      ...targetWidget.layout,
      x: newX,
      y: newY,
      w: targetWidget.layout?.w || 400,
      h: targetWidget.layout?.h || 500
    };

    // Optimistic UI
    setWidgets((prev) => 
      prev.map((w) => w.id === widgetId ? { ...w, layout: updatedLayout } : w)
    );

    // PATCH a la base de datos con el ID real (UUID)
    try {
      const response = await fetch(`http://localhost:8000/api/widgets/${widgetId}/layout`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ layout: updatedLayout }),
      });

      if (!response.ok) {
        console.error(`Fallo al guardar la posición en BD. Status: ${response.status}`);
      } else {
        console.log(`Posición guardada: Widget ${widgetId} en X:${newX}, Y:${newY}`);
      }
    } catch (error) {
      console.error("Error de conexión HTTP:", error);
    }
  };

  if (isLoading) {
    return (
      <div className="flex-1 w-full h-full flex items-center justify-center">
        <span className="text-slate-400 font-medium animate-pulse">Cargando lienzo...</span>
      </div>
    );
  }

  return (
    <WorkspaceCanvas>
      <WorkspaceRenderer 
        widgets={widgets} 
        onWidgetMove={handleWidgetMove} 
      />
    </WorkspaceCanvas>
  );
};