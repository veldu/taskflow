// src/utils/themeUtils.ts

// 1. Convertir HEX/HSV a RGB Array para cálculos
export const hexToRgb = (hex: string) => {
  const bigint = parseInt(hex.replace('#', ''), 16);
  return [(bigint >> 16) & 255, (bigint >> 8) & 255, bigint & 255];
};

// 2. Luminancia WCAG (Mejora #1: Precisión científica)
export const getLuminance = (r: number, g: number, b: number) => {
  const [R, G, B] = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
};

// 3. Opacidad Continua (Mejora #3: Sin saltos bruscos)
// Mapea la luminancia (0-1) a una opacidad ideal para el vidrio (0.15 - 0.50)
export const getDynamicOpacity = (luminance: number) => {
  const isDark = luminance < 0.45;
  // Si es oscuro, necesitamos menos opacidad (el blanco ensucia). 
  // Si es claro, necesitamos más opacidad para ver el efecto.
  const opacity = isDark 
    ? 0.20 + (0.45 - luminance) * 0.2  // Rango oscuro
    : 0.45 - (luminance - 0.45) * 0.2; // Rango claro
    
  // Clamp para asegurar límites sanos
  return Math.min(Math.max(opacity, 0.15), 0.55).toFixed(3);
};

// 4. Color de Texto Accesible (Mejora #5)
export const getContrastText = (luminance: number) => {
  // Umbral 0.45 suele ser el punto de quiebre en interfaces modernas
  return luminance < 0.45 
    ? { primary: '#FFFFFF', secondary: 'rgba(255,255,255,0.65)', border: '0.12' }
    : { primary: '#111827', secondary: 'rgba(17,24,39,0.65)', border: '0.25' };
};