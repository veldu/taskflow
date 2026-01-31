/**
 * useThemeColor with Smart Contrast
 * 
 * Updates dynamic theme RGB CSS variables and automatically calculates
 * luminance to ensure text contrast and readability.
 * 
 * - Injects --theme-r, --theme-g, --theme-b (color channels)
 * - Calculates WCAG luminance of the chosen color
 * - Automatically adjusts --text-primary, --text-secondary, --border-opacity
 * 
 * Light backgrounds (luminance > 0.5): Dark text (#1f2937)
 * Dark backgrounds (luminance < 0.5): Light text (#ffffff)
 * 
 * Usage:
 *   const updateTheme = useThemeColor();
 *   updateTheme({ r: 100, g: 150, b: 255 }); // Automatically sets text color
 */

/**
 * Calculate WCAG relative luminance from RGB values
 * Normalizes RGB (0-255) to linear values, then applies weighted sum
 * 
 * @param r Red channel (0-255)
 * @param g Green channel (0-255)
 * @param b Blue channel (0-255)
 * @returns Relative luminance (0-1)
 */
const calculateLuminance = (r: number, g: number, b: number): number => {
  // Normalize to 0-1 range
  const [rNorm, gNorm, bNorm] = [r, g, b].map((val) => val / 255);

  // Convert to linear RGB (apply gamma correction)
  const [rLinear, gLinear, bLinear] = [rNorm, gNorm, bNorm].map((val) => {
    return val <= 0.03928 ? val / 12.92 : Math.pow((val + 0.055) / 1.055, 2.4);
  });

  // WCAG formula: weighted sum of linear RGB
  return 0.2126 * rLinear + 0.7152 * gLinear + 0.0722 * bLinear;
};

/**
 * Determine text colors based on luminance for optimal contrast
 * 
 * @param luminance Relative luminance (0-1)
 * @returns Object with text color, secondary text, and border opacity
 */
const getContrastColors = (luminance: number) => {
  // Threshold: 0.5 is middle point. Values > 0.5 are light backgrounds
  if (luminance > 0.5) {
    // Light background: use dark text
    return {
      textPrimary: '#1f2937',           // Dark gray (original)
      textSecondary: 'rgba(31, 41, 55, 0.6)',  // Dark gray with 60% opacity
      borderOpacity: '0.2',              // Subtle borders
    };
  } else {
    // Dark background: use light text
    return {
      textPrimary: '#ffffff',            // White
      textSecondary: 'rgba(255, 255, 255, 0.7)',  // White with 70% opacity
      borderOpacity: '0.15',             // Finer borders for dark mode
    };
  }
};

export const useThemeColor = () => {
  const updateTheme = (color: { r: number; g: number; b: number }) => {
    const root = document.documentElement.style;

    // Inject theme color channels (RGB)
    root.setProperty('--theme-r', String(Math.round(color.r)));
    root.setProperty('--theme-g', String(Math.round(color.g)));
    root.setProperty('--theme-b', String(Math.round(color.b)));

    // Calculate luminance and determine text colors
    const luminance = calculateLuminance(color.r, color.g, color.b);
    const contrastColors = getContrastColors(luminance);

    // Inject semantic text variables
    root.setProperty('--text-primary', contrastColors.textPrimary);
    root.setProperty('--text-secondary', contrastColors.textSecondary);
    root.setProperty('--border-opacity', contrastColors.borderOpacity);
  };

  return updateTheme;
};
