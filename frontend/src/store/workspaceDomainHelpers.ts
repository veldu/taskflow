import type { Workspace } from '../types/workspace';
import type { WidgetInstance } from '../types/widget';

export const updateWidgetInWorkspaces = (
  workspaces: Workspace[],
  widgetId: string,
  updater: (widget: WidgetInstance) => WidgetInstance,
): Workspace[] => workspaces.map((workspace) => ({
  ...workspace,
  widgets: workspace.widgets.map((widget) => (widget.id === widgetId ? updater(widget) : widget)),
}));

export const appendWidgetToWorkspace = (
  workspaces: Workspace[],
  workspaceId: string,
  widget: WidgetInstance,
): Workspace[] => workspaces.map((workspace) => (
  workspace.id === workspaceId
    ? { ...workspace, widgets: [...workspace.widgets, widget] }
    : workspace
));

export const removeWidgetFromWorkspaces = (
  workspaces: Workspace[],
  widgetId: string,
): Workspace[] => workspaces.map((workspace) => ({
  ...workspace,
  widgets: workspace.widgets.filter((widget) => widget.id !== widgetId),
}));
