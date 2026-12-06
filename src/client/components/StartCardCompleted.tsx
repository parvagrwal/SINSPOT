import type { SinAnswerItem } from '../fixtures/mockStates';
import { ProofTile, RubberStamp } from './ProofMarks';

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Collapsed post-play summary strip shown on the inline Start Card once a round is finished.
 */
export function AlreadyPlayedStrip({
  sins,
  elapsedMs,
  strikes,
  countdownUtc,
  isSweep,
}: {
  sins: SinAnswerItem[];
  elapsedMs: number;
  strikes: number;
  countdownUtc: string;
  isSweep: boolean;
}) {
  const foundCount = sins.filter((s) => s.found).length;

  return (
    <div className="surface-paper rounded-xl p-3 space-y-2">
      <div className="flex items-center justify-between gap-1.5">
        <span className="font-spec text-[10px] @[640px]:text-[11px] font-bold text-[var(--ink-primary)] whitespace-nowrap">
          {foundCount}/{sins.length} SINS · {formatDuration(elapsedMs)} · {strikes} STRIKE
          {strikes === 1 ? '' : 'S'}
        </span>
        <span
          className={`font-spec text-[9.5px] @[640px]:text-[10px] font-bold uppercase px-1.5 py-0.5 rounded border shrink-0 ${
            isSweep
              ? 'border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] text-[var(--approval-forest)]'
              : 'border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] text-[var(--warning-ochre)]'
          }`}
        >
          {isSweep ? 'SINSPOTTED' : 'CLOSED'}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div className="flex items-center gap-1.5">
          {sins.map((sin) => (
            <ProofTile key={sin.id} status={sin.found ? 'found' : 'missed'} size="sm" />
          ))}
        </div>
        <span className="font-spec text-[11px] text-[var(--ink-secondary)] whitespace-nowrap">
          NEXT {countdownUtc}
        </span>
      </div>
    </div>
  );
}

/**
 * Mini rubber stamp overlay shown on the inline proof preview after completion.
 */
export function CompletedPreviewStamp({ isSweep }: { isSweep: boolean }) {
  return (
    <div className="z-20 absolute -bottom-3 -right-2 pointer-events-none">
      <RubberStamp
        text={isSweep ? 'SINSPOTTED' : 'CLOSED'}
        tone={isSweep ? 'red' : 'ochre'}
        animated={false}
        rotationDeg={-5}
        className="scale-[0.62] origin-bottom-right"
      />
    </div>
  );
}
