import { MarginBracket } from './ProofMarks';

export interface MarginNoteProps {
  kind: 'hit' | 'miss' | 'hint' | 'retry';
  headline: string;
  spec?: string | undefined;
  deltaBadge?: string | undefined;
  detail: string;
  onRetry?: (() => void) | undefined;
  retryLabel?: string | undefined;
  onDismiss?: (() => void) | undefined;
  className?: string;
}

/**
 * Editorial proofreader margin callout with consistent color semantics:
 * - hit: Approval Forest confirmation delta + red-pen editorial mark
 * - miss: Proof Red border & delta (-1 life)
 * - hint / retry: Warning Ochre aid or network retry prompt
 */
export function MarginNote({
  kind,
  headline,
  spec,
  deltaBadge,
  detail,
  onRetry,
  retryLabel = 'Retry tap',
  onDismiss,
  className = '',
}: MarginNoteProps) {
  const isOchre = kind === 'hint' || kind === 'retry';
  const accentColor = isOchre ? 'var(--warning-ochre)' : 'var(--proof-red)';
  const borderClass =
    kind === 'hit'
      ? 'border-[var(--approval-forest)]'
      : kind === 'miss'
        ? 'border-[var(--proof-red)]'
        : 'border-[var(--warning-ochre)]';

  const defaultDelta =
    kind === 'hit'
      ? '✓ +1 FOUND'
      : kind === 'miss'
        ? '✕ −1 LIFE'
        : kind === 'retry'
          ? '! OFFLINE'
          : '! HINT';
  const badgeText = deltaBadge ?? defaultDelta;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={`surface-tag rounded-xl pl-3 pr-2 py-2.5 flex items-center gap-2.5 border-l-4 animate-dialog-rise ${borderClass} ${className}`}
    >
      <MarginBracket
        side="left"
        color={accentColor}
        className="w-3.5 h-10 shrink-0"
      />

      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`font-spec text-[9.5px] font-bold uppercase px-1.5 py-0.5 rounded border ${
              kind === 'hit'
                ? 'border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] text-[var(--approval-forest)]'
                : kind === 'miss'
                  ? 'border-[var(--proof-red)] bg-[var(--proof-red-soft)] text-[var(--proof-red)]'
                  : 'border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] text-[var(--warning-ochre)]'
            }`}
          >
            {badgeText}
          </span>
          <span
            className="font-margin text-[15px] leading-tight"
            style={{ color: accentColor }}
          >
            {headline}
          </span>
          {spec ? (
            <span className="font-spec text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-[var(--bg-paper-sunk)] border border-[var(--border-hairline)] text-[var(--ink-secondary)]">
              {spec}
            </span>
          ) : null}
        </div>
        <p className="text-xs leading-snug text-[var(--ink-secondary)] m-0">
          {detail}
        </p>
      </div>

      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="btn-press min-h-11 px-3 rounded-lg border border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] text-xs font-bold text-[var(--warning-ochre)] cursor-pointer shrink-0"
        >
          {retryLabel}
        </button>
      ) : null}

      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss margin note"
          className="btn-press min-w-11 min-h-11 inline-flex items-center justify-center rounded-lg text-[var(--ink-muted)] hover:text-[var(--ink-primary)] hover:bg-[var(--bg-paper-sunk)] cursor-pointer bg-transparent border-0 shrink-0"
        >
          <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" aria-hidden="true">
            <path
              d="M 4 4 L 12 12 M 12 4 L 4 12"
              stroke="currentColor"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
          </svg>
        </button>
      ) : null}
    </div>
  );
}
