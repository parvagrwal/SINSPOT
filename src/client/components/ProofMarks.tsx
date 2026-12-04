import { useEffect, useState, type CSSProperties } from 'react';

export interface SinspotWordmarkProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

/**
 * Custom drawn SINSPOT editorial logo: hand-inked red-pen registration loupe emblem
 * paired with Ortica wordmark and a hand-drawn red-pen proof underline.
 */
export function SinspotWordmark({ size = 'md', className = '' }: SinspotWordmarkProps) {
  const iconSize =
    size === 'sm'
      ? 'w-4 h-4 @[420px]:w-5 @[420px]:h-5'
      : size === 'lg'
        ? 'w-7 h-7'
        : 'w-6 h-6';
  const textClass =
    size === 'sm'
      ? 'text-[14px] @[420px]:text-lg'
      : size === 'lg'
        ? 'text-[28px]'
        : 'text-2xl';

  return (
    <span className={`inline-flex items-center gap-1.5 select-none ${className}`}>
      <svg
        viewBox="0 0 28 28"
        fill="none"
        aria-hidden="true"
        className={`${iconSize} shrink-0 overflow-visible`}
      >
        {/* Outer hand-drawn red-pen inspection loop */}
        <path
          d="M 5 14 C 4.5 7.2, 10.2 3.8, 16.4 4.3 C 22.6 4.8, 24.8 10.6, 23.6 16.4 C 22.4 22.1, 15.6 24.4, 9.6 23.1 C 5.1 22.1, 3.8 16.5, 6.2 10.8"
          stroke="var(--proof-red)"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        {/* Drafting crosshair ticks */}
        <path
          d="M 14 1.5 L 14 6.2 M 14 21.8 L 14 26.5 M 1.5 14 L 6.2 14 M 21.8 14 L 26.5 14"
          stroke="var(--ink-primary)"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.72"
        />
        {/* Proof focal dot */}
        <circle cx="14" cy="14" r="2.3" fill="var(--proof-red)" />
      </svg>

      <span className="relative inline-block">
        <span className={`font-display leading-none tracking-[-0.025em] ${textClass}`}>
          SINSPOT
        </span>
        <svg
          viewBox="0 0 96 8"
          fill="none"
          aria-hidden="true"
          className="absolute -bottom-1 left-0 w-full h-[5px] pointer-events-none"
          preserveAspectRatio="none"
        >
          <path
            d="M 2 5.2 C 28 2.2, 62 2.4, 94 4.6"
            stroke="var(--proof-red)"
            strokeWidth="1.8"
            strokeLinecap="round"
            opacity="0.82"
          />
        </svg>
      </span>
    </span>
  );
}

export interface RedPenOvalProps {
  className?: string;
  variant?: 0 | 1 | 2;
  animated?: boolean;
  delayMs?: number;
  strokeWidth?: number;
  color?: string;
  tag?: string | undefined;
  tagPosition?: 'top-left' | 'top-right' | 'bottom-left';
}

const OVAL_PATHS: readonly [
  { primary: string; echo: string },
  { primary: string; echo: string },
  { primary: string; echo: string },
] = [
  {
    // Variant 0: natural full-loop sweep starting bottom-left with top-left tail overlap
    primary:
      'M 18 43 C 5 35, 5 16, 22 9 C 46 2, 88 3, 107 13 C 119 20, 117 38, 99 46 C 74 54, 29 52, 12 40 C 5 33, 8 18, 28 11 C 37 8, 46 7, 53 7',
    echo: 'M 14 28 C 12 14, 38 6, 70 7 C 98 8, 113 18, 110 31',
  },
  {
    // Variant 1: top-right entry with expressive bottom-right double pass
    primary:
      'M 96 10 C 115 17, 117 35, 99 45 C 76 54, 28 53, 11 41 C 2 33, 5 15, 29 8 C 58 2, 95 5, 109 18 C 115 24, 113 33, 104 39',
    echo: 'M 25 47 C 52 52, 88 50, 105 39',
  },
  {
    // Variant 2: brisk horizontal editor's circle with slight tilt
    primary:
      'M 22 10 C 52 3, 94 5, 110 18 C 119 27, 109 45, 76 50 C 42 54, 11 45, 8 30 C 6 17, 23 7, 56 6 C 72 6, 86 8, 94 11',
    echo: 'M 10 29 C 12 41, 36 50, 68 49',
  },
];

