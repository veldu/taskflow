// Ruta: /frontend/src/components/layout/TitleBar.tsx

import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { House, Minus, PanelBottom, PanelLeft, Palette, Plus, ScanSearch, Search, Settings } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { ThemePicker } from "../ui/ThemePicker";
import { GlassIconButton } from "../ui/GlassIconButton";
import { ActiveTimeTrackingPill } from "./ActiveTimeTrackingPill";
import { useWorkspaceUIStore } from "../../store/useWorkspaceUIStore";
import { useWorkspaceStore } from "../../store/useWorkspaceStore";
import { useWidgetStore } from "../../store/useWidgetStore";
import { useTaskStore } from "../../store/useTaskStore";
import { useSettingsStore } from "../../store/useSettingsStore";
import { getPresetIdForColor } from "../../lib/appearance";
import { useTheme } from "../../context/theme-context";
import { WIDGET_CATALOG } from "../../lib/widgetCatalog";
import { getResolvedBoardWorkflowId } from "../../features/workflows/workflowDefinition";
import { normalizeKanbanConfig } from "../../features/KanbanWidget/kanbanUtils";
import {
  clampWorkspaceZoom,
  DEFAULT_WORKSPACE_ZOOM,
  MAX_WORKSPACE_ZOOM,
  MIN_WORKSPACE_ZOOM,
  WORKSPACE_ZOOM_STEP,
} from "../../features/workspace/workspaceZoom";
import type { AppSettings } from "../../types/settings";
import type { TaskEntity, WidgetInstance } from "../../types/widget";

type SearchableResult = {
  id: string;
  kind: "widget" | "task";
  primaryLabel: string;
  secondaryLabel: string;
  score: number;
  widget?: WidgetInstance;
  task?: TaskEntity;
};

const normalizeSearchValue = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const formatWidgetTypeLabel = (widget: WidgetInstance) => {
  const catalogEntry = WIDGET_CATALOG.find((entry) => entry.type === widget.type);
  if (catalogEntry?.title) {
    return catalogEntry.title;
  }

  return widget.type
    .split("_")
    .map((segment) => segment.charAt(0).toUpperCase() + segment.slice(1))
    .join(" ");
};

const scoreWidgetMatch = (widget: WidgetInstance, query: string): SearchableResult | null => {
  const normalizedQuery = normalizeSearchValue(query);
  if (!normalizedQuery) {
    return null;
  }

  const normalizedName = normalizeSearchValue(widget.name);
  const typeLabel = formatWidgetTypeLabel(widget);
  const normalizedType = normalizeSearchValue(typeLabel);

  let score = 0;

  if (normalizedName.startsWith(normalizedQuery)) {
    score += 120;
  } else if (normalizedName.includes(normalizedQuery)) {
    score += 80;
  }

  if (normalizedType.startsWith(normalizedQuery)) {
    score += 70;
  } else if (normalizedType.includes(normalizedQuery)) {
    score += 45;
  }

  for (const token of normalizedQuery.split(/\s+/).filter(Boolean)) {
    if (normalizedName.includes(token)) {
      score += 18;
    }
    if (normalizedType.includes(token)) {
      score += 10;
    }
  }

  if (score <= 0) {
    return null;
  }

  return {
    id: widget.id,
    kind: "widget",
    primaryLabel: widget.name,
    secondaryLabel: typeLabel,
    score,
    widget,
  };
};

const scoreTaskMatch = (task: TaskEntity, query: string): SearchableResult | null => {
  const normalizedQuery = normalizeSearchValue(query);
  if (!normalizedQuery) {
    return null;
  }

  const normalizedTitle = normalizeSearchValue(task.title);
  if (!normalizedTitle) {
    return null;
  }

  let score = 0;

  if (normalizedTitle.startsWith(normalizedQuery)) {
    score += 140;
  } else if (normalizedTitle.includes(normalizedQuery)) {
    score += 95;
  }

  for (const token of normalizedQuery.split(/\s+/).filter(Boolean)) {
    if (normalizedTitle.includes(token)) {
      score += 20;
    }
  }

  if (score <= 0) {
    return null;
  }

  return {
    id: task.id,
    kind: "task",
    primaryLabel: task.title,
    secondaryLabel: "Task",
    score,
    task,
  };
};

