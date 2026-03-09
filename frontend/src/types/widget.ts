export type WidgetSize = 'SMALL' | 'MEDIUM' | 'LARGE';

export interface WidgetInstance {
  id: string;
  type: string;
  title: string;
  defaultSize: WidgetSize;
  data?: any;
  layout?: WidgetLayout;
}
export interface WidgetLayout {
  x: number;
  y: number;
  w: number;
  h: number;
  zIndex?: number; // <-- Añadido como opcional
}