/**
 * Animated hand-drawn red-pen oval that encircles a discovered UX sin.
 * Uses pathLength={1} with stroke-dashoffset animation and a subtle ink echo pass.
 */
export function RedPenOval({
  className = '',
  variant = 0,
  animated = true,
  delayMs,
  strokeWidth = 2.4,
  color = 'var(--proof-red)',
  tag,
  tagPosition = 'top-left',
}: RedPenOvalProps) {
  const { primary, echo } = OVAL_PATHS[variant];
  const delayStyle = delayMs !== undefined ? ({ '--anim-delay': `${delayMs}ms` } as CSSProperties) : undefined;
  const tagPosClass =
    tagPosition === 'bottom-left'
      ? '-bottom-2.5 -left-2'
      : tagPosition === 'top-right'
        ? '-top-2 -right-1'
        : '-top-2.5 left-1.5';
  return (
    <span
      aria-hidden="true"
      style={delayStyle}
      className={`pointer-events-none block ${className}`}
    >
      <svg
        viewBox="0 0 120 56"
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible block"
      >
        <path
          d={echo}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth * 0.55}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          pathLength={1}
          opacity={0.3}
          className={animated ? 'animate-pen-draw-echo' : undefined}
        />
        <path
          d={primary}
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
      {tag ? (
        <span
          className={`absolute ${tagPosClass} font-spec text-[9px] font-bold leading-none px-1.5 py-0.5 rounded bg-[var(--proof-red)] text-white shadow-sm whitespace-nowrap`}
        >
          {tag}
        </span>
      ) : null}
    </span>
  );
}

export interface MarginBracketProps {
  side?: 'left' | 'right' | 'top' | 'bottom';
  className?: string;
  color?: string;
}

/**
 * Organic hand-inked proofreader bracket for editorial margin notes.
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
          d="M 2 13.5 C 5.5 6.5, 16 7.5, 28.5 7 C 30.5 6.9, 31.4 4.2, 32 2 C 32.7 4.4, 33.8 7, 36 7.1 C 48.5 7.5, 58 6.5, 62 13"
          stroke={color}
          strokeWidth={1.85}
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
        d="M 13.5 2.5 C 7 5.2, 8.2 14, 7.8 21.2 C 7.6 22.8, 4.4 23.6, 2 24 C 4.4 24.4, 7.6 25.4, 7.9 27 C 8.3 34.4, 7.2 42.8, 13.2 45.8"
        stroke={color}
        strokeWidth={1.85}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export interface ProofArrowProps {
  direction?: 'up' | 'down' | 'left' | 'right';
  className?: string;
  color?: string;
}

/**
 * Hand-drawn curved proofreader leader arrow pointing from a note to an element.
 */
