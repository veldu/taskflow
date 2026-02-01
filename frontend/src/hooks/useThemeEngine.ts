import { useState } from 'react';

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
 *   const { hsva, setHsva } = useThemeEngine();
 *   setHsva({ h: 200, s: 50, v: 80, a: 1 }); // All variables auto-update
 */

/**
 * Convert HSVA to RGBA
 */
const hsvaToRgba = (h: number, s: number, v: number, a: number) => {
  const hNorm = h / 360;
  const sNorm = s / 100;
  const vNorm = v / 100;

  const c = vNorm * sNorm;
  const x = c * (1 - Math.abs((hNorm * 6) % 2 - 1));
  const m = vNorm - c;

  let r = 0, g = 0, b = 0;

  if (hNorm < 1/6) [r, g, b] = [c, x, 0];
  else if (hNorm < 2/6) [r, g, b] = [x, c, 0];
  else if (hNorm < 3/6) [r, g, b] = [0, c, x];
  else if (hNorm < 4/6) [r, g, b] = [0, x, c];
  else if (hNorm < 5/6) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
    a
  };
};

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
  const [hsva, setHsvaState] = useState({ h: 200, s: 50, v: 80, a: 1 });

  const setHsva = (color: { h: number; s: number; v: number; a: number }) => {
    setHsvaState(color);
    const rgba = hsvaToRgba(color.h, color.s, color.v, color.a);
    const root = document.documentElement.style;

    // Inject color channels
    root.setProperty('--theme-r', String(rgba.r));
    root.setProperty('--theme-g', String(rgba.g));
    root.setProperty('--theme-b', String(rgba.b));

    // Calculate luminance and get contrast colors
    const luminance = calculateLuminance(rgba.r, rgba.g, rgba.b);
    const contrastColors = getContrastColors(luminance);

    // Inject semantic variables
    root.setProperty('--text-primary', contrastColors.textPrimary);
    root.setProperty('--text-secondary', contrastColors.textSecondary);
    root.setProperty('--border-opacity', contrastColors.borderOpacity);
    root.setProperty('--bg-opacity', contrastColors.bgOpacity);
  };

  return { hsva, setHsva };
};