const findTaskNavigationWidget = (
  task: TaskEntity,
  widgets: WidgetInstance[],
): WidgetInstance | null => {
  const directBoardWidget = widgets.find((widget) => widget.id === task.board_widget_id && widget.type === "kanban");
  if (directBoardWidget) {
    return directBoardWidget;
  }

  const workflowKanban = widgets.find((widget) => {
    if (widget.type !== "kanban") {
      return false;
    }

    const boardConfig = normalizeKanbanConfig(widget.config);
    return getResolvedBoardWorkflowId(widget.id, boardConfig) === task.workflow_id;
  });
  if (workflowKanban) {
    return workflowKanban;
  }

  const visibleTaskList = widgets.find((widget) => widget.type === "task_list" && !widget.layout?.minimized);
  if (visibleTaskList) {
    return visibleTaskList;
  }

  return widgets.find((widget) => widget.type === "task_list") ?? null;
};

interface TitleBarProps {
  isSidebarOpen: boolean;
  onToggleSidebar: () => void;
  onAddWidget: () => void;
  isAIInputBarVisible?: boolean;
  onToggleAIInputBar?: () => void;
  onGoHome?: () => void;
  onOpenSettings?: () => void;
  isHomeActive?: boolean;
  showWorkspaceActions?: boolean;
  showThemeControl?: boolean;
}

export type TitleBarHandle = {
  openWidgetSearch: () => void;
};

