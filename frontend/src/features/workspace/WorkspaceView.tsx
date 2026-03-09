// Ruta: /frontend/src/features/workspace/WorkspaceView.tsx

import React, { useState, useEffect } from "react";
import { WorkspaceCanvas } from "./WorkspaceCanvas";
import { WorkspaceRenderer } from "./WorkspaceRenderer";
import { type WidgetInstance } from "../../types/widget";

interface WorkspaceViewProps {
  workspaceId: string;
}

// MOCK: Simulamos lo que devolvería GET /api/workspaces/{id}
const MOCK_WIDGETS: WidgetInstance[] = [
  {
    id: "wdg_001",
    title: "MVP TaskFlow",
    type: "kanban",
    defaultSize: "LARGE",
    layout: { x: 2000, y: 2000, w: 800, h: 600, zIndex: 10 },
  },
  {
    id: "wdg_002",
    title: "Apuntes de Arquitectura",
    type: "notes",
    defaultSize: "SMALL",
    layout: { x: 2850, y: 2000, w: 500, h: 600, zIndex: 10 },
  }
];

export const WorkspaceView: React.FC<WorkspaceViewProps> = ({ workspaceId }) => {
  // Estado local para los widgets (Optimistic UI)
  const [widgets, setWidgets] = useState<WidgetInstance[]>([]);

  // Efecto temporal para simular la carga inicial (aquí irá React Query)
  useEffect(() => {
    // Al cambiar de workspace, simulamos que cargamos sus datos
    console.log(`Cargando datos del workspace: ${workspaceId}`);
    setWidgets(MOCK_WIDGETS); // En el futuro: setWidgets(data.widgets)
  }, [workspaceId]);

  // Lógica de Mutación y Optimistic UI
  const handleWidgetMove = async (widgetId: string, newX: number, newY: number) => {
    // 1. Encontrar el widget que se mueve
    const targetWidget = widgets.find(w => w.id === widgetId);
    if (!targetWidget) return;

    const updatedLayout = {
      ...targetWidget.layout,
      x: newX,
      y: newY,
      w: targetWidget.layout?.w || 400,
      h: targetWidget.layout?.h || 500
    };

    // 2. OPTIMISTIC UI: Actualizamos React al instante
    setWidgets((prev) => 
      prev.map((w) => w.id === widgetId ? { ...w, layout: updatedLayout } : w)
    );

    // 3. MUTACIÓN ATÓMICA (Backend)
    // Usamos la ruta sin /v1/ como me indicaste
    try {
      const response = await fetch(`http://localhost:8000/api/widgets/${widgetId}/layout`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ layout: updatedLayout }),
      });

      if (!response.ok) {
        console.error("Fallo al guardar la posición en la BD");
        // Lógica futura: Rollback visual si el servidor falla
      } else {
        console.log(`Posición de ${widgetId} guardada en BD: X:${newX}, Y:${newY}`);
      }
    } catch (error) {
      console.error("Error de conexión HTTP:", error);
    }
  };

  return (
    <WorkspaceCanvas>
      {/* Delegamos el renderizado y el arrastre al WorkspaceRenderer */}
      <WorkspaceRenderer 
        widgets={widgets} 
        onWidgetMove={handleWidgetMove} 
      />
    </WorkspaceCanvas>
  );
};