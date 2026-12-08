export interface BannerColorPreset {
  id: string;
  name: string;
  harmony: string;
  accent: string;
  secondary: string;
  tertiary: string;
}

export interface BannerThemeConfig {
  style: string;
  accent: string;
  secondary: string;
  tertiary: string;
}

export const BANNER_COLOR_PRESETS: BannerColorPreset[] = [
  { id: 'red', name: 'Crimson Red', harmony: 'Analogous Gold + Complementary Cyan', accent: '#DC2626', secondary: '#F59E0B', tertiary: '#06B6D4' },
  { id: 'yellow', name: 'Solar Yellow', harmony: 'Analogous Orange + Split-Comp Blue', accent: '#CA8A04', secondary: '#F97316', tertiary: '#3B82F6' },
  { id: 'blue', name: 'Cobalt Blue', harmony: 'Analogous Sky + Complementary Gold', accent: '#2563EB', secondary: '#38BDF8', tertiary: '#F59E0B' },
  { id: 'orange', name: 'Engineering Orange', harmony: 'Analogous Gold + Complementary Sky', accent: '#FF6B00', secondary: '#E5A823', tertiary: '#38BDF8' },
  { id: 'green', name: 'Emerald Green', harmony: 'Analogous Mint + Split-Comp Rose', accent: '#16A34A', secondary: '#34D399', tertiary: '#F43F5E' },
  { id: 'violet', name: 'Royal Violet', harmony: 'Analogous Lavender + Complementary Gold', accent: '#7C3AED', secondary: '#C084FC', tertiary: '#FACC15' },
  { id: 'red-orange', name: 'Vermilion', harmony: 'Analogous Coral + Complementary Teal', accent: '#EA580C', secondary: '#FB7185', tertiary: '#14B8A6' },
  { id: 'yellow-orange', name: 'Amber Gold', harmony: 'Analogous Lemon + Complementary Indigo', accent: '#D97706', secondary: '#FDE047', tertiary: '#6366F1' },
  { id: 'yellow-green', name: 'Lime Moss', harmony: 'Analogous Aqua + Split-Comp Orchid', accent: '#65A30D', secondary: '#2DD4BF', tertiary: '#A855F7' },
  { id: 'blue-green', name: 'Ocean Teal', harmony: 'Analogous Seafoam + Complementary Coral', accent: '#0D9488', secondary: '#2DD4BF', tertiary: '#FB923C' },
  { id: 'blue-violet', name: 'Indigo', harmony: 'Analogous Azure + Complementary Amber', accent: '#4F46E5', secondary: '#38BDF8', tertiary: '#F59E0B' },
  { id: 'red-violet', name: 'Magenta Rose', harmony: 'Analogous Blush + Split-Comp Teal', accent: '#DB2777', secondary: '#F472B6', tertiary: '#2DD4BF' },
];

export const BANNER_STYLES = [
  'circuit',
  'constellation',
  'prism',
  'ribbon',
  'isometric',
  'blueprint',
  'hexgrid',
] as const;

export const DEFAULT_SCHOOL_THEMES: Record<string, BannerThemeConfig> = {
  soe: { style: 'circuit', accent: '#FF6B00', secondary: '#E5A823', tertiary: '#38BDF8' },
  socit: { style: 'constellation', accent: '#2563EB', secondary: '#38BDF8', tertiary: '#F59E0B' },
  som: { style: 'prism', accent: '#D97706', secondary: '#FDE047', tertiary: '#6366F1' },
  soma: { style: 'ribbon', accent: '#DC2626', secondary: '#F59E0B', tertiary: '#06B6D4' },
  soa: { style: 'isometric', accent: '#7C3AED', secondary: '#C084FC', tertiary: '#FACC15' },
};

