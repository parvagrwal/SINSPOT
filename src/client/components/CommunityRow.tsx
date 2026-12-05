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
        className={`proof-rule-dashed pb-2.5 text-xs text-[var(--ink-secondary)] ${className}`}
      >
        <strong className="text-[var(--ink-primary)]">{community.plays}</strong>{' '}
        {community.plays === 1 ? 'play' : 'plays'} so far · subreddit benchmark unlocks at 3 plays.
      </div>
    );
  }

  return (
    <div
      className={`proof-rule-dashed pb-2.5 text-xs text-[var(--ink-secondary)] flex flex-wrap items-center justify-between gap-2 ${className}`}
    >
      <span>
        r/sinspot_daily {isPractice ? 'archive' : 'today'}: avg{' '}
        <strong className="font-spec text-[var(--ink-primary)]">
          {community.avgFound.toFixed(1)}/{community.totalSins}
        </strong>
        {typeof community.winRate === 'number' && community.winRate > 0 ? (
          <>
            {' '}
            ·{' '}
            <strong className="font-spec text-[var(--approval-forest)]">
              {community.winRate}% sweep
            </strong>
          </>
        ) : null}{' '}
        · {community.plays} plays
        {community.mostMissedTitle && community.mostMissedPct !== null ? (
          <>
            {' '}
            · hardest:{' '}
            <strong className="text-[var(--ink-primary)]">
              {community.mostMissedTitle} ({community.mostMissedPct}%)
            </strong>
          </>
        ) : null}
      </span>
    </div>
  );
}
