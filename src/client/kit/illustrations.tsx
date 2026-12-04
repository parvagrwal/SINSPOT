import { useId } from 'react';
import type { IllustrationId, ProductPalette } from '../../shared/scene';

export interface IllustrationProps {
  art: IllustrationId;
  palette: ProductPalette;
  broken?: boolean;
  stretched?: boolean;
  alive?: boolean;
  className?: string;
}

function BrokenImageArtwork({ palette, className = '' }: { palette: ProductPalette; className?: string }) {
  return (
    <svg
      viewBox="0 0 240 120"
      preserveAspectRatio="xMidYMid meet"
      aria-label="Broken image asset"
      className={`w-full h-full block ${className}`}
      fill="none"
    >
      <rect width="240" height="120" fill={palette.surfaceSubtle} />
      <rect
        x="10"
        y="10"
        width="220"
        height="100"
        rx="6"
        stroke={palette.border}
        strokeWidth="1.5"
        strokeDasharray="6 4"
      />
      {/* Torn photo icon */}
      <g transform="translate(96, 26)">
        <rect
          x="2"
          y="2"
          width="44"
          height="36"
          rx="4"
          fill={palette.surface}
          stroke={palette.danger}
          strokeWidth="1.75"
        />
        <path
          d="M 4 27 L 15 17 L 23 25 L 30 19 L 44 31"
          stroke={palette.textMuted}
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="15" cy="12" r="3" fill={palette.danger} opacity="0.7" />
        <path d="M 38 6 L 44 12 M 44 6 L 38 12" stroke={palette.danger} strokeWidth="2" strokeLinecap="round" />
      </g>
      <text
        x="120"
        y="88"
        textAnchor="middle"
        fill={palette.danger}
        style={{ fontFamily: 'var(--font-mono)', fontSize: '10px', fontWeight: 700, letterSpacing: '0.08em' }}
      >
        IMG_ERR · 404 NOT FOUND
      </text>
    </svg>
  );
}

/**
 * Bespoke crisp SVG product illustrations so baseline mock screens look like real shipped apps.
 */
