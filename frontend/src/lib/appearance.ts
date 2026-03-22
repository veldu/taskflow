import type { CSSProperties } from 'react';
import type { HSVAColor } from '../types/settings';

export type WorkspacePatternId = 'dots' | 'grid' | 'crosshatch' | 'none';

export type ThemePreset = {
  id: string;
  label: string;
  color: HSVAColor;
};

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'default-sky',
    label: 'Sky',
    color: { h: 200, s: 50, v: 80, a: 1 },
  },
  {
    id: 'amber-glow',
    label: 'Amber',
    color: { h: 34, s: 62, v: 92, a: 1 },
  },
  {
    id: 'mint-fog',
    label: 'Mint',
    color: { h: 156, s: 34, v: 82, a: 1 },
  },
  {
    id: 'rose-cloud',
    label: 'Rose',
    color: { h: 350, s: 38, v: 86, a: 1 },
  },
  {
    id: 'midnight-ink',
    label: 'Midnight',
    color: { h: 221, s: 44, v: 32, a: 1 },
  },
];

export const WORKSPACE_PATTERNS: Array<{
  id: WorkspacePatternId;
  label: string;
  description: string;
}> = [
  { id: 'dots', label: 'Dots', description: 'Soft radial points' },
  { id: 'grid', label: 'Grid', description: 'Balanced line grid' },
  { id: 'crosshatch', label: 'Crosshatch', description: 'Layered diagonal texture' },
  { id: 'none', label: 'None', description: 'Clean canvas' },
];

const patternAlpha = (intensity: number, multiplier = 1) =>
  Math.max(0, Math.min(0.28, (intensity / 100) * 0.2 * multiplier)).toFixed(3);

export const getWorkspacePatternStyle = (
  pattern: string,
  intensity: number,
): Pick<CSSProperties, 'backgroundImage' | 'backgroundSize'> => {
  switch (pattern as WorkspacePatternId) {
    case 'grid':
      return {
        backgroundImage: `
          linear-gradient(rgba(0, 0, 0, ${patternAlpha(intensity, 0.9)}) 1px, transparent 1px),
          linear-gradient(90deg, rgba(0, 0, 0, ${patternAlpha(intensity, 0.9)}) 1px, transparent 1px)
        `,
        backgroundSize: '40px 40px',
      };
    case 'crosshatch':
      return {
        backgroundImage: `
          repeating-linear-gradient(
            45deg,
            rgba(0, 0, 0, ${patternAlpha(intensity, 0.85)}) 0,
            rgba(0, 0, 0, ${patternAlpha(intensity, 0.85)}) 1px,
            transparent 1px,
            transparent 20px
          ),
          repeating-linear-gradient(
            -45deg,
            rgba(0, 0, 0, ${patternAlpha(intensity, 0.55)}) 0,
            rgba(0, 0, 0, ${patternAlpha(intensity, 0.55)}) 1px,
            transparent 1px,
            transparent 20px
          )
        `,
        backgroundSize: '28px 28px',
      };
    case 'none':
      return {
        backgroundImage: 'none',
        backgroundSize: 'auto',
      };
    case 'dots':
    default:
      return {
        backgroundImage: `radial-gradient(rgba(0, 0, 0, ${patternAlpha(intensity)}) 1px, transparent 1px)`,
        backgroundSize: '40px 40px',
      };
  }
};

export const isThemePresetMatch = (current: HSVAColor, preset: HSVAColor) =>
  current.h === preset.h &&
  current.s === preset.s &&
  current.v === preset.v &&
  current.a === preset.a;

export const getPresetIdForColor = (color: HSVAColor) =>
  THEME_PRESETS.find((preset) => isThemePresetMatch(color, preset.color))?.id ?? 'custom';
