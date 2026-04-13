import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/utils';
import { useWorkspaceOverlayScale, useWorkspaceOverlayZIndex } from '../../features/workspace/useWorkspaceOverlay';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';

export interface DropdownSelectItem {
  id: string;
  label: string;
  description?: string;
  color?: string;
  icon?: React.ReactNode;
  keywords?: string[];
}

type DropdownSelectSingleProps = {
  label?: string;
  menuTitle?: string;
  items: DropdownSelectItem[];
  selectionMode?: 'single';
  selectedId?: string | null;
  onSelect: (id: string | null) => void;
  selectedIds?: never;
  onToggle?: never;
};

type DropdownSelectMultipleProps = {
  label?: string;
  menuTitle?: string;
  items: DropdownSelectItem[];
  selectionMode: 'multiple';
  selectedIds: string[];
  onToggle: (id: string) => void;
  selectedId?: never;
  onSelect?: never;
};

type DropdownSelectSharedProps = {
  emptyLabel?: string;
  overlayScale?: number;
  overlayZIndex?: number;
  searchable?: boolean;
  searchPlaceholder?: string;
  triggerClassName?: string;
  triggerStyle?: React.CSSProperties;
  triggerAriaLabel?: string;
  disabled?: boolean;
  clearable?: boolean;
  footerAction?: {
    label: string;
    onClick: () => void;
  };
  renderTriggerContent?: (args: {
    isOpen: boolean;
    selectedItem: DropdownSelectItem | null;
    selectedItems: DropdownSelectItem[];
  }) => React.ReactNode;
};

type DropdownSelectProps = (DropdownSelectSingleProps | DropdownSelectMultipleProps) & DropdownSelectSharedProps;