export function ProductIllustration({
  art,
  palette,
  broken = false,
  stretched = false,
  alive = true,
  className = '',
}: IllustrationProps) {
  const uid = useId().replace(/:/g, '');
  if (broken) {
    return <BrokenImageArtwork palette={palette} className={className} />;
  }

  const stretchClass = stretched ? 'sin-stretched' : '';

  switch (art) {
    case 'food-bowl':
      return (
        <svg viewBox="0 0 240 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={`w-full h-full block ${stretchClass} ${className}`} fill="none">
          <rect width="240" height="120" fill={palette.accentSoft} />
          <circle cx="120" cy="60" r="46" fill={palette.surface} stroke={palette.border} strokeWidth="1.5" />
          <circle cx="120" cy="60" r="38" fill="#F6EBDD" />
          {/* Rice bed */}
          <path d="M 88 64 C 90 42, 148 40, 152 64 C 148 86, 92 88, 88 64 Z" fill="#FFFDF9" />
          {/* Salmon / katsu slices */}
          <rect x="94" y="42" width="26" height="14" rx="5" transform="rotate(-12 94 42)" fill="#EA6A47" />
          <rect x="116" y="45" width="24" height="13" rx="5" transform="rotate(8 116 45)" fill="#F08A5D" />
          {/* Avocado & edamame */}
          <circle cx="102" cy="70" r="7" fill="#5FA777" />
          <circle cx="114" cy="75" r="5" fill="#77BE8B" />
          <circle cx="136" cy="68" r="9" fill="#E8B84B" />
          <circle cx="136" cy="68" r="4.5" fill="#FFF6DC" />
          {/* Sesame & garnish */}
          <circle cx="108" cy="54" r="1.4" fill="#292524" />
          <circle cx="126" cy="58" r="1.4" fill="#292524" />
          <circle cx="120" cy="49" r="1.4" fill="#292524" />
          {/* Calm ambient steam wisps */}
          <g className={alive ? 'animate-alive-float' : undefined}>
            <path d="M 102 36 C 98 28, 105 22, 101 15" stroke={palette.surface} strokeWidth="2.2" strokeLinecap="round" opacity="0.72" />
            <path d="M 122 33 C 118 25, 125 19, 121 12" stroke={palette.surface} strokeWidth="2" strokeLinecap="round" opacity="0.62" />
          </g>
          {/* Chopsticks accent */}
          <line x1="158" y1="20" x2="210" y2="34" stroke={palette.accent} strokeWidth="3" strokeLinecap="round" opacity="0.7" />
          <line x1="162" y1="28" x2="212" y2="44" stroke={palette.accent} strokeWidth="2.5" strokeLinecap="round" opacity="0.5" />
        </svg>
      );

    case 'map-route':
      return (
        <svg viewBox="0 0 240 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={`w-full h-full block ${stretchClass} ${className}`} fill="none">
          <rect width="240" height="120" fill={palette.surfaceSubtle} />
          {/* City street grid */}
          <g stroke={palette.border} strokeWidth="2">
            <line x1="0" y1="28" x2="240" y2="28" />
            <line x1="0" y1="62" x2="240" y2="62" />
            <line x1="0" y1="94" x2="240" y2="94" />
            <line x1="46" y1="0" x2="46" y2="120" />
            <line x1="112" y1="0" x2="112" y2="120" />
            <line x1="178" y1="0" x2="178" y2="120" />
          </g>
          {/* Park block */}
          <rect x="116" y="32" width="58" height="26" rx="4" fill={palette.success} opacity="0.16" />
          {/* Route polyline */}
          <path
            d="M 46 94 L 46 62 L 112 62 L 112 28 L 194 28"
            stroke={palette.accent}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Destination beacon ring */}
          {alive ? (
            <circle cx="194" cy="28" r="12" stroke={palette.accent} strokeWidth="2" className="animate-alive-halo" />
          ) : null}
          {/* Origin & Destination pins */}
          <circle cx="46" cy="94" r="7" fill={palette.surface} stroke={palette.accent} strokeWidth="3" />
          <circle cx="194" cy="28" r="8" fill={palette.accent} />
          <circle cx="194" cy="28" r="3" fill={palette.accentText} />
        </svg>
      );

    case 'album-cover':
      return (
        <svg viewBox="0 0 240 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={`w-full h-full block ${stretchClass} ${className}`} fill="none">
          <defs>
            <linearGradient id={`album-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={palette.accent} />
              <stop offset="100%" stopColor="#1E1B4B" />
            </linearGradient>
          </defs>
          <rect width="240" height="120" fill={`url(#album-${uid})`} />
          <circle cx="120" cy="60" r="46" fill="#0F172A" opacity="0.28" />
          <circle cx="120" cy="60" r="34" stroke="#FFFFFF" strokeWidth="1.5" strokeOpacity="0.45" className={alive ? 'animate-alive-pulse' : undefined} />
          <circle cx="120" cy="60" r="22" stroke="#FFFFFF" strokeWidth="1.2" strokeOpacity="0.3" />
          <circle cx="120" cy="60" r="10" fill={palette.surface} />
          <rect x="20" y="20" width="32" height="4" rx="2" fill="#FFFFFF" opacity="0.55" />
          <rect x="20" y="28" width="20" height="4" rx="2" fill="#FFFFFF" opacity="0.35" />
        </svg>
      );

    case 'barcode':
      return (
        <svg viewBox="0 0 240 80" aria-hidden="true" className={`w-full h-full block ${stretchClass} ${className}`} fill="none">
          <rect width="240" height="80" fill={palette.surface} />
          <g fill={palette.textPrimary}>
            {[
              [18, 4], [25, 2], [30, 5], [38, 2], [43, 3], [50, 6], [59, 2], [65, 4],
              [72, 2], [78, 5], [86, 3], [93, 2], [99, 6], [108, 2], [114, 4], [122, 3],
              [129, 5], [137, 2], [143, 4], [151, 2], [157, 6], [166, 3], [173, 2],
              [179, 5], [188, 2], [194, 4], [202, 2], [208, 5], [216, 3],
            ].map(([x, w], idx) => (
              <rect key={idx} x={x} y={10} width={w} height={46} rx="0.5" />
            ))}
          </g>
          {alive ? (
            <rect
              x="16"
              y="32"
              width="208"
              height="2"
              rx="1"
              fill={palette.accent}
              className="animate-alive-scan"
            />
          ) : null}
          <text
            x="120"
            y="70"
            textAnchor="middle"
            fill={palette.textSecondary}
            style={{ fontFamily: 'var(--font-mono)', fontSize: '9.5px', letterSpacing: '0.22em' }}
          >
            UA 418 · SEAT 14A · SEQ 092
          </text>
        </svg>
      );

    case 'sparkline':
      return (
        <svg viewBox="0 0 240 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={`w-full h-full block ${stretchClass} ${className}`} fill="none">
          <rect width="240" height="100" fill={palette.surfaceSubtle} />
          <line x1="16" y1="25" x2="224" y2="25" stroke={palette.border} strokeDasharray="3 3" />
          <line x1="16" y1="55" x2="224" y2="55" stroke={palette.border} strokeDasharray="3 3" />
          <line x1="16" y1="82" x2="224" y2="82" stroke={palette.border} />
          <path
            d="M 16 74 L 46 66 L 72 69 L 98 44 L 122 51 L 148 28 L 176 36 L 202 20 L 224 24 L 224 82 L 16 82 Z"
            fill={palette.accent}
            opacity="0.16"
          />
          <path
            d="M 16 74 L 46 66 L 72 69 L 98 44 L 122 51 L 148 28 L 176 36 L 202 20 L 224 24"
            stroke={palette.accent}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {alive ? (
            <circle cx="202" cy="20" r="8" stroke={palette.accent} strokeWidth="2" className="animate-alive-halo" />
          ) : null}
          <circle cx="202" cy="20" r="4.5" fill={palette.surface} stroke={palette.accent} strokeWidth="2.5" />
        </svg>
      );

    case 'weather-sky':
      return (
        <svg viewBox="0 0 240 110" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={`w-full h-full block ${stretchClass} ${className}`} fill="none">
          <defs>
            <linearGradient id={`sky-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={palette.accent} stopOpacity="0.22" />
              <stop offset="100%" stopColor={palette.surfaceSubtle} stopOpacity="0.95" />
            </linearGradient>
          </defs>
          <rect width="240" height="110" fill={`url(#sky-${uid})`} />
          {/* Sun */}
          <circle cx="158" cy="40" r="28" fill="#F59E0B" opacity="0.18" className={alive ? 'animate-alive-halo' : undefined} />
          <circle cx="158" cy="40" r="20" fill="#F59E0B" />
          {/* Crisp layered cloud */}
          <path
            d="M 74 78 H 152 C 162 78, 168 71, 168 62 C 168 53, 160 47, 151 48 C 147 36, 136 30, 124 32 C 113 33, 105 41, 103 51 C 94 49, 84 54, 80 62 C 72 62, 66 68, 66 74 C 66 76.5, 69.5 78, 74 78 Z"
            fill={palette.surface}
            stroke={palette.border}
            strokeWidth="1.5"
          />
          {/* Breeze curve */}
          <path d="M 32 90 H 84 C 92 90, 96 86, 94 81" stroke={palette.accent} strokeWidth="2" strokeLinecap="round" opacity="0.55" />
        </svg>
      );

    case 'video-thumb':
      return (
        <svg viewBox="0 0 240 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true" className={`w-full h-full block ${stretchClass} ${className}`} fill="none">
          <defs>
            <linearGradient id={`video-${uid}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#1E293B" />
              <stop offset="100%" stopColor={palette.accent} />
            </linearGradient>
          </defs>
          <rect width="240" height="120" fill={`url(#video-${uid})`} />
          {/* Scenic mountain silhouette */}
          <path d="M 0 120 L 65 58 L 116 96 L 166 48 L 240 110 L 240 120 Z" fill="#09090B" opacity="0.45" />
          {/* Play emblem halo */}
          {alive ? (
            <circle cx="120" cy="56" r="24" stroke="#FFFFFF" strokeWidth="2" className="animate-alive-halo" />
          ) : null}
          {/* Play emblem */}
          <circle cx="120" cy="56" r="19" fill="#FFFFFF" fillOpacity="0.92" />
          <path d="M 115 47 L 130 56 L 115 65 Z" fill="#18181B" />
          {/* Progress scrub bar */}
          <rect x="14" y="104" width="212" height="4" rx="2" fill="#FFFFFF" fillOpacity="0.28" />
          <rect x="14" y="104" width="118" height="4" rx="2" fill={palette.accent} />
        </svg>
      );
  }
}
