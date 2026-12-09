import { useId } from 'react';
import type { BannerThemeConfig } from './bannerThemes';
import { resolveStyleId, safeHex } from './bannerThemes';

function centerFadeDefs(uid: string): string {
  return `
    <linearGradient id="cfG_${uid}" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="1"/>
      <stop offset="32%" stop-color="#ffffff" stop-opacity="0.88"/>
      <stop offset="45%" stop-color="#ffffff" stop-opacity="0.18"/>
      <stop offset="55%" stop-color="#ffffff" stop-opacity="0.18"/>
      <stop offset="68%" stop-color="#ffffff" stop-opacity="0.88"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="1"/>
    </linearGradient>
    <mask id="cfM_${uid}">
      <rect width="300" height="120" fill="url(#cfG_${uid})"/>
    </mask>`;
}

function renderCube(cx: number, cy: number, s: number, cTop: string, cLeft: string, cRight: string): string {
  const dx = s * 0.866;
  const dy = s * 0.5;
  return `
    <polygon points="${cx},${cy - s} ${cx + dx},${cy - dy} ${cx},${cy} ${cx - dx},${cy - dy}" fill="${cTop}" fill-opacity="0.22" stroke="${cTop}" stroke-width="0.7" stroke-opacity="0.55"/>
    <polygon points="${cx - dx},${cy - dy} ${cx},${cy} ${cx},${cy + s} ${cx - dx},${cy + dy}" fill="${cLeft}" fill-opacity="0.14" stroke="${cLeft}" stroke-width="0.7" stroke-opacity="0.45"/>
    <polygon points="${cx + dx},${cy - dy} ${cx},${cy} ${cx},${cy + s} ${cx + dx},${cy + dy}" fill="${cRight}" fill-opacity="0.28" stroke="${cRight}" stroke-width="0.7" stroke-opacity="0.5"/>`;
}

