import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search } from 'lucide-react';
import { LiquidContainer } from './LiquidContainer';
import { WIDGET_CATALOG } from '../../lib/widgetCatalog';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';

interface WidgetSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (widgetType: string) => void;
  onExitComplete?: () => void;
}

const homeSurfaceStyles = {
  panel: {
    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.62)',
    borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.74)',
    boxShadow: '0 10px 28px -18px rgba(15,23,42,0.18)',
  },
  panelStrong: {
    background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.72)',
    borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.84)',
  },
} as const;

const widgetSectionDefinitions = [
  {
    id: 'essential',
    title: 'Essential Tools',
    widgetTypes: ['checklist', 'task_list', 'notes'],
  },
  {
    id: 'workspace',
    title: 'Workspace Systems',
    widgetTypes: ['kanban', 'epic_overview', 'workflow_builder'],
  },
  {
    id: 'support',
    title: 'Support Tools',
    widgetTypes: ['calendar', 'tracker', 'clock'],
  },
] as const;

export const WidgetSelectorModal: React.FC<WidgetSelectorModalProps> = ({
  isOpen,
  onClose,
  onSelect,
  onExitComplete,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const normalizedQuery = searchQuery.trim().toLowerCase();

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 160);

    return () => window.clearTimeout(timeoutId);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const handleClose = () => {
    onClose();
  };

  const handleSelect = (widgetType: string) => {
    onSelect(widgetType);
  };

  const handleExitComplete = () => {
    setSearchQuery('');
    onExitComplete?.();
  };

  const sections = useMemo(() => {
    return widgetSectionDefinitions
      .map((section) => {
        const widgets = section.widgetTypes
          .map((widgetType) => WIDGET_CATALOG.find((widget) => widget.type === widgetType))
          .filter((widget): widget is NonNullable<typeof widget> => Boolean(widget))
          .filter((widget) => {
            if (!normalizedQuery) return true;
            return [widget.title, widget.description, section.title]
              .join(' ')
              .toLowerCase()
              .includes(normalizedQuery);
          });

        return { ...section, widgets };
      })
      .filter((section) => section.widgets.length > 0);
  }, [normalizedQuery]);

  const resultCount = sections.reduce((total, section) => total + section.widgets.length, 0);

  return (
    <AnimatePresence onExitComplete={handleExitComplete}>
      {isOpen && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center"
          {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
        >
          <style>{`
            .widget-selector-scroll::-webkit-scrollbar {
              display: none;
            }
          `}</style>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="pointer-events-none absolute inset-0"
            style={{
              backdropFilter: 'blur(18px) saturate(0.82) brightness(0.9)',
              WebkitBackdropFilter: 'blur(18px) saturate(0.82) brightness(0.9)',
              willChange: 'opacity',
            }}
          />

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            onClick={handleClose}
            className="absolute inset-0 cursor-pointer"
            style={{
              backgroundColor: 'rgba(0, 0, 0, 0.2)',
              backgroundImage:
                'linear-gradient(180deg, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.04), rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.01))',
              willChange: 'opacity',
            }}
          />

          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label="Add widget"
            {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
            initial={{ opacity: 0, y: 12, scale: 0.992 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none relative flex h-full w-full max-w-[1024px] flex-col items-center px-6 pb-32 pt-16"
            style={{ willChange: 'transform, opacity' }}
          >
            <div
              className="pointer-events-auto widget-selector-scroll w-full overflow-y-auto"
              style={{
                scrollbarWidth: 'none',
                msOverflowStyle: 'none',
                paddingBottom: '4rem',
              }}
            >
              <div className="mx-auto flex w-full max-w-[960px] flex-col gap-8">
                {sections.length === 0 ? (
                  <EmptyState query={searchQuery} />
                ) : (
                  sections.map((section) => (
                    <section key={section.id} className="flex flex-col gap-4">
                      <div className="flex items-center gap-4 px-2">
                        <h2 className="text-[11px] font-bold uppercase tracking-[0.15em] text-[var(--text-secondary)] opacity-100">
                          {section.title}
                        </h2>
                        <div
                          className="h-[1px] flex-1"
                          style={{ backgroundColor: 'var(--text-secondary)', opacity: 0.18 }}
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {section.widgets.map((widget) => {
                          const Icon = widget.icon;

                          return (
                            <button
                              key={widget.type}
                              type="button"
                              onClick={() => handleSelect(widget.type)}
                              className="group flex min-h-[140px] w-full flex-col items-start gap-3 rounded-[24px] border p-5 text-left backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)]"
                              style={{
                                ...homeSurfaceStyles.panel,
                                boxShadow: '0 28px 56px -28px rgba(15,23,42,0.4), 0 14px 26px -18px rgba(15,23,42,0.22)',
                              }}
                            >
                              <div
                                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] transition-transform duration-300 group-hover:scale-110"
                                style={homeSurfaceStyles.panelStrong}
                              >
                                <Icon size={18} className="text-[var(--text-primary)]" />
                              </div>

                              <div className="min-w-0 mt-1">
                                <h3 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
                                  {widget.title}
                                </h3>
                                <p className="mt-1.5 line-clamp-2 text-[13px] leading-snug text-[var(--text-secondary)] opacity-100">
                                  {widget.description}
                                </p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  ))
                )}
              </div>
            </div>

            <div className="pointer-events-auto absolute bottom-8 left-1/2 flex w-full -translate-x-1/2 justify-center px-6">
              <LiquidContainer
                className="flex min-h-[44px] h-auto rounded-[40px] w-[400px] sm:w-[500px] md:w-[600px] shadow-lg flex-shrink-0"
                contentClassName="w-full h-full px-5 py-[12px] flex items-center gap-3"
                style={homeSurfaceStyles.panel}
              >
                <Search size={15} className="shrink-0 text-[var(--text-secondary)]" />
                <input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search widgets..."
                  className="w-full border-none bg-transparent text-[14px] font-medium text-[var(--text-primary)] outline-none placeholder-[var(--text-secondary)] focus:ring-0"
                />
                <span className="shrink-0 text-[11px] font-semibold text-[var(--text-secondary)]">
                  {resultCount}
                </span>
              </LiquidContainer>
            </div>
          </motion.section>
        </div>
      )}
    </AnimatePresence>
  );
};

const EmptyState = ({ query }: { query: string }) => (
  <div className="flex min-h-[300px] items-center justify-center">
    <div
      className="flex w-full max-w-[420px] flex-col items-center rounded-[24px] border px-6 py-10 text-center backdrop-blur-md"
      style={homeSurfaceStyles.panel}
    >
      <div
        className="flex h-12 w-12 items-center justify-center rounded-[16px]"
        style={homeSurfaceStyles.panelStrong}
      >
        <Search size={20} className="text-[var(--text-primary)] opacity-50" />
      </div>
      <h3 className="mt-5 text-[16px] font-semibold tracking-tight text-[var(--text-primary)]">
        No widgets found
      </h3>
      <p className="mt-2 text-[13px] leading-relaxed text-[var(--text-secondary)] opacity-80">
        No results for "{query.trim()}". Try another keyword.
      </p>
    </div>
  </div>
);
