import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WIDGET_CATALOG } from '../../lib/widgetCatalog';
import type { WidgetInstance } from '../../types/widget';

interface MinimizedWidgetRailProps {
  widgets: WidgetInstance[];
  onRestoreWidget: (widgetId: string) => void;
}

const COLLAPSED_OFFSET_PX = 18;

export const MinimizedWidgetRail: React.FC<MinimizedWidgetRailProps> = ({
  widgets,
  onRestoreWidget,
}) => {
  const [activeWidgetId, setActiveWidgetId] = useState<string | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const hoverLockedRef = useRef(false);

  const minimizedWidgets = useMemo(() => (
    widgets
      .filter((widget) => widget.layout?.minimized)
      .sort((left, right) => {
        const leftMinimizedAt = left.layout?.minimizedAt ?? '';
        const rightMinimizedAt = right.layout?.minimizedAt ?? '';
        return rightMinimizedAt.localeCompare(leftMinimizedAt);
      })
  ), [widgets]);

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    clearCloseTimer();
    hoverLockedRef.current = true;

    const timeoutId = window.setTimeout(() => {
      hoverLockedRef.current = false;
    }, 140);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [clearCloseTimer, minimizedWidgets.length]);

  useEffect(() => () => {
    clearCloseTimer();
  }, [clearCloseTimer]);

  const openRailForWidget = (widgetId: string) => {
    if (hoverLockedRef.current) {
      return;
    }
    clearCloseTimer();
    setActiveWidgetId(widgetId);
  };

  const queueRailClose = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setActiveWidgetId(null);
      closeTimerRef.current = null;
    }, 80);
  };

  if (minimizedWidgets.length === 0) {
    return null;
  }

  const effectiveActiveWidgetId = minimizedWidgets.some((widget) => widget.id === activeWidgetId)
    ? activeWidgetId
    : null;

  return (
    <div className="pointer-events-none absolute inset-y-0 right-0 z-[70] flex items-center">
      <div
        className="mr-3 transition-transform duration-300 ease-out"
        style={{ transform: `translateX(${effectiveActiveWidgetId ? 0 : COLLAPSED_OFFSET_PX}px)` }}
      >
        <div
          className="-ml-48 flex max-h-[calc(100vh-9rem)] flex-col items-end gap-2 overflow-y-auto overflow-x-visible py-2 pl-48 pr-0.5 custom-scrollbar"
        >
          {minimizedWidgets.map((widget) => {
            const widgetDefinition = WIDGET_CATALOG.find((definition) => definition.type === widget.type);
            const WidgetIcon = widgetDefinition?.icon;
            const isWidgetActive = effectiveActiveWidgetId === widget.id;

            return (
              <div key={widget.id} className="relative flex h-9 items-center pointer-events-none">
                <div
                  className="pointer-events-none absolute right-[calc(100%+0.75rem)] top-0 flex h-9 items-center whitespace-nowrap rounded-full border px-3 text-[11px] font-black tracking-[0.12em] backdrop-blur-xl transition duration-200"
                  style={{
                    borderColor: 'var(--surface-border)',
                    background: 'var(--surface-1)',
                    color: 'var(--text-primary)',
                    opacity: isWidgetActive ? 1 : 0,
                    transform: `translateX(${isWidgetActive ? '-0.25rem' : '0'})`,
                  }}
                >
                  {widget.name}
                </div>
                <button
                  type="button"
                  onClick={() => onRestoreWidget(widget.id)}
                  onPointerEnter={() => openRailForWidget(widget.id)}
                  onPointerMove={() => openRailForWidget(widget.id)}
                  onPointerLeave={() => queueRailClose()}
                  onFocus={() => {
                    clearCloseTimer();
                    setActiveWidgetId(widget.id);
                  }}
                  onBlur={() => {
                    queueRailClose();
                  }}
                  className="pointer-events-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] text-[var(--text-secondary)] transition duration-200 hover:-translate-x-0.5 hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] hover:text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.36)]"
                  aria-label={`Restore ${widget.name}`}
                >
                  {WidgetIcon ? <WidgetIcon size={15} strokeWidth={2.2} /> : <span className="text-[11px] font-black">{widget.name.slice(0, 1).toUpperCase()}</span>}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
