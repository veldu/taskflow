import React from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  Briefcase,
  Bug,
  CircleDollarSign,
  Code2,
  FileText,
  Flag,
  FlaskConical,
  GraduationCap,
  HeartPulse,
  LayoutGrid,
  Megaphone,
  Palette,
  Rocket,
  ShieldCheck,
  ShoppingCart,
  Square,
  Wrench,
} from 'lucide-react';

export type TaskTypeIconOption = {
  id: string;
  label: string;
  Icon: LucideIcon;
};

export const TASK_TYPE_ICON_OPTIONS: TaskTypeIconOption[] = [
  { id: 'square', label: 'Generic', Icon: Square },
  { id: 'briefcase', label: 'Work', Icon: Briefcase },
  { id: 'bug', label: 'Bug', Icon: Bug },
  { id: 'code2', label: 'Development', Icon: Code2 },
  { id: 'file-text', label: 'Docs', Icon: FileText },
  { id: 'flag', label: 'Priority', Icon: Flag },
  { id: 'flask-conical', label: 'Research', Icon: FlaskConical },
  { id: 'graduation-cap', label: 'Learning', Icon: GraduationCap },
  { id: 'heart-pulse', label: 'Health', Icon: HeartPulse },
  { id: 'layout-grid', label: 'Operations', Icon: LayoutGrid },
  { id: 'megaphone', label: 'Marketing', Icon: Megaphone },
  { id: 'palette', label: 'Design', Icon: Palette },
  { id: 'rocket', label: 'Launch', Icon: Rocket },
  { id: 'shield-check', label: 'Quality', Icon: ShieldCheck },
  { id: 'shopping-cart', label: 'Sales', Icon: ShoppingCart },
  { id: 'circle-dollar-sign', label: 'Finance', Icon: CircleDollarSign },
  { id: 'wrench', label: 'Maintenance', Icon: Wrench },
];

const TASK_TYPE_ICON_MAP = new Map(TASK_TYPE_ICON_OPTIONS.map((option) => [option.id, option]));

export const getTaskTypeIconOption = (iconId: string): TaskTypeIconOption =>
  TASK_TYPE_ICON_MAP.get(iconId.trim()) ?? TASK_TYPE_ICON_MAP.get('square')!;

interface TaskTypeIconProps {
  iconId: string;
  size?: number;
  strokeWidth?: number;
  className?: string;
}

export const TaskTypeIcon: React.FC<TaskTypeIconProps> = ({
  iconId,
  size = 16,
  strokeWidth = 2.2,
  className,
}) => {
  const { Icon } = getTaskTypeIconOption(iconId);
  return <Icon size={size} strokeWidth={strokeWidth} className={className} />;
};
