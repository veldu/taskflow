import { useEffect, useMemo, type ReactNode } from 'react';
import { isSameHsvaColor, useThemeEngine } from '../hooks/useThemeEngine';
import { useSettingsStore } from '../store/useSettingsStore';
import { ThemeContext } from './theme-context';

export const ThemeProvider = ({ children }: { children: ReactNode }) => {
  const themeEngine = useThemeEngine();
  const { getHsva, setHsva } = themeEngine;

  useEffect(() => {
    const syncAppearance = (settings: ReturnType<typeof useSettingsStore.getState>['settings']) => {
      setHsva(settings.appearance.themeColor);
      document.documentElement.style.setProperty('--app-glass-blur', `${settings.appearance.glassBlur}px`);
    };

    syncAppearance(useSettingsStore.getState().settings);

    return useSettingsStore.subscribe((state, previousState) => {
      const nextAppearance = state.settings.appearance;
      const previousAppearance = previousState.settings.appearance;

      if (!isSameHsvaColor(nextAppearance.themeColor, previousAppearance.themeColor)) {
        setHsva(nextAppearance.themeColor);
      }

      if (nextAppearance.glassBlur !== previousAppearance.glassBlur) {
        document.documentElement.style.setProperty('--app-glass-blur', `${nextAppearance.glassBlur}px`);
      }
    });
  }, [setHsva]);

  const contextValue = useMemo(
    () => ({ getHsva, setHsva }),
    [getHsva, setHsva],
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
};
