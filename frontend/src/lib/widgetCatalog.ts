import { FileText, KanbanSquare } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface WidgetDefinition {
  type: string;
  title: string;
  description: string;
  icon: LucideIcon;
  defaultWidth: number;
  defaultHeight: number;
}

export const WIDGET_CATALOG: WidgetDefinition[] = [
  {
    type: 'notes',
    title: 'Notes',
    description: 'Take quick notes and jot down ideas.',
    icon: FileText,
    defaultWidth: 550,
    defaultHeight: 600
  },
  {
    type: 'kanban',
    title: 'Kanban',
    description: 'Organize tasks in flexible status columns.',
    icon: KanbanSquare,
    defaultWidth: 900,
    defaultHeight: 620
  }
];
