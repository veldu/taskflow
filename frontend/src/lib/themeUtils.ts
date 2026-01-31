// src/lib/themeUtils.ts
// 
// DEPRECATED: These utilities were used by the old useThemeEngine system.
// The new dynamic theme system uses useThemeColor hook instead.
// 
// Kept for reference only. To be removed in a future cleanup.

// @deprecated Use useThemeColor hook instead
export const hexToRgb = (hex: string) => {
  const bigint = parseInt(hex.replace('#', ''), 16);
  return [(bigint >> 16) & 255, (bigint >> 8) & 255, bigint & 255];
};

// @deprecated Use useThemeColor hook instead
export const getLuminance = (r: number, g: number, b: number) => {
  const [R, G, B] = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
};

// @deprecated Use useThemeColor hook instead
export const getDynamicOpacity = (luminance: number) => {
  const isDark = luminance < 0.45;
  const opacity = isDark 
    ? 0.20 + (0.45 - luminance) * 0.2
    : 0.45 - (luminance - 0.45) * 0.2;
  return Math.min(Math.max(opacity, 0.15), 0.55).toFixed(3);
};

// @deprecated Use useThemeColor hook instead
export const getContrastText = (luminance: number) => {
  return luminance < 0.45 
    ? { primary: '#FFFFFF', secondary: 'rgba(255,255,255,0.65)', border: '0.12' }
    : { primary: '#111827', secondary: 'rgba(17,24,39,0.65)', border: '0.25' };
};