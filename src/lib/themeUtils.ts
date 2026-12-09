import {
  CustomThemeColors,
  DEFAULT_CUSTOM_THEME_COLORS,
  THEME_PRESET_IDS,
  ThemePresetId,
} from '../types/models';

export interface ThemePresetOption {
  id: Exclude<ThemePresetId, 'custom'>;
  name: string;
  description: string;
  primarySwatch: string;
  accentSwatch: string;
  pageBg?: string;
  darkPageBg?: string;
}

export const THEME_PRESET_OPTIONS: ThemePresetOption[] = [
  {
    id: 'navy-gold',
    name: 'Navy & Emas (Sports Portal)',
    description: 'Biru tua navy tegas dengan aksen kuning emas — gaya portal data olahraga.',
    primarySwatch: '#1E3A8A',
    accentSwatch: '#F59E0B',
    pageBg: '#F8FAFC',
    darkPageBg: '#070D19',
  },
  {
    id: 'crimson-gold',
    name: 'Merah Delima & Emas',
    description: 'Merah menyala khas bendera pacu dengan sentuhan emas tradisional.',
    primarySwatch: '#B91C1C',
    accentSwatch: '#FBBF24',
    pageBg: '#FAF7F4',
    darkPageBg: '#0B0909',
  },
  {
    id: 'emerald-cream',
    name: 'Zamrud Sungai & Emas',
    description: 'Hijau zamrud teduh bernuansa alam Sungai Kuantan.',
    primarySwatch: '#047857',
    accentSwatch: '#EAB308',
    pageBg: '#F9FAF7',
    darkPageBg: '#07120E',
  },
  {
    id: 'royal-teal',
    name: 'Biru Tosca & Amber',
    description: 'Nuansa air sungai yang dinamis dan modern dengan kontras tinggi.',
    primarySwatch: '#0F766E',
    accentSwatch: '#F59E0B',
    pageBg: '#F8FAFC',
    darkPageBg: '#061214',
  },
  {
    id: 'slate-amber',
    name: 'Baja Gelap & Emas',
    description: 'Abu-abu baja profesional dengan sorotan amber.',
    primarySwatch: '#1E293B',
    accentSwatch: '#F59E0B',
    pageBg: '#F8FAFC',
    darkPageBg: '#090C12',
  },
  {
    id: 'kuantan-indigo',
    name: 'Indigo Kuantan & Emas',
    description: 'Biru nila mendalam berpadu sorotan emas megah untuk arena pacu.',
    primarySwatch: '#312E81',
    accentSwatch: '#F59E0B',
    pageBg: '#F8FAFC',
    darkPageBg: '#09091A',
  },
  {
    id: 'maroon-bronze',
    name: 'Marun Kesultanan & Perunggu',
    description: 'Merah marun klasik berwibawa dengan aksen perunggu hangat.',
    primarySwatch: '#881337',
    accentSwatch: '#D97706',
    pageBg: '#FDF8F6',
    darkPageBg: '#12070A',
  },
  {
    id: 'ocean-cyan',
    name: 'Samudra & Sian Cerah',
    description: 'Biru laut bersih dengan aksen sian segar dan modern.',
    primarySwatch: '#0369A1',
    accentSwatch: '#06B6D4',
    pageBg: '#F4FAFD',
    darkPageBg: '#06111A',
  },
  {
    id: 'forest-lime',
    name: 'Rimba Hijau & Limau',
    description: 'Hijau hutan tua yang kokoh dengan kilau hijau limau.',
    primarySwatch: '#14532D',
    accentSwatch: '#84CC16',
    pageBg: '#F7FAF5',
    darkPageBg: '#06110A',
  },
  {
    id: 'sunset-orange',
    name: 'Senja Tepian & Emas',
    description: 'Jingga senja di tepian sungai dipadu aksen kuning hangat.',
    primarySwatch: '#C2410C',
    accentSwatch: '#FBBF24',
    pageBg: '#FFF9F5',
    darkPageBg: '#140A05',
  },
  {
    id: 'purple-gold',
    name: 'Ungu Kerajaan & Emas',
    description: 'Ungu tua elegan dengan aksen emas berkilau.',
    primarySwatch: '#6D28D9',
    accentSwatch: '#F59E0B',
    pageBg: '#FAF8FF',
    darkPageBg: '#0E081C',
  },
  {
    id: 'plum-rose',
    name: 'Plum Gelap & Mawar',
    description: 'Nuansa plum tegas dengan sorotan merah mawar yang tajam.',
    primarySwatch: '#701A75',
    accentSwatch: '#F43F5E',
    pageBg: '#FDF7FA',
    darkPageBg: '#140715',
  },
  {
    id: 'cobalt-sky',
    name: 'Kobalt & Biru Langit',
    description: 'Biru kobalt cerah ala portal skor langsung modern.',
    primarySwatch: '#1D4ED8',
    accentSwatch: '#38BDF8',
    pageBg: '#F5F9FF',
    darkPageBg: '#060D1C',
  },
  {
    id: 'olive-amber',
    name: 'Zaitun & Kuning Madu',
    description: 'Hijau zaitun alami dipadukan sorotan madu yang kontras.',
    primarySwatch: '#3F6212',
    accentSwatch: '#F59E0B',
    pageBg: '#F9FAF4',
    darkPageBg: '#0B1005',
  },
  {
    id: 'terracotta-sand',
    name: 'Terakota & Pasir Emas',
    description: 'Cokelat bata terakota hangat beraksen kuning pasir.',
    primarySwatch: '#9A3412',
    accentSwatch: '#F59E0B',
    pageBg: '#FCF8F4',
    darkPageBg: '#130905',
  },
  {
    id: 'midnight-violet',
    name: 'Malam & Violet Neon',
    description: 'Biru malam gelap dengan aksen ungu elektrik kontras tinggi.',
    primarySwatch: '#1E1B4B',
    accentSwatch: '#A78BFA',
    pageBg: '#F7F7FC',
    darkPageBg: '#070714',
  },
  {
    id: 'pine-mint',
    name: 'Pinus & Daun Mint',
    description: 'Hijau pinus sejuk beraksen mint cerah dan rapi.',
    primarySwatch: '#065F46',
    accentSwatch: '#34D399',
    pageBg: '#F4FBF8',
    darkPageBg: '#05120E',
  },
  {
    id: 'sapphire-coral',
    name: 'Safir & Koral',
    description: 'Biru safir tegas dipadukan sorotan merah koral yang hidup.',
    primarySwatch: '#1E40AF',
    accentSwatch: '#FB7185',
    pageBg: '#F7F9FD',
    darkPageBg: '#070B1A',
  },
  {
    id: 'espresso-gold',
    name: 'Kayu Jati & Emas',
    description: 'Cokelat kayu jati tradisi jalur berpadu kuning emas.',
    primarySwatch: '#451A03',
    accentSwatch: '#FBBF24',
    pageBg: '#FBF8F3',
    darkPageBg: '#110903',
  },
  {
    id: 'charcoal-emerald',
    name: 'Arang & Zamrud Neon',
    description: 'Hitam arang minimalis dengan aksen zamrud yang tajam.',
    primarySwatch: '#18181B',
    accentSwatch: '#10B981',
    pageBg: '#F8FAFC',
    darkPageBg: '#09090B',
  },
  {
    id: 'magenta-amber',
    name: 'Magenta & Amber',
    description: 'Magenta berenergi tinggi dengan sorotan kuning amber.',
    primarySwatch: '#9D174D',
    accentSwatch: '#F59E0B',
    pageBg: '#FDF6F9',
    darkPageBg: '#14060D',
  },
  {
    id: 'azure-orange',
    name: 'Biru Cerah & Jeruk',
    description: 'Biru langit tajam berpadu oranye kompetitif.',
    primarySwatch: '#0284C7',
    accentSwatch: '#F97316',
    pageBg: '#F4FAFF',
    darkPageBg: '#05101A',
  },
  {
    id: 'jade-gold',
    name: 'Giok & Emas Murni',
    description: 'Hijau giok seimbang dengan kilau kuning emas cerah.',
    primarySwatch: '#0F766E',
    accentSwatch: '#FACC15',
    pageBg: '#F5FBF9',
    darkPageBg: '#051211',
  },
  {
    id: 'burgundy-silver',
    name: 'Merah Anggur & Perak',
    description: 'Merah gelap klasik dengan sentuhan abu perak modern.',
    primarySwatch: '#7F1D1D',
    accentSwatch: '#94A3B8',
    pageBg: '#FAF7F7',
    darkPageBg: '#110606',
  },
  {
    id: 'graphite-cyan',
    name: 'Grafit & Biru Elektrik',
    description: 'Abu grafit netral dengan sorotan sian elektrik futuristik.',
    primarySwatch: '#27272A',
    accentSwatch: '#22D3EE',
    pageBg: '#F8FAFC',
    darkPageBg: '#090A0D',
  },
];

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && HEX_COLOR_RE.test(val.trim());
}

