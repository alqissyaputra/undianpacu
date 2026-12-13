import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  CustomThemeColors,
  DEFAULT_CUSTOM_THEME_COLORS,
  JalurFontFamilyId,
  JalurTextTransform,
  ThemePresetId,
} from '../types/models';
import {
  clampJalurFontScale,
  computeThemeCssVars,
  isValidJalurFontFamily,
  isValidJalurTextTransform,
  isValidThemePresetId,
  JALUR_FONT_OPTIONS,
  JALUR_TEXT_TRANSFORM_OPTIONS,
  resolveJalurFontCss,
  sanitizeHexColor,
  THEME_PRESET_OPTIONS,
} from '../lib/themeUtils';

export { JALUR_FONT_OPTIONS, JALUR_TEXT_TRANSFORM_OPTIONS, THEME_PRESET_OPTIONS };

export type AppTheme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'undian_pacu_theme';
export const PRESET_STORAGE_KEY = 'undian_pacu_theme_preset';
export const CUSTOM_COLORS_STORAGE_KEY = 'undian_pacu_theme_custom_colors';
export const JALUR_FONT_FAMILY_STORAGE_KEY = 'undian_pacu_jalur_font_family';
export const JALUR_FONT_SCALE_STORAGE_KEY = 'undian_pacu_jalur_font_scale';
export const JALUR_ALPHA_ONLY_STORAGE_KEY = 'undian_pacu_jalur_alpha_only';
export const JALUR_TEXT_TRANSFORM_STORAGE_KEY = 'undian_pacu_jalur_text_transform';
export const DEFAULT_JALUR_PHOTO_STORAGE_KEY = 'undian_pacu_default_jalur_photo';

