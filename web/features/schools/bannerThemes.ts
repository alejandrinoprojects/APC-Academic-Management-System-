import type { CSSProperties } from 'react';
import type { ProgramRecord, SchoolRecord } from '@/types/school';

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
  'topography',
  'isometric',
  'ribbon',
  'blueprint',
  'constellation',
  'prism',
  'aurora',
  'hexgrid',
  'chevrons',
  'dotmatrix',
  'sinefield',
  'arch',
  'diamonds',
  'radar',
  'barcode',
  'origami',
  'helix',
  'crosshatch',
  'horizon',
] as const;

const LEGACY_STYLE_ALIAS: Record<string, string> = {
  network: 'constellation',
  studio: 'ribbon',
  bars: 'chevrons',
  truss: 'blueprint',
  wave: 'topography',
  grid: 'blueprint',
  hex: 'hexgrid',
  strata: 'prism',
};

export const DEFAULT_SCHOOL_THEMES: Record<string, BannerThemeConfig> = {
  soe: { style: 'blueprint', accent: '#FF6B00', secondary: '#E5A823', tertiary: '#38BDF8' },
  socit: { style: 'constellation', accent: '#2563EB', secondary: '#38BDF8', tertiary: '#F59E0B' },
  som: { style: 'prism', accent: '#D97706', secondary: '#FDE047', tertiary: '#6366F1' },
  soma: { style: 'ribbon', accent: '#DC2626', secondary: '#F59E0B', tertiary: '#06B6D4' },
  soa: { style: 'isometric', accent: '#7C3AED', secondary: '#C084FC', tertiary: '#FACC15' },
};

export const DEFAULT_PROGRAM_THEMES: Record<string, BannerThemeConfig> = {
  BSCpE: { style: 'circuit', accent: '#FF6B00', secondary: '#E5A823', tertiary: '#38BDF8' },
  BSCE: { style: 'blueprint', accent: '#FF6B00', secondary: '#E5A823', tertiary: '#38BDF8' },
  BSECE: { style: 'sinefield', accent: '#FF6B00', secondary: '#E5A823', tertiary: '#38BDF8' },
  BSCS: { style: 'constellation', accent: '#2563EB', secondary: '#38BDF8', tertiary: '#F59E0B' },
  BSIT: { style: 'hexgrid', accent: '#2563EB', secondary: '#38BDF8', tertiary: '#F59E0B' },
  ACT: { style: 'dotmatrix', accent: '#2563EB', secondary: '#38BDF8', tertiary: '#F59E0B' },
  BSBA: { style: 'chevrons', accent: '#D97706', secondary: '#FDE047', tertiary: '#6366F1' },
  BSA: { style: 'diamonds', accent: '#D97706', secondary: '#FDE047', tertiary: '#6366F1' },
  BSFM: { style: 'barcode', accent: '#D97706', secondary: '#FDE047', tertiary: '#6366F1' },
  BSTM: { style: 'horizon', accent: '#D97706', secondary: '#FDE047', tertiary: '#6366F1' },
  BSMA: { style: 'crosshatch', accent: '#D97706', secondary: '#FDE047', tertiary: '#6366F1' },
  BMMA: { style: 'ribbon', accent: '#DC2626', secondary: '#F59E0B', tertiary: '#06B6D4' },
  BAPsych: { style: 'aurora', accent: '#DC2626', secondary: '#F59E0B', tertiary: '#06B6D4' },
  BSArch: { style: 'isometric', accent: '#7C3AED', secondary: '#C084FC', tertiary: '#FACC15' },
};

export function resolveStyleId(raw?: string | null): string {
  const id = String(raw || '').trim();
  if ((BANNER_STYLES as readonly string[]).includes(id)) return id;
  if (LEGACY_STYLE_ALIAS[id]) return LEGACY_STYLE_ALIAS[id];
  return 'circuit';
}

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

export function resolveSchoolTheme(
  schoolOrId: string | Partial<SchoolRecord>,
  overrideColor?: string | null,
): BannerThemeConfig {
  const rec = typeof schoolOrId === 'string' ? { id: schoolOrId } : schoolOrId;
  const key = String(rec.id || '').toLowerCase();
  const def = DEFAULT_SCHOOL_THEMES[key] ?? {
    style: 'circuit',
    accent: '#FF6B00',
    secondary: '#E5A823',
    tertiary: '#38BDF8',
  };
  const accent = safeHex(rec.color || overrideColor || def.accent, def.accent);
  const matched = BANNER_COLOR_PRESETS.find((p) => p.accent.toLowerCase() === accent.toLowerCase());
  return {
    style: resolveStyleId(rec.bannerStyle || rec.bannerTheme || def.style),
    accent,
    secondary: safeHex(rec.secondaryColor || matched?.secondary || def.secondary, def.secondary),
    tertiary: safeHex(rec.tertiaryColor || matched?.tertiary || def.tertiary, def.tertiary),
  };
}

export function resolveProgramTheme(
  programOrCode: string | Partial<ProgramRecord>,
  schoolOrId: string | Partial<SchoolRecord>,
  overrideColor?: string | null,
): BannerThemeConfig {
  const pRec = typeof programOrCode === 'string' ? { code: programOrCode } : programOrCode;
  const code = String(pRec.code || '').trim();
  const defP = DEFAULT_PROGRAM_THEMES[code];
  const schoolTheme = resolveSchoolTheme(schoolOrId);
  const accent = safeHex(pRec.color || overrideColor || schoolTheme.accent || defP?.accent, '#FF6B00');
  return {
    style: resolveStyleId(pRec.bannerStyle || pRec.bannerTheme || defP?.style || schoolTheme.style),
    accent,
    secondary: safeHex(pRec.secondaryColor || schoolTheme.secondary || defP?.secondary, '#E5A823'),
    tertiary: safeHex(pRec.tertiaryColor || schoolTheme.tertiary || defP?.tertiary, '#38BDF8'),
  };
}

export function getBannerGradient(theme: BannerThemeConfig, isDark = false): string {
  const accent = safeHex(theme.accent, '#FF6B00');
  const secondary = safeHex(theme.secondary, '#E5A823');
  if (isDark) {
    const c1 = mixHex('#111827', accent, 0.28);
    const c2 = mixHex('#0b1120', accent, 0.19);
    const c3 = mixHex('#070b14', secondary, 0.12);
    return `linear-gradient(135deg, ${c1} 0%, ${c2} 55%, ${c3} 100%)`;
  }
  const l1 = mixHex('#ffffff', accent, 0.12);
  const l2 = mixHex('#ffffff', accent, 0.24);
  const l3 = mixHex('#ffffff', accent, 0.38);
  return `linear-gradient(135deg, ${l1} 0%, ${l2} 55%, ${l3} 100%)`;
}

export function getBannerBoxStyle(theme: BannerThemeConfig, isDark = false): CSSProperties {
  const accent = safeHex(theme.accent, '#FF6B00');
  if (isDark) {
    return { background: getBannerGradient(theme, true) };
  }
  return {
    background: getBannerGradient(theme, false),
    borderBottom: `1px solid ${mixHex('#ffffff', accent, 0.42)}`,
  };
}

export function getBannerTextColors(
  theme: BannerThemeConfig,
  isDark = false,
): { prefix: string; title: string } {
  const accent = safeHex(theme.accent, '#FF6B00');
  if (isDark) {
    return { prefix: '#e2e8f0', title: accent };
  }
  return { prefix: '#002855', title: mixHex(accent, '#000000', 0.30) };
}
