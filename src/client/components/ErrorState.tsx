import type { MockErrorNotice } from '../fixtures/mockStates';

export interface ErrorStateProps {
  error: MockErrorNotice;
  onPrimary?: (() => void) | undefined;
  onSecondary?: (() => void) | undefined;
}

/**
 * Archival paper-note error card for offline / network retry / missing post states.
 * Never exposes raw error strings or stack traces.
 */
export function ErrorState({ error, onPrimary, onSecondary }: ErrorStateProps) {
  const badge =
    error.code === 'network'
      ? 'OFFLINE'
      : error.code === 'unsaved'
        ? 'NOT SAVED'
        : 'UNAVAILABLE';

  return (
    <div className="@container surface-desk h-full w-full p-4 @[640px]:p-6 flex items-center justify-center overflow-hidden">
      <div className="surface-paper rounded-xl p-5 max-w-md w-full space-y-4">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
          <span className="font-display text-xl leading-none">SINSPOT</span>
          <span className="font-spec text-[10.5px] font-bold uppercase px-2 py-0.5 rounded border border-[var(--proof-red)] bg-[var(--proof-red-soft)] text-[var(--proof-red)]">
            {badge}
          </span>
        </div>

        <div className="space-y-1.5">
          <h2 className="font-display text-xl leading-tight m-0">{error.title}</h2>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed m-0">
            {error.message}
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="button"
            onClick={onPrimary}
            className="btn-press min-h-11 px-4 rounded-lg bg-[var(--ink-primary)] text-[var(--bg-paper)] shadow-[var(--shadow-btn-ink)] text-xs font-bold cursor-pointer"
          >
            {error.actionLabel}
          </button>

          {error.secondaryLabel ? (
            <button
              type="button"
              onClick={onSecondary}
              className="btn-press min-h-11 px-4 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper-elevated)] text-xs font-medium text-[var(--ink-primary)] cursor-pointer"
            >
              {error.secondaryLabel}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export interface UnsavedStreakBannerProps {
  title?: string | undefined;
  message?: string | undefined;
}

/**
 * Inline paper notice shown on the Result Card when storage temporarily fails (saved: false).
 */
export function UnsavedStreakBanner({
  title = 'Couldn’t save your streak',
  message = 'Your round finished cleanly, but storage was temporarily busy. Share your grid below.',
}: UnsavedStreakBannerProps) {
  return (
    <div
      role="status"
      className="rounded-lg border border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] px-3 py-2 text-xs text-[var(--ink-primary)]"
    >
      <strong className="font-bold text-[var(--warning-ochre)]">{title}:</strong>{' '}
      <span className="text-[var(--ink-secondary)]">{message}</span>
    </div>
  );
}
