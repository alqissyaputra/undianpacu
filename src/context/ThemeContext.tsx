import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  CustomThemeColors,
  DEFAULT_CUSTOM_THEME_COLORS,
  ThemePresetId,
} from '../types/models';
import {
  computeThemeCssVars,
  isValidThemePresetId,
  sanitizeHexColor,
  THEME_PRESET_OPTIONS,
} from '../lib/themeUtils';

export { THEME_PRESET_OPTIONS };

export type AppTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'undian_pacu_theme';
export const PRESET_STORAGE_KEY = 'undian_pacu_theme_preset';
export const CUSTOM_COLORS_STORAGE_KEY = 'undian_pacu_theme_custom_colors';

interface ThemeContextValue {
  theme: AppTheme;
  isDark: boolean;
  presetId: ThemePresetId;
  customColors: CustomThemeColors;
  setTheme: (next: AppTheme) => void;
  toggleTheme: () => void;
  setPresetId: (next: ThemePresetId) => void;
  setCustomColors: (next: CustomThemeColors) => void;
  applyThemeSelection: (nextPreset: ThemePresetId, nextCustom?: CustomThemeColors) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function readInitialTheme(): AppTheme {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') {
      return saved;
    }
  } catch {
    // Ignore storage read error
  }
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

function readInitialPreset(): ThemePresetId {
  if (typeof window === 'undefined') return 'navy-gold';
  try {
    const saved = window.localStorage.getItem(PRESET_STORAGE_KEY);
    if (isValidThemePresetId(saved)) {
      return saved;
    }
  } catch {
    // Ignore
  }
  return 'navy-gold';
}

function sanitizeCustomColors(raw?: Partial<CustomThemeColors> | null): CustomThemeColors {
  return {
    primary: sanitizeHexColor(raw?.primary, DEFAULT_CUSTOM_THEME_COLORS.primary),
    accent: sanitizeHexColor(raw?.accent, DEFAULT_CUSTOM_THEME_COLORS.accent),
    pageBg: sanitizeHexColor(raw?.pageBg, DEFAULT_CUSTOM_THEME_COLORS.pageBg || '#F8FAFC'),
    darkPageBg: sanitizeHexColor(
      raw?.darkPageBg,
      DEFAULT_CUSTOM_THEME_COLORS.darkPageBg || '#070D19'
    ),
  };
}

function readInitialCustomColors(): CustomThemeColors {
  if (typeof window === 'undefined') return DEFAULT_CUSTOM_THEME_COLORS;
  try {
    const raw = window.localStorage.getItem(CUSTOM_COLORS_STORAGE_KEY);
    if (raw) {
      return sanitizeCustomColors(JSON.parse(raw) as Partial<CustomThemeColors>);
    }
  } catch {
    // Ignore
  }
  return DEFAULT_CUSTOM_THEME_COLORS;
}

function applyThemeToDocument(
  theme: AppTheme,
  presetId: ThemePresetId,
  customColors: CustomThemeColors
) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.dataset.theme = theme;
  root.dataset.preset = presetId;
  root.style.colorScheme = theme;

  const vars = computeThemeCssVars(presetId, customColors);
  (Object.entries(vars) as Array<[string, string]>).forEach(([cssVar, value]) => {
    root.style.setProperty(cssVar, value);
  });
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(readInitialTheme);
  const [presetId, setPresetState] = useState<ThemePresetId>(readInitialPreset);
  const [customColors, setCustomColorsState] = useState<CustomThemeColors>(readInitialCustomColors);

  useEffect(() => {
    applyThemeToDocument(theme, presetId, customColors);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      window.localStorage.setItem(PRESET_STORAGE_KEY, presetId);
      window.localStorage.setItem(CUSTOM_COLORS_STORAGE_KEY, JSON.stringify(customColors));
    } catch {
      // Ignore storage write error
    }
  }, [theme, presetId, customColors]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
        setThemeState(e.newValue);
      }
      if (e.key === PRESET_STORAGE_KEY && isValidThemePresetId(e.newValue)) {
        setPresetState(e.newValue);
      }
      if (e.key === CUSTOM_COLORS_STORAGE_KEY && e.newValue) {
        try {
          setCustomColorsState(
            sanitizeCustomColors(JSON.parse(e.newValue) as Partial<CustomThemeColors>)
          );
        } catch {
          // Ignore malformed JSON
        }
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const setTheme = useCallback((next: AppTheme) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setPresetId = useCallback((next: ThemePresetId) => {
    setPresetState(next);
  }, []);

  const setCustomColors = useCallback((next: CustomThemeColors) => {
    setCustomColorsState(sanitizeCustomColors(next));
  }, []);

  const applyThemeSelection = useCallback(
    (nextPreset: ThemePresetId, nextCustom?: CustomThemeColors) => {
      setPresetState(nextPreset);
      if (nextCustom) {
        setCustomColorsState(sanitizeCustomColors(nextCustom));
      }
    },
    []
  );

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isDark: theme === 'dark',
        presetId,
        customColors,
        setTheme,
        toggleTheme,
        setPresetId,
        setCustomColors,
        applyThemeSelection,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme harus digunakan di dalam ThemeProvider');
  }
  return ctx;
}
