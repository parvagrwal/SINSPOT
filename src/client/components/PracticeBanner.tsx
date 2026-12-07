import type { MouseEvent } from 'react';

export interface PracticeBannerProps {
  onPlayToday?: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
}

/**
 * Editorial banner shown on older archived issues played in unscored practice mode.
 */
export function PracticeBanner({ onPlayToday }: PracticeBannerProps) {
  return (
    <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] px-2.5 text-xs">
      <span className="font-spec text-[10.5px] font-bold tracking-wide text-[var(--warning-ochre)] py-1.5">
        PRACTICE · NOT SCORED
      </span>
      <span aria-hidden="true" className="text-[var(--ink-secondary)]">
        ·
      </span>
      <button
        type="button"
        onClick={onPlayToday}
        className="min-h-11 inline-flex items-center font-sans-ui text-xs font-medium underline underline-offset-2 text-[var(--ink-primary)] hover:text-[var(--proof-red)] cursor-pointer bg-transparent border-0 p-0"
      >
        Play today’s issue
      </button>
    </div>
  );
}
