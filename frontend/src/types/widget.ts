// Ruta: /frontend/src/types/widget.ts

export type WidgetSize = 'SMALL' | 'MEDIUM' | 'LARGE';

export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex?: number;
}

export interface WidgetInstance {
  id: string;
  type: string;
  name: string;
  config?: any;
  layout?: WidgetLayout; 
  
  // Opcional: si en el futuro quieres saber a qué workspace pertenece
  workspace_id?: string;
}