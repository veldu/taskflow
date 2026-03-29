import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { useThemeEngine } from '../hooks/useThemeEngine';
import { useSettingsStore } from '../store/useSettingsStore';
import type { HSVAColor } from '../types/settings';

interface ThemeContextType {
  hsva: HSVAColor;
  setHsva: (color: HSVAColor) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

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

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within a ThemeProvider");
  return context;
};
