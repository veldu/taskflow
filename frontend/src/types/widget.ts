// Ruta: /frontend/src/types/widget.ts

export type WidgetSize = 'SMALL' | 'MEDIUM' | 'LARGE';
export type WidgetType = 'notes' | 'kanban';
export type RichTextHtml = string;

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex?: number;
}

export interface NotesWidgetConfig {
  // Persisted as TipTap-generated HTML.
  content: RichTextHtml;
  content_format: 'html';
}

export interface KanbanTaskTag {
  id: string;
  label: string;
  color: string;
}

export interface KanbanTaskEntity {
  id: string;
  workspace_id: string;
  board_widget_id: string;
  column_id: string;
  title: string;
  // Contract target: rich text HTML, even if some UI flows still need migration in later phases.
  description: RichTextHtml;
  due_date: string | null;
  tags: KanbanTaskTag[];
  position: number;
  created_at: string;
  updated_at: string;
}

export interface KanbanColumn {
  id: string;
  title: string;
}

export interface KanbanWidgetConfig {
  version: 2;
  columnOrder: string[];
  columns: Record<string, KanbanColumn>;
  tagCatalog: KanbanTaskTag[];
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
