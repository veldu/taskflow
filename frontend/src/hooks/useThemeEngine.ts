import { useCallback, useRef } from 'react';
import type { HSVAColor } from '../types/settings';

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

const hexToRgb = (hex: string) => {
  const normalized = hex.replace('#', '');
  const safeHex = normalized.length === 3
    ? normalized.split('').map((char) => `${char}${char}`).join('')
    : normalized;

  return {
    r: parseInt(safeHex.slice(0, 2), 16),
    g: parseInt(safeHex.slice(2, 4), 16),
    b: parseInt(safeHex.slice(4, 6), 16),
  };
};

const mixRgb = (
  base: { r: number; g: number; b: number },
  tint: { r: number; g: number; b: number },
  tintWeight: number,
) => ({
  r: Math.round(base.r + (tint.r - base.r) * tintWeight),
  g: Math.round(base.g + (tint.g - base.g) * tintWeight),
  b: Math.round(base.b + (tint.b - base.b) * tintWeight),
});

const toRgbString = (color: { r: number; g: number; b: number }) => `rgb(${color.r}, ${color.g}, ${color.b})`;

const getAccentColor = (h: number, s: number, v: number) => {
  const accentHue = s < 18 ? h : (h + 16) % 360;
  const accentSaturation = s < 18
    ? Math.min(100, Math.max(62, s + 56))
    : Math.min(100, Math.max(52, s + 12));
  const accentValue = s < 18
    ? Math.min(100, Math.max(84, v - 2))
    : Math.min(100, Math.max(58, v + (v < 55 ? 18 : -6)));

  return hsvaToRgba(accentHue, accentSaturation, accentValue, 1);
};

const getCalendarSemanticColor = (
  h: number,
  s: number,
  v: number,
  variant: 'planned' | 'tracked',
) => {
  const hue = variant === 'planned'
    ? (h + 42) % 360
    : (h + 188) % 360;
  const saturation = variant === 'planned'
    ? Math.min(52, Math.max(22, s < 18 ? s + 18 : s * 0.52))
    : Math.min(58, Math.max(26, s < 18 ? s + 24 : s * 0.62));
  const value = variant === 'planned'
    ? Math.min(84, Math.max(44, v > 58 ? v - 16 : v + 12))
    : Math.min(90, Math.max(48, v > 54 ? v - 10 : v + 18));

  return hsvaToRgba(hue, saturation, value, 1);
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
      surface1: 'rgba(255, 255, 255, 0.12)',
      surface2: 'rgba(255, 255, 255, 0.22)',
      surface3: 'rgba(255, 255, 255, 0.34)',
      surfaceBorder: 'rgba(31, 41, 55, 0.14)',
    };
  } else {
    // Dark background: use light text
    return {
      textPrimary: '#ffffff',
      textSecondary: 'rgba(255, 255, 255, 0.7)',
      borderOpacity: '0.15',
      bgOpacity: '0.08',
      surface1: 'rgba(255, 255, 255, 0.08)',
      surface2: 'rgba(255, 255, 255, 0.14)',
      surface3: 'rgba(255, 255, 255, 0.22)',
      surfaceBorder: 'rgba(255, 255, 255, 0.18)',
    };
  }
};

const DEFAULT_THEME_COLOR: HSVAColor = { h: 200, s: 50, v: 80, a: 1 };

export const isSameHsvaColor = (left: HSVAColor, right: HSVAColor) =>
  left.h === right.h
  && left.s === right.s
  && left.v === right.v
  && left.a === right.a;