function renderStyleInner(styleId: string, accent: string, secondary: string, tertiary: string, uid: string): string {
  switch (styleId) {
    case 'blueprint':
      return `
        <defs>
          ${centerFadeDefs(uid)}
          <pattern id="bp_${uid}" width="16" height="16" patternUnits="userSpaceOnUse">
            <path d="M 16 0 L 0 0 0 16" fill="none" stroke="${accent}" stroke-width="0.6" stroke-opacity="0.35"/>
          </pattern>
        </defs>
        <g mask="url(#cfM_${uid})">
          <rect width="300" height="120" fill="url(#bp_${uid})"/>
          <circle cx="32" cy="60" r="28" stroke="${secondary}" stroke-width="1" stroke-dasharray="3 3" stroke-opacity="0.65" fill="none"/>
          <line x1="16" y1="60" x2="48" y2="60" stroke="${accent}" stroke-width="1" stroke-opacity="0.7"/>
          <line x1="32" y1="44" x2="32" y2="76" stroke="${accent}" stroke-width="1" stroke-opacity="0.7"/>
          <circle cx="268" cy="60" r="28" stroke="${tertiary}" stroke-width="1" stroke-dasharray="3 3" stroke-opacity="0.65" fill="none"/>
          <line x1="252" y1="60" x2="284" y2="60" stroke="${secondary}" stroke-width="1" stroke-opacity="0.7"/>
          <line x1="268" y1="44" x2="268" y2="76" stroke="${secondary}" stroke-width="1" stroke-opacity="0.7"/>
          <polyline points="10,24 10,10 24,10" stroke="${accent}" stroke-width="1.4" fill="none"/>
          <polyline points="276,10 290,10 290,24" stroke="${accent}" stroke-width="1.4" fill="none"/>
          <polyline points="10,96 10,110 24,110" stroke="${secondary}" stroke-width="1.4" fill="none"/>
          <polyline points="276,110 290,110 290,96" stroke="${secondary}" stroke-width="1.4" fill="none"/>
        </g>`;

    case 'constellation':
      return `
        <defs>${centerFadeDefs(uid)}</defs>
        <g mask="url(#cfM_${uid})">
          <polygon points="18,22 72,14 54,58" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-width="0.9" stroke-opacity="0.65"/>
          <polygon points="18,22 54,58 24,96" fill="${secondary}" fill-opacity="0.10" stroke="${secondary}" stroke-width="0.8" stroke-opacity="0.5"/>
          <polygon points="54,58 92,86 24,96" fill="${tertiary}" fill-opacity="0.12" stroke="${tertiary}" stroke-width="0.8" stroke-opacity="0.55"/>
          <circle cx="18" cy="22" r="2.8" fill="${accent}"/>
          <circle cx="72" cy="14" r="2.2" fill="${secondary}"/>
          <circle cx="54" cy="58" r="3.2" fill="${tertiary}"/>
          <circle cx="54" cy="58" r="6.5" stroke="${tertiary}" stroke-width="0.7" stroke-opacity="0.4" fill="none"/>
          <circle cx="24" cy="96" r="2.4" fill="${accent}"/>
          <circle cx="92" cy="86" r="2" fill="${secondary}"/>
          <polygon points="282,98 228,106 246,62" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-width="0.9" stroke-opacity="0.65"/>
          <polygon points="282,98 246,62 276,24" fill="${secondary}" fill-opacity="0.10" stroke="${secondary}" stroke-width="0.8" stroke-opacity="0.5"/>
          <polygon points="246,62 208,34 276,24" fill="${tertiary}" fill-opacity="0.12" stroke="${tertiary}" stroke-width="0.8" stroke-opacity="0.55"/>
          <circle cx="282" cy="98" r="2.8" fill="${accent}"/>
          <circle cx="246" cy="62" r="3.2" fill="${secondary}"/>
          <circle cx="246" cy="62" r="6.5" stroke="${secondary}" stroke-width="0.7" stroke-opacity="0.4" fill="none"/>
          <circle cx="276" cy="24" r="2.4" fill="${tertiary}"/>
        </g>`;

    case 'prism':
      return `
        <defs>
          <linearGradient id="pr1_${uid}" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${accent}" stop-opacity="0.38"/>
            <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
          </linearGradient>
          <linearGradient id="pr2_${uid}" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${secondary}" stop-opacity="0.34"/>
            <stop offset="100%" stop-color="${secondary}" stop-opacity="0"/>
          </linearGradient>
          <linearGradient id="pr3_${uid}" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stop-color="${tertiary}" stop-opacity="0.32"/>
            <stop offset="100%" stop-color="${tertiary}" stop-opacity="0"/>
          </linearGradient>
        </defs>
        <polygon points="0,0 112,0 64,120 0,120" fill="url(#pr1_${uid})"/>
        <polygon points="48,0 132,0 84,120 12,120" fill="url(#pr3_${uid})"/>
        <polygon points="188,0 300,0 300,120 236,120" fill="url(#pr2_${uid})"/>
        <polygon points="218,0 288,0 240,120 168,120" fill="url(#pr1_${uid})"/>
        <line x1="112" y1="0" x2="64" y2="120" stroke="${accent}" stroke-width="1" stroke-opacity="0.6"/>
        <line x1="188" y1="0" x2="236" y2="120" stroke="${secondary}" stroke-width="1" stroke-opacity="0.6"/>`;

    case 'ribbon':
      return `
        <defs>
          <linearGradient id="rb1_${uid}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${accent}" stop-opacity="0.42"/>
            <stop offset="50%" stop-color="${secondary}" stop-opacity="0.08"/>
            <stop offset="100%" stop-color="${tertiary}" stop-opacity="0.40"/>
          </linearGradient>
          <linearGradient id="rb2_${uid}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${secondary}" stop-opacity="0.34"/>
            <stop offset="50%" stop-color="${accent}" stop-opacity="0.05"/>
            <stop offset="100%" stop-color="${accent}" stop-opacity="0.34"/>
          </linearGradient>
        </defs>
        <path d="M0 96 C70 64, 130 112, 200 84 C248 64, 278 72, 300 58 L300 120 L0 120 Z" fill="url(#rb1_${uid})"/>
        <path d="M0 96 C70 64, 130 112, 200 84 C248 64, 278 72, 300 58" stroke="${accent}" stroke-width="1.2" stroke-opacity="0.65" fill="none"/>
        <path d="M0 24 C56 44, 118 4, 186 24 C236 38, 272 22, 300 12 L300 0 L0 0 Z" fill="url(#rb2_${uid})"/>
        <path d="M0 24 C56 44, 118 4, 186 24 C236 38, 272 22, 300 12" stroke="${secondary}" stroke-width="1" stroke-opacity="0.55" fill="none"/>`;

    case 'isometric':
      return `
        <defs>${centerFadeDefs(uid)}</defs>
        <g mask="url(#cfM_${uid})">
          ${renderCube(28, 36, 18, accent, secondary, accent)}
          ${renderCube(59, 54, 18, secondary, accent, tertiary)}
          ${renderCube(28, 72, 18, tertiary, secondary, accent)}
          ${renderCube(272, 84, 18, accent, secondary, accent)}
          ${renderCube(241, 66, 18, secondary, tertiary, accent)}
          ${renderCube(272, 48, 18, tertiary, accent, secondary)}
        </g>`;

    case 'topography':
      return `
        <defs>${centerFadeDefs(uid)}</defs>
        <g mask="url(#cfM_${uid})" fill="none">
          <path d="M-10 34 C24 14, 58 16, 86 38 C110 56, 82 96, 34 112" stroke="${accent}" stroke-width="1.2" stroke-opacity="0.7"/>
          <path d="M-10 20 C32 -2, 74 4, 102 32 C126 56, 98 106, 48 124" stroke="${secondary}" stroke-width="1" stroke-opacity="0.5"/>
          <path d="M-10 50 C18 36, 46 38, 66 56 C82 70, 62 94, 24 102" stroke="${tertiary}" stroke-width="0.9" stroke-dasharray="3 3" stroke-opacity="0.6"/>
          <path d="M310 86 C276 106, 242 104, 214 82 C190 64, 218 24, 266 8" stroke="${accent}" stroke-width="1.2" stroke-opacity="0.7"/>
          <path d="M310 100 C268 122, 226 116, 198 88 C174 64, 202 14, 252 -4" stroke="${secondary}" stroke-width="1" stroke-opacity="0.5"/>
          <path d="M310 70 C282 84, 254 82, 234 64 C218 50, 238 26, 276 18" stroke="${tertiary}" stroke-width="0.9" stroke-dasharray="3 3" stroke-opacity="0.6"/>
          <circle cx="66" cy="56" r="2.2" fill="${accent}"/>
          <circle cx="234" cy="64" r="2.2" fill="${tertiary}"/>
        </g>`;

    case 'aurora':
      return `
        <defs>
          <radialGradient id="au1_${uid}" cx="0.12" cy="0.25" r="0.45">
            <stop offset="0%" stop-color="${accent}" stop-opacity="0.55"/>
            <stop offset="100%" stop-color="${accent}" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="au2_${uid}" cx="0.88" cy="0.78" r="0.48">
            <stop offset="0%" stop-color="${secondary}" stop-opacity="0.50"/>
            <stop offset="100%" stop-color="${secondary}" stop-opacity="0"/>
          </radialGradient>
          <radialGradient id="au3_${uid}" cx="0.85" cy="0.18" r="0.35">
            <stop offset="0%" stop-color="${tertiary}" stop-opacity="0.38"/>
            <stop offset="100%" stop-color="${tertiary}" stop-opacity="0"/>
          </radialGradient>
        </defs>
        <rect width="300" height="120" fill="url(#au1_${uid})"/>
        <rect width="300" height="120" fill="url(#au2_${uid})"/>
        <rect width="300" height="120" fill="url(#au3_${uid})"/>
        <circle cx="24" cy="24" r="46" stroke="${accent}" stroke-width="0.8" stroke-opacity="0.35" fill="none"/>
        <circle cx="276" cy="96" r="52" stroke="${secondary}" stroke-width="0.8" stroke-opacity="0.35" fill="none"/>`;

    case 'hexgrid':
      return `
        <defs>
          ${centerFadeDefs(uid)}
          <pattern id="hx_${uid}" width="24" height="21" patternUnits="userSpaceOnUse">
            <polygon points="6,1 18,1 24,10.5 18,20 6,20 0,10.5" fill="none" stroke="${accent}" stroke-width="0.7" stroke-opacity="0.45"/>
          </pattern>
        </defs>
        <g mask="url(#cfM_${uid})">
          <rect width="300" height="120" fill="url(#hx_${uid})"/>
          <polygon points="30,22 42,22 48,31.5 42,41 30,41 24,31.5" fill="${accent}" fill-opacity="0.26"/>
          <polygon points="54,64 66,64 72,73.5 66,83 54,83 48,73.5" fill="${secondary}" fill-opacity="0.24"/>
          <polygon points="246,22 258,22 264,31.5 258,41 246,41 240,31.5" fill="${tertiary}" fill-opacity="0.26"/>
          <polygon points="222,64 234,64 240,73.5 234,83 222,83 216,73.5" fill="${accent}" fill-opacity="0.22"/>
        </g>`;

    case 'chevrons':
      return `
        <defs>${centerFadeDefs(uid)}</defs>
        <g mask="url(#cfM_${uid})">
          <polyline points="8,12 44,60 8,108" stroke="${accent}" stroke-width="6" stroke-opacity="0.22" fill="none"/>
          <polyline points="26,12 62,60 26,108" stroke="${secondary}" stroke-width="4" stroke-opacity="0.24" fill="none"/>
          <polyline points="44,12 80,60 44,108" stroke="${tertiary}" stroke-width="1.4" stroke-opacity="0.65" fill="none"/>
          <polyline points="292,12 256,60 292,108" stroke="${accent}" stroke-width="6" stroke-opacity="0.22" fill="none"/>
          <polyline points="274,12 238,60 274,108" stroke="${secondary}" stroke-width="4" stroke-opacity="0.24" fill="none"/>
          <polyline points="256,12 220,60 256,108" stroke="${tertiary}" stroke-width="1.4" stroke-opacity="0.65" fill="none"/>
        </g>`;

    case 'dotmatrix':
      return `
        <defs>
          ${centerFadeDefs(uid)}
          <pattern id="dm_${uid}" width="12" height="12" patternUnits="userSpaceOnUse">
            <circle cx="6" cy="6" r="1.2" fill="${accent}" fill-opacity="0.45"/>
          </pattern>
        </defs>
        <g mask="url(#cfM_${uid})">
          <rect width="300" height="120" fill="url(#dm_${uid})"/>
          <circle cx="18" cy="30" r="2.8" fill="${accent}" fill-opacity="0.75"/>
          <circle cx="42" cy="54" r="2.4" fill="${secondary}" fill-opacity="0.75"/>
          <circle cx="30" cy="90" r="3.2" fill="${tertiary}" fill-opacity="0.65"/>
          <circle cx="282" cy="90" r="2.8" fill="${accent}" fill-opacity="0.75"/>
          <circle cx="258" cy="66" r="2.4" fill="${secondary}" fill-opacity="0.75"/>
          <circle cx="270" cy="30" r="3.2" fill="${tertiary}" fill-opacity="0.65"/>
        </g>`;

    case 'sinefield':
      return `
        <defs>${centerFadeDefs(uid)}</defs>
        <g mask="url(#cfM_${uid})" fill="none">
          <path d="M0 36 Q37 14 75 36 T150 36 T225 36 T300 36" stroke="${accent}" stroke-width="1.3" stroke-opacity="0.7"/>
          <path d="M0 52 Q37 30 75 52 T150 52 T225 52 T300 52" stroke="${secondary}" stroke-width="1.1" stroke-opacity="0.6"/>
          <path d="M0 68 Q37 90 75 68 T150 68 T225 68 T300 68" stroke="${tertiary}" stroke-width="1.1" stroke-opacity="0.6"/>
          <path d="M0 84 Q37 106 75 84 T150 84 T225 84 T300 84" stroke="${accent}" stroke-width="1.3" stroke-opacity="0.5"/>
        </g>`;

    case 'diamonds':
      return `
        <defs>
          ${centerFadeDefs(uid)}
          <pattern id="dl_${uid}" width="24" height="24" patternUnits="userSpaceOnUse">
            <polygon points="12,1 23,12 12,23 1,12" fill="none" stroke="${accent}" stroke-width="0.7" stroke-opacity="0.45"/>
          </pattern>
        </defs>
        <g mask="url(#cfM_${uid})">
          <rect width="300" height="120" fill="url(#dl_${uid})"/>
          <polygon points="36,25 47,36 36,47 25,36" fill="${accent}" fill-opacity="0.24"/>
          <polygon points="60,49 71,60 60,71 49,60" fill="${secondary}" fill-opacity="0.22"/>
          <polygon points="264,25 275,36 264,47 253,36" fill="${tertiary}" fill-opacity="0.24"/>
          <polygon points="240,49 251,60 240,71 229,60" fill="${accent}" fill-opacity="0.22"/>
        </g>`;

    case 'barcode':
      return `
        <rect x="8" y="24" width="6" height="96" fill="${accent}" fill-opacity="0.32"/>
        <rect x="18" y="42" width="5" height="78" fill="${secondary}" fill-opacity="0.3"/>
        <rect x="27" y="18" width="7" height="102" fill="${accent}" fill-opacity="0.34"/>
        <rect x="38" y="56" width="5" height="64" fill="${tertiary}" fill-opacity="0.28"/>
        <rect x="286" y="20" width="6" height="100" fill="${accent}" fill-opacity="0.32"/>
        <rect x="277" y="38" width="5" height="82" fill="${secondary}" fill-opacity="0.3"/>
        <rect x="266" y="28" width="7" height="92" fill="${accent}" fill-opacity="0.34"/>
        <rect x="257" y="54" width="5" height="66" fill="${tertiary}" fill-opacity="0.28"/>`;

    case 'crosshatch':
      return `
        <defs>
          ${centerFadeDefs(uid)}
          <pattern id="ch_${uid}" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="10" stroke="${accent}" stroke-width="0.7" stroke-opacity="0.4"/>
            <line x1="0" y1="0" x2="10" y2="0" stroke="${secondary}" stroke-width="0.5" stroke-opacity="0.28"/>
          </pattern>
        </defs>
        <g mask="url(#cfM_${uid})">
          <rect width="300" height="120" fill="url(#ch_${uid})"/>
          <rect x="14" y="18" width="54" height="84" fill="none" stroke="${accent}" stroke-width="1.2" stroke-opacity="0.6"/>
          <rect x="232" y="18" width="54" height="84" fill="none" stroke="${secondary}" stroke-width="1.2" stroke-opacity="0.6"/>
        </g>`;

    case 'horizon':
      return `
        <defs>${centerFadeDefs(uid)}</defs>
        <g mask="url(#cfM_${uid})" fill="none">
          <line x1="0" y1="120" x2="96" y2="18" stroke="${accent}" stroke-width="1" stroke-opacity="0.55"/>
          <line x1="0" y1="120" x2="112" y2="54" stroke="${secondary}" stroke-width="0.9" stroke-opacity="0.5"/>
          <line x1="0" y1="78" x2="104" y2="78" stroke="${tertiary}" stroke-width="0.8" stroke-opacity="0.45"/>
          <line x1="300" y1="120" x2="204" y2="18" stroke="${accent}" stroke-width="1" stroke-opacity="0.55"/>
          <line x1="300" y1="120" x2="188" y2="54" stroke="${secondary}" stroke-width="0.9" stroke-opacity="0.5"/>
          <line x1="196" y1="78" x2="300" y2="78" stroke="${tertiary}" stroke-width="0.8" stroke-opacity="0.45"/>
        </g>`;

    case 'circuit':
    default:
      return `
        <defs>${centerFadeDefs(uid)}</defs>
        <g mask="url(#cfM_${uid})">
          <path d="M-4 18 H46 L62 34 H96" stroke="${accent}" stroke-width="1.35" stroke-opacity="0.8"/>
          <path d="M-4 28 H38 L54 44 H88" stroke="${secondary}" stroke-width="1" stroke-opacity="0.65"/>
          <path d="M-4 38 H30 L44 52 H72" stroke="${accent}" stroke-width="0.9" stroke-opacity="0.45"/>
          <path d="M-4 92 H34 L50 76 H78" stroke="${tertiary}" stroke-width="1.1" stroke-opacity="0.65"/>
          <path d="M-4 102 H46 L64 84 H92" stroke="${accent}" stroke-width="1.2" stroke-opacity="0.55"/>
          <circle cx="96" cy="34" r="3" fill="none" stroke="${accent}" stroke-width="1.3"/>
          <circle cx="96" cy="34" r="1.2" fill="${accent}"/>
          <circle cx="88" cy="44" r="2.2" fill="${secondary}"/>
          <circle cx="78" cy="76" r="2.6" fill="none" stroke="${tertiary}" stroke-width="1.2"/>
          <circle cx="92" cy="84" r="2" fill="${accent}"/>
          <rect x="12" y="54" width="16" height="16" fill="${accent}" fill-opacity="0.14" stroke="${accent}" stroke-width="1"/>
          <line x1="8" y1="58" x2="12" y2="58" stroke="${secondary}" stroke-width="1"/>
          <line x1="8" y1="62" x2="12" y2="62" stroke="${secondary}" stroke-width="1"/>
          <line x1="8" y1="66" x2="12" y2="66" stroke="${secondary}" stroke-width="1"/>
          <path d="M304 22 H256 L240 38 H208" stroke="${secondary}" stroke-width="1.3" stroke-opacity="0.75"/>
          <path d="M304 32 H266 L250 48 H218" stroke="${tertiary}" stroke-width="1" stroke-opacity="0.6"/>
          <path d="M304 88 H252 L236 72 H204" stroke="${accent}" stroke-width="1.35" stroke-opacity="0.8"/>
          <path d="M304 98 H262 L244 80 H214" stroke="${secondary}" stroke-width="1" stroke-opacity="0.55"/>
          <circle cx="208" cy="38" r="2.8" fill="none" stroke="${secondary}" stroke-width="1.2"/>
          <circle cx="204" cy="72" r="3" fill="none" stroke="${accent}" stroke-width="1.3"/>
          <circle cx="204" cy="72" r="1.2" fill="${tertiary}"/>
          <rect x="272" y="48" width="16" height="16" fill="${secondary}" fill-opacity="0.14" stroke="${secondary}" stroke-width="1"/>
        </g>`;
  }
}

