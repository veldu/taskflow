import { CalendarRange, Clock3, FileText, GitBranch, KanbanSquare, ListChecks, Rows3, Timer } from 'lucide-react';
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
    defaultHeight: 620
  },
  {
    type: 'kanban',
    title: 'Kanban',
    description: 'Organize tasks in flexible status columns.',
    icon: KanbanSquare,
    defaultWidth: 1100,
    defaultHeight: 760
  },
  {
    type: 'checklist',
    title: 'Checklist',
    description: 'Track small task lists with progress and quick completion states.',
    icon: ListChecks,
    defaultWidth: 500,
    defaultHeight: 620
  },
  {
    type: 'clock',
    title: 'Clock',
    description: 'Small timer widget with current time, countdown, stopwatch and pomodoro modes.',
    icon: Clock3,
    defaultWidth: 360,
    defaultHeight: 360
  },
  {
    type: 'task_list',
    title: 'Task List',
    description: 'Browse the same tasks in a compact list with quick state changes.',
    icon: Rows3,
    defaultWidth: 720,
    defaultHeight: 620
  },
  {
    type: 'tracker',
    title: 'Tracker',
    description: 'Focus on one active task, run a timer and log time quickly.',
    icon: Timer,
    defaultWidth: 420,
    defaultHeight: 615
  },
  {
    type: 'calendar',
    title: 'Calendar',
    description: 'Plan events, deadlines and tracked work in one temporal view.',
    icon: CalendarRange,
    defaultWidth: 1180,
    defaultHeight: 820,
  },
  {
    type: 'workflow_builder',
    title: 'Workflow Builder',
    description: 'Design reusable workflows and task types for the current workspace.',
    icon: GitBranch,
    defaultWidth: 1280,
    defaultHeight: 920,
  }
];
