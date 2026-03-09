import type { WidgetInstance } from './widget';

export interface Workspace {
  id: string;
  name: string;
  description?: string;
  is_pinned: boolean;
  // Cada workspace tiene sus widgets (creados por IA / configurados por el usuario)
  widgets: WidgetInstance[];
}