const applyThemeVariables = (color: HSVAColor) => {
  const rgba = hsvaToRgba(color.h, color.s, color.v, color.a);
  const root = document.documentElement.style;

  root.setProperty('--theme-r', String(rgba.r));
  root.setProperty('--theme-g', String(rgba.g));
  root.setProperty('--theme-b', String(rgba.b));

  const luminance = calculateLuminance(rgba.r, rgba.g, rgba.b);
  const contrastColors = getContrastColors(luminance);
  const accent = getAccentColor(color.h, color.s, color.v);
  const planned = getCalendarSemanticColor(color.h, color.s, color.v, 'planned');
  const tracked = getCalendarSemanticColor(color.h, color.s, color.v, 'tracked');
  const textPrimaryRgb = hexToRgb(contrastColors.textPrimary);
  const eventBg = mixRgb(rgba, accent, luminance > 0.5 ? 0.16 : 0.22);
  const eventBorder = mixRgb(rgba, accent, luminance > 0.5 ? 0.34 : 0.42);
  const eventLabel = mixRgb(textPrimaryRgb, accent, luminance > 0.5 ? 0.42 : 0.34);
  const plannedBg = mixRgb(rgba, planned, luminance > 0.5 ? 0.16 : 0.22);
  const plannedBorder = mixRgb(rgba, planned, luminance > 0.5 ? 0.34 : 0.42);
  const plannedLabel = mixRgb(textPrimaryRgb, planned, luminance > 0.5 ? 0.34 : 0.28);
  const trackedBg = mixRgb(rgba, tracked, luminance > 0.5 ? 0.18 : 0.24);
  const trackedBorder = mixRgb(rgba, tracked, luminance > 0.5 ? 0.38 : 0.46);
  const trackedLabel = mixRgb(textPrimaryRgb, tracked, luminance > 0.5 ? 0.36 : 0.3);
  const accentLuminance = calculateLuminance(accent.r, accent.g, accent.b);
  const accentForeground = accentLuminance > 0.55 ? '#111827' : '#ffffff';

  root.setProperty('--text-primary', contrastColors.textPrimary);
  root.setProperty('--text-secondary', contrastColors.textSecondary);
  root.setProperty('--border-opacity', contrastColors.borderOpacity);
  root.setProperty('--bg-opacity', contrastColors.bgOpacity);
  root.setProperty('--surface-1', contrastColors.surface1);
  root.setProperty('--surface-2', contrastColors.surface2);
  root.setProperty('--surface-3', contrastColors.surface3);
  root.setProperty('--surface-border', contrastColors.surfaceBorder);
  root.setProperty('--accent-r', String(accent.r));
  root.setProperty('--accent-g', String(accent.g));
  root.setProperty('--accent-b', String(accent.b));
  root.setProperty('--accent-foreground', accentForeground);
  root.setProperty('--accent-soft-bg', `rgba(${accent.r}, ${accent.g}, ${accent.b}, 0.2)`);
  root.setProperty('--calendar-event-bg', toRgbString(eventBg));
  root.setProperty('--calendar-event-border', toRgbString(eventBorder));
  root.setProperty('--calendar-event-label', toRgbString(eventLabel));
  root.setProperty('--calendar-planned-r', String(planned.r));
  root.setProperty('--calendar-planned-g', String(planned.g));
  root.setProperty('--calendar-planned-b', String(planned.b));
  root.setProperty('--calendar-tracked-r', String(tracked.r));
  root.setProperty('--calendar-tracked-g', String(tracked.g));
  root.setProperty('--calendar-tracked-b', String(tracked.b));
  root.setProperty('--calendar-planned-bg', toRgbString(plannedBg));
  root.setProperty('--calendar-planned-border', toRgbString(plannedBorder));
  root.setProperty('--calendar-planned-label', toRgbString(plannedLabel));
  root.setProperty('--calendar-tracked-bg', toRgbString(trackedBg));
  root.setProperty('--calendar-tracked-border', toRgbString(trackedBorder));
  root.setProperty('--calendar-tracked-label', toRgbString(trackedLabel));
};

export const useThemeEngine = () => {
  const hsvaRef = useRef<HSVAColor | null>(null);

  const getHsva = useCallback(() => hsvaRef.current ?? DEFAULT_THEME_COLOR, []);

  const setHsva = useCallback((color: HSVAColor) => {
    if (hsvaRef.current && isSameHsvaColor(hsvaRef.current, color)) {
      return;
    }

    hsvaRef.current = color;
    applyThemeVariables(color);
  }, []);

  return { getHsva, setHsva };
};