export const DEFAULT_PROGRAM_THEMES: Record<string, BannerThemeConfig> = {
  BSCpE: { style: 'circuit', accent: '#FF6B00', secondary: '#E5A823', tertiary: '#38BDF8' },
  BSCE: { style: 'blueprint', accent: '#FF6B00', secondary: '#E5A823', tertiary: '#38BDF8' },
  BSECE: { style: 'circuit', accent: '#FF6B00', secondary: '#E5A823', tertiary: '#38BDF8' },
  BSCS: { style: 'constellation', accent: '#2563EB', secondary: '#38BDF8', tertiary: '#F59E0B' },
  BSIT: { style: 'hexgrid', accent: '#2563EB', secondary: '#38BDF8', tertiary: '#F59E0B' },
  BMMA: { style: 'ribbon', accent: '#DC2626', secondary: '#F59E0B', tertiary: '#06B6D4' },
  BSBA: { style: 'prism', accent: '#D97706', secondary: '#FDE047', tertiary: '#6366F1' },
  BSA: { style: 'prism', accent: '#D97706', secondary: '#FDE047', tertiary: '#6366F1' },
  BSArch: { style: 'isometric', accent: '#7C3AED', secondary: '#C084FC', tertiary: '#FACC15' },
};

export function safeHex(val: string | null | undefined, fallback = '#FF6B00'): string {
  const s = String(val ?? '').trim();
  return /^#[0-9A-Fa-f]{6}$/.test(s) ? s.toUpperCase() : fallback;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = safeHex(hex, '#101826').slice(1);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function mixHex(hexA: string, hexB: string, ratio: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const r = Math.round(a[0] + (b[0] - a[0]) * ratio);
  const g = Math.round(a[1] + (b[1] - a[1]) * ratio);
  const bl = Math.round(a[2] + (b[2] - a[2]) * ratio);
  return (
    '#' +
    [r, g, bl].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('')
  );
}

export function resolveSchoolTheme(schoolId: string, overrideColor?: string | null): BannerThemeConfig {
  const preset = DEFAULT_SCHOOL_THEMES[schoolId.toLowerCase()] ?? {
    style: 'circuit',
    accent: '#FF6B00',
    secondary: '#E5A823',
    tertiary: '#38BDF8',
  };
  if (overrideColor && /^#[0-9A-Fa-f]{6}$/.test(overrideColor)) {
    const matched = BANNER_COLOR_PRESETS.find(
      (p) => p.accent.toLowerCase() === overrideColor.toLowerCase(),
    );
    return {
      style: preset.style,
      accent: overrideColor,
      secondary: matched?.secondary ?? preset.secondary,
      tertiary: matched?.tertiary ?? preset.tertiary,
    };
  }
  return preset;
}

export function resolveProgramTheme(
  programCode: string,
  schoolId: string,
  overrideColor?: string | null,
): BannerThemeConfig {
  const exact = DEFAULT_PROGRAM_THEMES[programCode];
  const base = exact ?? resolveSchoolTheme(schoolId);
  if (overrideColor && /^#[0-9A-Fa-f]{6}$/.test(overrideColor)) {
    return { ...base, accent: overrideColor };
  }
  return base;
}

export function getBannerGradient(theme: BannerThemeConfig, isDark = true): string {
  const accent = safeHex(theme.accent, '#FF6B00');
  const secondary = safeHex(theme.secondary, '#E5A823');
  if (isDark) {
    const c1 = mixHex('#111827', accent, 0.28);
    const c2 = mixHex('#0b1120', accent, 0.19);
    const c3 = mixHex('#070b14', secondary, 0.12);
    return `linear-gradient(135deg, ${c1} 0%, ${c2} 55%, ${c3} 100%)`;
  }
  const c1 = mixHex('#0f172a', accent, 0.24);
  const c2 = mixHex('#1e293b', accent, 0.15);
  const c3 = mixHex('#0f172a', secondary, 0.12);
  return `linear-gradient(135deg, ${c1} 0%, ${c2} 55%, ${c3} 100%)`;
}
