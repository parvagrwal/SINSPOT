import '../game-effects.css';
import type { MockErrorNotice } from '../fixtures/mockStates';
import { SinspotWordmark } from './ProofMarksCore';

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
    <div
      style={{ touchAction: 'pan-y' }}
      className="@container surface-desk h-full w-full p-4 @[640px]:p-6 flex items-center justify-center overflow-hidden"
    >
      <div className="surface-paper rounded-xl p-5 max-w-md w-full space-y-4 animate-card-settle">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
          <SinspotWordmark size="sm" />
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
            className="btn-primary-squash min-h-11 px-4 rounded-lg text-xs font-bold cursor-pointer"
          >
            {error.actionLabel}
          </button>

          {error.secondaryLabel ? (
            <button
              type="button"
              onClick={onSecondary}
              className="btn-secondary-quiet min-h-11 px-4 rounded-lg text-xs font-medium cursor-pointer"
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
