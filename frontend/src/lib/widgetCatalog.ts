import { FileText, CheckSquare, Sparkles, Image as ImageIcon } from 'lucide-react';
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
  }
];