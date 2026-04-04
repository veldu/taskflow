import { useState } from 'react';
import { Saturation, Hue } from '@uiw/react-color';
import { colord } from 'colord';
import { useTheme } from '../../context/theme-context';
import type { HSVAColor } from '../../types/settings';

interface ThemePickerProps {
  hsva?: HSVAColor;
  onChange?: (color: HSVAColor) => void;
  title?: string;
}

export const ThemePicker = ({
  hsva: controlledHsva,
  onChange,
  title = 'Select a theme color',
}: ThemePickerProps) => {
  const theme = useTheme();
  const [uncontrolledHsva, setUncontrolledHsva] = useState<HSVAColor>(() => theme.getHsva());
  const hsva = controlledHsva ?? uncontrolledHsva;
  const previewRgb = colord(hsva).toRgb();

  const setHsva = (nextColor: HSVAColor) => {
    if (onChange) {
      onChange(nextColor);
      return;
    }

    setUncontrolledHsva(nextColor);
    theme.setHsva(nextColor);
  };

  return (
    <div className="flex w-58 select-none flex-col gap-2.5 p-4" onMouseDown={(e) => e.stopPropagation()}>
      <div className="mb-0 flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
          {title}
        </span>
        <div
          className="h-4 w-4 rounded-full border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)] shadow-sm"
          style={{ backgroundColor: `rgba(${previewRgb.r}, ${previewRgb.g}, ${previewRgb.b}, 1)` }}
        />
      </div>

      <div className="relative h-50 w-full cursor-crosshair overflow-hidden rounded-xl border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)] shadow-inner">
        <Saturation
          hsva={hsva}
          onChange={(newColor) => setHsva({ ...hsva, ...newColor, a: hsva.a })}
        />
      </div>

      <div className="relative h-4 w-full cursor-pointer overflow-hidden rounded-full border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)]">
        <Hue
          hue={hsva.h}
          onChange={(newHue) => setHsva({ ...hsva, ...newHue })}
        />
      </div>
    </div>
  );
};
