import { BANNER_COLOR_PRESETS } from './bannerThemes';

export function BannerColorPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (hex: string) => void;
}) {
  return (
    <div className="space-y-1.5">
      <label className="apc-field-label">Banner Accent Theme</label>
      <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-12">
        {BANNER_COLOR_PRESETS.map((preset) => {
          const active = value.toLowerCase() === preset.accent.toLowerCase();
          return (
            <button
              key={preset.id}
              type="button"
              title={`${preset.name} (${preset.accent})`}
              onClick={() => onChange(preset.accent)}
              className={`h-7 w-full cursor-pointer border-2 transition ${
                active
                  ? 'scale-110 border-slate-900 ring-2 ring-[#E5A823] dark:border-white'
                  : 'border-transparent hover:scale-105'
              }`}
              style={{ backgroundColor: preset.accent }}
              aria-label={preset.name}
            />
          );
        })}
      </div>
    </div>
  );
}
