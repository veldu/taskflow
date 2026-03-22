import { createContext, useContext, useEffect, type ReactNode } from 'react';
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
  const themeColor = useSettingsStore((state) => state.settings.appearance.themeColor);
  const glassBlur = useSettingsStore((state) => state.settings.appearance.glassBlur);

  useEffect(() => {
    themeEngine.setHsva(themeColor);
  }, [themeColor, themeEngine]);

  useEffect(() => {
    document.documentElement.style.setProperty('--app-glass-blur', `${glassBlur}px`);
  }, [glassBlur]);

  return (
    <ThemeContext.Provider value={themeEngine}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within a ThemeProvider");
  return context;
};
