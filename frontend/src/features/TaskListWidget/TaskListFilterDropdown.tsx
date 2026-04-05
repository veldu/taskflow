import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../workspace/workspaceKeyboardNavigation';

export interface TaskListFilterDropdownItem {
  id: string;
  label: string;
  description?: string;
  color?: string;
}

type TaskListFilterDropdownCommonProps = {
  className?: string;
  dropdownId: string;
  emptyLabel: string;
  items: TaskListFilterDropdownItem[];
  label: string;
  menuTitle: string;
};

type TaskListFilterDropdownSingleProps = TaskListFilterDropdownCommonProps & {
  selectionMode?: 'single';
  selectedId: string | null;
  onSelect: (value: string | null) => void;
};

type TaskListFilterDropdownMultipleProps = TaskListFilterDropdownCommonProps & {
  selectionMode: 'multiple';
  selectedIds: string[];
  onToggle: (value: string) => void;
};

export type TaskListFilterDropdownProps = TaskListFilterDropdownSingleProps | TaskListFilterDropdownMultipleProps;

const TRIGGER_CLASS = 'flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition hover:brightness-105';
const MENU_CLASS = 'absolute left-0 right-0 top-[calc(100%+0.45rem)] z-20 max-h-64 overflow-y-auto rounded-2xl border p-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.18)]';
const MENU_ITEM_CLASS = 'flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm transition';
const PANEL_BACKGROUND = 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 88%, var(--text-primary) 12%)';
const PANEL_BACKGROUND_ACTIVE = 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 80%, var(--text-primary) 20%)';
const MENU_BACKGROUND = 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 82%, var(--text-primary) 18%)';
const MENU_ITEM_ACTIVE = 'color-mix(in srgb, rgb(var(--theme-r),var(--theme-g),var(--theme-b)) 74%, var(--text-primary) 14%, rgb(var(--accent-r),var(--accent-g),var(--accent-b)) 12%)';
const EMPTY_SELECTED_IDS: string[] = [];
const OPEN_EVENT_NAME = 'task-list-filter-dropdown-open';

const getMultiSummary = (selectedIds: string[], items: TaskListFilterDropdownItem[], emptyLabel: string): string => {
  if (selectedIds.length === 0) {
    return emptyLabel;
  }

  const selectedLabels = selectedIds
    .map((selectedId) => items.find((item) => item.id === selectedId)?.label)
    .filter((label): label is string => Boolean(label));

  if (selectedLabels.length === 0) {
    return emptyLabel;
  }

  if (selectedLabels.length === 1) {
    return selectedLabels[0];
  }

  if (selectedLabels.length === 2) {
    return `${selectedLabels[0]}, ${selectedLabels[1]}`;
  }

  return `${selectedLabels.length} selected`;
};

