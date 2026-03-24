import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/utils';
import { useWorkspaceOverlayScale, useWorkspaceOverlayZIndex } from '../../features/workspace/WorkspaceOverlayScaleContext';

export interface DropdownSelectItem {
  id: string;
  label: string;
  description?: string;
  color?: string;
}

interface DropdownSelectProps {
  label?: string;
  menuTitle?: string;
  items: DropdownSelectItem[];
  selectedId: string;
  onSelect: (id: string) => void;
  emptyLabel?: string;
  overlayScale?: number;
}

export const DropdownSelect: React.FC<DropdownSelectProps> = ({
  label,
  menuTitle,
  items,
  selectedId,
  onSelect,
  emptyLabel = 'No options',
  overlayScale,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [panelRect, setPanelRect] = useState<{ top: number; left: number; width: number } | null>(null);
  const inheritedOverlayScale = useWorkspaceOverlayScale();
  const inheritedOverlayZIndex = useWorkspaceOverlayZIndex();
  const effectiveOverlayScale = overlayScale ?? inheritedOverlayScale;
  const selectedItem = useMemo(
    () => items.find((item) => item.id === selectedId) ?? null,
    [items, selectedId],
  );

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
      setIsOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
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

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        className="flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition hover:brightness-105"
        style={{
          borderColor: 'var(--surface-border)',
          background: 'var(--surface-1)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="min-w-0 flex-1">
          {label ? (
            <p className="mb-1 text-[11px] font-black uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              {label}
            </p>
          ) : null}
          <div className="flex items-center gap-2">
            {selectedItem?.color ? (
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: selectedItem.color }} />
            ) : null}
            <span className="truncate text-sm font-bold">
              {selectedItem?.label ?? emptyLabel}
            </span>
          </div>
        </div>
        <ChevronDown
          size={16}
          className={`shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      {isOpen && typeof document !== 'undefined' && panelRect ? (
        createPortal(
          <>
            <button
              type="button"
              aria-label="Close state selector"
              className="fixed inset-0 cursor-default bg-transparent"
              style={{ zIndex: inheritedOverlayZIndex }}
              onClick={() => setIsOpen(false)}
            />
            <div
              ref={panelRef}
              className="fixed flex max-h-[min(24rem,calc(100vh-8rem))] flex-col overflow-hidden rounded-[1.7rem] border shadow-[0_28px_90px_rgba(0,0,0,0.34)]"
              style={{
                zIndex: inheritedOverlayZIndex + 1,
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

              <div
                className="custom-scrollbar flex flex-col overflow-y-auto p-2"
                style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.04), rgba(0,0,0,0.04))' }}
              >
                {items.length > 0 ? (
                  items.map((item) => {
                    const isSelected = item.id === selectedId;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelect(item.id);
                          setIsOpen(false);
                        }}
                        style={isSelected
                          ? {
                            backgroundColor: 'rgba(255,255,255,0.14)',
                            color: 'var(--text-primary)',
                            border: '1px solid rgba(var(--accent-r),var(--accent-g),var(--accent-b),0.55)',
                            boxShadow: 'inset 3px 0 0 rgb(var(--accent-r),var(--accent-g),var(--accent-b)), inset 0 1px 0 rgba(255,255,255,0.12)',
                          }
                          : {}}
                        className={cn(
                          'flex items-start gap-3 rounded-2xl px-3.5 py-3 text-left transition-all',
                          isSelected ? 'scale-[1.01] shadow-md' : 'text-[var(--text-primary)] opacity-88 hover:bg-[rgba(255,255,255,0.08)]',
                        )}
                      >
                        {item.color ? (
                          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: item.color }} />
                        ) : (
                          <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full bg-transparent" />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] font-bold text-[var(--text-primary)]">
                            {item.label}
                          </span>
                          {item.description ? (
                            <span className="mt-0.5 block text-[12px] text-[var(--text-secondary)]">
                              {item.description}
                            </span>
                          ) : null}
                        </span>
                      </button>
                    );
                  })
                ) : (
                  <div className="p-3 text-center text-[11px] italic text-[var(--text-secondary)]">
                    {emptyLabel}
                  </div>
                )}
              </div>
            </div>
          </>,
          document.body,
        )
      ) : null}
    </div>
  );
};
