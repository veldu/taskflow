// Ruta: /frontend/src/components/layout/MainLayout.tsx

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import { TitleBar } from './TitleBar';
import { Sidebar } from './Sidebar';
import { StartupSplash } from './StartupSplash';
import { STARTUP_SPLASH_TRANSITION } from './startupSplashTransition';
import { HomeView } from '../../features/home/HomeView';
import { WorkspaceView } from '../../features/workspace/WorkspaceView';
import { TaskDetailsModalHost } from '../../features/tasks/TaskDetailsModalHost';
import { EpicModalHost } from '../../features/epics/EpicModalHost';
import { AlertModal } from '../ui/AlertModal';
import { CreateWorkspaceModal, type WorkspaceCreationMode } from '../ui/CreateWorkspaceModal';
import { WidgetSelectorModal } from '../ui/WidgetSelectorModal';
import { AIInputBar } from '../ui/AIInputBar';
import { UndoToast } from '../ui/UndoToast';
import { ErrorToast } from '../ui/ErrorToast';
import { FloatingFeedbackPill } from '../ui/FloatingFeedbackPill';
import { SettingsModal } from '../ui/SettingsModal';
import { useAICommandController } from '../../features/ai/useAICommandController';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { useWidgetStore } from '../../store/useWidgetStore';
import { useSettingsStore } from '../../store/useSettingsStore';

export const MainLayout = () => {
  const [appView, setAppView] = useState<'home' | 'workspace'>('home');
  const [showSplash, setShowSplash] = useState(true);
  const sidebarOpenOnLaunch = useSettingsStore((state) => state.settings.interface.sidebarOpenOnLaunch);
  const defaultWorkspaceName = useSettingsStore((state) => state.settings.workspace.defaultWorkspaceName);
  const [isSidebarOpen, setIsSidebarOpen] = useState(sidebarOpenOnLaunch);
  const [workspaceToDelete, setWorkspaceToDelete] = useState<string | null>(null);
  const [homeSourceWorkspaceId, setHomeSourceWorkspaceId] = useState<string | null>(null);
  const [creationNoticeMode, setCreationNoticeMode] = useState<Exclude<WorkspaceCreationMode, 'blank'> | null>(null);
  const [isCreateWorkspaceOpen, setIsCreateWorkspaceOpen] = useState(false);
  const [isWidgetSelectorOpen, setIsWidgetSelectorOpen] = useState(false);
  const [isAIInputBarVisible, setIsAIInputBarVisible] = useState(true);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const viewportCenterRef = useRef<{ x: number; y: number } | null>({ x: 500, y: 400 });
  const aiInputBarRestoreRef = useRef(false);

  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const isLoading = useWorkspaceStore((state) => state.isLoading);
  const error = useWorkspaceStore((state) => state.error);
  const recentWorkspaceIds = useWorkspaceUIStore((state) => state.recentWorkspaceIds);
  const feedbackPill = useWorkspaceUIStore((state) => state.feedbackPill);

  const loadWorkspaces = useWorkspaceStore((state) => state.loadWorkspaces);
  const createWorkspace = useWorkspaceStore((state) => state.createWorkspace);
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

  const openWorkspace = useCallback((workspaceId: string) => {
    setActiveWorkspace(workspaceId);
    setHomeSourceWorkspaceId(null);
    setAppView('workspace');
  }, [setActiveWorkspace]);

  const handleOpenHome = useCallback(() => {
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

    setCreationNoticeMode(mode);
  };

  const handleDeleteWorkspace = async (workspaceId: string) => {
    const remainingWorkspaces = workspaces.filter((workspace) => workspace.id !== workspaceId);
    const nextWorkspaceId = remainingWorkspaces[0]?.id ?? null;
    const isDeletingActiveWorkspace = activeWorkspaceId === workspaceId;

    setWorkspaceToDelete(null);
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

  const handleAddWidget = async (widgetType: string) => {
    setIsWidgetSelectorOpen(false);
    await addWidget(widgetType, getViewportCenter() ?? undefined);
  };

  const handleOpenWidgetSelector = useCallback(() => {
    aiInputBarRestoreRef.current = isAIInputBarVisible;
    if (isAIInputBarVisible) {
      setIsAIInputBarVisible(false);
    }
    setIsWidgetSelectorOpen(true);
  }, [isAIInputBarVisible]);

  const handleCloseWidgetSelector = useCallback(() => {
    setIsWidgetSelectorOpen(false);
  }, []);

  const handleWidgetSelectorExitComplete = useCallback(() => {
    if (aiInputBarRestoreRef.current) {
      setIsAIInputBarVisible(true);
    }
    aiInputBarRestoreRef.current = false;
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-transparent font-sans">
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
          isSidebarOpen={isSidebarOpen}
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          onAddWidget={handleOpenWidgetSelector}
          isAIInputBarVisible={isAIInputBarVisible}
          onToggleAIInputBar={() => setIsAIInputBarVisible((current) => !current)}
          onGoHome={handleOpenHome}
          onOpenSettings={() => setIsSettingsOpen(true)}
          isHomeActive={appView === 'home'}
          showWorkspaceActions={appView === 'workspace'}
          showThemeControl={appView === 'workspace'}
        />

        <div className="relative w-full h-full pt-0" style={{ background: 'transparent' }}>
          <AnimatePresence>
            {error && (
              <ErrorToast
                isSidebarOpen={appView === 'workspace' && isSidebarOpen}
                message={error}
                onDismiss={clearError}
              />
            )}
          </AnimatePresence>

          <AnimatePresence mode="wait">
            {appView === 'workspace' && isSidebarOpen && (
              <Sidebar
                workspaces={workspaces}
                activeWorkspaceId={activeWorkspaceId}
                onSelectWorkspace={openWorkspace}
                onCreateWorkspace={() => setIsCreateWorkspaceOpen(true)}
                onTogglePin={togglePin}
                onRenameWorkspace={renameWorkspace}
                onDeleteRequest={setWorkspaceToDelete}
              />
            )}
          </AnimatePresence>

          <main
            className={`absolute inset-0 w-full h-full z-10 ${appView === 'home' ? 'overflow-y-auto' : 'overflow-hidden'}`}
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
                onCreateWithAI={() => setCreationNoticeMode('ai')}
                onCreateFromTemplate={() => setCreationNoticeMode('template')}
                onBackToWorkspace={homeSourceWorkspace ? handleBackToWorkspace : null}
              />
            ) : (
              <WorkspaceView
                onViewportCenterChange={handleViewportCenterChange}
                getViewportCenter={getViewportCenter}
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
          isOpen={creationNoticeMode !== null}
          onClose={() => setCreationNoticeMode(null)}
          onConfirm={() => setCreationNoticeMode(null)}
          title={creationNoticeMode === 'ai' ? 'AI workspace creation is coming soon' : 'Templates are coming soon'}
          description={creationNoticeMode === 'ai'
            ? 'The conversational setup flow will live here next, but for now the Home and sidebar already reserve its place in the product.'
            : 'The template-driven creation flow is planned next. The launcher is already wired so we can plug real templates in without changing navigation again.'}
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
