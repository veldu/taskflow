/**
 * useThemeEngine - Dynamic Theme Color with Smart Contrast
 * 
 * Updates theme RGB variables and automatically calculates luminance
 * to ensure perfect text contrast and readable interfaces.
 * 
 * Injects CSS variables:
 * - --theme-r/g/b (color channels)
 * - --text-primary, --text-secondary (auto-adjusted for contrast)
 * - --border-opacity, --bg-opacity (adaptive styling)
 * 
 * Usage:
 *   const updateTheme = useThemeEngine();
 *   updateTheme({ r: 100, g: 150, b: 255 }); // All variables auto-update
 */

/**
 * Calculate WCAG relative luminance from RGB values
 */
const calculateLuminance = (r: number, g: number, b: number): number => {
  const [rNorm, gNorm, bNorm] = [r, g, b].map((val) => val / 255);
  const [rLinear, gLinear, bLinear] = [rNorm, gNorm, bNorm].map((val) => {
    return val <= 0.03928 ? val / 12.92 : Math.pow((val + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rLinear + 0.7152 * gLinear + 0.0722 * bLinear;
};

/**
 * Determine text colors and opacity values based on luminance
 */
const getContrastColors = (luminance: number) => {
  if (luminance > 0.5) {
    // Light background: use dark text
    return {
      textPrimary: '#1f2937',
      textSecondary: 'rgba(31, 41, 55, 0.6)',
      borderOpacity: '0.2',
      bgOpacity: '0.03',
    };
  } else {
    // Dark background: use light text
    return {
      textPrimary: '#ffffff',
      textSecondary: 'rgba(255, 255, 255, 0.7)',
      borderOpacity: '0.15',
      bgOpacity: '0.08',
    };
  }
};

export const useThemeEngine = () => {
  const updateTheme = (color: { r: number; g: number; b: number }) => {
    const root = document.documentElement.style;

    // Inject color channels
    root.setProperty('--theme-r', String(Math.round(color.r)));
    root.setProperty('--theme-g', String(Math.round(color.g)));
    root.setProperty('--theme-b', String(Math.round(color.b)));

    // Calculate luminance and get contrast colors
    const luminance = calculateLuminance(color.r, color.g, color.b);
    const contrastColors = getContrastColors(luminance);

    // Inject semantic variables
    root.setProperty('--text-primary', contrastColors.textPrimary);
    root.setProperty('--text-secondary', contrastColors.textSecondary);
    root.setProperty('--border-opacity', contrastColors.borderOpacity);
    root.setProperty('--bg-opacity', contrastColors.bgOpacity);
  };

  return { updateTheme };
};