import { useCallback, useMemo } from 'react';
import { useCalendarStore } from '../../store/useCalendarStore';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { useTaskStore } from '../../store/useTaskStore';
import { useWidgetStore } from '../../store/useWidgetStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import type { InternalReferenceChipPayload } from '../../types/internalReference';
import { findCalendarNavigationWidget, findEpicNavigationWidget, findTaskNavigationWidget } from './navigationUtils';

export const useWorkspaceReferenceNavigator = () => {
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const tasksByWorkspace = useTaskStore((state) => state.tasksByWorkspace);
  const initiativesByWorkspace = useInitiativeStore((state) => state.initiativesByWorkspace);
  const eventLookupByWorkspace = useCalendarStore((state) => state.eventLookupByWorkspace);
  const deletedEventIdsByWorkspace = useCalendarStore((state) => state.deletedEventIdsByWorkspace);
  const restoreMinimizedWidget = useWidgetStore((state) => state.restoreMinimizedWidget);
  const bringWidgetToFront = useWidgetStore((state) => state.bringWidgetToFront);
  const setFocusedWidgetId = useWorkspaceUIStore((state) => state.setFocusedWidgetId);
  const setViewportTargetWidgetId = useWorkspaceUIStore((state) => state.setViewportTargetWidgetId);
  const setActivePage = useWorkspaceUIStore((state) => state.setActivePage);
  const registerOpenedPage = useWorkspaceUIStore((state) => state.registerOpenedPage);
  const openTaskDetails = useWorkspaceUIStore((state) => state.openTaskDetails);
  const openEpicEditModal = useWorkspaceUIStore((state) => state.openEpicEditModal);
  const setTaskSearchQuery = useWorkspaceUIStore((state) => state.setTaskSearchQuery);
  const requestCalendarEventDeepLink = useWorkspaceUIStore((state) => state.requestCalendarEventDeepLink);

  const workspacesById = useMemo(
    () => new Map(workspaces.map((workspace) => [workspace.id, workspace])),
    [workspaces],
  );

  const focusWidget = useCallback(async (
    workspaceId: string,
    widgetId: string,
    pageId?: string | null,
    minimized?: boolean | null,
  ) => {
    if (pageId) {
      setActivePage(workspaceId, pageId);
      registerOpenedPage(workspaceId, pageId);
    }

    if (minimized) {
      await restoreMinimizedWidget(widgetId);
    } else {
      setFocusedWidgetId(widgetId);
      await bringWidgetToFront(widgetId);
    }

    setViewportTargetWidgetId(widgetId);
  }, [bringWidgetToFront, registerOpenedPage, restoreMinimizedWidget, setActivePage, setFocusedWidgetId, setViewportTargetWidgetId]);

  const isReferenceUnavailable = useCallback((reference: InternalReferenceChipPayload) => {
    const workspace = workspacesById.get(reference.workspaceId);
    if (!workspace) {
      return true;
    }

    if (reference.targetKind === 'widget') {
      return !workspace.widgets.some((widget) => widget.id === reference.targetId);
    }

    if (reference.targetKind === 'task') {
      return !(tasksByWorkspace[reference.workspaceId] ?? []).some((task) => task.id === reference.targetId);
    }

    if (reference.targetKind === 'epic') {
      return !(initiativesByWorkspace[reference.workspaceId] ?? []).some((epic) => epic.id === reference.targetId);
    }

    return Boolean(deletedEventIdsByWorkspace[reference.workspaceId]?.[reference.targetId]);
  }, [deletedEventIdsByWorkspace, initiativesByWorkspace, tasksByWorkspace, workspacesById]);

  const navigateToReference = useCallback(async (
    reference: InternalReferenceChipPayload,
    options?: { revealTaskInList?: boolean; onBeforeNavigate?: () => void },
  ) => {
    const workspace = workspacesById.get(reference.workspaceId);
    if (!workspace) {
      return false;
    }

    if (reference.targetKind === 'widget') {
      const widget = workspace.widgets.find((item) => item.id === reference.targetId);
      if (!widget) {
        return false;
      }

      options?.onBeforeNavigate?.();
      await focusWidget(reference.workspaceId, widget.id, widget.page_id, widget.layout?.minimized);
      return true;
    }

    if (reference.targetKind === 'task') {
      const task = (tasksByWorkspace[reference.workspaceId] ?? []).find((item) => item.id === reference.targetId);
      if (!task) {
        return false;
      }

      options?.onBeforeNavigate?.();
      const navigationWidget = findTaskNavigationWidget(task, workspace.widgets);
      if (navigationWidget) {
        await focusWidget(reference.workspaceId, navigationWidget.id, navigationWidget.page_id, navigationWidget.layout?.minimized);
        if (navigationWidget.type === 'task_list' && options?.revealTaskInList) {
          setTaskSearchQuery(task.title);
        }
      }

      openTaskDetails(task.id);
      return true;
    }

    if (reference.targetKind === 'epic') {
      const epic = (initiativesByWorkspace[reference.workspaceId] ?? []).find((item) => item.id === reference.targetId);
      if (!epic) {
        return false;
      }

      options?.onBeforeNavigate?.();
      const navigationWidget = findEpicNavigationWidget(workspace.widgets);
      if (navigationWidget) {
        await focusWidget(reference.workspaceId, navigationWidget.id, navigationWidget.page_id, navigationWidget.layout?.minimized);
      }

      openEpicEditModal(epic.id);
      return true;
    }

    const deletedMap = deletedEventIdsByWorkspace[reference.workspaceId] ?? {};
    if (deletedMap[reference.targetId]) {
      return false;
    }

    const event = eventLookupByWorkspace[reference.workspaceId]?.[reference.targetId];
    if (!event) {
      return false;
    }

    const navigationWidget = findCalendarNavigationWidget(workspace.widgets);
    if (!navigationWidget) {
      return false;
    }

    options?.onBeforeNavigate?.();
    await focusWidget(reference.workspaceId, navigationWidget.id, navigationWidget.page_id, navigationWidget.layout?.minimized);
    requestCalendarEventDeepLink({
      eventId: event.id,
      preferredWidgetId: navigationWidget.id,
    });
    return true;
  }, [
    deletedEventIdsByWorkspace,
    eventLookupByWorkspace,
    focusWidget,
    initiativesByWorkspace,
    openEpicEditModal,
    openTaskDetails,
    requestCalendarEventDeepLink,
    setTaskSearchQuery,
    tasksByWorkspace,
    workspacesById,
  ]);

  return {
    isReferenceUnavailable,
    navigateToReference,
  };
};
