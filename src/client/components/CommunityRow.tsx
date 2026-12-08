import { editorialParMs } from '../../shared/config';
import type { MockCommunityStats } from '../fixtures/mockStates';

export interface CommunityRowProps {
  community: MockCommunityStats;
  isPractice?: boolean;
  subredditName?: string | null | undefined;
  className?: string;
}

function formatParClock(ms: number): string {
  const sec = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Community benchmark bar on the Result Card.
 * Displays Editorial Par + live Peer Pass / Crowd Focus signal even below 3 plays,
 * and full subreddit averages + win-rate at 3+ plays.
 */
export function CommunityRow({
  community,
  isPractice = false,
  subredditName,
  className = '',
}: CommunityRowProps) {
  const parClock = formatParClock(editorialParMs(community.totalSins));
  const poolCount = community.peerPassPool ?? 0;

  if (community.plays < 3) {
    return (
      <div
        className={`proof-rule-dashed pb-2.5 text-xs text-[var(--ink-secondary)] flex flex-wrap items-center justify-between gap-2 ${className}`}
      >
        <span>
          <strong className="font-spec text-[var(--ink-primary)]">
            EDITORIAL PAR: {community.totalSins}/{community.totalSins} · {parClock}
          </strong>
          {community.plays > 0 ? (
            <>
              {' · '}
              <strong className="text-[var(--ink-primary)]">{community.plays}</strong>{' '}
              {community.plays === 1 ? 'play' : 'plays'} so far (benchmark unlocks at 3)
            </>
          ) : (
            ' · Be first to set today’s subreddit mark'
          )}
        </span>
        {poolCount > 0 || community.activeFocus ? (
          <span className="font-spec text-[10px] font-bold text-[var(--approval-forest)]">
            {poolCount > 0 ? `🛡 ${poolCount} PEER PASS${poolCount === 1 ? '' : 'ES'}` : ''}
            {poolCount > 0 && community.activeFocus ? ' · ' : ''}
            {community.activeFocus ? `MOD: ${community.activeFocus.shortLabel}` : ''}
          </span>
        ) : null}
      </div>
    );
  }

  const sub = subredditName || 'sinspot_daily';

  return (
    <div
      className={`proof-rule-dashed pb-2.5 text-xs text-[var(--ink-secondary)] flex flex-wrap items-center justify-between gap-2 ${className}`}
    >
      <span>
        r/{sub} {isPractice ? 'archive' : 'today'}: avg{' '}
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
        · {community.plays} plays ·{' '}
        <span className="font-spec text-[var(--ink-primary)]">PAR {parClock}</span>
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
      {poolCount > 0 ? (
        <span className="font-spec text-[10px] font-bold text-[var(--approval-forest)] shrink-0">
          🛡 {poolCount} PEER PASS{poolCount === 1 ? '' : 'ES'}
        </span>
      ) : null}
    </div>
  );
}
