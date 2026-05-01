import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Timer } from 'lucide-react';
import { useCalendarStore } from '../../store/useCalendarStore';
import { useWidgetStore } from '../../store/useWidgetStore';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import { useWorkspaceUIStore } from '../../store/useWorkspaceUIStore';
import { formatMillisecondsAsClockDuration } from '../../lib/taskTime';
import type { WidgetInstance } from '../../types/widget';

interface ActiveTimeTrackingPillProps {
  isSidebarOpen: boolean;
}

const EMPTY_WIDGETS: WidgetInstance[] = [];

const parseBackendDateTime = (value: string): number => {
  const trimmedValue = value.trim();
  const normalizedValue = /([zZ]|[+-]\d{2}:\d{2})$/.test(trimmedValue)
    ? trimmedValue
    : `${trimmedValue.replace(' ', 'T')}Z`;
  const parsedTimestamp = Date.parse(normalizedValue);

  if (Number.isFinite(parsedTimestamp)) {
    return parsedTimestamp;
  }

  return Date.parse(trimmedValue);
};

export const ActiveTimeTrackingPill: React.FC<ActiveTimeTrackingPillProps> = ({ isSidebarOpen }) => {
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const activeTimeEntry = useCalendarStore((state) => activeWorkspaceId ? (state.activeTimeEntryByWorkspace[activeWorkspaceId] ?? null) : null);
  const ensureTrackerBootstrap = useCalendarStore((state) => state.ensureTrackerBootstrap);
  const workspaceWidgets = useWorkspaceStore((state) => {
    if (!state.activeWorkspaceId) {
      return EMPTY_WIDGETS;
    }

    return state.workspaces.find((workspace) => workspace.id === state.activeWorkspaceId)?.widgets ?? EMPTY_WIDGETS;
  });
  const bringWidgetToFront = useWidgetStore((state) => state.bringWidgetToFront);
  const restoreMinimizedWidget = useWidgetStore((state) => state.restoreMinimizedWidget);
  const setFocusedWidgetId = useWorkspaceUIStore((state) => state.setFocusedWidgetId);
  const setViewportTargetWidgetId = useWorkspaceUIStore((state) => state.setViewportTargetWidgetId);
  const setActivePage = useWorkspaceUIStore((state) => state.setActivePage);
  const registerOpenedPage = useWorkspaceUIStore((state) => state.registerOpenedPage);
  const openTaskDetails = useWorkspaceUIStore((state) => state.openTaskDetails);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!activeWorkspaceId) {
      return;
    }

    void ensureTrackerBootstrap(activeWorkspaceId);
  }, [activeWorkspaceId, ensureTrackerBootstrap]);

  useEffect(() => {
    if (!activeTimeEntry || activeTimeEntry.ended_at) {
      return;
    }

    const intervalId = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [activeTimeEntry]);

  const trackerWidget = useMemo(
    () => workspaceWidgets.find((widget) => widget.type === 'tracker') ?? null,
    [workspaceWidgets],
  );

  if (!activeTimeEntry || activeTimeEntry.ended_at) {
    return null;
  }

  const elapsedMs = Math.max(0, nowMs - parseBackendDateTime(activeTimeEntry.started_at));
  const displayDuration = formatMillisecondsAsClockDuration(elapsedMs);

  const handleClick = async () => {
    if (trackerWidget) {
      if (activeWorkspaceId && trackerWidget.page_id) {
        setActivePage(activeWorkspaceId, trackerWidget.page_id);
        registerOpenedPage(activeWorkspaceId, trackerWidget.page_id);
      }

      if (trackerWidget.layout?.minimized) {
        await restoreMinimizedWidget(trackerWidget.id);
        setViewportTargetWidgetId(trackerWidget.id);
        return;
      }

      setFocusedWidgetId(trackerWidget.id);
      await bringWidgetToFront(trackerWidget.id);
      setViewportTargetWidgetId(trackerWidget.id);
      return;
    }

    openTaskDetails(activeTimeEntry.task_id);
  };

  return (
    <div
      className={`absolute top-1/2 ${isSidebarOpen ? 'left-[calc(16rem+24px)]' : 'left-[110px]'} -translate-y-1/2 transition-[left] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]`}
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
    >
      <AnimatePresence initial={false}>
        <motion.button
          key={activeTimeEntry.id}
          type="button"
          onClick={() => void handleClick()}
          initial={{ opacity: 0, y: -6, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -6, scale: 0.96 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          className="group flex h-9 max-w-[180px] items-center gap-2 rounded-full border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.34)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)] px-3 text-[var(--text-secondary)] shadow-lg backdrop-blur-xl transition-colors hover:border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.5)] hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)] hover:text-[var(--text-primary)]"
          aria-label="Open active time tracking"
          title="Active time tracking"
        >
          <Timer size={14} strokeWidth={2.3} className="shrink-0 opacity-85 transition-opacity group-hover:opacity-100" />
          <span className="font-mono text-[12px] font-black tabular-nums tracking-[0.02em]">
            {displayDuration}
          </span>
        </motion.button>
      </AnimatePresence>
    </div>
  );
};
