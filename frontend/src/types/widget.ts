// Ruta: /frontend/src/types/widget.ts

export type WidgetSize = 'SMALL' | 'MEDIUM' | 'LARGE';
export type WidgetType = 'notes' | 'kanban';

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex?: number;
}

export interface NotesWidgetConfig {
  content: string;
}

export interface KanbanTask {
  id: string;
  content: string;
  createdAt: string;
}

export interface KanbanColumn {
  id: string;
  title: string;
  taskIds: string[];
}

export interface KanbanWidgetConfig {
  version: 1;
  columnOrder: string[];
  columns: Record<string, KanbanColumn>;
  tasks: Record<string, KanbanTask>;
}

export interface WidgetInstance {
  id: string;
  type: WidgetType | string;
  name: string;
  config?: any;
  layout?: WidgetLayout; 
  
  // Opcional: si en el futuro quieres saber a qué workspace pertenece
  workspace_id?: string;
}
