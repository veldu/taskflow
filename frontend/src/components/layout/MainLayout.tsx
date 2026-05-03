// Ruta: /frontend/src/components/layout/MainLayout.tsx

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import { TitleBar, type TitleBarHandle } from './TitleBar';
import { Sidebar } from './Sidebar';
import { StartupSplash } from './StartupSplash';
import { STARTUP_SPLASH_TRANSITION } from './startupSplashTransition';
import { HomeView } from '../../features/home/HomeView';
import { CreateWithAIView } from '../../features/workspaceCreation/CreateWithAIView';
import { WorkspaceView } from '../../features/workspace/WorkspaceView';
import { TaskDetailsModalHost } from '../../features/tasks/TaskDetailsModalHost';
import { EpicModalHost } from '../../features/epics/EpicModalHost';
import { TaskTypeModalHost } from '../../features/taskTypes/TaskTypeModalHost';
import { AlertModal } from '../ui/AlertModal';
import { CreateWorkspaceModal, type WorkspaceCreationMode } from '../ui/CreateWorkspaceModal';
import { WidgetSelectorModal } from '../ui/WidgetSelectorModal';
import { AIInputBar } from '../ui/AIInputBar';
import { UndoToast } from '../ui/UndoToast';
import { ErrorToast } from '../ui/ErrorToast';
import { AIStatusBanner } from '../ui/AIStatusBanner';
import { FloatingFeedbackPill } from '../ui/FloatingFeedbackPill';
import { SettingsModal } from '../ui/SettingsModal';
import { useAICommandController } from '../../features/ai/useAICommandController';
import { useAISettingsStore } from '../../store/useAISettingsStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { useWidgetStore } from '../../store/useWidgetStore';
import { useSettingsStore } from '../../store/useSettingsStore';
import { flushPendingPageDocumentSaves } from '../../store/workspacePageDocumentPersistence';
import {
  hasBlockingWorkspaceOverlay,
  isEditableWorkspaceKeyboardTarget,
} from '../../features/workspace/workspaceKeyboardNavigation';
import {
  clampWorkspaceZoom,
  DEFAULT_WORKSPACE_ZOOM,
  WORKSPACE_ZOOM_STEP,
} from '../../features/workspace/workspaceZoom';
import { DEFAULT_WORKSPACE_VIEWPORT_CENTER, getWorkspacePageDescendantIds } from '../../store/workspaceStoreUtils';
import type { Workspace } from '../../types/workspace';
import { getOrderedWorkspacePages } from '../../store/workspaceStoreUtils';

