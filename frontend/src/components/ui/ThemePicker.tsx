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
  const hsva = controlledHsva ?? theme.hsva;
  const setHsva = onChange ?? theme.setHsva;

  return (
    <div className="flex flex-col gap-3 p-3 w-56 select-none" onMouseDown={(e) => e.stopPropagation()}>
      <div className="flex justify-between items-center mb-1">
        <span className="text-[10px] font-bold text-[var(--text-secondary)] uppercase tracking-wider">
          {title}
        </span>
        <div 
          className="w-3 h-3 rounded-full border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.3)] shadow-sm"
          style={{ backgroundColor: `rgba(${colord(hsva).toRgb().r}, ${colord(hsva).toRgb().g}, ${colord(hsva).toRgb().b}, 1)` }}
        />
      </div>

      <div className="relative w-full h-28 rounded-lg overflow-hidden cursor-crosshair border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)] shadow-inner">
        <Saturation 
          hsva={hsva} 
          onChange={(newColor) => setHsva({ ...hsva, ...newColor, a: hsva.a })} 
        />
      </div>

      <div className="relative w-full h-3 rounded-full overflow-hidden cursor-pointer border border-[rgba(var(--theme-r),var(--theme-g),var(--theme-b),0.2)]">
        <Hue 
          hue={hsva.h} 
          onChange={(newHue) => setHsva({ ...hsva, ...newHue })} 
        />
      </div>
    </div>
  );
};
