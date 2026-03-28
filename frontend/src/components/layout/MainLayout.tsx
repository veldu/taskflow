// Ruta: /frontend/src/components/layout/MainLayout.tsx

import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence } from 'framer-motion';
import { Trash2 } from 'lucide-react';
import { TitleBar } from './TitleBar';
import { Sidebar } from './Sidebar';
import { WorkspaceView } from '../../features/workspace/WorkspaceView';
import { TaskDetailsModalHost } from '../../features/tasks/TaskDetailsModalHost';
import { AlertModal } from '../ui/AlertModal';
import { WidgetSelectorModal } from '../ui/WidgetSelectorModal';
import { AIInputBar } from '../ui/AIInputBar';
import { UndoToast } from '../ui/UndoToast';
import { ErrorToast } from '../ui/ErrorToast';
import { SettingsModal } from '../ui/SettingsModal';
import { useAICommandController } from '../../features/ai/useAICommandController';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWidgetStore } from '../../store/useWidgetStore';
import { useSettingsStore } from '../../store/useSettingsStore';

export const MainLayout = () => {
  const sidebarOpenOnLaunch = useSettingsStore((state) => state.settings.interface.sidebarOpenOnLaunch);
  const defaultWorkspaceName = useSettingsStore((state) => state.settings.workspace.defaultWorkspaceName);
  const [isSidebarOpen, setIsSidebarOpen] = useState(sidebarOpenOnLaunch);
  const [workspaceToDelete, setWorkspaceToDelete] = useState<string | null>(null);
  const [isWidgetSelectorOpen, setIsWidgetSelectorOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const viewportCenterRef = useRef<{ x: number; y: number } | null>({ x: 500, y: 400 });

  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const isLoading = useWorkspaceStore((state) => state.isLoading);
  const error = useWorkspaceStore((state) => state.error);

  const loadWorkspaces = useWorkspaceStore((state) => state.loadWorkspaces);
  const createWorkspace = useWorkspaceStore((state) => state.createWorkspace);
  const deleteWorkspace = useWorkspaceStore((state) => state.deleteWorkspace);
  const togglePin = useWorkspaceStore((state) => state.togglePin);
  const renameWorkspace = useWorkspaceStore((state) => state.renameWorkspace);
  const setActiveWorkspace = useWorkspaceStore((state) => state.setActiveWorkspace);
  const clearError = useWorkspaceStore((state) => state.clearError);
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

  // 2. FUNCIÓN PARA EL BOTÓN "NEW SPACE"
  const handleCreateWorkspace = async () => {
    await createWorkspace(defaultWorkspaceName.trim() || 'Untitled Space');
  };

  // 3. FUNCIÓN PARA EL BOTÓN DE BORRAR WORKSPACE
  const handleDeleteWorkspace = async (workspaceId: string) => {
    setWorkspaceToDelete(null);
    await deleteWorkspace(workspaceId);
  };

  // 4. FUNCIÓN PARA AÑADIR WIDGETS
  const handleAddWidget = async (widgetType: string) => {
    setIsWidgetSelectorOpen(false);
    await addWidget(widgetType, getViewportCenter() ?? undefined);
  };

  if (isLoading) {
    return <div className="h-screen w-screen flex items-center justify-center bg-transparent text-slate-500 font-medium">Launching TaskFlow...</div>;
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden transition-colors duration-300 bg-transparent font-sans">
      <TitleBar
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
        onAddWidget={() => setIsWidgetSelectorOpen(true)}
      />

      <div className="relative w-full h-full pt-0">
        <AnimatePresence>
          {error && (
            <ErrorToast
              isSidebarOpen={isSidebarOpen}
              message={error}
              onDismiss={clearError}
            />
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {isSidebarOpen && (
            <Sidebar
              workspaces={workspaces}
              activeWorkspaceId={activeWorkspaceId}
              onSelectWorkspace={setActiveWorkspace}
              onCreateWorkspace={handleCreateWorkspace}
              onTogglePin={togglePin}
              onRenameWorkspace={renameWorkspace}
              onOpenSettings={() => setIsSettingsOpen(true)}
              // Cambiamos el nombre de la prop para indicar que es una "petición" de borrado
              onDeleteRequest={setWorkspaceToDelete}
            />
          )}
        </AnimatePresence>

        <main className="absolute inset-0 w-full h-full overflow-hidden z-10">
          <WorkspaceView
            onViewportCenterChange={handleViewportCenterChange}
            getViewportCenter={getViewportCenter}
          />
        </main>

        <AIInputBar 
          isSidebarOpen={isSidebarOpen} 
          onSubmit={submitPrompt} 
        />
      </div>

      {/* --- MODAL GLOBAL DE CONFIRMACIÓN --- */}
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
      {/* --- MENÚ DE SELECCIÓN DE WIDGETS --- */}
      <WidgetSelectorModal
        isOpen={isWidgetSelectorOpen}
        onClose={() => setIsWidgetSelectorOpen(false)}
        onSelect={handleAddWidget}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
      />

      <TaskDetailsModalHost />

      {/* --- TOAST DE UNDO (SOFT DELETE) --- */}
      <AnimatePresence>
        {undoToast && (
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
