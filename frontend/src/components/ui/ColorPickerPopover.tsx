import React, { useEffect, useMemo, useRef, useState } from 'react';
import { colord } from 'colord';
import { createPortal } from 'react-dom';
import { ThemePicker } from './ThemePicker';
import {
  useWorkspaceOverlayScale,
  useWorkspaceOverlayZIndex,
} from '../../features/workspace/useWorkspaceOverlay';
import { WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE } from '../../features/workspace/workspaceKeyboardNavigation';

interface ColorPickerPopoverProps {
  color: string;
  onChange: (color: string) => void;
  title?: string;
  className?: string;
  size?: 'sm' | 'state' | 'md';
  overlayScale?: number;
}

export const ColorPickerPopover: React.FC<ColorPickerPopoverProps> = ({
  color,
  onChange,
  title = 'Select color',
  className = '',
  size = 'md',
  overlayScale,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [panelRect, setPanelRect] = useState<{ top: number; left: number } | null>(null);
  const inheritedOverlayScale = useWorkspaceOverlayScale();
  const overlayZIndex = useWorkspaceOverlayZIndex();
  const effectiveOverlayScale = overlayScale ?? inheritedOverlayScale;
  const hsva = useMemo(() => {
    const hsv = colord(color).toHsv();
    return {
      h: hsv.h,
      s: hsv.s,
      v: hsv.v,
      a: 1,
    };
  }, [color]);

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
      const visualWidth = 224 * scale;
      const visualHeight = 196 * scale;
      const desiredLeft = rect.left;
      const desiredTop = rect.bottom + 8;
      const left = Math.max(16, Math.min(desiredLeft, window.innerWidth - visualWidth - 16));
      const top = Math.max(16, Math.min(desiredTop, window.innerHeight - visualHeight - 16));

      setPanelRect({ top, left });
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
    <div className={className}>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        className={[
          'flex items-center justify-center rounded-full transition hover:scale-105',
          size === 'sm'
            ? 'h-2.5 w-2.5 border'
            : size === 'state'
              ? 'h-4 w-4 border-2'
              : 'h-8 w-8 border-2',
        ].join(' ')}
        style={{ backgroundColor: color, borderColor: 'rgba(255,255,255,0.55)' }}
        title={title}
        aria-label={title}
      />

      {isOpen && typeof document !== 'undefined' && panelRect ? createPortal(
        <>
          <button
            type="button"
            aria-label="Close color picker"
            className="fixed inset-0 cursor-default bg-transparent"
            style={{ zIndex: overlayZIndex }}
            {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
            onClick={() => setIsOpen(false)}
          />
          <div
            ref={panelRef}
            className="fixed overflow-hidden rounded-2xl border shadow-2xl"
            {...{ [WORKSPACE_KEYBOARD_BLOCKING_ATTRIBUTE]: 'true' }}
            style={{
              zIndex: overlayZIndex + 1,
              top: panelRect.top,
              left: panelRect.left,
              transform: effectiveOverlayScale !== 1 ? `scale(${effectiveOverlayScale})` : undefined,
              transformOrigin: 'top left',
              borderColor: 'var(--surface-border)',
              background: 'var(--surface-3)',
            }}
          >
            <ThemePicker
              hsva={hsva}
              title={title}
              onChange={(nextHsva) => onChange(colord(nextHsva).toHex())}
            />
          </div>
        </>,
        document.body,
      ) : null}
    </div>
  );
};
