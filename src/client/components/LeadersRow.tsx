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
    <div className={`space-y-2 ${className}`}>
      <div className="font-spec text-[10.5px] uppercase tracking-wide text-[var(--ink-secondary)]">
        Fastest Clean Sweeps
      </div>
      <div className="grid grid-cols-1 @[520px]:grid-cols-3 gap-2">
        {leaders.slice(0, 3).map((entry) => (
          <div
            key={entry.rank}
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] px-3 py-2 flex items-center justify-between gap-2"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-spec text-[10px] font-bold w-5 h-5 rounded-full inline-flex items-center justify-center bg-[var(--bg-paper-sunk)] border border-[var(--border-hairline)] text-[var(--ink-secondary)] shrink-0">
                #{entry.rank}
              </span>
              <span className="text-xs font-medium truncate text-[var(--ink-primary)]">
                u/{entry.username}
              </span>
            </div>
            <span className="font-spec text-xs font-bold text-[var(--approval-forest)] shrink-0">
              {formatDuration(entry.timeMs)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
