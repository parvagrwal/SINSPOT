import { ProofArrow } from './ProofMarks';

export interface CoachMarkProps {
  message?: string;
  ruleText?: string;
  onDismiss?: (() => void) | undefined;
  className?: string;
}

/**
 * First-run editorial coach mark pointing to an obvious L1 sin without blocking taps on it.
 */
export function CoachMark({
  message = 'This button runs off the edge. That’s a sin — tap it.',
  ruleText = '3 WRONG TAPS ENDS THE ROUND',
  onDismiss,
  className = '',
}: CoachMarkProps) {
  return (
    <div
      role="note"
      className={`pointer-events-auto surface-tag rounded-xl pl-2.5 pr-2 py-2 flex items-center gap-2 border border-[var(--proof-red)] animate-dialog-rise ${className}`}
    >
      <ProofArrow direction="up" className="w-5 h-6 shrink-0" />

      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="font-margin text-[13.5px] leading-tight text-[var(--proof-red)] m-0">
          {message}
        </p>
        <div className="font-spec text-[9.5px] font-bold tracking-wide text-[var(--ink-secondary)]">
          {ruleText}
        </div>
      </div>

      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          className="btn-press min-h-11 px-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper)] text-xs font-medium text-[var(--ink-primary)] cursor-pointer shrink-0"
        >
          Got it
        </button>
      ) : null}
    </div>
  );
}
