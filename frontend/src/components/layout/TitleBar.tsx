// Ruta: /frontend/src/components/layout/TitleBar.tsx

import React, { useState } from "react";
import { House, Minus, PanelLeft, Palette, Plus, Settings } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { ThemePicker } from "../ui/ThemePicker";
import { GlassIconButton } from "../ui/GlassIconButton";
import { useWorkspaceUIStore } from "../../store/useWorkspaceUIStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { getPresetIdForColor } from "../../lib/appearance";
import {
  clampWorkspaceZoom,
  MAX_WORKSPACE_ZOOM,
  MIN_WORKSPACE_ZOOM,
  WORKSPACE_ZOOM_STEP,
} from "../../features/workspace/workspaceZoom";

interface TitleBarProps {
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  onAddWidget: () => void;
  onGoHome?: () => void;
  onOpenSettings?: () => void;
  isHomeActive?: boolean;
  showWorkspaceActions?: boolean;
  showThemeControl?: boolean;
}

export const TitleBar: React.FC<TitleBarProps> = ({
  isSidebarOpen,
  onToggleSidebar,
  onAddWidget,
  onGoHome,
  onOpenSettings,
  isHomeActive = false,
  showWorkspaceActions = true,
  showThemeControl = true,
}) => {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const workspaceZoom = useWorkspaceUIStore((state) => state.workspaceZoom);
  const setWorkspaceZoom = useWorkspaceUIStore((state) => state.setWorkspaceZoom);
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const { showZoomControls, showThemePicker } = settings.interface;

  const zoomPercentage = Math.round(workspaceZoom * 100);
  const canZoomOut = workspaceZoom > MIN_WORKSPACE_ZOOM + 0.001;
  const canZoomIn = workspaceZoom < MAX_WORKSPACE_ZOOM - 0.001;

  const handleThemeChange = (themeColor: typeof settings.appearance.themeColor) => {
    const currentColor = settings.appearance.themeColor;
    if (
      currentColor.h === themeColor.h &&
      currentColor.s === themeColor.s &&
      currentColor.v === themeColor.v &&
      currentColor.a === themeColor.a
    ) {
      return;
    }

    updateSettings({
      ...settings,
      appearance: {
        ...settings.appearance,
        themeColor,
        themePresetId: getPresetIdForColor(themeColor),
      },
    });
  };

  return (
    <>
      <header
        className="fixed top-0 left-0 right-0 h-[52px] flex items-center justify-between px-4 z-[100] select-none"
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      >
        {/* 1. IZQUIERDA: Espacio Semáforo */}
        <div className="w-[70px] h-full shrink-0" />

        {/* 2. CENTRO: Título */}
        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          <div
            className="group flex items-center gap-1 rounded-full border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)] px-1.5 py-1 backdrop-blur-xl shadow-lg transition-all duration-300 ease-out"
          >
            {onGoHome ? (
              <button
                type="button"
                onClick={onGoHome}
                aria-label="Open home"
                title="Home"
                className={`flex h-8 w-8 items-center justify-center rounded-full border text-[var(--text-secondary)] transition-all duration-300 ease-out hover:text-[var(--text-primary)] ${
                  isHomeActive
                    ? 'border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.5)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.22)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)]'
                    : 'border-transparent bg-transparent hover:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)]'
                }`}
              >
                <House size={14} strokeWidth={2.2} />
              </button>
            ) : null}

            {onOpenSettings ? (
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Open settings"
                title="Settings"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-transparent bg-transparent text-[var(--text-secondary)] transition-all duration-300 ease-out hover:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)] hover:text-[var(--text-primary)]"
              >
                <Settings size={14} strokeWidth={2.2} />
              </button>
            ) : null}
          </div>
        </div>

        {/* 3. DERECHA: Botones */}
        <div
          className="flex items-center gap-2"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          {showWorkspaceActions && showZoomControls ? (
            <div className="flex items-center gap-1 rounded-full border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)] px-1.5 py-1 backdrop-blur-xl shadow-lg">
              <GlassIconButton
                size="sm"
                disabled={!canZoomOut}
                onClick={() => setWorkspaceZoom(clampWorkspaceZoom(workspaceZoom - WORKSPACE_ZOOM_STEP))}
                aria-label="Zoom out workspace"
                title="Zoom out"
              >
                <Minus size={14} strokeWidth={2.2} />
              </GlassIconButton>

              <button
                type="button"
                className="min-w-[54px] rounded-full px-2 py-1 text-[11px] font-black tracking-[0.12em] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                onClick={() => setWorkspaceZoom(MAX_WORKSPACE_ZOOM)}
                title="Reset zoom"
                aria-label="Reset zoom"
              >
                {zoomPercentage}%
              </button>

              <GlassIconButton
                size="sm"
                disabled={!canZoomIn}
                onClick={() => setWorkspaceZoom(clampWorkspaceZoom(workspaceZoom + WORKSPACE_ZOOM_STEP))}
                aria-label="Zoom in workspace"
                title="Zoom in"
              >
                <Plus size={14} strokeWidth={2.2} />
              </GlassIconButton>
            </div>
          ) : null}

          {showWorkspaceActions ? (
            <>
              <GlassIconButton
                onClick={onAddWidget}
              >
                <Plus size={16} strokeWidth={2} />
              </GlassIconButton>
            </>
          ) : null}

          {showThemePicker && showThemeControl ? (
            <div className="relative">
              <GlassIconButton
                onClick={() => setIsPickerOpen(!isPickerOpen)}
                isActive={isPickerOpen}
              >
                <Palette size={14} strokeWidth={2} />
              </GlassIconButton>

              <AnimatePresence>
                {isPickerOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.95 }}
                    transition={{ duration: 0.2, ease: "easeOut" }}
                    className="absolute top-full right-0 mt-3 z-[110] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.8)] border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)] backdrop-blur-3xl shadow-2xl rounded-xl overflow-hidden"
                  >
                    <ThemePicker
                      hsva={settings.appearance.themeColor}
                      onChange={handleThemeChange}
                    />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : null}

          {showWorkspaceActions ? (
            <GlassIconButton
              onClick={onToggleSidebar}
              isActive={isSidebarOpen}
            >
              <PanelLeft size={14} strokeWidth={2} />
            </GlassIconButton>
          ) : null}
        </div>
      </header>

      {/* Overlay invisible */}
      {isPickerOpen && showThemePicker && showThemeControl && (
        <div
          className="fixed inset-0 z-[90] bg-transparent"
          onClick={() => setIsPickerOpen(false)}
        />
      )}
    </>
  );
};
