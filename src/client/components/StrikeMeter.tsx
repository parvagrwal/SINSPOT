export interface StrikeMeterProps {
  strikes: number;
  maxStrikes?: number;
  justMissed?: boolean;
  symbolsMode?: boolean;
  className?: string;
}

/**
 * Three tactile proofreader strike pips with optional letter/symbol badges for accessibility.
 */
export function StrikeMeter({
  strikes,
  maxStrikes = 3,
  justMissed = false,
  symbolsMode = false,
  className = '',
}: StrikeMeterProps) {
  const clamped = Math.max(0, Math.min(maxStrikes, strikes));
  const pips = Array.from({ length: maxStrikes }, (_, index) => index);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      aria-label={`${clamped} of ${maxStrikes} strikes used`}
      className={`inline-flex items-center gap-1 ${className}`}
    >
      {pips.map((idx) => {
        const used = idx < clamped;
        const isLatestStrike = justMissed && used && idx === clamped - 1;
        return (
          <span
            key={idx}
            aria-hidden="true"
            className={`relative inline-flex items-center justify-center w-4 h-4 rounded-full border transition-transform duration-150 ${
              used
                ? 'bg-[var(--proof-red)] border-[var(--proof-red)] text-white shadow-[0_1px_3px_rgba(224,62,45,0.3)]'
                : 'bg-[var(--bg-paper-sunk)] border-[var(--border-strong)] text-[var(--ink-muted)]'
            } ${isLatestStrike ? 'ring-2 ring-[var(--proof-red)] animate-strike-pop' : ''}`}
          >
            {used ? (
              <svg viewBox="0 0 12 12" className="w-2.5 h-2.5" fill="none">
                <path
                  d="M 3 3 L 9 9 M 9 3 L 3 9"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                />
              </svg>
            ) : symbolsMode ? (
              <span className="font-spec text-[8px] font-bold leading-none">O</span>
            ) : (
              <span className="w-1 h-1 rounded-full bg-[var(--ink-muted)] opacity-45" />
            )}
          </span>
        );
      })}
      {symbolsMode ? (
        <span className="hidden @[440px]:inline font-spec text-[9.5px] font-bold text-[var(--ink-secondary)] ml-0.5">
          {clamped}/{maxStrikes}X
        </span>
      ) : null}
    </div>
  );
}
