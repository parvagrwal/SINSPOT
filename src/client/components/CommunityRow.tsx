import type { MockCommunityStats } from '../fixtures/mockStates';

export interface CommunityRowProps {
  community: MockCommunityStats;
  isPractice?: boolean;
  className?: string;
}

/**
 * Community benchmark bar on the Result Card. Shows an encouraging note below 3 plays.
 */
export function CommunityRow({
  community,
  isPractice = false,
  className = '',
}: CommunityRowProps) {
  if (community.plays < 3) {
    return (
      <div
        className={`surface-paper-sunk rounded-lg px-3 py-2.5 text-xs text-[var(--ink-secondary)] ${className}`}
      >
        Early desk check: <strong className="text-[var(--ink-primary)]">{community.plays}</strong>{' '}
        {community.plays === 1 ? 'play' : 'plays'} so far — subreddit average &amp; most-missed
        sin unlock at 3 plays.
      </div>
    );
  }

  return (
    <div
      className={`surface-paper-sunk rounded-lg px-3 py-2.5 text-xs text-[var(--ink-secondary)] flex flex-wrap items-center justify-between gap-2 ${className}`}
    >
      <span>
        r/sinspot_daily {isPractice ? 'archive' : 'today'}: avg{' '}
        <strong className="font-spec text-[var(--ink-primary)]">
          {community.avgFound.toFixed(1)}/{community.totalSins}
        </strong>{' '}
        · {community.plays} plays
        {community.mostMissedTitle && community.mostMissedPct !== null ? (
          <>
            {' '}
            · most missed:{' '}
            <strong className="text-[var(--ink-primary)]">
              {community.mostMissedTitle} ({community.mostMissedPct}%)
            </strong>
          </>
        ) : null}
      </span>
    </div>
  );
}
