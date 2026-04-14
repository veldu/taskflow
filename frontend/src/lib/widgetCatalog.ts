import { CalendarRange, Clock3, FileText, GitBranch, KanbanSquare, Layers, ListChecks, Rows3, Timer } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface WidgetDefinition {
  type: string;
  title: string;
  description: string;
  icon: LucideIcon;
  defaultWidth: number;
  defaultHeight: number;
  minWidth?: number;
  minHeight?: number;
  resizableAxes?: 'none' | 'both';
}

export const WIDGET_CATALOG: WidgetDefinition[] = [
  {
    type: 'notes',
    title: 'Notes',
    description: 'Take quick notes and jot down ideas.',
    icon: FileText,
    defaultWidth: 550,
    defaultHeight: 620,
    minWidth: 500,
    minHeight: 560,
    resizableAxes: 'both',
  },
  {
    type: 'kanban',
    title: 'Kanban',
    description: 'Organize tasks in flexible status columns.',
    icon: KanbanSquare,
    defaultWidth: 1205,
    defaultHeight: 760,
    minWidth: 910,
    minHeight: 760,
    resizableAxes: 'both',
  },
  {
    type: 'checklist',
    title: 'Checklist',
    description: 'Track small task lists with progress and quick completion states.',
    icon: ListChecks,
    defaultWidth: 440,
    defaultHeight: 580,
    minWidth: 440,
    minHeight: 580,
    resizableAxes: 'both',
  },
  {
    type: 'clock',
    title: 'Clock',
    description: 'Small timer widget with current time, countdown, stopwatch and pomodoro modes.',
    icon: Clock3,
    defaultWidth: 360,
    defaultHeight: 360,
    minWidth: 360,
    minHeight: 360,
    resizableAxes: 'both',
  },
  {
    type: 'task_list',
    title: 'Task List',
    description: 'Browse the same tasks in a compact list with quick state changes.',
    icon: Rows3,
    defaultWidth: 620,
    defaultHeight: 820,
    minWidth: 620,
    minHeight: 820,
    resizableAxes: 'both',
  },
  {
    type: 'tracker',
    title: 'Tracker',
    description: 'Focus on one active task, run a timer and log time quickly.',
    icon: Timer,
    defaultWidth: 350,
    defaultHeight: 350,
    minWidth: 350,
    minHeight: 350,
    resizableAxes: 'none',
  },
  {
    type: 'calendar',
    title: 'Calendar',
    description: 'Plan events, deadlines and tracked work in one temporal view.',
    icon: CalendarRange,
    defaultWidth: 1180,
    defaultHeight: 820,
    minWidth: 1180,
    minHeight: 820,
    resizableAxes: 'none',
  },
  {
    type: 'workflow_builder',
    title: 'Workflow Builder',
    description: 'Design reusable workflows and task types for the current workspace.',
    icon: GitBranch,
    defaultWidth: 1280,
    defaultHeight: 920,
    minWidth: 1280,
    minHeight: 920,
    resizableAxes: 'none',
  },
  {
    type: 'epic_overview',
    title: 'Epics',
    description: 'Track all epics and their progress at a glance.',
    icon: Layers,
    defaultWidth: 480,
    defaultHeight: 540,
    minWidth: 380,
    minHeight: 380,
    resizableAxes: 'both',
  },
];
