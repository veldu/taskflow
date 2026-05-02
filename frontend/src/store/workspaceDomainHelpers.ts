import type { Workspace } from '../types/workspace';
import type { WorkspacePage } from '../types/page';
import type { WidgetInstance } from '../types/widget';

export const updateWidgetInWorkspaces = (
  workspaces: Workspace[],
  widgetId: string,
  updater: (widget: WidgetInstance) => WidgetInstance,
): Workspace[] => {
  const workspaceIndex = workspaces.findIndex((workspace) => workspace.widgets.some((widget) => widget.id === widgetId));
  if (workspaceIndex === -1) {
    return workspaces;
  }

  const workspace = workspaces[workspaceIndex];
  const widgetIndex = workspace.widgets.findIndex((widget) => widget.id === widgetId);
  if (widgetIndex === -1) {
    return workspaces;
  }

  const currentWidget = workspace.widgets[widgetIndex];
  const nextWidget = updater(currentWidget);
  if (nextWidget === currentWidget) {
    return workspaces;
  }

  const nextWidgets = [...workspace.widgets];
  nextWidgets[widgetIndex] = nextWidget;

  const nextWorkspaces = [...workspaces];
  nextWorkspaces[workspaceIndex] = {
    ...workspace,
    widgets: nextWidgets,
  };

  return nextWorkspaces;
};

export const appendWidgetToWorkspace = (
  workspaces: Workspace[],
  workspaceId: string,
  widget: WidgetInstance,
): Workspace[] => workspaces.map((workspace) => (
  workspace.id === workspaceId
    ? { ...workspace, widgets: [...workspace.widgets, widget] }
    : workspace
));

export const updatePageInWorkspaces = (
  workspaces: Workspace[],
  pageId: string,
  updater: (page: WorkspacePage) => WorkspacePage,
): Workspace[] => {
  const workspaceIndex = workspaces.findIndex((workspace) => workspace.pages.some((page) => page.id === pageId));
  if (workspaceIndex === -1) {
    return workspaces;
  }

  const workspace = workspaces[workspaceIndex];
  const pageIndex = workspace.pages.findIndex((page) => page.id === pageId);
  if (pageIndex === -1) {
    return workspaces;
  }

  const currentPage = workspace.pages[pageIndex];
  const nextPage = updater(currentPage);
  if (nextPage === currentPage) {
    return workspaces;
  }

  const nextPages = [...workspace.pages];
  nextPages[pageIndex] = nextPage;

  const nextWorkspaces = [...workspaces];
  nextWorkspaces[workspaceIndex] = {
    ...workspace,
    pages: nextPages,
  };

  return nextWorkspaces;
};

export const removeWidgetFromWorkspaces = (
  workspaces: Workspace[],
  widgetId: string,
): Workspace[] => {
  const workspaceIndex = workspaces.findIndex((workspace) => workspace.widgets.some((widget) => widget.id === widgetId));
  if (workspaceIndex === -1) {
    return workspaces;
  }

  const workspace = workspaces[workspaceIndex];
  const nextWidgets = workspace.widgets.filter((widget) => widget.id !== widgetId);
  if (nextWidgets.length === workspace.widgets.length) {
    return workspaces;
  }

  const nextWorkspaces = [...workspaces];
  nextWorkspaces[workspaceIndex] = {
    ...workspace,
    widgets: nextWidgets,
  };

  return nextWorkspaces;
};
