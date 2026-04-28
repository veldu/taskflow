import { useMemo } from 'react';
import { useCalendarStore } from '../../store/useCalendarStore';
import { useInitiativeStore } from '../../store/useInitiativeStore';
import { useTaskStore } from '../../store/useTaskStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { getWorkspaceEntitySearchResults, normalizeSearchValue } from './searchUtils';

export const useWorkspaceEntitySearch = (workspaceId: string | null, query: string, limit = 8) => {
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const tasksByWorkspace = useTaskStore((state) => state.tasksByWorkspace);
  const initiativesByWorkspace = useInitiativeStore((state) => state.initiativesByWorkspace);
  const eventLookupByWorkspace = useCalendarStore((state) => state.eventLookupByWorkspace);

  return useMemo(() => {
    if (!workspaceId) {
      return [];
    }

    const normalizedQuery = normalizeSearchValue(query);
    if (!normalizedQuery) {
      return [];
    }

    const widgets = workspaces.find((workspace) => workspace.id === workspaceId)?.widgets ?? [];
    const tasks = tasksByWorkspace[workspaceId] ?? [];
    const epics = initiativesByWorkspace[workspaceId] ?? [];
    const events = Object.values(eventLookupByWorkspace[workspaceId] ?? {});

    return getWorkspaceEntitySearchResults({
      workspaceId,
      widgets,
      tasks,
      epics,
      events,
      query,
      limit,
    });
  }, [eventLookupByWorkspace, initiativesByWorkspace, limit, query, tasksByWorkspace, workspaceId, workspaces]);
};
