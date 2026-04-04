import { createContext, useContext } from 'react';
import type { HSVAColor } from '../types/settings';

export interface ThemeContextType {
  getHsva: () => HSVAColor;
  setHsva: (color: HSVAColor) => void;
}

export const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};
