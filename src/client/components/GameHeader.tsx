import { StrikeMeter } from './StrikeMeter';

export interface GameHeaderProps {
  issueCode: string;
  foundCount: number;
  totalSins: number;
  elapsedMs: number;
  strikes: number;
  maxStrikes?: number;
  isPractice?: boolean;
  justFound?: boolean;
  justMissed?: boolean;
}

function formatTimer(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Pinned top HUD bar for expanded active play: issue code, found counter, Commit Mono timer, strikes.
 */
export function GameHeader({
  issueCode,
  foundCount,
  totalSins,
  elapsedMs,
  strikes,
  maxStrikes = 3,
  isPractice = false,
  justFound = false,
  justMissed = false,
}: GameHeaderProps) {
  return (
    <header className="surface-paper border-x-0 border-t-0 px-3 @[640px]:px-5 py-2.5 flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-baseline gap-1.5 @[640px]:gap-2.5 min-w-0">
        <span className="font-display text-base @[420px]:text-lg @[640px]:text-xl leading-none shrink-0">
          SINSPOT
        </span>
        <span className="font-spec text-[10px] @[420px]:text-[11px] text-[var(--ink-secondary)] whitespace-nowrap">
          {issueCode}
        </span>
        {isPractice ? (
          <span className="font-spec text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] text-[var(--warning-ochre)] shrink-0">
            PRACTICE
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-1.5 @[420px]:gap-2.5 @[640px]:gap-3.5 shrink-0">
        <span
          className={`font-spec text-[10.5px] @[420px]:text-[11.5px] font-bold px-1.5 @[420px]:px-2 py-0.5 rounded-md border border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] text-[var(--approval-forest)] whitespace-nowrap ${
            justFound ? 'animate-forest-pulse' : ''
          }`}
        >
          {foundCount}/{totalSins}
          <span className="hidden @[380px]:inline"> FOUND</span>
        </span>

        <span
          aria-label={`Elapsed time ${formatTimer(elapsedMs)}`}
          className="font-spec text-[11px] @[420px]:text-xs font-bold text-[var(--ink-primary)] whitespace-nowrap"
        >
          {formatTimer(elapsedMs)}
        </span>

        <StrikeMeter
          strikes={strikes}
          maxStrikes={maxStrikes}
          justMissed={justMissed}
        />
      </div>
    </header>
  );
}
