import React, { useMemo, useState } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import type { ChecklistWidgetConfig } from '../../types/widget';
import { normalizeChecklistConfig } from './checklistUtils';

interface ChecklistWidgetProps {
  widgetId: string;
  config: unknown;
  onConfigChange: (config: ChecklistWidgetConfig) => void;
}

export const ChecklistWidget: React.FC<ChecklistWidgetProps> = ({
  widgetId,
  config,
  onConfigChange,
}) => {
  void widgetId;

  const checklistConfig = useMemo(() => normalizeChecklistConfig(config), [config]);
  const [newItemLabel, setNewItemLabel] = useState('');

  const totalItems = checklistConfig.items.length;
  const completedItems = checklistConfig.items.filter((item) => item.completed).length;
  const completionRatio = totalItems > 0 ? completedItems / totalItems : 0;

  const updateItems = (
    updater: (items: ChecklistWidgetConfig['items']) => ChecklistWidgetConfig['items'],
  ) => {
    onConfigChange({
      ...checklistConfig,
      items: updater(checklistConfig.items),
    });
  };

  const createItem = () => {
    const label = newItemLabel.trim();
    if (!label) {
      return;
    }

    updateItems((items) => [
      ...items,
      {
        id: crypto.randomUUID(),
        label,
        completed: false,
      },
    ]);
    setNewItemLabel('');
  };

  const clearCompleted = () => {
    updateItems((items) => items.filter((item) => !item.completed));
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <section
        className="rounded-[1.5rem] border p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
      >
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              Progress
            </p>
            <h3 className="mt-1 text-2xl font-black text-[var(--text-primary)]">
              {completedItems}/{totalItems}
            </h3>
          </div>
          <button
            type="button"
            onClick={clearCompleted}
            disabled={completedItems === 0}
            className="rounded-xl px-3 py-2 text-xs font-black uppercase tracking-[0.12em] text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Clear Done
          </button>
        </div>

        <div className="mt-4 h-3 overflow-hidden rounded-full bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.12)]">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${completionRatio * 100}%`,
              background: 'linear-gradient(90deg, rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.55), rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.85))',
            }}
          />
        </div>
      </section>

      <section
        className="rounded-[1.5rem] border p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-2)' }}
      >
        <div className="flex items-center gap-2">
          <input
            value={newItemLabel}
            onChange={(event) => setNewItemLabel(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                createItem();
              }
            }}
            placeholder="Add a checklist item"
            className="flex-1 rounded-2xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.28)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.56)] px-4 py-3 text-sm font-medium text-[var(--text-primary)] outline-none placeholder:text-[var(--text-secondary)]"
          />
          <button
            type="button"
            onClick={createItem}
            className="inline-flex h-11 w-11 items-center justify-center rounded-2xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)] bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.7)] text-[var(--text-primary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.82)]"
            aria-label="Add item"
          >
            <Plus size={18} />
          </button>
        </div>
      </section>

      <section
        className="min-h-0 flex-1 overflow-hidden rounded-[1.5rem] border p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]"
        style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}
      >
        <div className="custom-scrollbar flex h-full min-h-0 flex-col gap-2 overflow-y-auto pr-1">
          {checklistConfig.items.length > 0 ? (
            checklistConfig.items.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 rounded-[1.25rem] border px-3 py-3"
                style={{
                  borderColor: item.completed
                    ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.4)'
                    : 'var(--surface-border)',
                  background: item.completed
                    ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.14)'
                    : 'rgba(255,255,255,0.04)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    updateItems((items) => items.map((currentItem) => (
                      currentItem.id === item.id
                        ? { ...currentItem, completed: !currentItem.completed }
                        : currentItem
                    )));
                  }}
                  className={[
                    'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition',
                    item.completed ? 'text-[var(--text-primary)]' : 'text-transparent',
                  ].join(' ')}
                  style={{
                    borderColor: item.completed
                      ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.7)'
                      : 'var(--surface-border)',
                    background: item.completed
                      ? 'rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.7)'
                      : 'transparent',
                  }}
                  aria-label={item.completed ? 'Mark as pending' : 'Mark as complete'}
                >
                  <Check size={14} strokeWidth={3} />
                </button>

                <input
                  value={item.label}
                  onChange={(event) => {
                    const nextLabel = event.target.value;
                    updateItems((items) => items.map((currentItem) => (
                      currentItem.id === item.id
                        ? { ...currentItem, label: nextLabel }
                        : currentItem
                    )));
                  }}
                  onBlur={(event) => {
                    const nextLabel = event.target.value.trim();
                    if (!nextLabel) {
                      updateItems((items) => items.filter((currentItem) => currentItem.id !== item.id));
                      return;
                    }

                    updateItems((items) => items.map((currentItem) => (
                      currentItem.id === item.id
                        ? { ...currentItem, label: nextLabel }
                        : currentItem
                    )));
                  }}
                  className={[
                    'min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none',
                    item.completed ? 'line-through opacity-60' : 'opacity-100',
                  ].join(' ')}
                />

                <button
                  type="button"
                  onClick={() => updateItems((items) => items.filter((currentItem) => currentItem.id !== item.id))}
                  className="rounded-xl p-2 text-[var(--text-secondary)] transition hover:bg-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.18)] hover:text-[var(--text-primary)]"
                  aria-label="Delete item"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))
          ) : (
            <div className="flex h-full min-h-[180px] items-center justify-center rounded-[1.25rem] border border-dashed border-[var(--surface-border)] px-6 text-center">
              <div>
                <p className="text-sm font-bold text-[var(--text-primary)]">No items yet</p>
                <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
                  Add your first task above and start checking progress here.
                </p>
              </div>
            </div>
          )}
        </div>
      </section>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 5px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: var(--surface-border); border-radius: 999px; }
      `}</style>
    </div>
  );
};
