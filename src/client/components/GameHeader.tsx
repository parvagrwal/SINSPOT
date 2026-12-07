import { SinspotWordmark } from './ProofMarksCore';
import { StrikeMeter } from './StrikeMeter';

export interface GameHeaderProps {
  issueCode: string;
  foundCount: number;
  totalSins: number;
  elapsedMs: number;
  strikes: number;
  maxStrikes?: number;
  communityPlays?: number;
  isPractice?: boolean;
  justFound?: boolean;
  justMissed?: boolean;
  timerHidden?: boolean;
  symbolsMode?: boolean;
}

function formatTimer(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Pinned top HUD bar for expanded active play:
 * drawn SINSPOT logo, issue code, shrinking remainder counter, optional masked timer, strikes, and social proof.
 */
export function GameHeader({
  issueCode,
  foundCount,
  totalSins,
  elapsedMs,
  strikes,
  maxStrikes = 3,
  communityPlays = 0,
  isPractice = false,
  justFound = false,
  justMissed = false,
  timerHidden = false,
  symbolsMode = false,
}: GameHeaderProps) {
  const remaining = Math.max(0, totalSins - foundCount);

  return (
    <header className="surface-paper border-x-0 border-t-0 shrink-0">
      <div className="px-3 @[640px]:px-5 py-2 flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-1.5 @[640px]:gap-2.5 min-w-0">
          <SinspotWordmark size="sm" className="shrink-0" />
          <span className="hidden @[440px]:inline font-spec text-[11px] text-[var(--ink-secondary)] whitespace-nowrap">
            {issueCode}
          </span>
          {isPractice ? (
            <span className="hidden @[440px]:inline font-spec text-[9px] font-bold uppercase px-1.5 py-0.5 rounded border border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] text-[var(--warning-ochre)] shrink-0">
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
            {symbolsMode ? `✓ ${remaining} LEFT` : `${remaining} LEFT`}
            <span className="hidden @[480px]:inline opacity-75">
              {' '}
              · {foundCount}/{totalSins}
            </span>
          </span>

          <span
            aria-label={timerHidden ? 'Timer hidden' : `Elapsed time ${formatTimer(elapsedMs)}`}
            className="font-spec text-[11px] @[420px]:text-xs font-bold text-[var(--ink-primary)] whitespace-nowrap"
          >
            {timerHidden ? '--:--' : formatTimer(elapsedMs)}
          </span>

          <StrikeMeter
            strikes={strikes}
            maxStrikes={maxStrikes}
            justMissed={justMissed}
            symbolsMode={symbolsMode}
          />
        </div>
      </div>

      <div className="px-3 @[640px]:px-5 py-1 border-t border-[var(--border-hairline)] bg-[var(--bg-paper-sunk)]/65 flex items-center justify-between gap-2 font-spec text-[9.5px] text-[var(--ink-secondary)]">
        <span>
          <span className="@[440px]:hidden font-bold text-[var(--ink-primary)]">{issueCode} · </span>
          {communityPlays >= 3 ? `${communityPlays} AUDITED TODAY` : `${totalSins} SINS TO SPOT`}
        </span>
        <span>{isPractice ? 'PRACTICE · UNSCORED' : '3 STRIKES MAX'}</span>
      </div>
    </header>
  );
}
