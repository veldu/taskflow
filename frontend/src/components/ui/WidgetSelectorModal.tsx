import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search } from 'lucide-react';
import { LiquidContainer } from './LiquidContainer';
import { WIDGET_CATALOG } from '../../lib/widgetCatalog';

interface WidgetSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (widgetType: string) => void;
}

const widgetSectionDefinitions = [
  {
    id: 'essential',
    title: 'Essential Tools',
    widgetTypes: ['notes', 'checklist', 'task_list'],
  },
  {
    id: 'workspace',
    title: 'Workspace Systems',
    widgetTypes: ['kanban', 'calendar', 'workflow_builder'],
  },
  {
    id: 'support',
    title: 'Support Tools',
    widgetTypes: ['tracker', 'clock'],
  },
] as const;

export const WidgetSelectorModal: React.FC<WidgetSelectorModalProps> = ({
  isOpen,
  onClose,
  onSelect,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const normalizedQuery = searchQuery.trim().toLowerCase();

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
      return;
    }

    const timeoutId = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 160);

    return () => window.clearTimeout(timeoutId);
  }, [isOpen]);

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
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center">
          <style>{`
            .widget-selector-scroll::-webkit-scrollbar {
              display: none;
            }
          `}</style>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute inset-0"
            style={{
              backdropFilter: 'blur(34px) saturate(145%) contrast(0.92)',
              WebkitBackdropFilter: 'blur(34px) saturate(145%) contrast(0.92)',
            }}
          />

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 cursor-pointer"
            style={{
              background:
                'linear-gradient(180deg, rgba(248,248,246,0.2), rgba(248,248,246,0.14))',
              backdropFilter: 'blur(28px) brightness(0.98)',
              WebkitBackdropFilter: 'blur(28px) brightness(0.98)',
            }}
          />

          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 35%, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.1), transparent 58%)',
            }}
          />

          <motion.section
            role="dialog"
            aria-modal="true"
            aria-label="Add widget"
            initial={{ opacity: 0, scale: 0.98, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 10 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-none relative flex h-full w-full max-w-[1024px] flex-col items-center px-6 pb-32 pt-16"
          >
            <div
              className="pointer-events-auto widget-selector-scroll w-full overflow-y-auto"
              style={{
                scrollbarWidth: 'none',
                msOverflowStyle: 'none',
                maskImage: 'linear-gradient(to bottom, black 80%, transparent 100%)',
                WebkitMaskImage: 'linear-gradient(to bottom, black 80%, transparent 100%)',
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
                        <h2 className="text-[11px] font-bold uppercase tracking-[0.15em] text-[var(--text-secondary)] opacity-80">
                          {section.title}
                        </h2>
                        <div className="h-[1px] flex-1 bg-[var(--text-secondary)] opacity-10" />
                      </div>

                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {section.widgets.map((widget) => {
                          const Icon = widget.icon;

                          return (
                            <button
                              key={widget.type}
                              type="button"
                              onClick={() => onSelect(widget.type)}
                              className="group flex min-h-[140px] w-full flex-col items-start gap-3 rounded-[24px] border border-white/40 bg-white/50 p-5 text-left shadow-[0_4px_24px_-8px_rgba(0,0,0,0.05)] backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:bg-white/70 hover:shadow-[0_8px_32px_-8px_rgba(0,0,0,0.1)]"
                            >
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] bg-white/80 shadow-sm transition-transform duration-300 group-hover:scale-110">
                                <Icon size={18} className="text-[var(--text-primary)]" />
                              </div>

                              <div className="min-w-0 mt-1">
                                <h3 className="text-[15px] font-semibold tracking-tight text-[var(--text-primary)]">
                                  {widget.title}
                                </h3>
                                <p className="mt-1.5 line-clamp-2 text-[13px] leading-snug text-[var(--text-secondary)] opacity-80">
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

            <div className="pointer-events-auto absolute bottom-8 left-1/2 flex w-full max-w-[560px] -translate-x-1/2 justify-center px-6">
              <LiquidContainer
                className="flex h-auto min-h-[48px] w-full flex-shrink-0 rounded-[24px] border border-white/50 bg-white/80 shadow-[0_8px_32px_-8px_rgba(0,0,0,0.15)] backdrop-blur-xl transition-shadow focus-within:shadow-[0_8px_32px_-8px_rgba(0,0,0,0.25)]"
                contentClassName="flex h-full w-full items-center gap-3 px-5 py-[12px]"
              >
                <Search size={16} className="shrink-0 text-[var(--text-secondary)]" />
                <input
                  ref={searchInputRef}
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search widgets..."
                  className="w-full border-none bg-transparent text-[14px] font-medium text-[var(--text-primary)] outline-none placeholder-[var(--text-secondary)] focus:ring-0"
                />
                <span className="shrink-0 rounded-full bg-[var(--text-secondary)]/10 px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] opacity-60">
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
    <div className="flex w-full max-w-[420px] flex-col items-center rounded-[24px] border border-white/40 bg-white/40 px-6 py-10 text-center shadow-sm backdrop-blur-md">
      <div className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-white/60 shadow-sm">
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
