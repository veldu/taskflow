/**
 * useThemeColor
 * 
 * Simple hook to update dynamic theme RGB CSS variables.
 * Does NOT calculate luminance, change opacities, or infer contrast.
 * Only updates --theme-r, --theme-g, --theme-b in :root
 * 
 * Usage:
 *   const updateTheme = useThemeColor();
 *   updateTheme({ r: 100, g: 150, b: 255 });
 */

export const useThemeColor = () => {
  const updateTheme = (color: { r: number; g: number; b: number }) => {
    const root = document.documentElement.style;
    root.setProperty('--theme-r', String(Math.round(color.r)));
    root.setProperty('--theme-g', String(Math.round(color.g)));
    root.setProperty('--theme-b', String(Math.round(color.b)));
  };

  return updateTheme;
};
