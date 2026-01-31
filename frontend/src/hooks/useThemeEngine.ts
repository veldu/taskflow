import { useEffect, useState } from 'react';
import { getLuminance, getDynamicOpacity, getContrastText } from '../lib/themeUtils';
import Color from 'color'; // O tu utilidad preferida para convertir HSV->RGB

const DEFAULT_HSVA = { h: 210, s: 10, v: 98, a: 1 };

export const useThemeEngine = () => {
  // Mejora #6: Persistencia con carga inicial perezosa
  const [hsva, setHsva] = useState(() => {
    const saved = localStorage.getItem('app-theme-color');
    return saved ? JSON.parse(saved) : DEFAULT_HSVA;
  });

  useEffect(() => {
    // 1. Guardar preferencia
    localStorage.setItem('app-theme-color', JSON.stringify(hsva));

    // 2. Obtener valores base
    const colorObj = Color({ h: hsva.h, s: hsva.s, v: hsva.v });
    const [r, g, b] = colorObj.rgb().array();
    
    // 3. Calcular métricas
    const luminance = getLuminance(r, g, b);
    const surfaceOpacity = getDynamicOpacity(luminance);
    const textColors = getContrastText(luminance);

    // 4. Inyectar variables (Mejora #2: Tokens separados)
    const root = document.documentElement.style;

    // Colores base (R G B separados para tailwind opacity modifiers)
    root.setProperty('--theme-rgb', `${r} ${g} ${b}`);
    root.setProperty('--glass-rgb', `${r} ${g} ${b}`); // Separado por si quieres desaturar el cristal en el futuro
    
    // Propiedades calculadas
    root.setProperty('--surface-opacity', surfaceOpacity);
    root.setProperty('--border-opacity', textColors.border);
    
    // Textos semánticos
    root.setProperty('--text-primary', textColors.primary);
    root.setProperty('--text-secondary', textColors.secondary);

  }, [hsva]);

  return { hsva, setHsva };
};