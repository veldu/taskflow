import { ChecklistWidget } from '../ChecklistWidget/ChecklistWidget';
import { EpicWidget } from '../epics/EpicWidget';
import { CalendarWidget } from '../CalendarWidget/CalendarWidget';
import { ClockWidget } from '../ClockWidget/ClockWidget';
import { KanbanWidget } from '../KanbanWidget/KanbanWidget';
import { NotesWidget } from '../NotesWidget/NotesWidget';
import { TaskListWidget } from '../TaskListWidget/TaskListWidget';
import { TrackerWidget } from '../TrackerWidget/TrackerWidget';
import { WorkflowBuilderWidget } from '../workflows/WorkflowBuilderWidget';
import type { WidgetConfigUpdate, WidgetInstance } from '../../types/widget';

const getWidgetConfigRecord = (config: WidgetInstance['config']): Record<string, unknown> =>
  config && typeof config === 'object' ? { ...config } : {};

interface RenderWorkspaceWidgetContentOptions {
  widget: WidgetInstance;
  widgetSize: { width: number; height: number };
  onWidgetConfigUpdate?: (id: string, newConfig: WidgetConfigUpdate) => void;
  getViewportCenter?: () => { x: number; y: number } | null;
  notesEditable?: boolean;
}

export const renderWorkspaceWidgetContent = ({
  widget,
  widgetSize,
  onWidgetConfigUpdate,
  getViewportCenter,
  notesEditable = true,
}: RenderWorkspaceWidgetContentOptions) => {
  if (widget.type === 'notes') {
    const widgetConfig = getWidgetConfigRecord(widget.config);
    return (
      <NotesWidget
        widgetId={widget.id}
        content={typeof widgetConfig.content === 'string' ? widgetConfig.content : ''}
        editable={notesEditable}
        onContentChange={(content) => onWidgetConfigUpdate?.(widget.id, { content })}
      />
    );
  }

  if (widget.type === 'kanban') {
    return (
      <KanbanWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
        getViewportCenter={getViewportCenter}
      />
    );
  }

  if (widget.type === 'checklist') {
    return (
      <ChecklistWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  if (widget.type === 'clock') {
    return (
      <ClockWidget
        widgetId={widget.id}
        config={widget.config}
        widgetWidth={widgetSize.width}
        widgetHeight={widgetSize.height}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  if (widget.type === 'task_list') {
    return (
      <TaskListWidget
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  if (widget.type === 'tracker') {
    return (
      <TrackerWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  if (widget.type === 'calendar') {
    return (
      <CalendarWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(nextConfig) => onWidgetConfigUpdate?.(widget.id, nextConfig)}
      />
    );
  }

  if (widget.type === 'workflow_builder') {
    return (
      <WorkflowBuilderWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  if (widget.type === 'epic_overview') {
    return (
      <EpicWidget
        widgetId={widget.id}
        config={widget.config}
        onConfigChange={(config) => onWidgetConfigUpdate?.(widget.id, config)}
      />
    );
  }

  return null;
};