export const DropdownSelect: React.FC<DropdownSelectProps> = ({
  label,
  menuTitle,
  items,
  selectionMode = 'single',
  selectedId,
  onSelect,
  selectedIds,
  onToggle,
  emptyLabel = 'No options',
  overlayScale,
  overlayZIndex,
  searchable = false,
  searchPlaceholder = 'Search...',
  triggerClassName,
  triggerStyle,
  triggerAriaLabel,
  disabled = false,
  clearable = false,
  footerAction,
  renderTriggerContent,
}) => {
  const isMultiple = selectionMode === 'multiple';
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [panelRect, setPanelRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const inheritedOverlayScale = useWorkspaceOverlayScale();
  const inheritedOverlayZIndex = useWorkspaceOverlayZIndex();
  const effectiveOverlayScale = overlayScale ?? inheritedOverlayScale;
  const effectiveOverlayZIndex = overlayZIndex ?? inheritedOverlayZIndex;

  const closeDropdown = () => {
    setIsOpen(false);
    setSearchQuery('');
  };

  const resolvedSelectedIds = useMemo(
    () => (isMultiple ? selectedIds ?? [] : []),
    [isMultiple, selectedIds],
  );

  const selectedItem = useMemo(
    () => (!isMultiple && selectedId ? items.find((item) => item.id === selectedId) ?? null : null),
    [isMultiple, items, selectedId],
  );

  const selectedItems = useMemo(
    () => (isMultiple
      ? items.filter((item) => resolvedSelectedIds.includes(item.id))
      : selectedItem ? [selectedItem] : []),
    [isMultiple, items, resolvedSelectedIds, selectedItem],
  );

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return items;
    }

    return items.filter((item) => {
      const haystack = [
        item.label,
        item.description ?? '',
        ...(item.keywords ?? []),
      ].join(' ').toLowerCase();
      return haystack.includes(query);
    });
  }, [items, searchQuery]);

  const triggerSummary = useMemo(() => {
    if (!isMultiple) {
      return selectedItem?.label ?? emptyLabel;
    }

    if (selectedItems.length === 0) {
      return emptyLabel;
    }

    if (selectedItems.length === 1) {
      return selectedItems[0].label;
    }

    if (selectedItems.length === 2) {
      return `${selectedItems[0].label}, ${selectedItems[1].label}`;
    }

    return `${selectedItems.length} selected`;
  }, [emptyLabel, isMultiple, selectedItem, selectedItems]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) {
        return;
      }

      const scale = effectiveOverlayScale > 0 ? effectiveOverlayScale : 1;
      const targetVisualWidth = Math.min(
        Math.max(rect.width + (48 * scale), 320 * scale),
        window.innerWidth - 32,
      );
      const panelWidth = targetVisualWidth / scale;
      const visualWidth = panelWidth * scale;
      const left = Math.max(16, Math.min(rect.left + (rect.width / 2) - (visualWidth / 2), window.innerWidth - visualWidth - 16));
      const top = Math.min(rect.bottom + 12, window.innerHeight - 24);

      setPanelRect({
        top,
        left,
        width: panelWidth,
      });
    };

    updatePosition();

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) {
        return;
      }
      closeDropdown();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeDropdown();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [effectiveOverlayScale, isOpen]);

  useEffect(() => {
    if (!isOpen || !searchable) {
      return;
    }

    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }, 10);

    return () => window.clearTimeout(timer);
  }, [isOpen, searchable]);

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={triggerAriaLabel}
        onClick={() => {
          if (disabled) {
            return;
          }

          if (isOpen) {
            closeDropdown();
            return;
          }

          setIsOpen(true);
        }}
        className={cn(
          'flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition hover:brightness-105',
          disabled && 'cursor-not-allowed opacity-55 hover:brightness-100',
          triggerClassName,
        )}
        style={{
          borderColor: 'var(--surface-border)',
          background: 'var(--surface-1)',
          color: 'var(--text-primary)',
          ...triggerStyle,
        }}
      >
        {renderTriggerContent ? (
          renderTriggerContent({ isOpen, selectedItem, selectedItems })
        ) : (
          <>
            <div className="min-w-0 flex-1">
              {label ? (
                <p className="mb-1 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                  {label}
                </p>
              ) : null}
              <div className="flex items-center gap-2">
                {selectedItem?.icon ? (
                  <span className="inline-flex shrink-0 items-center justify-center text-[var(--text-primary)]">
                    {selectedItem.icon}
                  </span>
                ) : selectedItem?.color ? (
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: selectedItem.color }} />
                ) : null}
                <span className="truncate text-[13px] font-medium">{triggerSummary}</span>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {isMultiple && resolvedSelectedIds.length > 0 ? (
                <span className="rounded-full bg-[rgba(255,255,255,0.12)] px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-primary)]">
                  {resolvedSelectedIds.length}
                </span>
              ) : null}
              <ChevronDown
                size={16}
                className={`shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
              />
            </div>
          </>
        )}
      </button>

      {isOpen && typeof document !== 'undefined' && panelRect ? (
        createPortal(
          <>
            <button
              type="button"
              aria-label="Close dropdown"
              className="fixed inset-0 cursor-default bg-transparent"
              style={{ zIndex: effectiveOverlayZIndex }}
              {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
              onClick={closeDropdown}
            />
            <div
              ref={panelRef}
              className="fixed flex max-h-[min(24rem,calc(100vh-8rem))] flex-col overflow-hidden rounded-[1.7rem] border shadow-[0_28px_90px_rgba(0,0,0,0.34)]"
              {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
              style={{
                zIndex: effectiveOverlayZIndex + 1,
                top: panelRect.top,
                left: panelRect.left,
                width: panelRect.width,
                transform: effectiveOverlayScale !== 1 ? `scale(${effectiveOverlayScale})` : undefined,
                transformOrigin: 'top left',
                background: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)',
                borderColor: 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.34)',
                backdropFilter: 'blur(30px) saturate(1.15)',
                WebkitBackdropFilter: 'blur(30px) saturate(1.15)',
                boxShadow: '0 28px 90px rgba(0,0,0,0.34), inset 0 1px 0 rgba(255,255,255,0.14)',
              }}
            >
              <div
                className="flex items-center gap-2 border-b px-4 py-3"
                style={{
                  borderColor: 'rgba(255,255,255,0.12)',
                  background: 'rgba(255,255,255,0.10)',
                }}
              >
                <span className="text-[12px] font-medium text-[var(--text-primary)]">
                  {menuTitle ?? label ?? 'Options'}
                </span>
              </div>

              {searchable ? (
                <div
                  className="border-b px-3 py-3"
                  style={{
                    borderColor: 'rgba(255,255,255,0.08)',
                    background: 'rgba(255,255,255,0.04)',
                  }}
                >
                  <label
                    className="flex items-center gap-2 rounded-2xl border px-3 py-2.5"
                    style={{
                      borderColor: 'rgba(255,255,255,0.08)',
                      background: 'rgba(0,0,0,0.12)',
                    }}
                  >
                    <Search size={14} className="shrink-0 text-[var(--text-secondary)]" />
                    <input
                      ref={searchInputRef}
                      value={searchQuery}
                      onChange={(event) => setSearchQuery(event.target.value)}
                      placeholder={searchPlaceholder}
                      className="w-full bg-transparent text-[13px] font-medium text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
                    />
                  </label>
                </div>
              ) : null}

              <div
                className="custom-scrollbar flex flex-col overflow-y-auto p-2"
                style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.04), rgba(0,0,0,0.04))' }}
              >
                {filteredItems.length > 0 ? (
                  filteredItems.map((item) => {
                    const isSelected = isMultiple
                      ? resolvedSelectedIds.includes(item.id)
                      : item.id === selectedId;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (isMultiple) {
                            if (onToggle) {
                              onToggle(item.id);
                            }
                            return;
                          }

                          if (!onSelect) {
                            return;
                          }

                          onSelect(item.id);
                          closeDropdown();
                        }}
                        className={cn(
                          'flex items-start gap-3 rounded-2xl border px-3.5 py-3 text-left transition-all',
                          isSelected ? 'text-[var(--text-primary)]' : 'text-[var(--text-primary)] opacity-88 hover:bg-[rgba(255,255,255,0.08)]',
                        )}
                        style={isSelected
                          ? {
                            background: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.16)',
                            borderColor: 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.38)',
                          }
                          : {
                            borderColor: 'transparent',
                          }}
                      >
                        {item.icon ? (
                          <span
                            className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border text-[var(--text-primary)]"
                            style={{
                              borderColor: isSelected
                                ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.34)'
                                : 'rgba(255,255,255,0.08)',
                              background: isSelected
                                ? 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.12)'
                                : 'rgba(255,255,255,0.03)',
                            }}
                          >
                            {item.icon}
                          </span>
                        ) : item.color ? (
                          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                        ) : (
                          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-transparent" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-medium text-[var(--text-primary)]">
                            {item.label}
                          </span>
                          {item.description ? (
                            <span className="mt-0.5 block whitespace-normal text-[12px] font-medium leading-5 text-[var(--text-secondary)]">
                              {item.description}
                            </span>
                          ) : null}
                        </span>
                        {isSelected ? <Check size={14} className="shrink-0 self-center text-[var(--text-primary)]" /> : null}
                      </button>
                    );
                  })
                ) : (
                  <div className="p-3 text-center text-[11px] italic text-[var(--text-secondary)]">
                    {searchable && searchQuery.trim() ? 'No matching options' : emptyLabel}
                  </div>
                )}
              </div>

              {!isMultiple && clearable ? (
                <div
                  className="border-t p-2"
                  style={{
                    borderColor: 'rgba(255,255,255,0.08)',
                    background: 'rgba(255,255,255,0.04)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!onSelect) {
                        return;
                      }

                      onSelect(null);
                      closeDropdown();
                    }}
                    className="flex w-full items-center justify-center rounded-2xl border px-3 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[rgba(255,255,255,0.08)]"
                    style={{
                      borderColor: selectedId ? 'rgba(255,255,255,0.1)' : 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.38)',
                      background: selectedId ? 'rgba(255,255,255,0.02)' : 'rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.12)',
                    }}
                  >
                    {emptyLabel}
                    {!selectedId ? <Check size={14} className="ml-2 shrink-0 self-center text-[var(--text-primary)]" /> : null}
                  </button>
                </div>
              ) : null}

              {footerAction ? (
                <div
                  className="border-t p-2"
                  style={{
                    borderColor: 'rgba(255,255,255,0.08)',
                    background: 'rgba(255,255,255,0.04)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      closeDropdown();
                      footerAction.onClick();
                    }}
                    className="flex w-full items-center justify-center rounded-2xl border px-3 py-2.5 text-sm font-semibold text-[var(--text-primary)] transition hover:bg-[rgba(255,255,255,0.08)]"
                    style={{
                      borderColor: 'rgba(255,255,255,0.1)',
                      background: 'rgba(255,255,255,0.02)',
                    }}
                  >
                    {footerAction.label}
                  </button>
                </div>
              ) : null}
            </div>
          </>,
          document.body,
        )
      ) : null}
    </div>
  );
};
