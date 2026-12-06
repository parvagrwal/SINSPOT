import type { MockCommunityStats } from '../fixtures/mockStates';

export interface LeadersRowProps {
  leaders: MockCommunityStats['leaders'];
  className?: string;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Top-3 fastest clean sweeps strip. Hidden cleanly when fewer than 3 sweeps exist.
 */
export function LeadersRow({ leaders, className = '' }: LeadersRowProps) {
  if (leaders.length < 3) return null;

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="font-spec text-[10.5px] uppercase tracking-wide text-[var(--ink-secondary)]">
        Fastest Clean Sweeps
      </div>
      <div className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] px-3 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
        {leaders.slice(0, 3).map((entry) => (
          <div key={entry.rank} className="flex items-center gap-1.5 min-w-0 text-xs">
            <span className="font-spec text-[10px] font-bold text-[var(--ink-muted)]">
              #{entry.rank}
            </span>
            <span className="font-medium truncate text-[var(--ink-primary)]">
              u/{entry.username}
            </span>
            {entry.isCurrentUser ? (
              <span className="font-spec text-[9.5px] uppercase tracking-wide text-[var(--proof-red)] shrink-0">
                you
              </span>
            ) : null}
            <span className="font-spec text-[11px] font-bold text-[var(--approval-forest)]">
              {formatDuration(entry.timeMs)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