export const TitleBar = React.forwardRef<TitleBarHandle, TitleBarProps>(({
  isSidebarOpen,
  onToggleSidebar,
  onAddWidget,
  isAIInputBarVisible = true,
  onToggleAIInputBar,
  onGoHome,
  onOpenSettings,
  isHomeActive = false,
  showWorkspaceActions = true,
  showThemeControl = true,
}, ref) => {
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isWidgetSearchOpen, setIsWidgetSearchOpen] = useState(false);
  const [widgetSearchQuery, setWidgetSearchQuery] = useState("");
  const [highlightedSearchIndex, setHighlightedSearchIndex] = useState(0);
  const [themeDraft, setThemeDraft] = useState(() => useSettingsStore.getState().settings.appearance.themeColor);
  const persistThemeTimerRef = useRef<number | null>(null);
  const latestThemeDraftRef = useRef(themeDraft);
  const widgetSearchContainerRef = useRef<HTMLDivElement | null>(null);
  const widgetSearchInputRef = useRef<HTMLInputElement | null>(null);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const activeWorkspace = useMemo(
    () => workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null,
    [activeWorkspaceId, workspaces],
  );
  const workspaceZoom = useWorkspaceUIStore((state) => (
    activeWorkspaceId
      ? state.workspaceViewportById[activeWorkspaceId]?.zoom ?? DEFAULT_WORKSPACE_ZOOM
      : DEFAULT_WORKSPACE_ZOOM
  ));
  const setFocusedWidgetId = useWorkspaceUIStore((state) => state.setFocusedWidgetId);
  const setViewportTargetWidgetId = useWorkspaceUIStore((state) => state.setViewportTargetWidgetId);
  const openTaskDetails = useWorkspaceUIStore((state) => state.openTaskDetails);
  const setTaskSearchQuery = useWorkspaceUIStore((state) => state.setTaskSearchQuery);
  const requestWorkspaceZoom = useWorkspaceUIStore((state) => state.requestWorkspaceZoom);
  const requestWorkspaceOverview = useWorkspaceUIStore((state) => state.requestWorkspaceOverview);
  const restoreMinimizedWidget = useWidgetStore((state) => state.restoreMinimizedWidget);
  const bringWidgetToFront = useWidgetStore((state) => state.bringWidgetToFront);
  const tasksByWorkspace = useTaskStore((state) => state.tasksByWorkspace);
  const workspaceTasks = useMemo(
    () => (activeWorkspaceId ? tasksByWorkspace[activeWorkspaceId] ?? [] : []),
    [activeWorkspaceId, tasksByWorkspace],
  );
  const settings = useSettingsStore((state) => state.settings);
  const updateSettings = useSettingsStore((state) => state.updateSettings);
  const { setHsva } = useTheme();
  const { showZoomControls, showThemePicker } = settings.interface;

  const canZoomOut = workspaceZoom > MIN_WORKSPACE_ZOOM + 0.001;
  const canZoomIn = workspaceZoom < MAX_WORKSPACE_ZOOM - 0.001;
  const hasSearchQuery = normalizeSearchValue(widgetSearchQuery).length > 0;

  const searchResults = useMemo(() => {
    const widgets = activeWorkspace?.widgets ?? [];
    const widgetResults = widgets
      .map((widget) => scoreWidgetMatch(widget, widgetSearchQuery))
      .filter((result): result is SearchableResult => result !== null);
    const taskResults = workspaceTasks
      .map((task) => scoreTaskMatch(task, widgetSearchQuery))
      .filter((result): result is SearchableResult => result !== null);

    return [...widgetResults, ...taskResults]
      .sort((left, right) => {
        if (right.score !== left.score) {
          return right.score - left.score;
        }

        const leftMinimized = left.widget?.layout?.minimized ? 1 : 0;
        const rightMinimized = right.widget?.layout?.minimized ? 1 : 0;
        if (leftMinimized !== rightMinimized) {
          return leftMinimized - rightMinimized;
        }

        if (left.kind !== right.kind) {
          return left.kind === "widget" ? -1 : 1;
        }

        return left.primaryLabel.localeCompare(right.primaryLabel);
      })
      .slice(0, 8);
  }, [activeWorkspace?.widgets, widgetSearchQuery, workspaceTasks]);

  const showWidgetSearchResults = isWidgetSearchOpen && hasSearchQuery;
  const effectiveHighlightedSearchIndex = searchResults.length === 0
    ? 0
    : Math.min(highlightedSearchIndex, searchResults.length - 1);

  const persistThemeColor = (themeColor: typeof settings.appearance.themeColor) => {
    const currentSettings = useSettingsStore.getState().settings;
    const currentThemeColor = currentSettings.appearance.themeColor;
    if (
      currentThemeColor.h === themeColor.h
      && currentThemeColor.s === themeColor.s
      && currentThemeColor.v === themeColor.v
      && currentThemeColor.a === themeColor.a
    ) {
      return;
    }

    const nextSettings: AppSettings = {
      ...currentSettings,
      appearance: {
        ...currentSettings.appearance,
        themeColor,
        themePresetId: getPresetIdForColor(themeColor),
      },
    };
    updateSettings(nextSettings);
  };

  useEffect(() => () => {
    if (persistThemeTimerRef.current !== null) {
      window.clearTimeout(persistThemeTimerRef.current);
    }
  }, []);

  useImperativeHandle(ref, () => ({
    openWidgetSearch: () => {
      setIsWidgetSearchOpen(true);
      window.setTimeout(() => {
        widgetSearchInputRef.current?.focus();
        widgetSearchInputRef.current?.select();
      }, 40);
    },
  }), []);

  useEffect(() => {
    if (!isWidgetSearchOpen) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      widgetSearchInputRef.current?.focus();
      widgetSearchInputRef.current?.select();
    }, 40);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [isWidgetSearchOpen]);

  useEffect(() => {
    if (!isWidgetSearchOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (!widgetSearchContainerRef.current?.contains(event.target as Node)) {
        setIsWidgetSearchOpen(false);
        setWidgetSearchQuery("");
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsWidgetSearchOpen(false);
        setWidgetSearchQuery("");
      }
    };

    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isWidgetSearchOpen]);

  const handleThemeChange = (themeColor: typeof settings.appearance.themeColor) => {
    latestThemeDraftRef.current = themeColor;
    setThemeDraft(themeColor);
    setHsva(themeColor);

    if (persistThemeTimerRef.current !== null) {
      window.clearTimeout(persistThemeTimerRef.current);
    }

    persistThemeTimerRef.current = window.setTimeout(() => {
      persistThemeColor(latestThemeDraftRef.current);
      persistThemeTimerRef.current = null;
    }, 120);
  };

  const handleClosePicker = () => {
    if (persistThemeTimerRef.current !== null) {
      window.clearTimeout(persistThemeTimerRef.current);
      persistThemeTimerRef.current = null;
    }

    persistThemeColor(latestThemeDraftRef.current);
    setIsPickerOpen(false);
  };

  const focusSearchedWidget = async (widget: WidgetInstance) => {
    if (widget.layout?.minimized) {
      await restoreMinimizedWidget(widget.id);
    } else {
      setFocusedWidgetId(widget.id);
      await bringWidgetToFront(widget.id);
    }

    setViewportTargetWidgetId(widget.id);
    setIsWidgetSearchOpen(false);
    setWidgetSearchQuery("");
  };

  const openSearchedTask = async (task: TaskEntity) => {
    const navigationWidget = findTaskNavigationWidget(task, activeWorkspace?.widgets ?? []);

    if (navigationWidget) {
      if (navigationWidget.layout?.minimized) {
        await restoreMinimizedWidget(navigationWidget.id);
      } else {
        setFocusedWidgetId(navigationWidget.id);
        await bringWidgetToFront(navigationWidget.id);
      }

      if (navigationWidget.type === "task_list") {
        setTaskSearchQuery(task.title);
      }

      setViewportTargetWidgetId(navigationWidget.id);
    }

    openTaskDetails(task.id);
    setIsWidgetSearchOpen(false);
    setWidgetSearchQuery("");
  };

  const handleWidgetSearchKeyDown = async (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (searchResults.length > 0) {
        setHighlightedSearchIndex((currentIndex) => (currentIndex + 1) % searchResults.length);
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (searchResults.length > 0) {
        setHighlightedSearchIndex((currentIndex) => (
          currentIndex === 0 ? searchResults.length - 1 : currentIndex - 1
        ));
      }
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      const selectedResult = searchResults[effectiveHighlightedSearchIndex] ?? searchResults[0];
      if (selectedResult) {
        if (selectedResult.kind === "widget" && selectedResult.widget) {
          await focusSearchedWidget(selectedResult.widget);
        }

        if (selectedResult.kind === "task" && selectedResult.task) {
          await openSearchedTask(selectedResult.task);
        }
      }
    }
  };

  return (
    <>
      <header
        className="fixed top-0 left-0 right-0 h-[52px] flex items-center justify-between px-4 z-[100] select-none"
        style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      >
        <div className="w-[70px] h-full shrink-0" />

        {showWorkspaceActions ? (
          <ActiveTimeTrackingPill isSidebarOpen={isSidebarOpen} />
        ) : null}

        <div
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          <div className="group flex items-center gap-1 rounded-full border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)] px-1.5 py-1 backdrop-blur-xl shadow-lg transition-all duration-300 ease-out">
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

        <div
          className="flex items-center gap-2"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          {showWorkspaceActions ? (
            <div ref={widgetSearchContainerRef} className="relative">
              <motion.div
                initial={false}
                animate={{
                  width: isWidgetSearchOpen ? 276 : 36,
                }}
                transition={{ duration: 0.72, ease: [0.22, 1, 0.36, 1] }}
                className="relative flex h-9 items-center overflow-hidden rounded-[999px] border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)] text-[var(--text-secondary)] backdrop-blur-xl shadow-lg"
              >
                <button
                  type="button"
                  onClick={() => {
                    if (isWidgetSearchOpen) {
                      widgetSearchInputRef.current?.focus();
                      return;
                    }

                    setIsWidgetSearchOpen(true);
                  }}
                  aria-label="Search widgets"
                  title="Search widgets"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors duration-300 hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)] hover:text-[var(--text-primary)]"
                >
                  <Search size={14} strokeWidth={2.2} />
                </button>

                <AnimatePresence initial={false}>
                  {isWidgetSearchOpen ? (
                    <motion.div
                      key="widget-search-input"
                      initial={{ opacity: 0, x: 12 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 12 }}
                      transition={{ duration: 0.22, ease: "easeOut" }}
                      className="flex min-w-0 flex-1 items-center pr-3"
                    >
                      <input
                        ref={widgetSearchInputRef}
                        type="text"
                        value={widgetSearchQuery}
                        onChange={(event) => {
                          setWidgetSearchQuery(event.target.value);
                          setHighlightedSearchIndex(0);
                        }}
                        onKeyDown={(event) => {
                          void handleWidgetSearchKeyDown(event);
                        }}
                        placeholder="Search widgets"
                        className="h-9 w-full bg-transparent text-[13px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]/70"
                      />
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </motion.div>

              <AnimatePresence>
                {showWidgetSearchResults ? (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.97 }}
                    transition={{ duration: 0.18, ease: "easeOut" }}
                    className="absolute right-0 top-full z-[115] mt-3 w-[276px] overflow-hidden rounded-[22px] border shadow-[0_28px_90px_rgba(0,0,0,0.34)] backdrop-blur-3xl"
                    style={{
                      borderColor: "var(--surface-border)",
                      background: "var(--surface-1)",
                    }}
                  >
                    {searchResults.length > 0 ? (
                      <div className="py-1.5">
                        {searchResults.map((result, index) => (
                          <button
                            key={result.id}
                            type="button"
                            onMouseEnter={() => setHighlightedSearchIndex(index)}
                            onClick={() => {
                              if (result.kind === "widget" && result.widget) {
                                void focusSearchedWidget(result.widget);
                              }

                              if (result.kind === "task" && result.task) {
                                void openSearchedTask(result.task);
                              }
                            }}
                            className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left transition-colors ${
                              effectiveHighlightedSearchIndex === index
                                ? "bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)]"
                                : "hover:bg-[var(--surface-2)]"
                            }`}
                          >
                            <span className="min-w-0 truncate text-[13px] font-medium text-[var(--text-primary)]">
                              {result.primaryLabel}
                            </span>
                            <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--text-secondary)]">
                              {result.secondaryLabel}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="px-3 py-3 text-[12px] text-[var(--text-secondary)]">
                        No widgets/tasks found.
                      </div>
                    )}
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          ) : null}

          {showWorkspaceActions && showZoomControls ? (
            <div className="flex h-9 items-center overflow-hidden rounded-full border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)] text-[var(--text-secondary)] backdrop-blur-xl shadow-lg">
              <button
                type="button"
                disabled={!canZoomOut}
                onClick={() => activeWorkspaceId && requestWorkspaceZoom(clampWorkspaceZoom(workspaceZoom - WORKSPACE_ZOOM_STEP))}
                className="flex h-full w-10 items-center justify-center rounded-l-full transition-colors hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)] hover:text-[var(--text-primary)] disabled:cursor-default disabled:text-[var(--text-secondary)]/45 disabled:hover:bg-transparent"
                aria-label="Zoom out workspace"
                title="Zoom out"
              >
                <Minus size={14} strokeWidth={2.2} />
              </button>

              <span className="h-3.5 w-px bg-current opacity-30" aria-hidden="true" />

              <button
                type="button"
                onClick={requestWorkspaceOverview}
                className="flex h-full w-10 items-center justify-center transition-colors hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)] hover:text-[var(--text-primary)]"
                aria-label="Fit workspace overview"
                title="Fit workspace"
              >
                <ScanSearch size={14} strokeWidth={2.2} />
              </button>

              <span className="h-3.5 w-px bg-current opacity-30" aria-hidden="true" />

              <button
                type="button"
                disabled={!canZoomIn}
                onClick={() => activeWorkspaceId && requestWorkspaceZoom(clampWorkspaceZoom(workspaceZoom + WORKSPACE_ZOOM_STEP))}
                className="flex h-full w-10 items-center justify-center rounded-r-full transition-colors hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.08)] hover:text-[var(--text-primary)] disabled:cursor-default disabled:text-[var(--text-secondary)]/45 disabled:hover:bg-transparent"
                aria-label="Zoom in workspace"
                title="Zoom in"
              >
                <Plus size={14} strokeWidth={2.2} />
              </button>
            </div>
          ) : null}

          {showWorkspaceActions ? (
            <GlassIconButton onClick={onAddWidget}>
              <Plus size={16} strokeWidth={2} />
            </GlassIconButton>
          ) : null}

          {showThemePicker && showThemeControl ? (
            <div className="relative">
              <GlassIconButton
                onClick={() => {
                  if (isPickerOpen) {
                    handleClosePicker();
                    return;
                  }

                  latestThemeDraftRef.current = settings.appearance.themeColor;
                  setThemeDraft(settings.appearance.themeColor);
                  setIsPickerOpen(true);
                }}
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
                      hsva={themeDraft}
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

          {showWorkspaceActions && onToggleAIInputBar ? (
            <GlassIconButton
              onClick={onToggleAIInputBar}
              isActive={isAIInputBarVisible}
            >
              <PanelBottom size={14} strokeWidth={2} />
            </GlassIconButton>
          ) : null}
        </div>
      </header>

      {isPickerOpen && showThemePicker && showThemeControl && (
        <div
          className="fixed inset-0 z-[90] bg-transparent"
          onClick={handleClosePicker}
        />
      )}
    </>
  );
});

TitleBar.displayName = 'TitleBar';
