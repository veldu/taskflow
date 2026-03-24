import React, { useMemo, useState } from 'react';
import { colord } from 'colord';
import { ThemePicker } from './ThemePicker';
import { useWorkspaceOverlayZIndex } from '../../features/workspace/WorkspaceOverlayScaleContext';

interface ColorPickerPopoverProps {
  color: string;
  onChange: (color: string) => void;
  title?: string;
  className?: string;
  size?: 'sm' | 'md';
}

export const ColorPickerPopover: React.FC<ColorPickerPopoverProps> = ({
  color,
  onChange,
  title = 'Select color',
  className = '',
  size = 'md',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const overlayZIndex = useWorkspaceOverlayZIndex();
  const hsva = useMemo(() => {
    const hsv = colord(color).toHsv();
    return {
      h: hsv.h,
      s: hsv.s,
      v: hsv.v,
      a: 1,
    };
  }, [color]);

  return (
    <div className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => setIsOpen((current) => !current)}
        className={[
          'flex items-center justify-center rounded-full transition hover:scale-105',
          size === 'sm' ? 'h-2.5 w-2.5 border' : 'h-8 w-8 border-2',
        ].join(' ')}
        style={{ backgroundColor: color, borderColor: 'rgba(255,255,255,0.55)' }}
        title={title}
        aria-label={title}
      />

      {isOpen ? (
        <>
          <div className="fixed inset-0" style={{ zIndex: overlayZIndex }} onClick={() => setIsOpen(false)} />
          <div
            className="absolute left-0 top-[calc(100%+0.5rem)] overflow-hidden rounded-2xl border shadow-2xl"
            style={{
              zIndex: overlayZIndex + 1,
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
        </>
      ) : null}
    </div>
  );
};