export function BannerPatternSvg({
  theme,
  variant = 'card',
  className,
}: {
  theme: BannerThemeConfig;
  variant?: 'card' | 'wide';
  className?: string;
}) {
  const reactId = useId().replace(/[^a-zA-Z0-9_]/g, '');
  const styleId = resolveStyleId(theme.style);
  const accent = safeHex(theme.accent, '#FF6B00');
  const secondary = safeHex(theme.secondary, '#E5A823');
  const tertiary = safeHex(theme.tertiary, '#38BDF8');

  if (variant === 'wide') {
    const maskUid = `${reactId}_wm`;
    const wideMaskDefs = `
      <linearGradient id="wbG_${maskUid}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.34"/>
        <stop offset="36%" stop-color="#ffffff" stop-opacity="0.46"/>
        <stop offset="56%" stop-color="#ffffff" stop-opacity="0.92"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="1"/>
      </linearGradient>
      <mask id="wbM_${maskUid}">
        <rect width="800" height="160" fill="url(#wbG_${maskUid})"/>
      </mask>`;

    if (styleId === 'ribbon') {
      const inner = `
        <defs>
          ${wideMaskDefs}
          <linearGradient id="rb1_${reactId}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${accent}" stop-opacity="0.36"/>
            <stop offset="45%" stop-color="${secondary}" stop-opacity="0.14"/>
            <stop offset="100%" stop-color="${tertiary}" stop-opacity="0.44"/>
          </linearGradient>
          <linearGradient id="rb2_${reactId}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="${secondary}" stop-opacity="0.28"/>
            <stop offset="50%" stop-color="${accent}" stop-opacity="0.08"/>
            <stop offset="100%" stop-color="${accent}" stop-opacity="0.34"/>
          </linearGradient>
        </defs>
        <g mask="url(#wbM_${maskUid})">
          <path d="M0 132 C170 86, 330 150, 520 108 C645 80, 730 92, 800 68 L800 160 L0 160 Z" fill="url(#rb1_${reactId})"/>
          <path d="M0 132 C170 86, 330 150, 520 108 C645 80, 730 92, 800 68" stroke="${accent}" stroke-width="1.5" vector-effect="non-scaling-stroke" stroke-opacity="0.68" fill="none"/>
          <path d="M0 30 C160 58, 320 6, 510 34 C640 52, 730 28, 800 14 L800 0 L0 0 Z" fill="url(#rb2_${reactId})"/>
          <path d="M0 30 C160 58, 320 6, 510 34 C640 52, 730 28, 800 14" stroke="${secondary}" stroke-width="1.2" vector-effect="non-scaling-stroke" stroke-opacity="0.55" fill="none"/>
        </g>`;
      return (
        <svg
          aria-hidden="true"
          className={className ?? 'pointer-events-none absolute inset-0 h-full w-full opacity-95 dark:opacity-90'}
          preserveAspectRatio="none"
          viewBox="0 0 800 160"
          fill="none"
          dangerouslySetInnerHTML={{ __html: inner }}
        />
      );
    }

    if (styleId === 'aurora' || styleId === 'prism') {
      const inner = `
        <defs>
          <linearGradient id="wbS_${maskUid}" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stop-color="#ffffff" stop-opacity="0.34"/>
            <stop offset="40%" stop-color="#ffffff" stop-opacity="0.52"/>
            <stop offset="65%" stop-color="#ffffff" stop-opacity="0.95"/>
            <stop offset="100%" stop-color="#ffffff" stop-opacity="1"/>
          </linearGradient>
          <mask id="wbSM_${maskUid}">
            <rect width="300" height="120" fill="url(#wbS_${maskUid})"/>
          </mask>
        </defs>
        <g mask="url(#wbSM_${maskUid})">${renderStyleInner(styleId, accent, secondary, tertiary, reactId)}</g>`;
      return (
        <svg
          aria-hidden="true"
          className={className ?? 'pointer-events-none absolute inset-0 h-full w-full opacity-95 dark:opacity-90'}
          preserveAspectRatio="none"
          viewBox="0 0 300 120"
          fill="none"
          dangerouslySetInnerHTML={{ __html: inner }}
        />
      );
    }

    const leftInner = renderStyleInner(styleId, accent, secondary, tertiary, `${reactId}_L`);
    const rightInner = renderStyleInner(styleId, accent, secondary, tertiary, `${reactId}_R`);
    const wideInner = `
      <defs>
        ${wideMaskDefs}
        <clipPath id="wbClipL_${maskUid}"><rect x="0" y="0" width="150" height="120"/></clipPath>
        <clipPath id="wbClipR_${maskUid}"><rect x="150" y="0" width="150" height="120"/></clipPath>
      </defs>
      <g mask="url(#wbM_${maskUid})">
        <g transform="translate(0, 0) scale(1.3333)" clip-path="url(#wbClipL_${maskUid})">${leftInner}</g>
        <g transform="translate(400, 0) scale(1.3333)" clip-path="url(#wbClipR_${maskUid})">${rightInner}</g>
      </g>`;

    return (
      <svg
        aria-hidden="true"
        className={className ?? 'pointer-events-none absolute inset-0 h-full w-full object-cover opacity-95 dark:opacity-90'}
        preserveAspectRatio="xMidYMid slice"
        viewBox="0 0 800 160"
        fill="none"
        dangerouslySetInnerHTML={{ __html: wideInner }}
      />
    );
  }

  return (
    <svg
      aria-hidden="true"
      className={className ?? 'pointer-events-none absolute inset-0 h-full w-full object-cover opacity-95 dark:opacity-90'}
      preserveAspectRatio="none"
      viewBox="0 0 300 120"
      fill="none"
      dangerouslySetInnerHTML={{ __html: renderStyleInner(styleId, accent, secondary, tertiary, reactId) }}
    />
  );
}
