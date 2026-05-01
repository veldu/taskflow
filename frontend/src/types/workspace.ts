import type { WidgetInstance } from './widget';
import type { WorkspacePage } from './page';

export interface Workspace {
  id: string;
  name: string;
  description?: string;
  is_pinned: boolean;
  updated_at: string;
  pages: WorkspacePage[];
  // Cada workspace tiene sus widgets (creados por IA / configurados por el usuario)
  widgets: WidgetInstance[];
}