export function ProofArrow({
  direction = 'up',
  className = '',
  color = 'var(--proof-red)',
}: ProofArrowProps) {
  const rotation =
    direction === 'up'
      ? '0deg'
      : direction === 'right'
        ? '90deg'
        : direction === 'down'
          ? '180deg'
          : '-90deg';

  return (
    <svg
      viewBox="0 0 28 32"
      fill="none"
      aria-hidden="true"
      style={{ transform: `rotate(${rotation})` }}
      className={`pointer-events-none ${className}`}
    >
      <path
        d="M 19 29 C 12 24, 10 15, 13 5"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <path
        d="M 7.5 10.5 C 10.2 8.2, 12 5.8, 13.2 3.8 C 14.4 6.2, 16.5 8.5, 19.2 10.6"
        stroke={color}
        strokeWidth={1.9}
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
 * Authentic print-proof overhanging registration crop marks around a proof preview.
 */
export function CornerCropMarks({
  className = '',
  size = 18,
  strokeWidth = 1.4,
  color = 'var(--proof-red)',
}: CornerCropMarksProps) {
  // Intersecting bleed crosshairs offset slightly from the artwork corner
  const cornerMarks: Array<{
    pos: string;
    paths: readonly [string, string];
  }> = [
    {
      pos: '-top-2.5 -left-2.5',
      paths: [`M ${size * 0.38} 0 L ${size * 0.38} ${size}`, `M 0 ${size * 0.38} L ${size} ${size * 0.38}`],
    },
    {
      pos: '-top-2.5 -right-2.5',
      paths: [`M ${size * 0.62} 0 L ${size * 0.62} ${size}`, `M 0 ${size * 0.38} L ${size} ${size * 0.38}`],
    },
    {
      pos: '-bottom-2.5 -left-2.5',
      paths: [`M ${size * 0.38} 0 L ${size * 0.38} ${size}`, `M 0 ${size * 0.62} L ${size} ${size * 0.62}`],
    },
    {
      pos: '-bottom-2.5 -right-2.5',
      paths: [`M ${size * 0.62} 0 L ${size * 0.62} ${size}`, `M 0 ${size * 0.62} L ${size} ${size * 0.62}`],
    },
  ];

  return (
    <div aria-hidden="true" className={`pointer-events-none absolute inset-0 ${className}`}>
      {cornerMarks.map((mark) => (
        <svg
          key={mark.pos}
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          fill="none"
          className={`absolute ${mark.pos}`}
        >
          <path
            d={mark.paths[0]}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="butt"
          />
          <path
            d={mark.paths[1]}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="butt"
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
  delayMs?: number;
  rotationDeg?: number;
  className?: string;
  label?: string;
}

const STAMP_TONE: Record<'red' | 'forest' | 'ochre', { ink: string; wash: string }> = {
  red: { ink: 'var(--proof-red)', wash: 'var(--proof-red-soft)' },
  forest: { ink: 'var(--approval-forest)', wash: 'var(--approval-forest-soft)' },
  ochre: { ink: 'var(--warning-ochre)', wash: 'var(--warning-ochre-soft)' },
};

/**
 * Editorial ink-textured rubber stamp seal ("SINSPOTTED" / "CLOSED").
 */
export function RubberStamp({
  text = 'SINSPOTTED',
  subtext,
  tone = 'red',
  animated = true,
  delayMs,
  rotationDeg = -6,
  className = '',
  label,
}: RubberStampProps) {
  const { ink, wash } = STAMP_TONE[tone];
  const style = {
    '--stamp-rot': `${rotationDeg}deg`,
    ...(delayMs !== undefined ? { '--anim-delay': `${delayMs}ms` } : {}),
    transform: `rotate(${rotationDeg}deg)`,
    color: ink,
  } as CSSProperties;

  const fontSize = text.length > 9 ? '18px' : '21px';

  return (
    <div
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={style}
      className={`inline-block select-none ${animated ? 'animate-stamp-slam' : ''} ${className}`}
    >
      <svg viewBox="0 0 204 62" className="w-[162px] h-[50px] overflow-visible" fill="none">
        {/* Subtle translucent stamp pad wash */}
        <rect x="4" y="4" width="196" height="54" rx="5" fill={wash} opacity="0.65" />

        {/* Outer distressed stamp frame */}
        <rect
          x="2.5"
          y="2.5"
          width="199"
          height="57"
          rx="5.5"
          stroke={ink}
          strokeWidth="2.6"
          strokeDasharray="44 1.8 30 1.2 58 2 41 1.5"
        />

        {/* Inner registration frame */}
        <rect
          x="7"
          y="7"
          width="190"
          height="48"
          rx="3"
          stroke={ink}
          strokeWidth="1.05"
          strokeDasharray="28 2.4 76 1.6 54 2"
          opacity="0.82"
        />

        {/* Corner registration ticks */}
        <circle cx="14" cy="14" r="1.2" fill={ink} opacity="0.7" />
        <circle cx="190" cy="14" r="1.2" fill={ink} opacity="0.7" />
        <circle cx="14" cy="48" r="1.2" fill={ink} opacity="0.7" />
        <circle cx="190" cy="48" r="1.2" fill={ink} opacity="0.7" />

        {/* Subtle vector ink flecks */}
        <circle cx="38" cy="10.5" r="0.75" fill={ink} opacity="0.4" />
        <circle cx="164" cy="51.5" r="0.85" fill={ink} opacity="0.4" />
        <rect x="148" y="2.2" width="3.5" height="1.2" fill="var(--bg-paper)" opacity="0.75" />
        <rect x="52" y="58.4" width="2.5" height="1.4" fill="var(--bg-paper)" opacity="0.75" />

        <text
          x="102"
          y={subtext ? '32' : '38'}
          textAnchor="middle"
          fill={ink}
          style={{
            fontFamily: 'var(--font-mono)',
            fontWeight: 700,
            fontSize,
            letterSpacing: '0.13em',
          }}
        >
          {text}
        </text>

        {subtext ? (
          <>
            <line
              x1="28"
              y1="38.5"
              x2="176"
              y2="38.5"
              stroke={ink}
              strokeWidth="0.75"
              strokeDasharray="16 2 42 1.5 38 2"
              opacity="0.6"
            />
            <text
              x="102"
              y="49"
              textAnchor="middle"
              fill={ink}
              opacity="0.9"
              style={{
                fontFamily: 'var(--font-mono)',
                fontWeight: 400,
                fontSize: '8px',
                letterSpacing: '0.16em',
              }}
            >
              {subtext}
            </text>
          </>
        ) : null}
      </svg>
    </div>
  );
}

export interface ProofTileProps {
  status: 'found' | 'missed' | 'strike' | 'pending';
  size?: 'sm' | 'md' | 'lg';
  animated?: boolean;
  delayMs?: number;
  showCode?: boolean;
  className?: string;
  label?: string;
}

const TILE_SIZES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-6 h-6 rounded-[4px]',
  md: 'w-8 h-8 rounded-[5px]',
  lg: 'w-10 h-10 rounded-[6px]',
};

const TILE_CODES: Record<ProofTileProps['status'], string> = {
  found: 'OK',
  missed: 'NO',
  strike: 'X!',
  pending: '..',
};

/**
 * Tactile letterpress proof tile matching the Result Card proof strip and share grid.
 */
export function ProofTile({
  status,
  size = 'md',
  animated = false,
  delayMs,
  showCode = false,
  className = '',
  label,
}: ProofTileProps) {
  const toneClass =
    status === 'found'
      ? 'border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] text-[var(--approval-forest)] shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]'
      : status === 'missed'
        ? 'border-[var(--proof-red)] bg-[var(--proof-red-soft)] text-[var(--proof-red)] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
        : status === 'strike'
          ? 'border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] text-[var(--warning-ochre)] shadow-[inset_0_1px_0_rgba(255,255,255,0.18)]'
          : 'border-dashed border-[var(--border-strong)] bg-transparent text-[var(--ink-muted)]';
  const delayStyle = delayMs !== undefined ? ({ '--anim-delay': `${delayMs}ms` } as CSSProperties) : undefined;

  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={delayStyle}
      className={`relative inline-flex flex-col items-center justify-center border-[1.5px] shrink-0 overflow-hidden ${TILE_SIZES[size]} ${toneClass} ${animated ? 'animate-forest-pulse' : ''} ${className}`}
    >
      <svg
        viewBox="0 0 20 20"
        className={showCode ? 'w-[50%] h-[50%]' : 'w-[66%] h-[66%]'}
        fill="none"
      >
        {status === 'missed' && (
          <g opacity="0.16" stroke="currentColor" strokeWidth="1">
            <line x1="-2" y1="6" x2="6" y2="-2" />
            <line x1="-2" y1="14" x2="14" y2="-2" />
            <line x1="-2" y1="22" x2="22" y2="-2" />
            <line x1="6" y1="22" x2="22" y2="6" />
          </g>
        )}
        {status === 'found' && (
          <path
            d="M 3.6 10.6 C 5.4 12.2, 6.8 13.8, 8.2 15.1 C 10.8 11.4, 13.6 7.8, 16.5 4.8"
            stroke="currentColor"
            strokeWidth="2.45"
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            className={animated ? 'animate-pen-draw' : undefined}
          />
        )}
        {status === 'missed' && (
          <path
            d="M 5 5.2 C 8.2 8.2, 11.8 11.8, 15 14.8 M 15.1 5 C 11.8 8.3, 8.2 11.8, 4.9 15"
            stroke="currentColor"
            strokeWidth="2.35"
            strokeLinecap="round"
          />
        )}
        {status === 'strike' && (
          <>
            <path
              d="M 10 4.2 C 9.9 6.8, 10.1 9.2, 10 11.8"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <circle cx="10" cy="15.4" r="1.35" fill="currentColor" />
          </>
        )}
        {status === 'pending' && (
          <circle cx="10" cy="10" r="1.9" fill="currentColor" opacity="0.5" />
        )}
      </svg>
      {showCode ? (
        <span className="font-spec text-[7px] font-bold leading-none tracking-tight mt-0.5">
          {TILE_CODES[status]}
        </span>
      ) : null}
    </span>
  );
}

export interface DeviceStatusBarProps {
  polarity?: 'light' | 'dark';
  time?: string;
  notch?: boolean;
  className?: string;
}

function formatDeviceClock(): string {
  const now = new Date();
  const h = now.getHours();
  const m = String(now.getMinutes()).padStart(2, '0');
  const displayHour = h % 12 === 0 ? 12 : h % 12;
  return `${displayHour}:${m}`;
}

/**
 * Minimal phone status bar inside the mock device frame.
 * Displays the real live local clock unless overridden, strictly following mock polarity.
 */
export function DeviceStatusBar({
  polarity = 'light',
  time,
  notch = false,
  className = '',
}: DeviceStatusBarProps) {
  const [liveTime, setLiveTime] = useState<string>(() => formatDeviceClock());

  useEffect(() => {
    if (time !== undefined) return;
    const timerId = window.setInterval(() => {
      setLiveTime(formatDeviceClock());
    }, 15000);
    return () => window.clearInterval(timerId);
  }, [time]);

  const fg = polarity === 'dark' ? '#F4F4F5' : '#18181B';
  const pillBg = polarity === 'dark' ? '#09090B' : '#18181B';
  const displayTime = time ?? liveTime;

  return (
    <div
      aria-hidden="true"
      style={{ color: fg }}
      className={`relative flex items-center justify-between px-4 pt-2 pb-1.5 select-none text-[11px] font-semibold tracking-tight ${className}`}
    >
      <span className="font-spec leading-none text-[10.5px] font-bold">{displayTime}</span>

      {notch ? (
        <span
          style={{ backgroundColor: pillBg }}
          className="h-[11px] w-[52px] rounded-full shrink-0"
        />
      ) : null}

      <div className="flex items-center gap-1.5">
        {/* Signal bars */}
        <svg width="14" height="10" viewBox="0 0 14 10" fill="none">
          <rect x="0.5" y="6.8" width="2.2" height="2.7" rx="0.6" fill="currentColor" />
          <rect x="3.9" y="4.9" width="2.2" height="4.6" rx="0.6" fill="currentColor" />
          <rect x="7.3" y="2.8" width="2.2" height="6.7" rx="0.6" fill="currentColor" />
          <rect
            x="10.7"
            y="0.6"
            width="2.2"
            height="8.9"
            rx="0.6"
            fill="currentColor"
            opacity="0.32"
          />
        </svg>
        {/* Wi-Fi */}
        <svg width="13" height="10" viewBox="0 0 13 10" fill="none">
          <path
            d="M1.2 3.3C4.2 0.8 8.8 0.8 11.8 3.3"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <path
            d="M3.2 5.7C5.1 4.1 7.9 4.1 9.8 5.7"
            stroke="currentColor"
            strokeWidth="1.35"
            strokeLinecap="round"
          />
          <circle cx="6.5" cy="8.2" r="1.15" fill="currentColor" />
        </svg>
        {/* Battery */}
        <svg width="21" height="10" viewBox="0 0 21 10" fill="none">
          <rect
            x="0.75"
            y="1.25"
            width="16.2"
            height="7.5"
            rx="2.1"
            stroke="currentColor"
            strokeWidth="1.1"
            opacity="0.78"
          />
          <rect x="2.2" y="2.7" width="12.2" height="4.6" rx="0.9" fill="currentColor" />
          <path
            d="M18.2 3.5C19 3.7 19.3 4.3 19.3 5C19.3 5.7 19 6.3 18.2 6.5"
            stroke="currentColor"
            strokeWidth="1.25"
            strokeLinecap="round"
            opacity="0.78"
          />
        </svg>
      </div>
    </div>
  );
}

export interface ProofPenProps {
  state?: 'idle' | 'strike' | 'signoff';
  strikeDx?: number;
  strikeDy?: number;
  className?: string;
}

/**
 * The recurring proofreader red-ink pen character across Start, Play, and Result screens.
 * Idles softly in the margin, strikes toward a tap point via GPU transform, and signs off at round end.
 */
export function ProofPen({
  state = 'idle',
  strikeDx = 0,
  strikeDy = 0,
  className = '',
}: ProofPenProps) {
  const animClass =
    state === 'strike'
      ? 'animate-pen-strike'
      : state === 'signoff'
        ? 'animate-pen-signoff'
        : 'animate-pen-idle';

  const style =
    state === 'strike'
      ? ({
          '--pen-dx': `${Math.round(strikeDx)}px`,
          '--pen-dy': `${Math.round(strikeDy)}px`,
        } as CSSProperties)
      : undefined;

  return (
    <span
      aria-hidden="true"
      style={style}
      className={`pointer-events-none inline-block select-none will-change-transform ${animClass} ${className}`}
    >
      <svg
        viewBox="0 0 44 44"
        fill="none"
        className="w-full h-full overflow-visible drop-shadow-[0_3px_5px_rgba(22,19,17,0.22)]"
      >
        {/* Subtle ink nib shadow & red ink bead at bottom-left tip */}
        <circle cx="5.5" cy="38.5" r="2.2" fill="var(--proof-red)" opacity="0.28" />

        {/* Pen barrel body rotated cleanly along diagonal */}
        <g transform="rotate(45 22 22)">
          {/* Rounded barrel */}
          <rect
            x="18.2"
            y="4"
            width="7.6"
            height="24.5"
            rx="3.4"
            fill="var(--proof-red)"
            stroke="var(--ink-primary)"
            strokeWidth="1.2"
          />
          {/* Specular gleam along barrel */}
          <line
            x1="20.2"
            y1="7"
            x2="20.2"
            y2="25.5"
            stroke="#FFFFFF"
            strokeWidth="1.15"
            strokeLinecap="round"
            opacity="0.45"
          />
          {/* Brass pocket clip */}
          <path
            d="M 25.8 7.5 H 27.6 V 18.5"
            stroke="var(--warning-ochre)"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Warm brass grip collar */}
          <rect
            x="18"
            y="27"
            width="8"
            height="3.2"
            rx="1"
            fill="var(--warning-ochre)"
            stroke="var(--ink-primary)"
            strokeWidth="1"
          />
          {/* Tapered nib cone */}
          <path
            d="M 18.4 30.2 L 22 39.2 L 25.6 30.2 Z"
            fill="#F3EFE6"
            stroke="var(--ink-primary)"
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          {/* Fine proofreader nib tip */}
          <path d="M 20.6 35.8 L 22 39.6 L 23.4 35.8 Z" fill="var(--proof-red)" />
        </g>
      </svg>
    </span>
  );
}
