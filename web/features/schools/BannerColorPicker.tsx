import { useState } from 'react';
import { useThemeStore } from '@/store';
import {
  BANNER_COLOR_PRESETS,
  BANNER_STYLES,
  getBannerBoxStyle,
  getBannerTextColors,
  type BannerThemeConfig,
} from './bannerThemes';
import { BannerPatternSvg } from './BannerPatternSvg';

const STYLE_LABELS: Record<string, string> = {
  circuit: 'Microcircuit',
  topography: 'Topography',
  isometric: 'Isometric',
  ribbon: 'Ribbon',
  blueprint: 'Blueprint',
  constellation: 'Constellation',
  prism: 'Prism',
  aurora: 'Aurora',
  hexgrid: 'Hexgrid',
  chevrons: 'Chevrons',
  dotmatrix: 'Dot Matrix',
  sinefield: 'Sine Field',
  arch: 'Arch',
  diamonds: 'Diamonds',
  radar: 'Radar',
  barcode: 'Barcode',
  origami: 'Origami',
  helix: 'Helix',
  crosshatch: 'Crosshatch',
  horizon: 'Horizon',
};

export function BannerColorPicker({
  value,
  onChange,
  theme,
  onThemeChange,
  previewPrefix = 'SCHOOL OF',
  previewTitle = 'ENGINEERING',
}: {
  value?: string;
  onChange?: (hex: string) => void;
  theme?: BannerThemeConfig;
  onThemeChange?: (next: BannerThemeConfig) => void;
  previewPrefix?: string;
  previewTitle?: string;
}) {
  const isDark = useThemeStore((s) => s.theme === 'dark');
  const [previewOpen, setPreviewOpen] = useState(true);

  const current: BannerThemeConfig = theme ?? {
    style: 'blueprint',
    accent: value || '#FF6B00',
    secondary: '#E5A823',
    tertiary: '#38BDF8',
  };

  const updateTheme = (patch: Partial<BannerThemeConfig>) => {
    const next: BannerThemeConfig = { ...current, ...patch };
    if (onThemeChange) onThemeChange(next);
    if (patch.accent && onChange) onChange(patch.accent);
  };

  const matchedPreset =
    BANNER_COLOR_PRESETS.find(
      (p) => p.accent.toUpperCase() === current.accent.toUpperCase(),
    )?.id ?? 'custom';

  const txtColors = getBannerTextColors(current, isDark);

  const colorRows: Array<{ label: string; field: 'accent' | 'secondary' | 'tertiary'; val: string }> = [
    { label: 'Primary', field: 'accent', val: current.accent },
    { label: 'Accent 1', field: 'secondary', val: current.secondary },
    { label: 'Accent 2', field: 'tertiary', val: current.tertiary },
  ];

  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Appearance</div>
      <div className="divide-y divide-slate-200 border border-slate-200 bg-white dark:divide-slate-700/80 dark:border-slate-700 dark:bg-[#141A24]">
        {/* Graphic Style */}
        <div className="flex items-center justify-between gap-3 px-3 py-2">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Graphic Style</span>
          <div className="flex items-center gap-2">
            <div
              className="relative h-6 w-12 overflow-hidden border border-slate-300 dark:border-slate-600"
              style={getBannerBoxStyle(current, isDark)}
            >
              <BannerPatternSvg theme={current} variant="wide" />
            </div>
            <select
              value={current.style}
              onChange={(e) => updateTheme({ style: e.target.value })}
              className="w-40 cursor-pointer border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {BANNER_STYLES.map((s) => (
                <option key={s} value={s}>
                  {STYLE_LABELS[s] || s}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Color Theme Preset */}
        <div className="flex items-center justify-between gap-3 px-3 py-2">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Color Theme</span>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-0.5 border border-slate-300 bg-slate-50 p-0.5 dark:border-slate-600 dark:bg-slate-900">
              <span className="h-3.5 w-3.5" style={{ backgroundColor: current.accent }} />
              <span className="h-3.5 w-3.5" style={{ backgroundColor: current.secondary }} />
              <span className="h-3.5 w-3.5" style={{ backgroundColor: current.tertiary }} />
            </span>
            <select
              value={matchedPreset}
              onChange={(e) => {
                const found = BANNER_COLOR_PRESETS.find((p) => p.id === e.target.value);
                if (found) {
                  updateTheme({
                    accent: found.accent,
                    secondary: found.secondary,
                    tertiary: found.tertiary,
                  });
                }
              }}
              className="w-40 cursor-pointer border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 outline-none focus:border-[#002855] dark:border-slate-700 dark:bg-slate-900 dark:text-white"
            >
              {BANNER_COLOR_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              {matchedPreset === 'custom' && <option value="custom">Custom Palette</option>}
            </select>
          </div>
        </div>

        {/* Primary / Accent 1 / Accent 2 Pickers */}
        {colorRows.map((row) => (
          <div key={row.field} className="flex items-center justify-between gap-3 px-3 py-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              {row.label}
            </span>
            <div className="flex items-center gap-1.5 border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900">
              <input
                type="color"
                value={row.val}
                onChange={(e) => updateTheme({ [row.field]: e.target.value.toUpperCase() })}
                className="h-4 w-5 cursor-pointer border-0 bg-transparent p-0"
                aria-label={`${row.label} color`}
              />
              <span className="font-mono text-[10px] text-slate-400">#</span>
              <input
                type="text"
                value={row.val.replace(/^#/, '')}
                onChange={(e) => {
                  const cleaned = e.target.value.replace(/[^0-9a-fA-F]/g, '').slice(0, 6);
                  if (cleaned.length === 6) {
                    updateTheme({ [row.field]: `#${cleaned.toUpperCase()}` });
                  }
                }}
                maxLength={6}
                className="w-16 bg-transparent font-mono text-xs font-semibold uppercase text-slate-800 outline-none dark:text-white"
              />
            </div>
          </div>
        ))}

        {/* Collapsible Live Banner Preview */}
        <div className="px-3 py-2">
          <button
            type="button"
            onClick={() => setPreviewOpen((v) => !v)}
            className="flex cursor-pointer items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            <span>Banner Preview</span>
            <span>{previewOpen ? '▾' : '▸'}</span>
          </button>
          {previewOpen && (
            <div
              className="relative mt-2 flex h-14 w-full flex-col items-center justify-center overflow-hidden border border-slate-200 text-center dark:border-slate-700"
              style={getBannerBoxStyle(current, isDark)}
            >
              <div className="pointer-events-none absolute inset-0">
                <BannerPatternSvg theme={current} variant="wide" />
              </div>
              <div className="relative z-10 leading-tight">
                {previewPrefix && (
                  <div
                    className="text-[9px] font-black uppercase tracking-widest"
                    style={{ color: txtColors.prefix }}
                  >
                    {previewPrefix}
                  </div>
                )}
                <div
                  className="text-sm font-black uppercase tracking-tight"
                  style={{ color: txtColors.title }}
                >
                  {previewTitle || 'PREVIEW'}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
