import React, { createContext, useContext, type ReactNode } from 'react';
import { useThemeEngine } from '../hooks/useThemeEngine';

// Definimos el tipo del contexto
interface ThemeContextType {
  hsva: { h: number; s: number; v: number; a: number };
  setHsva: (color: { h: number; s: number; v: number; a: number }) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  // Aquí usamos el motor que acabamos de crear
  const themeEngine = useThemeEngine();

  return (
    <ThemeContext.Provider value={themeEngine as ThemeContextType}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within a ThemeProvider");
  return context;
};

// Exporta hsva y setHsva directamente para acceso sin hook
export const { hsva, setHsva } = { hsva: undefined, setHsva: undefined };