interface ThemeContextValue {
  theme: AppTheme;
  isDark: boolean;
  presetId: ThemePresetId;
  customColors: CustomThemeColors;
  jalurFontFamily: JalurFontFamilyId;
  jalurFontScale: number;
  jalurUseAlphabetOnly: boolean;
  jalurTextTransform: JalurTextTransform;
  defaultJalurPhotoUrl: string;
  setTheme: (next: AppTheme) => void;
  toggleTheme: () => void;
  setPresetId: (next: ThemePresetId) => void;
  setCustomColors: (next: CustomThemeColors) => void;
  applyThemeSelection: (nextPreset: ThemePresetId, nextCustom?: CustomThemeColors) => void;
  applyJalurTypography: (
    nextFamily: JalurFontFamilyId,
    nextScale: number,
    nextAlphabetOnly?: boolean,
    nextTextTransform?: JalurTextTransform
  ) => void;
  setDefaultJalurPhotoUrl: (nextUrl: string) => void;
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

function readInitialJalurFontFamily(): JalurFontFamilyId {
  if (typeof window === 'undefined') return 'bricolage';
  try {
    const saved = window.localStorage.getItem(JALUR_FONT_FAMILY_STORAGE_KEY);
    if (isValidJalurFontFamily(saved)) {
      return saved;
    }
  } catch {
    // Ignore
  }
  return 'bricolage';
}

function readInitialJalurFontScale(): number {
  if (typeof window === 'undefined') return 100;
  try {
    const saved = window.localStorage.getItem(JALUR_FONT_SCALE_STORAGE_KEY);
    if (saved) {
      return clampJalurFontScale(Number(saved));
    }
  } catch {
    // Ignore
  }
  return 100;
}

function readInitialJalurAlphabetOnly(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(JALUR_ALPHA_ONLY_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function readInitialJalurTextTransform(): JalurTextTransform {
  if (typeof window === 'undefined') return 'none';
  try {
    const saved = window.localStorage.getItem(JALUR_TEXT_TRANSFORM_STORAGE_KEY);
    if (isValidJalurTextTransform(saved)) {
      return saved;
    }
  } catch {
    // Ignore
  }
  return 'none';
}

function readInitialDefaultJalurPhotoUrl(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(DEFAULT_JALUR_PHOTO_STORAGE_KEY) || '';
  } catch {
    return '';
  }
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
  customColors: CustomThemeColors,
  jalurFontFamily: JalurFontFamilyId,
  jalurFontScale: number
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

  root.style.setProperty('--font-jalur', resolveJalurFontCss(jalurFontFamily));
  root.style.setProperty('--jalur-font-scale', String(clampJalurFontScale(jalurFontScale) / 100));
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>(readInitialTheme);
  const [presetId, setPresetState] = useState<ThemePresetId>(readInitialPreset);
  const [customColors, setCustomColorsState] = useState<CustomThemeColors>(readInitialCustomColors);
  const [jalurFontFamily, setJalurFontFamilyState] = useState<JalurFontFamilyId>(
    readInitialJalurFontFamily
  );
  const [jalurFontScale, setJalurFontScaleState] = useState<number>(readInitialJalurFontScale);
  const [jalurUseAlphabetOnly, setJalurUseAlphabetOnlyState] = useState<boolean>(
    readInitialJalurAlphabetOnly
  );
  const [jalurTextTransform, setJalurTextTransformState] = useState<JalurTextTransform>(
    readInitialJalurTextTransform
  );
  const [defaultJalurPhotoUrl, setDefaultJalurPhotoUrlState] = useState<string>(
    readInitialDefaultJalurPhotoUrl
  );

  useEffect(() => {
    applyThemeToDocument(theme, presetId, customColors, jalurFontFamily, jalurFontScale);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      window.localStorage.setItem(PRESET_STORAGE_KEY, presetId);
      window.localStorage.setItem(CUSTOM_COLORS_STORAGE_KEY, JSON.stringify(customColors));
      window.localStorage.setItem(JALUR_FONT_FAMILY_STORAGE_KEY, jalurFontFamily);
      window.localStorage.setItem(JALUR_FONT_SCALE_STORAGE_KEY, String(jalurFontScale));
      window.localStorage.setItem(JALUR_ALPHA_ONLY_STORAGE_KEY, String(jalurUseAlphabetOnly));
      window.localStorage.setItem(JALUR_TEXT_TRANSFORM_STORAGE_KEY, jalurTextTransform);
      window.localStorage.setItem(DEFAULT_JALUR_PHOTO_STORAGE_KEY, defaultJalurPhotoUrl);
    } catch {
      // Ignore storage write error
    }
  }, [
    theme,
    presetId,
    customColors,
    jalurFontFamily,
    jalurFontScale,
    jalurUseAlphabetOnly,
    jalurTextTransform,
    defaultJalurPhotoUrl,
  ]);

  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
        setThemeState(e.newValue);
      }
      if (e.key === PRESET_STORAGE_KEY && isValidThemePresetId(e.newValue)) {
        setPresetState(e.newValue);
      }
      if (e.key === JALUR_FONT_FAMILY_STORAGE_KEY && isValidJalurFontFamily(e.newValue)) {
        setJalurFontFamilyState(e.newValue);
      }
      if (e.key === JALUR_FONT_SCALE_STORAGE_KEY && e.newValue) {
        setJalurFontScaleState(clampJalurFontScale(Number(e.newValue)));
      }
      if (e.key === JALUR_ALPHA_ONLY_STORAGE_KEY && e.newValue !== null) {
        setJalurUseAlphabetOnlyState(e.newValue === 'true');
      }
      if (e.key === JALUR_TEXT_TRANSFORM_STORAGE_KEY && isValidJalurTextTransform(e.newValue)) {
        setJalurTextTransformState(e.newValue);
      }
      if (e.key === DEFAULT_JALUR_PHOTO_STORAGE_KEY) {
        setDefaultJalurPhotoUrlState(e.newValue || '');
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

  const applyJalurTypography = useCallback(
    (
      nextFamily: JalurFontFamilyId,
      nextScale: number,
      nextAlphabetOnly?: boolean,
      nextTextTransform?: JalurTextTransform
    ) => {
      setJalurFontFamilyState(isValidJalurFontFamily(nextFamily) ? nextFamily : 'bricolage');
      setJalurFontScaleState(clampJalurFontScale(nextScale));
      if (typeof nextAlphabetOnly === 'boolean') {
        setJalurUseAlphabetOnlyState(nextAlphabetOnly);
      }
      if (nextTextTransform && isValidJalurTextTransform(nextTextTransform)) {
        setJalurTextTransformState(nextTextTransform);
      }
    },
    []
  );

  const setDefaultJalurPhotoUrl = useCallback((nextUrl: string) => {
    setDefaultJalurPhotoUrlState(typeof nextUrl === 'string' ? nextUrl.trim() : '');
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isDark: theme === 'dark',
        presetId,
        customColors,
        jalurFontFamily,
        jalurFontScale,
        jalurUseAlphabetOnly,
        jalurTextTransform,
        defaultJalurPhotoUrl,
        setTheme,
        toggleTheme,
        setPresetId,
        setCustomColors,
        applyThemeSelection,
        applyJalurTypography,
        setDefaultJalurPhotoUrl,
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