export const TaskListFilterDropdown: React.FC<TaskListFilterDropdownProps> = (props) => {
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const isMultiple = props.selectionMode === 'multiple';
  const selectedIds = isMultiple ? props.selectedIds : EMPTY_SELECTED_IDS;
  const selectedId = isMultiple ? null : props.selectedId;
  const selectedItem = useMemo(
    () => (selectedId ? props.items.find((item) => item.id === selectedId) ?? null : null),
    [props.items, selectedId],
  );
  const summary = useMemo(
    () => (isMultiple ? getMultiSummary(selectedIds, props.items, props.emptyLabel) : null),
    [isMultiple, props.emptyLabel, props.items, selectedIds],
  );

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (rootRef.current?.contains(target)) {
        return;
      }
      setIsOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    const handleDropdownOpened = (event: Event) => {
      const customEvent = event as CustomEvent<string>;
      if (customEvent.detail === props.dropdownId) {
        return;
      }

      setIsOpen(false);
    };

    document.addEventListener(OPEN_EVENT_NAME, handleDropdownOpened as EventListener);

    return () => {
      document.removeEventListener(OPEN_EVENT_NAME, handleDropdownOpened as EventListener);
    };
  }, [props.dropdownId]);

  if (isMultiple && props.items.length === 0) {
    return null;
  }

  return (
    <div ref={rootRef} className={cn('relative', props.className)}>
      <p className="mb-2 block w-full pl-1 text-left text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
        {props.label}
      </p>

      <button
        type="button"
        onClick={() => {
          if (isOpen) {
            setIsOpen(false);
            return;
          }

          document.dispatchEvent(new CustomEvent(OPEN_EVENT_NAME, { detail: props.dropdownId }));
          setIsOpen(true);
        }}
        className={TRIGGER_CLASS}
        style={{
          borderColor: (isMultiple ? selectedIds.length > 0 : Boolean(selectedItem))
            ? 'var(--surface-border)'
            : 'var(--surface-border)',
          background: (isMultiple ? selectedIds.length > 0 : Boolean(selectedItem))
            ? PANEL_BACKGROUND_ACTIVE
            : PANEL_BACKGROUND,
        }}
      >
        {isMultiple ? (
          <div className="min-w-0 flex-1">
            <span className="block truncate text-sm font-bold">
              {summary}
            </span>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {selectedItem?.color ? (
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: selectedItem.color }} />
            ) : null}
            <span className="truncate font-medium">
              {selectedItem?.label ?? props.emptyLabel}
            </span>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-2">
          {isMultiple && selectedIds.length > 0 ? (
            <span className="rounded-full bg-[rgba(255,255,255,0.1)] px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.12em] text-[var(--text-primary)]">
              {selectedIds.length}
            </span>
          ) : null}
          <ChevronDown
            size={16}
            className={cn('shrink-0 transition-transform', isOpen ? 'rotate-180' : '')}
          />
        </div>
      </button>

      {isOpen ? (
        <div
          className={MENU_CLASS}
          {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
          style={{
            borderColor: 'var(--surface-border)',
            background: MENU_BACKGROUND,
          }}
        >
          {!isMultiple ? (
            <button
              type="button"
              onClick={() => {
                props.onSelect(null);
                setIsOpen(false);
              }}
              className={cn(
                MENU_ITEM_CLASS,
                !props.selectedId ? 'shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]' : 'hover:bg-[var(--surface-2)]',
              )}
              style={!props.selectedId
                ? {
                  background: MENU_ITEM_ACTIVE,
                  border: '1px solid var(--surface-border)',
                }
                : {
                  borderColor: 'transparent',
                }}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-transparent" />
              <span className="min-w-0 flex-1 truncate font-medium text-[var(--text-primary)]">
                {props.emptyLabel}
              </span>
              {!props.selectedId ? <Check size={14} className="shrink-0 text-[var(--text-primary)]" /> : null}
            </button>
          ) : null}

          {props.items.map((item) => {
            const active = isMultiple
              ? selectedIds.includes(item.id)
              : item.id === props.selectedId;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (isMultiple) {
                    props.onToggle(item.id);
                  } else {
                    props.onSelect(item.id);
                    setIsOpen(false);
                  }
                }}
                className={cn(
                  MENU_ITEM_CLASS,
                  active ? 'shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]' : 'hover:bg-[var(--surface-2)]',
                )}
                style={active
                  ? {
                    background: MENU_ITEM_ACTIVE,
                    border: '1px solid var(--surface-border)',
                  }
                  : {
                    borderColor: 'transparent',
                  }}
              >
                {item.color ? (
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                ) : (
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--surface-border)]" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-[var(--text-primary)]">
                    {item.label}
                  </span>
                  {item.description ? (
                    <span className="mt-0.5 block text-xs text-[var(--text-secondary)]">
                      {item.description}
                    </span>
                  ) : null}
                </span>
                {active ? <Check size={14} className="shrink-0 text-[var(--text-primary)]" /> : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
};