export function sanitizeHexColor(val: unknown, fallback: string): string {
  if (typeof val === 'string' && HEX_COLOR_RE.test(val.trim())) {
    return val.trim().toUpperCase();
  }
  return fallback.toUpperCase();
}

export function isValidThemePresetId(val: unknown): val is ThemePresetId {
  return typeof val === 'string' && (THEME_PRESET_IDS as readonly string[]).includes(val);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

function getRelativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export interface ComputedThemeCssVars {
  '--theme-primary': string;
  '--theme-primary-hover': string;
  '--theme-primary-deep': string;
  '--theme-accent': string;
  '--theme-accent-bright': string;
  '--theme-soft-bg': string;
  '--theme-soft-border': string;
  '--theme-on-primary': string;
  '--theme-page-bg': string;
  '--theme-dark-page-bg': string;
  '--theme-dark-card': string;
  '--theme-dark-border': string;
}

export function resolveThemeColors(
  presetId: ThemePresetId,
  customColors?: CustomThemeColors
): Required<CustomThemeColors> {
  if (presetId === 'custom') {
    return {
      primary: sanitizeHexColor(customColors?.primary, DEFAULT_CUSTOM_THEME_COLORS.primary),
      accent: sanitizeHexColor(customColors?.accent, DEFAULT_CUSTOM_THEME_COLORS.accent),
      pageBg: sanitizeHexColor(customColors?.pageBg, DEFAULT_CUSTOM_THEME_COLORS.pageBg || '#F8FAFC'),
      darkPageBg: sanitizeHexColor(
        customColors?.darkPageBg,
        DEFAULT_CUSTOM_THEME_COLORS.darkPageBg || '#070D19'
      ),
    };
  }
  const preset =
    THEME_PRESET_OPTIONS.find((p) => p.id === presetId) || THEME_PRESET_OPTIONS[0];
  return {
    primary: preset.primarySwatch,
    accent: preset.accentSwatch,
    pageBg: preset.pageBg || '#F8FAFC',
    darkPageBg: preset.darkPageBg || '#070D19',
  };
}

export function computeThemeCssVars(
  presetId: ThemePresetId,
  customColors?: CustomThemeColors
): ComputedThemeCssVars {
  const { primary, accent, pageBg, darkPageBg } = resolveThemeColors(presetId, customColors);
  const primaryLum = getRelativeLuminance(primary);
  const accentLum = getRelativeLuminance(accent);

  const primaryHover =
    primaryLum < 0.25 ? mixHex(primary, '#FFFFFF', 0.14) : mixHex(primary, '#000000', 0.14);
  const primaryDeep = mixHex(primary, '#070B14', 0.48);
  const onPrimary = primaryLum > 0.45 ? '#0F172A' : '#FFFFFF';

  const accentDarkText = accentLum > 0.38 ? mixHex(accent, '#78350F', 0.35) : accent;
  const accentBright = accentLum < 0.28 ? mixHex(accent, '#FFFFFF', 0.28) : accent;

  const softBg = mixHex('#FFFFFF', primary, 0.08);
  const softBorder = mixHex('#FFFFFF', primary, 0.28);
  const darkCard = mixHex(darkPageBg, '#FFFFFF', 0.05);
  const darkBorder = mixHex(darkPageBg, '#FFFFFF', 0.13);

  return {
    '--theme-primary': primary,
    '--theme-primary-hover': primaryHover,
    '--theme-primary-deep': primaryDeep,
    '--theme-accent': accentDarkText,
    '--theme-accent-bright': accentBright,
    '--theme-soft-bg': softBg,
    '--theme-soft-border': softBorder,
    '--theme-on-primary': onPrimary,
    '--theme-page-bg': pageBg,
    '--theme-dark-page-bg': darkPageBg,
    '--theme-dark-card': darkCard,
    '--theme-dark-border': darkBorder,
  };
}
