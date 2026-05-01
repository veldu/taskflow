// Ruta: /frontend/src/features/workspace/WorkspaceView.tsx

import React, { useEffect, useMemo } from "react";
import { MinimizedWidgetRail } from "./MinimizedWidgetRail";
import { WorkspaceCanvas } from "./WorkspaceCanvas";
import { WorkspaceRenderer } from "./WorkspaceRenderer";
import { DocumentPageSurface } from "./DocumentPageSurface";
import { PageTabs } from "./PageTabs";
import { useWorkspaceStore } from "../../store/useWorkspaceStore";
import { useTaskStore } from "../../store/useTaskStore";
import { useTaskTypeStore } from "../../store/useTaskTypeStore";
import { useWorkspaceUIStore } from "../../store/useWorkspaceUIStore";
import { useWidgetStore } from "../../store/useWidgetStore";
import { useWorkflowStore } from "../../store/useWorkflowStore";
import { getInitialWorkspacePage, getOrderedWorkspacePages } from "../../store/workspaceStoreUtils";
import type { WidgetInstance } from "../../types/widget";

interface WorkspaceViewProps {
  onViewportCenterChange?: (center: { x: number; y: number }) => void;
  getViewportCenter?: () => { x: number; y: number } | null;
}

const EMPTY_WIDGETS: WidgetInstance[] = [];
const EMPTY_PAGE_IDS: string[] = [];

const WorkspaceViewComponent: React.FC<WorkspaceViewProps> = ({ onViewportCenterChange, getViewportCenter }) => {
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const activePageIdByWorkspace = useWorkspaceUIStore((state) => state.activePageIdByWorkspace);
  const openedPageIdsByWorkspace = useWorkspaceUIStore((state) => state.openedPageIdsByWorkspace);
  const setActivePage = useWorkspaceUIStore((state) => state.setActivePage);
  const registerOpenedPage = useWorkspaceUIStore((state) => state.registerOpenedPage);
  const activeWorkspace = useMemo(() => (
    activeWorkspaceId
      ? workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null
      : null
  ), [activeWorkspaceId, workspaces]);
  const activePageId = activeWorkspaceId ? activePageIdByWorkspace[activeWorkspaceId] ?? null : null;
  const openedPageIds = activeWorkspaceId ? openedPageIdsByWorkspace[activeWorkspaceId] ?? EMPTY_PAGE_IDS : EMPTY_PAGE_IDS;
  const orderedPages = getOrderedWorkspacePages(activeWorkspace);
  const activePage = orderedPages.find((page) => page.id === activePageId) ?? getInitialWorkspacePage(activeWorkspace);
  const openedPages = useMemo(() => (
    openedPageIds
      .map((pageId) => orderedPages.find((page) => page.id === pageId) ?? null)
      .filter((page): page is NonNullable<typeof page> => page !== null)
  ), [openedPageIds, orderedPages]);
  const workspaceWidgets = activeWorkspace?.widgets ?? EMPTY_WIDGETS;
  const widgets = useMemo(() => (
    activePageId
      ? workspaceWidgets.filter((widget) => widget.page_id === activePageId)
      : EMPTY_WIDGETS
  ), [activePageId, workspaceWidgets]);

  const moveWidget = useWidgetStore((state) => state.moveWidget);
  const minimizeWidget = useWidgetStore((state) => state.minimizeWidget);
  const restoreMinimizedWidget = useWidgetStore((state) => state.restoreMinimizedWidget);
  const updateWidgetConfig = useWidgetStore((state) => state.updateWidgetConfig);
  const loadWorkspaceTasks = useTaskStore((state) => state.loadWorkspaceTasks);
  const loadWorkspaceTaskTypes = useTaskTypeStore((state) => state.loadWorkspaceTaskTypes);
  const loadWorkspaceWorkflows = useWorkflowStore((state) => state.loadWorkspaceWorkflows);

  useEffect(() => {
    if (!activeWorkspaceId) {
      return;
    }
    void loadWorkspaceTasks(activeWorkspaceId);
    void loadWorkspaceTaskTypes(activeWorkspaceId);
    void loadWorkspaceWorkflows(activeWorkspaceId);
  }, [activeWorkspaceId, loadWorkspaceTaskTypes, loadWorkspaceTasks, loadWorkspaceWorkflows]);

  useEffect(() => {
    if (!activeWorkspaceId || !activePage) {
      return;
    }

    if (activePage.id !== activePageId) {
      setActivePage(activeWorkspaceId, activePage.id);
    }
  }, [activePage, activePageId, activeWorkspaceId, setActivePage]);

  useEffect(() => {
    if (!activeWorkspaceId || !activePage) {
      return;
    }

    if (openedPageIds[0] === activePage.id) {
      return;
    }

    registerOpenedPage(activeWorkspaceId, activePage.id);
  }, [activePage, activeWorkspaceId, openedPageIds, registerOpenedPage]);

  if (!activeWorkspaceId) return null;


  return (
    <div className="relative h-full w-full">
      <PageTabs
        pages={openedPages.length > 0 ? openedPages : orderedPages.slice(0, 1)}
        activePageId={activePage?.id ?? null}
        onSelectPage={(pageId) => {
          setActivePage(activeWorkspaceId, pageId);
          registerOpenedPage(activeWorkspaceId, pageId);
        }}
      />
      {activePage?.kind === 'document' ? (
        <DocumentPageSurface page={activePage} />
      ) : (
        <>
          <WorkspaceCanvas onViewportCenterChange={onViewportCenterChange}>
            <WorkspaceRenderer 
              widgets={widgets}
              onWidgetMove={moveWidget}
              onWidgetConfigUpdate={updateWidgetConfig}
              onWidgetMinimize={minimizeWidget}
              getViewportCenter={getViewportCenter}
            />
          </WorkspaceCanvas>
          <MinimizedWidgetRail widgets={widgets} onRestoreWidget={(widgetId) => void restoreMinimizedWidget(widgetId)} />
        </>
      )}
    </div>
  );
};

export const WorkspaceView = React.memo(WorkspaceViewComponent);
