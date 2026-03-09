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
    title: 'Notas Rápidas',
    description: 'Un bloc de notas minimalista con autoguardado para apuntes.',
    icon: FileText,
    defaultWidth: 550,
    defaultHeight: 600
  }
];