// Ruta: /frontend/src/features/workspace/WorkspaceView.tsx
import React, { useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { MinimizedWidgetRail } from "./MinimizedWidgetRail";
import { WorkspaceCanvas } from "./WorkspaceCanvas";
import { WorkspaceRenderer } from "./WorkspaceRenderer";
import { DocumentPageSurface } from "./DocumentPageSurface";
import { DocumentPageInspector } from "./DocumentPageInspector";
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
  isDocumentInspectorOpen?: boolean;
  onRenamePage?: (workspaceId: string, pageId: string, title: string) => void;
  onDeletePageRequest?: (workspaceId: string, pageId: string) => void;
}

const EMPTY_WIDGETS: WidgetInstance[] = [];

const WorkspaceViewComponent: React.FC<WorkspaceViewProps> = ({
  onViewportCenterChange,
  getViewportCenter,
  isDocumentInspectorOpen = false,
  onRenamePage,
  onDeletePageRequest,
}) => {
  const [documentOutlineNavigationRequest, setDocumentOutlineNavigationRequest] = useState<{
    pageId: string;
    headingIndex: number;
    requestId: number;
  } | null>(null);
  const [activeDocumentOutlineId, setActiveDocumentOutlineId] = useState<string | null>(null);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const activePageIdByWorkspace = useWorkspaceUIStore((state) => state.activePageIdByWorkspace);
  const setActivePage = useWorkspaceUIStore((state) => state.setActivePage);
  const activeWorkspace = useMemo(() => (
    activeWorkspaceId
      ? workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null
      : null
  ), [activeWorkspaceId, workspaces]);
  const activePageId = activeWorkspaceId ? activePageIdByWorkspace[activeWorkspaceId] ?? null : null;
  const orderedPages = getOrderedWorkspacePages(activeWorkspace);
  const activePage = orderedPages.find((page) => page.id === activePageId) ?? getInitialWorkspacePage(activeWorkspace);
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

  if (!activeWorkspaceId) return null;

  return (
    <div className="relative h-full w-full">
      {activePage?.kind === 'document' ? (
        <>
          <DocumentPageSurface
            page={activePage}
            outlineNavigationRequest={documentOutlineNavigationRequest}
            onActiveOutlineChange={setActiveDocumentOutlineId}
          />
          <AnimatePresence>
            {isDocumentInspectorOpen ? (
              <DocumentPageInspector
                workspaceId={activeWorkspaceId}
                page={activePage}
                pages={orderedPages}
                activeOutlineId={activeDocumentOutlineId}
                onOutlineNavigate={(headingIndex) => {
                  setDocumentOutlineNavigationRequest({
                    pageId: activePage.id,
                    headingIndex,
                    requestId: Date.now() + Math.random(),
                  });
                }}
                onRenamePage={onRenamePage}
                onDeletePageRequest={onDeletePageRequest}
              />
            ) : null}
          </AnimatePresence>
        </>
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
