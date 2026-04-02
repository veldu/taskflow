import { useEffect, useMemo, type ReactNode } from 'react';
import { useThemeEngine } from '../hooks/useThemeEngine';
import { useSettingsStore } from '../store/useSettingsStore';
import { ThemeContext } from './theme-context';

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const themeEngine = useThemeEngine();
  const { hsva, setHsva } = themeEngine;
  const themeColor = useSettingsStore((state) => state.settings.appearance.themeColor);
  const glassBlur = useSettingsStore((state) => state.settings.appearance.glassBlur);

  useEffect(() => {
    setHsva(themeColor);
  }, [setHsva, themeColor]);

  useEffect(() => {
    document.documentElement.style.setProperty('--app-glass-blur', `${glassBlur}px`);
  }, [glassBlur]);

  const contextValue = useMemo(
    () => ({ hsva, setHsva }),
    [hsva, setHsva],
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
};
