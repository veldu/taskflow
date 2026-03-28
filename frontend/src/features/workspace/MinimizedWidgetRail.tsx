import React, { useMemo, useState } from 'react';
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
  const [isExpanded, setIsExpanded] = useState(false);

  const minimizedWidgets = useMemo(() => (
    widgets
      .filter((widget) => widget.layout?.minimized)
      .sort((left, right) => {
        const leftMinimizedAt = left.layout?.minimizedAt ?? '';
        const rightMinimizedAt = right.layout?.minimizedAt ?? '';
        return rightMinimizedAt.localeCompare(leftMinimizedAt);
      })
  ), [widgets]);

  if (minimizedWidgets.length === 0) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute inset-y-0 right-0 z-[70] flex items-center">
      <div
        className="pointer-events-auto mr-3 transition-transform duration-300 ease-out"
        style={{ transform: `translateX(${isExpanded ? 0 : COLLAPSED_OFFSET_PX}px)` }}
        onMouseEnter={() => setIsExpanded(true)}
        onMouseLeave={() => setIsExpanded(false)}
        onFocusCapture={() => setIsExpanded(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setIsExpanded(false);
          }
        }}
      >
        <div className="-ml-48 flex max-h-[calc(100vh-9rem)] flex-col items-end gap-2 overflow-y-auto overflow-x-visible py-2 pl-48 pr-0.5 custom-scrollbar">
          {minimizedWidgets.map((widget) => {
            const widgetDefinition = WIDGET_CATALOG.find((definition) => definition.type === widget.type);
            const WidgetIcon = widgetDefinition?.icon;

            return (
              <div key={widget.id} className="group relative flex items-center">
                <div
                  className="pointer-events-none absolute right-full top-1/2 mr-3 -translate-y-1/2 whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-black tracking-[0.12em] opacity-0 shadow-[0_12px_32px_rgba(15,23,42,0.18)] backdrop-blur-xl transition duration-200 group-hover:-translate-x-1 group-hover:opacity-100 group-focus-within:-translate-x-1 group-focus-within:opacity-100"
                  style={{
                    borderColor: 'var(--surface-border)',
                    background: 'var(--surface-1)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {widget.name}
                </div>
                <button
                  type="button"
                  onClick={() => onRestoreWidget(widget.id)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] text-[var(--text-secondary)] shadow-[0_10px_26px_rgba(15,23,42,0.16)] transition duration-200 hover:-translate-x-0.5 hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] hover:text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.36)]"
                  title={widget.name}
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
