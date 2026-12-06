import type { SinAnswerItem } from '../fixtures/mockStates';

export interface WorstSinVoteProps {
  sins: SinAnswerItem[];
  userVoteId: string | null;
  disabled?: boolean | undefined;
  onVote?: ((sinId: string) => void) | undefined;
  className?: string;
}

/**
 * Interactive one-tap "Which sin annoyed you most?" poll with live percentage bars.
 */
export function WorstSinVote({
  sins,
  userVoteId,
  disabled = false,
  onVote,
  className = '',
}: WorstSinVoteProps) {
  const totalVotes = sins.reduce((sum, sin) => sum + sin.votes, 0);

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="font-spec text-[10.5px] uppercase tracking-wide text-[var(--ink-secondary)]">
          Which sin annoyed you most?
        </span>
        {totalVotes > 0 || userVoteId ? (
          <span className="font-spec text-[10.5px] text-[var(--ink-muted)]">
            {totalVotes > 0 ? `${totalVotes} ${totalVotes === 1 ? 'VOTE' : 'VOTES'}` : ''}
            {userVoteId && disabled ? (totalVotes > 0 ? ' · VOTED' : 'VOTED') : ''}
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-1 @[540px]:grid-cols-3 gap-1.5">
        {sins.map((sin) => {
          const pct = totalVotes > 0 ? Math.round((sin.votes / totalVotes) * 100) : 0;
          const isSelected = userVoteId === sin.id;

          return (
            <button
              key={sin.id}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => onVote?.(sin.id)}
              className={`btn-press relative w-full min-h-11 rounded-lg border text-left px-3 py-2 overflow-hidden cursor-pointer disabled:cursor-default ${
                isSelected
                  ? 'border-[var(--proof-red)] bg-[var(--bg-paper-elevated)]'
                  : disabled
                    ? 'border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)]'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] hover:border-[var(--border-strong)]'
              }`}
            >
              <span
                aria-hidden="true"
                style={{
                  transform: `scaleX(${pct / 100})`,
                  transformOrigin: 'left',
                }}
                className={`w-full absolute inset-y-0 left-0 transition-transform duration-220 [transition-timing-function:var(--spring-settle)] ${
                  isSelected ? 'bg-[var(--proof-red-soft)]' : 'bg-[var(--bg-paper-sunk)]'
                }`}
              />
              <span className="relative z-10 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 min-w-0">
                  {isSelected ? (
                    <span
                      aria-hidden="true"
                      className="text-xs leading-none text-[var(--proof-red)] shrink-0"
                    >
                      ★
                    </span>
                  ) : null}
                  <span className="font-margin text-sm text-[var(--proof-red)] truncate">
                    {sin.title}
                  </span>
                </span>
                <span className="font-spec text-xs font-bold text-[var(--ink-secondary)] shrink-0">
                  {pct}%
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
