import type { CSSProperties } from 'react';

export interface RedPenOvalProps {
  className?: string;
  variant?: 0 | 1 | 2;
  animated?: boolean;
  strokeWidth?: number;
  color?: string;
}

const OVAL_PATHS: readonly [string, string, string] = [
  // Variant 0: slightly tilted hand-drawn loop with natural tail overlap
  'M 14 25 C 12 9, 44 4, 72 6 C 102 8, 114 18, 111 32 C 108 46, 78 52, 46 50 C 18 48, 6 38, 11 22 C 13 15, 22 10, 31 9',
  // Variant 1: tighter sweep starting top-right
  'M 96 12 C 114 18, 114 38, 92 47 C 66 54, 24 51, 10 38 C 2 28, 12 10, 44 6 C 72 3, 98 8, 106 18',
  // Variant 2: brisk double-stroke editor loop
  'M 20 13 C 46 4, 92 5, 108 19 C 118 30, 104 47, 68 50 C 32 53, 8 43, 8 28 C 8 15, 26 9, 52 8',
];

/**
 * Animated hand-drawn red-pen oval that encircles a discovered UX sin.
 * Uses pathLength={1} with stroke-dashoffset animation over 180ms.
 */
export function RedPenOval({
  className = '',
  variant = 0,
  animated = true,
  strokeWidth = 2.5,
  color = 'var(--proof-red)',
}: RedPenOvalProps) {
  const path = OVAL_PATHS[variant];
  return (
    <svg
      viewBox="0 0 120 56"
      preserveAspectRatio="none"
      aria-hidden="true"
      className={`pointer-events-none overflow-visible ${className}`}
    >
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
        pathLength={1}
        className={animated ? 'animate-pen-draw' : undefined}
      />
    </svg>
  );
}

export interface MarginBracketProps {
  side?: 'left' | 'right' | 'top' | 'bottom';
  className?: string;
  color?: string;
}

/**
 * Hand-drawn proofreader bracket / callout leader mark for margin notes.
 */
