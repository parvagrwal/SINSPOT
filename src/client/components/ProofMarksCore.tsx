import type { CSSProperties } from 'react';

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
        <path
          d="M 5 14 C 4.5 7.2, 10.2 3.8, 16.4 4.3 C 22.6 4.8, 24.8 10.6, 23.6 16.4 C 22.4 22.1, 15.6 24.4, 9.6 23.1 C 5.1 22.1, 3.8 16.5, 6.2 10.8"
          stroke="var(--proof-red)"
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M 14 1.5 L 14 6.2 M 14 21.8 L 14 26.5 M 1.5 14 L 6.2 14 M 21.8 14 L 26.5 14"
          stroke="var(--ink-primary)"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.72"
        />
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
          <path d={mark.paths[0]} stroke={color} strokeWidth={strokeWidth} strokeLinecap="butt" />
          <path d={mark.paths[1]} stroke={color} strokeWidth={strokeWidth} strokeLinecap="butt" />
        </svg>
      ))}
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
        <circle cx="5.5" cy="38.5" r="2.2" fill="var(--proof-red)" opacity="0.28" />
        <g transform="rotate(45 22 22)">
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
          <path
            d="M 25.8 7.5 H 27.6 V 18.5"
            stroke="var(--warning-ochre)"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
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
          <path
            d="M 18.4 30.2 L 22 39.2 L 25.6 30.2 Z"
            fill="#F3EFE6"
            stroke="var(--ink-primary)"
            strokeWidth="1.15"
            strokeLinejoin="round"
          />
          <path d="M 20.6 35.8 L 22 39.6 L 23.4 35.8 Z" fill="var(--proof-red)" />
        </g>
      </svg>
    </span>
  );
}
