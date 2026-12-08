import type { BannerThemeConfig } from './bannerThemes';
import { mixHex, safeHex } from './bannerThemes';

export function BannerPatternSvg({
  theme,
  className = 'pointer-events-none absolute inset-0 h-full w-full object-cover opacity-45',
}: {
  theme: BannerThemeConfig;
  className?: string;
}) {
  const accent = safeHex(theme.accent, '#FF6B00');
  const secondary = safeHex(theme.secondary, '#E5A823');
  const facetA = mixHex('#111827', accent, 0.35);
  const facetB = mixHex('#0b1120', secondary, 0.22);

  return (
    <svg
      aria-hidden="true"
      className={className}
      preserveAspectRatio="none"
      viewBox="0 0 300 120"
      fill="none"
    >
      <polygon points="0,0 140,0 90,120 0,120" fill={facetA} fillOpacity="0.88" />
      <polygon points="120,0 300,0 300,120 180,120" fill={facetB} fillOpacity="0.88" />

      {theme.style === 'constellation' ? (
        <>
          <line x1="25" y1="30" x2="88" y2="52" stroke={accent} strokeWidth="1.2" />
          <line x1="88" y1="52" x2="145" y2="26" stroke={secondary} strokeWidth="1.2" />
          <line x1="190" y1="90" x2="258" y2="48" stroke={accent} strokeWidth="1.2" />
          <circle cx="25" cy="30" r="3" fill={accent} />
          <circle cx="88" cy="52" r="2.5" fill={secondary} />
          <circle cx="145" cy="26" r="2.5" fill={accent} />
          <circle cx="190" cy="90" r="3" fill={secondary} />
          <circle cx="258" cy="48" r="2.5" fill={accent} />
        </>
      ) : theme.style === 'prism' || theme.style === 'isometric' ? (
        <>
          <polygon points="20,95 60,25 100,95" stroke={accent} strokeWidth="1.4" fill="none" />
          <polygon points="210,20 265,20 285,85 230,85" stroke={secondary} strokeWidth="1.4" fill="none" />
        </>
      ) : (
        <>
          <line x1="20" y1="25" x2="80" y2="25" stroke={accent} strokeWidth="1.5" />
          <line x1="80" y1="25" x2="100" y2="45" stroke={accent} strokeWidth="1.5" />
          <circle cx="20" cy="25" r="3" fill={accent} />
          <circle cx="100" cy="45" r="2.5" fill={accent} />
          <line x1="190" y1="95" x2="250" y2="95" stroke={secondary} strokeWidth="1.5" />
          <line x1="250" y1="95" x2="270" y2="75" stroke={secondary} strokeWidth="1.5" />
          <circle cx="250" cy="95" r="3" fill={secondary} />
          <circle cx="270" cy="75" r="2.5" fill={secondary} />
        </>
      )}
    </svg>
  );
}