export function MarginBracket({
  side = 'left',
  className = '',
  color = 'var(--proof-red)',
}: MarginBracketProps) {
  const isHorizontal = side === 'top' || side === 'bottom';
  if (isHorizontal) {
    const flipY = side === 'bottom' ? 'scaleY(-1)' : undefined;
    return (
      <svg
        viewBox="0 0 64 16"
        fill="none"
        aria-hidden="true"
        style={flipY ? { transform: flipY } : undefined}
        className={`pointer-events-none ${className}`}
      >
        <path
          d="M 2 13 C 6 6, 16 7, 29 7 L 32 2 L 35 7 C 48 7, 58 6, 62 13"
          stroke={color}
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  const flipX = side === 'right' ? 'scaleX(-1)' : undefined;
  return (
    <svg
      viewBox="0 0 16 48"
      fill="none"
      aria-hidden="true"
      style={flipX ? { transform: flipX } : undefined}
      className={`pointer-events-none ${className}`}
    >
      <path
        d="M 13 2 C 7 5, 8 13, 8 21 L 2 24 L 8 27 C 8 35, 7 43, 13 46"
        stroke={color}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export interface CornerCropMarksProps {
  className?: string;
  size?: number;
  strokeWidth?: number;
  color?: string;
}

/**
 * Four crisp registration crop marks framing the tilted proof preview.
 */
export function CornerCropMarks({
  className = '',
  size = 14,
  strokeWidth = 1.75,
  color = 'var(--proof-red)',
}: CornerCropMarksProps) {
  const corners: Array<{ pos: string; path: string }> = [
    { pos: '-top-1.5 -left-1.5', path: `M 0 ${size} L 0 0 L ${size} 0` },
    { pos: '-top-1.5 -right-1.5', path: `M 0 0 L ${size} 0 L ${size} ${size}` },
    { pos: '-bottom-1.5 -left-1.5', path: `M 0 0 L 0 ${size} L ${size} ${size}` },
    { pos: '-bottom-1.5 -right-1.5', path: `M ${size} 0 L ${size} ${size} L 0 ${size}` },
  ];

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 ${className}`}
    >
      {corners.map((corner) => (
        <svg
          key={corner.pos}
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          fill="none"
          className={`absolute ${corner.pos}`}
        >
          <path
            d={corner.path}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="square"
          />
        </svg>
      ))}
    </div>
  );
}

export interface RubberStampProps {
  text?: 'SINSPOTTED' | 'CLOSED' | string;
  subtext?: string;
  tone?: 'red' | 'forest' | 'ochre';
  animated?: boolean;
  rotationDeg?: number;
  className?: string;
  label?: string;
}

const STAMP_TONE: Record<'red' | 'forest' | 'ochre', string> = {
  red: 'var(--proof-red)',
  forest: 'var(--approval-forest)',
  ochre: 'var(--warning-ochre)',
};

/**
 * Ink-textured rotated rubber stamp seal ("SINSPOTTED" / "CLOSED").
 */
export function RubberStamp({
  text = 'SINSPOTTED',
  subtext,
  tone = 'red',
  animated = true,
  rotationDeg = -6,
  className = '',
  label,
}: RubberStampProps) {
  const color = STAMP_TONE[tone];
  const style = {
    '--stamp-rot': `${rotationDeg}deg`,
    transform: `rotate(${rotationDeg}deg)`,
    color,
  } as CSSProperties;

  return (
    <div
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={style}
      className={`inline-block select-none ${animated ? 'animate-stamp-slam' : ''} ${className}`}
    >
      <svg
        viewBox="0 0 184 56"
        className="w-[152px] h-[46px] overflow-visible"
        fill="none"
      >
        {/* Outer distressed ink frame */}
        <rect
          x="2"
          y="2"
          width="180"
          height="52"
          rx="5"
          stroke={color}
          strokeWidth="2.75"
          strokeDasharray="38 2 52 1.5 44 2.5 34 1.5"
        />
        {/* Inner hairline rule */}
        <rect
          x="6.5"
          y="6.5"
          width="171"
          height="43"
          rx="3"
          stroke={color}
          strokeWidth="1"
          strokeDasharray="24 3 68 2 50 2"
          opacity="0.78"
        />
        {/* Subtle ink stipple marks for physical rubber stamp feel */}
        <circle cx="16" cy="13" r="0.9" fill={color} opacity="0.45" />
        <circle cx="168" cy="42" r="0.9" fill={color} opacity="0.45" />
        <circle cx="152" cy="11" r="0.7" fill={color} opacity="0.35" />
        <circle cx="29" cy="44" r="0.7" fill={color} opacity="0.35" />

        <text
          x="92"
          y={subtext ? '30' : '35'}
          textAnchor="middle"
          fill={color}
          style={{
            fontFamily: 'var(--font-mono)',
            fontWeight: 700,
            fontSize: text.length > 9 ? '18px' : '21px',
            letterSpacing: '0.14em',
          }}
        >
          {text}
        </text>
        {subtext ? (
          <text
            x="92"
            y="43"
            textAnchor="middle"
            fill={color}
            opacity="0.88"
            style={{
              fontFamily: 'var(--font-mono)',
              fontWeight: 400,
              fontSize: '8.5px',
              letterSpacing: '0.18em',
            }}
          >
            {subtext}
          </text>
        ) : null}
      </svg>
    </div>
  );
}

export interface ProofTileProps {
  status: 'found' | 'missed' | 'strike' | 'pending';
  size?: 'sm' | 'md' | 'lg';
  animated?: boolean;
  className?: string;
  label?: string;
}

const TILE_SIZES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-6 h-6 rounded-[4px]',
  md: 'w-8 h-8 rounded-[5px]',
  lg: 'w-10 h-10 rounded-[6px]',
};

/**
 * Tactile square proof tile matching the Result Card proof strip and share grid.
 */
export function ProofTile({
  status,
  size = 'md',
  animated = false,
  className = '',
  label,
}: ProofTileProps) {
  const toneClass =
    status === 'found'
      ? 'border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] text-[var(--approval-forest)]'
      : status === 'missed'
        ? 'border-[var(--proof-red)] bg-[var(--proof-red-soft)] text-[var(--proof-red)]'
        : status === 'strike'
          ? 'border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] text-[var(--warning-ochre)]'
          : 'border-dashed border-[var(--border-strong)] bg-transparent text-[var(--ink-muted)]';

  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`inline-flex items-center justify-center border-[1.5px] shrink-0 ${TILE_SIZES[size]} ${toneClass} ${animated ? 'animate-forest-pulse' : ''} ${className}`}
    >
      <svg viewBox="0 0 20 20" className="w-[62%] h-[62%]" fill="none">
        {status === 'found' && (
          <path
            d="M 4 10.5 L 8.2 14.5 L 16.2 5.5"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            className={animated ? 'animate-pen-draw' : undefined}
          />
        )}
        {status === 'missed' && (
          <path
            d="M 5.2 5.2 L 14.8 14.8 M 14.8 5.2 L 5.2 14.8"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
        )}
        {status === 'strike' && (
          <>
            <path
              d="M 10 4.5 L 10 11.5"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <circle cx="10" cy="15.2" r="1.25" fill="currentColor" />
          </>
        )}
        {status === 'pending' && (
          <circle cx="10" cy="10" r="2" fill="currentColor" opacity="0.45" />
        )}
      </svg>
    </span>
  );
}

export interface DeviceStatusBarProps {
  polarity?: 'light' | 'dark';
  time?: string;
  className?: string;
}

/**
 * Minimal phone status bar inside the mock device frame.
 * Strictly follows the mock screen's own light/dark polarity.
 */
export function DeviceStatusBar({
  polarity = 'light',
  time = '9:41',
  className = '',
}: DeviceStatusBarProps) {
  const fg = polarity === 'dark' ? '#F4F4F5' : '#18181B';

  return (
    <div
      aria-hidden="true"
      style={{ color: fg }}
      className={`flex items-center justify-between px-4 pt-2 pb-1.5 select-none text-[11px] font-semibold tracking-tight ${className}`}
    >
      <span className="font-spec leading-none">{time}</span>
      <div className="flex items-center gap-1.5">
        {/* Signal bars */}
        <svg width="14" height="10" viewBox="0 0 14 10" fill="none">
          <rect x="0.5" y="7" width="2.2" height="2.5" rx="0.6" fill="currentColor" />
          <rect x="4" y="5" width="2.2" height="4.5" rx="0.6" fill="currentColor" />
          <rect x="7.5" y="2.8" width="2.2" height="6.7" rx="0.6" fill="currentColor" />
          <rect
            x="11"
            y="0.5"
            width="2.2"
            height="9"
            rx="0.6"
            fill="currentColor"
            opacity="0.35"
          />
        </svg>
        {/* Wi-Fi */}
        <svg width="13" height="10" viewBox="0 0 13 10" fill="none">
          <path
            d="M1.2 3.4C4.2 0.8 8.8 0.8 11.8 3.4"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <path
            d="M3.2 5.8C5.1 4.1 7.9 4.1 9.8 5.8"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <circle cx="6.5" cy="8.2" r="1.15" fill="currentColor" />
        </svg>
        {/* Battery */}
        <svg width="20" height="10" viewBox="0 0 20 10" fill="none">
          <rect
            x="0.75"
            y="1.25"
            width="16"
            height="7.5"
            rx="2"
            stroke="currentColor"
            strokeWidth="1.1"
            opacity="0.75"
          />
          <rect x="2.2" y="2.7" width="11.5" height="4.6" rx="0.9" fill="currentColor" />
          <path
            d="M17.8 3.6C18.5 3.8 18.8 4.3 18.8 5C18.8 5.7 18.5 6.2 17.8 6.4"
            stroke="currentColor"
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity="0.75"
          />
        </svg>
      </div>
    </div>
  );
}