export const MainLayout = () => {
  const [appView, setAppView] = useState<'home' | 'create_with_ai' | 'workspace'>('home');
  const [showSplash, setShowSplash] = useState(true);
  const sidebarOpenOnLaunch = useSettingsStore((state) => state.settings.interface.sidebarOpenOnLaunch);
  const defaultWorkspaceName = useSettingsStore((state) => state.settings.workspace.defaultWorkspaceName);
  const [isSidebarOpen, setIsSidebarOpen] = useState(sidebarOpenOnLaunch);
  const [workspaceToDelete, setWorkspaceToDelete] = useState<string | null>(null);
  const [pageToDelete, setPageToDelete] = useState<{
    workspaceId: string;
    pageId: string;
    title: string;
    descendantCount: number;
  } | null>(null);
  const [homeSourceWorkspaceId, setHomeSourceWorkspaceId] = useState<string | null>(null);
  const [createWithAISourceView, setCreateWithAISourceView] = useState<'home' | 'workspace'>('home');
  const [createWithAISourceWorkspaceId, setCreateWithAISourceWorkspaceId] = useState<string | null>(null);
  const [creationNoticeMode, setCreationNoticeMode] = useState<Exclude<WorkspaceCreationMode, 'blank' | 'ai'> | null>(null);
  const [isCreateWorkspaceOpen, setIsCreateWorkspaceOpen] = useState(false);
  const [isWidgetSelectorOpen, setIsWidgetSelectorOpen] = useState(false);
  const [isAIInputBarVisible, setIsAIInputBarVisible] = useState(true);
  const [isDocumentInspectorOpen, setIsDocumentInspectorOpen] = useState(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const viewportCenterRef = useRef<{ x: number; y: number } | null>(DEFAULT_WORKSPACE_VIEWPORT_CENTER);
  const aiInputBarRestoreRef = useRef(false);
  const titleBarRef = useRef<TitleBarHandle | null>(null);

  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const activePageId = useWorkspaceUIStore((state) => (
    activeWorkspaceId ? state.activePageIdByWorkspace[activeWorkspaceId] ?? null : null
  ));
  const isLoading = useWorkspaceStore((state) => state.isLoading);
  const error = useWorkspaceStore((state) => state.error);
  const recentWorkspaceIds = useWorkspaceUIStore((state) => state.recentWorkspaceIds);
  const feedbackPill = useWorkspaceUIStore((state) => state.feedbackPill);
  const requestWorkspaceOverview = useWorkspaceUIStore((state) => state.requestWorkspaceOverview);
  const requestWorkspaceZoom = useWorkspaceUIStore((state) => state.requestWorkspaceZoom);
  const workspaceZoom = useWorkspaceUIStore((state) => (
    activePageId
      ? state.pageViewportById[activePageId]?.zoom ?? DEFAULT_WORKSPACE_ZOOM
      : DEFAULT_WORKSPACE_ZOOM
  ));

  const loadWorkspaces = useWorkspaceStore((state) => state.loadWorkspaces);
  const hydrateWorkspace = useWorkspaceStore((state) => state.hydrateWorkspace);
  const loadAISettings = useAISettingsStore((state) => state.loadSettings);
  const aiSettings = useAISettingsStore((state) => state.settings);
  const createWorkspace = useWorkspaceStore((state) => state.createWorkspace);
  const createPage = useWorkspaceStore((state) => state.createPage);
  const renamePage = useWorkspaceStore((state) => state.renamePage);
  const reorderPagesWithinSameParent = useWorkspaceStore((state) => state.reorderPagesWithinSameParent);
  const deletePage = useWorkspaceStore((state) => state.deletePage);
  const deleteWorkspace = useWorkspaceStore((state) => state.deleteWorkspace);
  const togglePin = useWorkspaceStore((state) => state.togglePin);
  const renameWorkspace = useWorkspaceStore((state) => state.renameWorkspace);
  const setActiveWorkspace = useWorkspaceStore((state) => state.setActiveWorkspace);
  const clearError = useWorkspaceStore((state) => state.clearError);
  const clearFeedbackPill = useWorkspaceUIStore((state) => state.clearFeedbackPill);
  const addWidget = useWidgetStore((state) => state.addWidget);
  const getViewportCenter = useCallback(() => viewportCenterRef.current, []);
  const handleViewportCenterChange = useCallback((center: { x: number; y: number }) => {
    viewportCenterRef.current = center;
  }, []);
  const { undoToast, dismissUndoToast, submitPrompt, undoLastAIDelete } = useAICommandController(getViewportCenter);

  // 1. CARGA INICIAL
  useEffect(() => {
    loadWorkspaces();
  }, [loadWorkspaces]);

  useEffect(() => {
    loadAISettings();
  }, [loadAISettings]);

  useEffect(() => {
    setIsSidebarOpen(sidebarOpenOnLaunch);
  }, [sidebarOpenOnLaunch]);

  useEffect(() => {
    if (!isLoading && !activeWorkspaceId) {
      setAppView('home');
    }
  }, [activeWorkspaceId, isLoading]);

  useEffect(() => {
    if (isLoading) {
      setShowSplash(true);
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setShowSplash(false);
    }, 120);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [isLoading]);

  const homeSourceWorkspace = workspaces.find((workspace) => workspace.id === homeSourceWorkspaceId) ?? null;

  const openCreateWithAI = useCallback(() => {
    setCreateWithAISourceView(appView === 'workspace' ? 'workspace' : 'home');
    setCreateWithAISourceWorkspaceId(appView === 'workspace' ? activeWorkspaceId : null);
    setAppView('create_with_ai');
  }, [activeWorkspaceId, appView]);

  const openWorkspace = useCallback((workspaceId: string) => {
    setActiveWorkspace(workspaceId);
    setHomeSourceWorkspaceId(null);
    setAppView('workspace');
  }, [setActiveWorkspace]);

  const handleOpenHome = useCallback(() => {
    if (appView === 'create_with_ai') {
      setAppView('home');
      return;
    }

    if (appView === 'home') {
      const workspaceToRestore = homeSourceWorkspaceId ?? activeWorkspaceId;
      if (!workspaceToRestore) {
        return;
      }

      setActiveWorkspace(workspaceToRestore);
      setHomeSourceWorkspaceId(null);
      setAppView('workspace');
      return;
    }

    if (activeWorkspaceId) {
      setHomeSourceWorkspaceId(activeWorkspaceId);
    }
    setAppView('home');
  }, [activeWorkspaceId, appView, homeSourceWorkspaceId, setActiveWorkspace]);

  const handleBackToWorkspace = useCallback(() => {
    if (!homeSourceWorkspaceId) {
      return;
    }

    setActiveWorkspace(homeSourceWorkspaceId);
    setHomeSourceWorkspaceId(null);
    setAppView('workspace');
  }, [homeSourceWorkspaceId, setActiveWorkspace]);

  const handleCreateWorkspace = async () => {
    const workspace = await createWorkspace(defaultWorkspaceName.trim() || 'Untitled Space');
    if (!workspace) {
      return;
    }

    setHomeSourceWorkspaceId(null);
    setAppView('workspace');
  };

  const handleSelectCreationMode = async (mode: WorkspaceCreationMode) => {
    setIsCreateWorkspaceOpen(false);
    if (mode === 'blank') {
      await handleCreateWorkspace();
      return;
    }

    if (mode === 'ai') {
      openCreateWithAI();
      return;
    }

    setCreationNoticeMode(mode);
  };

  const handleBackFromCreateWithAI = useCallback(() => {
    if (createWithAISourceView === 'workspace' && createWithAISourceWorkspaceId) {
      setActiveWorkspace(createWithAISourceWorkspaceId);
      setAppView('workspace');
      return;
    }

    setAppView('home');
  }, [createWithAISourceView, createWithAISourceWorkspaceId, setActiveWorkspace]);

  const handleWorkspaceCreatedFromAI = useCallback(async (workspace: Workspace) => {
    await hydrateWorkspace(workspace);
    setCreateWithAISourceWorkspaceId(null);
    setAppView('workspace');
  }, [hydrateWorkspace]);

  const handleDeleteWorkspace = async (workspaceId: string) => {
    const remainingWorkspaces = workspaces.filter((workspace) => workspace.id !== workspaceId);
    const nextWorkspaceId = remainingWorkspaces[0]?.id ?? null;
    const isDeletingActiveWorkspace = activeWorkspaceId === workspaceId;
    const isDeletingLastWorkspace = remainingWorkspaces.length === 0;

    setWorkspaceToDelete(null);

    if (isDeletingActiveWorkspace && isDeletingLastWorkspace) {
      setHomeSourceWorkspaceId(null);
      setAppView('home');
    }

    await deleteWorkspace(workspaceId);

    if (homeSourceWorkspaceId === workspaceId) {
      setHomeSourceWorkspaceId(null);
    }

    if (isDeletingActiveWorkspace && nextWorkspaceId) {
      setAppView('workspace');
      return;
    }

    if (isDeletingActiveWorkspace) {
      setAppView('home');
    }
  };

  const handleRequestDeletePage = useCallback((workspaceId: string, pageId: string) => {
    const workspace = workspaces.find((candidate) => candidate.id === workspaceId) ?? null;
    const targetPage = workspace?.pages.find((candidate) => candidate.id === pageId) ?? null;
    if (!workspace || !targetPage) {
      return;
    }

    setPageToDelete({
      workspaceId,
      pageId,
      title: targetPage.title,
      descendantCount: getWorkspacePageDescendantIds(workspace.pages, pageId).length,
    });
  }, [workspaces]);

  const handleAddWidget = async (widgetType: string) => {
    if (activePage?.kind !== 'whiteboard') {
      setIsWidgetSelectorOpen(false);
      return;
    }

    setIsWidgetSelectorOpen(false);
    await addWidget(widgetType, getViewportCenter() ?? undefined);
  };

  const activeWorkspace = workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null;
  const activePage = activeWorkspace && activePageId
    ? activeWorkspace.pages.find((page) => page.id === activePageId) ?? getOrderedWorkspacePages(activeWorkspace)[0] ?? null
    : null;
  const isDocumentPage = activePage?.kind === 'document';

  const handleOpenWidgetSelector = useCallback(() => {
    if (activePage?.kind !== 'whiteboard') {
      return;
    }

    aiInputBarRestoreRef.current = isAIInputBarVisible;
    if (isAIInputBarVisible) {
      setIsAIInputBarVisible(false);
    }
    setIsWidgetSelectorOpen(true);
  }, [activePage?.kind, isAIInputBarVisible]);

  const handleCloseWidgetSelector = useCallback(() => {
    setIsWidgetSelectorOpen(false);
  }, []);

  const handleWidgetSelectorExitComplete = useCallback(() => {
    if (aiInputBarRestoreRef.current) {
      setIsAIInputBarVisible(true);
    }
    aiInputBarRestoreRef.current = false;
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (appView !== 'workspace' || !activeWorkspaceId || event.isComposing) {
        return;
      }

      const isModKey = event.metaKey || event.ctrlKey;
      const hasBlockingOverlay = hasBlockingWorkspaceOverlay(document);
      const isEditableTarget = isEditableWorkspaceKeyboardTarget(event.target)
        || isEditableWorkspaceKeyboardTarget(document.activeElement);

      if (isModKey && event.shiftKey && !event.altKey && event.key.toLowerCase() === 'n') {
        if (hasBlockingOverlay || isEditableTarget || isDocumentPage) {
          return;
        }

        event.preventDefault();
        handleOpenWidgetSelector();
        return;
      }

      if (isModKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
        if (hasBlockingOverlay || isDocumentPage) {
          return;
        }

        event.preventDefault();
        titleBarRef.current?.openWidgetSearch();
        return;
      }

      if (isModKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'b') {
        if (hasBlockingOverlay || isEditableTarget) {
          return;
        }

        event.preventDefault();
        setIsSidebarOpen((current) => !current);
        return;
      }

      if (isModKey && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'j') {
        if (hasBlockingOverlay || isEditableTarget) {
          return;
        }

        event.preventDefault();
        setIsAIInputBarVisible((current) => !current);
        return;
      }

      if (!isModKey && !event.altKey && event.shiftKey && event.code === 'Digit1') {
        if (hasBlockingOverlay || isEditableTarget || isDocumentPage) {
          return;
        }

        event.preventDefault();
        requestWorkspaceOverview();
        return;
      }

      if (!isModKey || event.altKey || hasBlockingOverlay || isEditableTarget || isDocumentPage) {
        return;
      }

      if (event.key === '0') {
        event.preventDefault();
        requestWorkspaceZoom(DEFAULT_WORKSPACE_ZOOM);
        return;
      }

      if (event.key === '-' || event.key === '_') {
        event.preventDefault();
        requestWorkspaceZoom(clampWorkspaceZoom(workspaceZoom - WORKSPACE_ZOOM_STEP));
        return;
      }

      if (event.key === '=' || event.key === '+') {
        event.preventDefault();
        requestWorkspaceZoom(clampWorkspaceZoom(workspaceZoom + WORKSPACE_ZOOM_STEP));
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeWorkspaceId,
    appView,
    isDocumentPage,
    handleOpenWidgetSelector,
    requestWorkspaceOverview,
    requestWorkspaceZoom,
    workspaceZoom,
  ]);

  return (
    <div className="relative z-[100] h-screen w-screen overflow-hidden bg-transparent font-sans">
      <motion.div
        className="h-full w-full"
        initial={false}
        animate={{
          opacity: isLoading ? 0 : 1,
          scale: isLoading ? 1.01 : 1,
          filter: isLoading ? 'blur(12px)' : 'blur(0px)',
        }}
        transition={STARTUP_SPLASH_TRANSITION}
        style={{ pointerEvents: isLoading ? 'none' : 'auto' }}
      >
        <TitleBar
          ref={titleBarRef}
          isSidebarOpen={isSidebarOpen}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          onAddWidget={handleOpenWidgetSelector}
          isAIInputBarVisible={isAIInputBarVisible}
          onToggleAIInputBar={() => setIsAIInputBarVisible((current) => !current)}
          isDocumentInspectorOpen={isDocumentInspectorOpen}
          onToggleDocumentInspector={() => setIsDocumentInspectorOpen((current) => !current)}
          showWorkspaceActions={appView === 'workspace'}
          showThemeControl={appView === 'workspace'}
          activePageKind={activePage?.kind ?? null}
        />

        <div className="relative w-full h-full pt-0" style={{ background: 'transparent' }}>
          <AnimatePresence>
            {error && (
              <ErrorToast
                message={error}
                onDismiss={clearError}
              />
            )}
          </AnimatePresence>

          <AnimatePresence>
            {aiSettings?.execution_mode === 'cloud' && aiSettings.connection_status !== 'ready' && (
              <AIStatusBanner
                isSidebarOpen={appView === 'workspace' && isSidebarOpen}
                onOpenSettings={() => setIsSettingsOpen(true)}
              />
            )}
          </AnimatePresence>

          <AnimatePresence mode="wait">
            {appView === 'workspace' && isSidebarOpen && (
              <Sidebar
                workspaces={workspaces}
                activeWorkspaceId={activeWorkspaceId}
                activePageId={activePage?.id ?? null}
                onSelectWorkspace={openWorkspace}
                onSelectPage={async (workspaceId, pageId) => {
                  await flushPendingPageDocumentSaves();
                  setActiveWorkspace(workspaceId);
                  useWorkspaceUIStore.getState().setActivePage(workspaceId, pageId);
                }}
                onCreatePage={async (workspaceId, kind) => {
                  await flushPendingPageDocumentSaves();
                  setActiveWorkspace(workspaceId);
                  const title = kind === 'document' ? 'Document' : 'Whiteboard';
                  await createPage(workspaceId, { kind, title });
                }}
                onCreateWorkspace={() => setIsCreateWorkspaceOpen(true)}
                onGoHome={handleOpenHome}
                onOpenSettings={() => setIsSettingsOpen(true)}
                onTogglePin={togglePin}
                onRenameWorkspace={renameWorkspace}
                onDeleteRequest={setWorkspaceToDelete}
                onRenamePage={renamePage}
                onReorderPagesWithinWorkspace={(workspaceId, pageId, targetIndex) => {
                  void reorderPagesWithinSameParent(workspaceId, pageId, targetIndex);
                }}
                onDeletePageRequest={handleRequestDeletePage}
              />
            )}
          </AnimatePresence>

          <main
            className="absolute inset-0 z-10 h-full w-full overflow-hidden"
            style={{ background: 'transparent' }}
          >
            {appView === 'home' ? (
              <HomeView
                workspaces={workspaces}
                activeWorkspaceId={activeWorkspaceId}
                recentWorkspaceIds={recentWorkspaceIds}
                homeSourceWorkspaceName={homeSourceWorkspace?.name ?? null}
                onOpenWorkspace={openWorkspace}
                onCreateBlankWorkspace={handleCreateWorkspace}
                onCreateWithAI={openCreateWithAI}
                onCreateFromTemplate={() => setCreationNoticeMode('template')}
                onBackToWorkspace={homeSourceWorkspace ? handleBackToWorkspace : null}
              />
            ) : appView === 'create_with_ai' ? (
              <CreateWithAIView
                onBack={handleBackFromCreateWithAI}
                onWorkspaceCreated={handleWorkspaceCreatedFromAI}
              />
            ) : (
              <WorkspaceView
                onViewportCenterChange={handleViewportCenterChange}
                getViewportCenter={getViewportCenter}
                isDocumentInspectorOpen={isDocumentInspectorOpen}
                onRenamePage={(workspaceId, pageId, title) => {
                  void renamePage(workspaceId, pageId, title);
                }}
                onDeletePageRequest={handleRequestDeletePage}
              />
            )}
          </main>

          {appView === 'workspace' ? (
            <>
              <FloatingFeedbackPill
                isSidebarOpen={isSidebarOpen}
                isInputBarVisible={isAIInputBarVisible && !isWidgetSelectorOpen}
                message={feedbackPill?.message ?? null}
                messageKey={feedbackPill?.id ?? null}
                onDismiss={clearFeedbackPill}
              />
              <AIInputBar
                isSidebarOpen={isSidebarOpen}
                isVisible={isAIInputBarVisible && !isWidgetSelectorOpen}
                isDocumentPage={isDocumentPage}
                onSubmit={submitPrompt}
              />
            </>
          ) : null}
        </div>

        <AlertModal
          isOpen={!!workspaceToDelete}
          onClose={() => setWorkspaceToDelete(null)}
          onConfirm={() => handleDeleteWorkspace(workspaceToDelete!)}
          title="Delete space?"
          description="This action will permanently delete the space and all its widgets. This cannot be undone."
          confirmLabel="Delete space"
          variant="danger"
          Icon={Trash2}
        />

        <AlertModal
          isOpen={!!pageToDelete}
          onClose={() => setPageToDelete(null)}
          onConfirm={async () => {
            if (!pageToDelete) {
              return;
            }

            await deletePage(pageToDelete.workspaceId, pageToDelete.pageId);
            setPageToDelete(null);
          }}
          title={pageToDelete?.descendantCount
            ? `Delete document and ${pageToDelete.descendantCount} nested ${pageToDelete.descendantCount === 1 ? 'document' : 'documents'}?`
            : 'Delete page?'}
          description={pageToDelete?.descendantCount
            ? `"${pageToDelete.title}" will be permanently deleted together with ${pageToDelete.descendantCount} child ${pageToDelete.descendantCount === 1 ? 'document' : 'documents'} in its subtree. This cannot be undone.`
            : 'This action will permanently delete the page. This cannot be undone.'}
          confirmLabel={pageToDelete?.descendantCount
            ? `Delete ${pageToDelete.descendantCount + 1} documents`
            : 'Delete page'}
          variant="danger"
          Icon={Trash2}
        />

        <AlertModal
          isOpen={creationNoticeMode !== null}
          onClose={() => setCreationNoticeMode(null)}
          onConfirm={() => setCreationNoticeMode(null)}
          title="Templates are coming soon"
          description="The template-driven creation flow is planned next. The launcher is already wired so we can plug real templates in without changing navigation again."
          confirmLabel="Close"
        />

        <CreateWorkspaceModal
          isOpen={isCreateWorkspaceOpen}
          onClose={() => setIsCreateWorkspaceOpen(false)}
          onSelectMode={handleSelectCreationMode}
        />
      </motion.div>

      <AnimatePresence>
        {showSplash && <StartupSplash />}
      </AnimatePresence>

      <WidgetSelectorModal
        isOpen={isWidgetSelectorOpen}
        onClose={handleCloseWidgetSelector}
        onSelect={handleAddWidget}
        onExitComplete={handleWidgetSelectorExitComplete}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />

      <TaskDetailsModalHost />
      <EpicModalHost />
      <TaskTypeModalHost />

      <AnimatePresence>
        {undoToast && appView === 'workspace' && (
          <UndoToast
            isSidebarOpen={isSidebarOpen}
            message={undoToast.message}
            onUndo={undoLastAIDelete}
            onDismiss={dismissUndoToast}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
