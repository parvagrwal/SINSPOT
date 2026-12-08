import { Suspense, lazy, useState } from 'react';
import { CROWD_FOCUS_OPTIONS, type CrowdFocusId } from '../../shared/config';
import type { MockScreenState } from '../fixtures/mockStates';
import type { ArchiveIssueItem } from './ArchiveModal';

const ArchiveModal = lazy(() =>
  import('./ArchiveModal').then((m) => ({ default: m.ArchiveModal })),
);
import { Avatar } from './Avatar';
import { CommunityRow } from './CommunityRow';
import { UnsavedStreakBanner } from './ErrorState';
import { LeadersRow } from './LeadersRow';
import { PracticeBanner } from './PracticeBanner';
import { ProofTile, RubberStamp } from './ProofMarks';
import { ProofPen } from './ProofMarksCore';
import { WorstSinVote } from './WorstSinVote';

export interface ResultCardProps {
  state: MockScreenState;
  replayKey?: number;
  copied?: boolean;
  subscribed?: boolean;
  followOpened?: boolean;
  subscribing?: boolean;
  symbolsMode?: boolean;
  voteDisabled?: boolean | undefined;
  focusVoting?: boolean | undefined;
  donatingPeerPass?: boolean | undefined;
  archiveLoading?: boolean | undefined;
  archiveIssues?: ArchiveIssueItem[] | undefined;
  subredditName?: string | null | undefined;
  onToggleSymbols?: (() => void) | undefined;
  onCopyResult?: (() => void) | undefined;
  onOpenComments?: (() => void) | undefined;
  onShare?: (() => void) | undefined;
  onSubscribe?: (() => void) | undefined;
  onSignIn?: (() => void) | undefined;
  onVoteSin?: ((sinId: string) => void) | undefined;
  onVoteFocus?: ((focusId: CrowdFocusId) => void) | undefined;
  onDonatePeerPass?: (() => void) | undefined;
  onStartBlitz?: (() => void) | undefined;
  onOpenArchive?: (() => void) | undefined;
  onSelectArchiveIssue?: ((day: number) => void) | undefined;
  onPlayToday?: (() => void) | undefined;
}

const PASSPORT_SCREENS: ReadonlyArray<{ readonly id: string; readonly label: string }> = [
  { id: 'food-checkout', label: 'Checkout' },
  { id: 'bank-transfer', label: 'Transfer' },
  { id: 'music-player', label: 'Music' },
  { id: 'shopping-cart', label: 'Cart' },
  { id: 'ride-summary', label: 'Ride' },
  { id: 'streaming-episode', label: 'Stream' },
  { id: 'fitness-summary', label: 'Fitness' },
  { id: 'boarding-pass', label: 'Boarding' },
  { id: 'calendar-event', label: 'Calendar' },
  { id: 'weather-dashboard', label: 'Weather' },
  { id: 'chat-thread', label: 'Chat' },
  { id: 'profile-settings', label: 'Account' },
  { id: 'signup-form', label: 'Signup' },
  { id: 'transit-departures', label: 'Transit' },
];

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function computeRankWord(
  foundCount: number,
  totalSins: number,
  strikes: number,
  isSweep: boolean,
): string {
  if (isSweep && strikes === 0) return 'CHIEF EDITOR';
  if (isSweep) return 'SENIOR CRITIC';
  if (foundCount >= Math.max(2, totalSins - 1)) return 'SHARP EYE';
  if (foundCount >= 1) return 'REVIEWER';
  return 'CLOSED DESK';
}

/**
 * Single cohesive Result Card:
 * Celebratory Verdict + Rank Ribbon + Stamp, Proof Strip + Streak,
 * Community Benchmark, Clean Marked-Up Answer Key, Worst-Sin Poll,
 * Top-3 Leaders, Unified Primary Squash CTA + Quiet Secondary Actions,
 * Tomorrow Hook, and Practice Archive Modal.
 */
export function ResultCard({
  state,
  replayKey = 0,
  copied = false,
  subscribed = false,
  followOpened = false,
  subscribing = false,
  symbolsMode: controlledSymbols,
  voteDisabled = false,
  focusVoting = false,
  donatingPeerPass = false,
  archiveLoading = false,
  archiveIssues,
  subredditName,
  onToggleSymbols,
  onCopyResult,
  onOpenComments,
  onShare,
  onSubscribe,
  onSignIn,
  onVoteSin,
  onVoteFocus,
  onDonatePeerPass,
  onStartBlitz,
  onOpenArchive,
  onSelectArchiveIssue,
  onPlayToday,
}: ResultCardProps) {
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [passportOpen, setPassportOpen] = useState(false);
  const [localSymbols, setLocalSymbols] = useState(false);
  const [expandedSinId, setExpandedSinId] = useState<string | null>(null);
  const symbolsMode = controlledSymbols ?? localSymbols;

  const foundCount = state.sins.filter((s) => s.found).length;
  const isSweep = state.round.status === 'clean-sweep';
  const isGaveUp = state.round.status === 'gave-up';
  const rankWord = computeRankWord(
    foundCount,
    state.puzzle.sinCount,
    state.round.strikes,
    isSweep,
  );

  const verdictHeading = isSweep
    ? 'Clean Sweep'
    : isGaveUp
      ? 'Audit Ended'
      : 'Out of Strikes';
  const stampText = isSweep ? 'SINSPOTTED' : 'CLOSED';
  const stampSubtext = isSweep
    ? `${state.puzzle.issueCode} · ${rankWord}`
    : isGaveUp
      ? 'ENDED EARLY'
      : `${state.round.strikes}/${state.round.maxStrikes} STRIKES`;

  const showUnsavedBanner =
    !state.isPractice &&
    state.user.loggedIn &&
    (!state.round.saved || state.error?.code === 'unsaved');

  const handleToggleSymbols = () => {
    if (onToggleSymbols) onToggleSymbols();
    else setLocalSymbols((v) => !v);
  };

  return (
    <div className="@container surface-desk relative h-full w-full overflow-hidden">
      <div className="h-full w-full overflow-y-auto p-3 @[640px]:p-4">
        <div className="max-w-2xl mx-auto surface-paper rounded-xl overflow-hidden animate-result-rise">
          <div
            aria-hidden="true"
            className={`h-1.5 w-full ${
              isSweep ? 'bg-[var(--approval-forest)]' : 'bg-[var(--proof-red)]'
            }`}
          />
          {/* Celebratory Hero Reward Band */}
          <div
            className={`px-4 pt-3.5 pb-3 @[640px]:px-5 @[640px]:pt-4 @[640px]:pb-3.5 border-b border-[var(--border-hairline)] space-y-2.5 ${
              isSweep
                ? 'bg-gradient-to-br from-[var(--approval-forest-soft)] via-[var(--warning-ochre-soft)] to-[var(--bg-paper)]'
                : 'bg-[var(--bg-paper)]'
            }`}
          >
            {state.isPractice ? <PracticeBanner onPlayToday={() => onPlayToday?.()} /> : null}

            {showUnsavedBanner ? (
              <UnsavedStreakBanner
                title={state.error?.code === 'unsaved' ? state.error.title : undefined}
                message={state.error?.code === 'unsaved' ? state.error.message : undefined}
              />
            ) : null}

            <header className="flex items-start justify-between gap-2 @[640px]:gap-4">
              <div className="min-w-0 space-y-1">
                <div className="font-spec text-[10px] @[640px]:text-[11px] text-[var(--ink-secondary)]">
                  {state.puzzle.issueCode} · {state.puzzle.dateLabel} · {state.puzzle.category}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display text-2xl @[640px]:text-[30px] leading-none m-0">
                    {verdictHeading}
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1 font-spec text-[10px] font-bold px-2.5 py-0.5 rounded-full border ${
                      isSweep
                        ? 'border-[var(--approval-forest)] bg-[var(--approval-forest-fill)] text-white shadow-sm'
                        : 'border-[var(--proof-red)] bg-[var(--proof-red-soft)] text-[var(--proof-red)]'
                    }`}
                  >
                    {isSweep ? <span aria-hidden="true">✦</span> : null}
                    {rankWord}
                  </span>
                </div>

                <div className="font-spec text-[11px] @[640px]:text-xs font-bold text-[var(--ink-primary)] pt-0.5">
                  {foundCount}/{state.puzzle.sinCount} SINS ·{' '}
                  {formatDuration(state.round.elapsedMs)} · {state.round.strikes}/
                  {state.round.maxStrikes} STRIKE
                  {state.round.strikes === 1 ? '' : 'S'}
                </div>

                {state.community.activeFocus || state.round.peerPassUsed || state.user.shieldSavedNotice ? (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5 font-spec text-[10px]">
                    {state.community.activeFocus ? (
                      <span className="px-2 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] text-[var(--ink-secondary)]">
                        CROWD MOD: {state.community.activeFocus.shortLabel} ({state.community.activeFocus.pct}%)
                      </span>
                    ) : null}
                    {state.round.peerPassUsed ? (
                      <span className="px-2 py-0.5 rounded border border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] text-[var(--approval-forest)] font-bold">
                        🛡 PEER PASS{state.round.peerPassDonor ? ` FROM u/${state.round.peerPassDonor}` : ''}
                      </span>
                    ) : null}
                    {state.user.shieldSavedNotice ? (
                      <span className="px-2 py-0.5 rounded border border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] text-[var(--approval-forest)] font-bold">
                        🛡 STREAK SHIELD SAVED STREAK
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>

              <div className="relative flex flex-col items-end shrink-0">
                <ProofPen
                  key={`pen-${replayKey}`}
                  state="signoff"
                  className="z-20 absolute -top-2 -left-3 @[640px]:-left-5 w-6 h-6 @[640px]:w-7 @[640px]:h-7 pointer-events-none"
                />
                <RubberStamp
                  key={replayKey}
                  text={stampText}
                  subtext={stampSubtext}
                  tone={isSweep ? 'red' : 'ochre'}
                  animated
                  delayMs={Math.min(280, foundCount * 95 + 60)}
                  className="scale-[0.74] @[640px]:scale-95 origin-top-right -mr-1 @[640px]:mr-0"
                />
              </div>
            </header>

            {/* Proof Strip + Streak + Quiet Symbols Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
              <div
                className="flex items-center gap-1.5"
                aria-label={`Proof strip: ${foundCount} of ${state.sins.length} sins found`}
              >
                {state.sins.map((sin, idx) => (
                  <ProofTile
                    key={sin.id}
                    status={sin.found ? 'found' : 'missed'}
                    size="md"
                    animated={sin.found}
                    delayMs={idx * 95}
                    showCode={symbolsMode}
                  />
                ))}
              </div>

              <div className="flex items-center gap-2">
                {state.user.loggedIn ? (
                  <>
                    <div className="inline-flex items-center gap-1.5 rounded-full surface-paper pl-1.5 pr-2.5 py-1 max-w-full">
                      <Avatar
                        username={state.user.username}
                        avatarUrl={state.user.avatarUrl}
                        size="xs"
                      />
                      <span className="font-spec text-[10px] @[640px]:text-[10.5px] text-[var(--ink-primary)]">
                        u/{state.user.username} ·{' '}
                        {state.isPractice
                          ? 'PRACTICE'
                          : `🔥 ${state.user.streak}D · BEST ${state.user.bestStreak}`}
                        {(state.user.streakShields ?? 0) > 0
                          ? ` · 🛡 ${state.user.streakShields}`
                          : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-expanded={passportOpen}
                      onClick={() => setPassportOpen((p) => !p)}
                      className="btn-press min-h-11 px-2.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] font-spec text-[10px] font-bold text-[var(--ink-secondary)] cursor-pointer"
                    >
                      Stamps {state.user.unlockedArchetypes?.length ?? 0}/14
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="btn-secondary-quiet min-h-11 px-3 rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Sign in to save streak
                  </button>
                )}

                <button
                  type="button"
                  aria-pressed={symbolsMode}
                  aria-label={symbolsMode ? 'Disable colorblind symbols' : 'Enable colorblind symbols'}
                  onClick={handleToggleSymbols}
                  className={`btn-press min-h-11 min-w-11 px-2 rounded-lg border font-spec text-[10px] font-bold cursor-pointer ${
                    symbolsMode
                      ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-paper)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] text-[var(--ink-secondary)]'
                  }`}
                >
                  AA
                </button>
              </div>
            </div>

            {state.user.loggedIn && passportOpen ? (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2 font-spec text-[10px] text-[var(--ink-secondary)]">
                  <span>14-SCREEN STAMP PASSPORT</span>
                  <span>
                    {(state.user.streakShields ?? 0) > 0
                      ? `🛡 ${state.user.streakShields} STREAK SHIELD READY`
                      : 'REACH 3-DAY STREAK TO EARN 🛡 SHIELD'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {PASSPORT_SCREENS.map((item) => {
                    const earned = Boolean(state.user.unlockedArchetypes?.includes(item.id));
                    return (
                      <span
                        key={item.id}
                        className={`font-spec text-[10px] px-2 py-0.5 rounded border ${
                          earned
                            ? 'border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] text-[var(--approval-forest)] font-bold'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-paper-sunk)] text-[var(--ink-muted)]'
                        }`}
                      >
                        {earned ? '✓ ' : ''}
                        {item.label}
                      </span>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          {/* Review & Actions Sheet */}
          <div className="p-4 @[640px]:px-5 @[640px]:py-3.5 space-y-3">
            <CommunityRow
              community={state.community}
              isPractice={state.isPractice}
              subredditName={subredditName}
            />

            {/* Compact Expandable Answer Key */}
            <section className="space-y-1.5" aria-label="Marked-up answer key">
              <div className="flex items-center justify-between gap-2">
                <span className="font-spec text-[10.5px] uppercase tracking-wide text-[var(--ink-secondary)]">
                  Answer Key
                </span>
                <span className="text-[11px] text-[var(--ink-muted)]">Tap a row for detail</span>
              </div>
              <div className="divide-y divide-[var(--border-hairline)] rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] overflow-hidden">
                {state.sins.map((sin, idx) => {
                  const isExpanded = expandedSinId === sin.id;
                  return (
                    <button
                      key={sin.id}
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedSinId((prev) => (prev === sin.id ? null : sin.id))}
                      className="btn-press w-full min-h-11 px-3 py-2 text-left transition-colors hover:bg-[var(--bg-paper)] focus-visible:outline-offset-[-2px] cursor-pointer"
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <span className="mt-0.5 shrink-0">
                            <ProofTile
                              status={sin.found ? 'found' : 'missed'}
                              size="sm"
                              showCode={symbolsMode}
                            />
                          </span>
                          <div className="min-w-0 flex-1 flex flex-col @[520px]:flex-row @[520px]:items-baseline @[520px]:justify-between @[520px]:gap-3">
                            <div className="min-w-0 flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                              {symbolsMode ? (
                                <span className="font-spec text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-[var(--ink-primary)] text-[var(--bg-paper)] shrink-0">
                                  S{idx + 1} · {sin.found ? 'OK' : 'MISS'}
                                </span>
                              ) : null}
                              <span
                                data-testid="answer-key-title"
                                className="font-margin text-[15px] leading-tight text-[var(--proof-red)]"
                              >
                                {sin.title}
                              </span>
                              <span className="text-xs text-[var(--ink-secondary)] truncate hidden @[520px]:inline">
                                · {sin.location}
                              </span>
                            </div>
                            <span
                              data-testid="answer-key-spec"
                              className="font-spec text-[10px] leading-snug text-[var(--ink-muted)] mt-0.5 @[520px]:mt-0 @[520px]:text-right @[520px]:shrink-0"
                            >
                              {sin.spec}
                            </span>
                          </div>
                        </div>
                        <span
                          aria-hidden="true"
                          className="font-spec text-xs text-[var(--ink-muted)] w-3 text-center shrink-0 pt-0.5"
                        >
                          {isExpanded ? '−' : '+'}
                        </span>
                      </div>
                      {isExpanded ? (
                        <p className="mt-1.5 pl-8 text-xs text-[var(--ink-secondary)] leading-snug m-0">
                          <span className="font-medium text-[var(--ink-primary)]">
                            {sin.location}
                          </span>{' '}
                          — {sin.reason}
                        </p>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </section>

            <WorstSinVote
              sins={state.sins}
              userVoteId={state.community.userVoteId}
              disabled={voteDisabled}
              onVote={onVoteSin}
            />

            {!state.isPractice ? (
              <section className="space-y-1.5" aria-label="Shape tomorrow’s issue">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-spec text-[10.5px] uppercase tracking-wide text-[var(--ink-secondary)]">
                    Shape tomorrow’s issue
                  </span>
                  {state.community.tomorrowFocus && state.community.tomorrowFocus.totalVotes > 0 ? (
                    <span className="font-spec text-[10px] text-[var(--ink-muted)]">
                      {state.community.tomorrowFocus.totalVotes} CROWD{' '}
                      {state.community.tomorrowFocus.totalVotes === 1 ? 'VOTE' : 'VOTES'}
                    </span>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 @[540px]:grid-cols-3 gap-1.5">
                  {CROWD_FOCUS_OPTIONS.map((opt) => {
                    const votesMap = state.community.tomorrowFocus?.votesByFocus;
                    const totalFocusVotes = state.community.tomorrowFocus?.totalVotes ?? 0;
                    const count = votesMap?.[opt.id] ?? 0;
                    const pct =
                      totalFocusVotes > 0 ? Math.round((count / totalFocusVotes) * 100) : 0;
                    const selected =
                      state.community.tomorrowFocus?.userFocusVoteId === opt.id;
                    const locked = Boolean(state.community.tomorrowFocus?.userFocusVoteId);

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={focusVoting || locked}
                        aria-pressed={selected}
                        onClick={() => onVoteFocus?.(opt.id)}
                        className={`btn-press relative w-full min-h-11 rounded-lg border text-left px-3 py-2 cursor-pointer disabled:cursor-default ${
                          selected
                            ? 'border-[var(--approval-forest)] bg-[var(--approval-forest-soft)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-spec text-[10.5px] font-bold text-[var(--ink-primary)] truncate">
                            {opt.shortLabel}
                          </span>
                          {totalFocusVotes > 0 ? (
                            <span className="font-spec text-[10px] text-[var(--ink-secondary)] shrink-0">
                              {pct}%
                            </span>
                          ) : null}
                        </div>
                        <div className="text-[11px] leading-snug text-[var(--ink-muted)] mt-0.5">
                          {opt.description}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {!state.isPractice && state.user.loggedIn && isSweep ? (
              <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-spec text-[10.5px] font-bold text-[var(--ink-primary)]">
                    PEER PASS POOL · {state.community.peerPassPool ?? 0} WAITING
                  </div>
                  <div className="text-[11px] text-[var(--ink-muted)]">
                    {(state.community.peerPassDonors?.length ?? 0) > 0
                      ? `Recent donors: u/${state.community.peerPassDonors!.slice(0, 2).join(', u/')}`
                      : 'Gift a 1-tap rescue hint to a Reddit auditor on final strike.'}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={donatingPeerPass || Boolean(state.community.userDonatedPeerPass)}
                  onClick={onDonatePeerPass}
                  className={`btn-press min-h-11 px-3 rounded-lg border text-xs font-bold cursor-pointer disabled:opacity-60 ${
                    state.community.userDonatedPeerPass
                      ? 'border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] text-[var(--approval-forest)]'
                      : 'border-[var(--border-strong)] bg-[var(--bg-paper)] text-[var(--ink-primary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  {state.community.userDonatedPeerPass
                    ? 'Donated Peer Pass ✓'
                    : donatingPeerPass
                      ? 'Sending…'
                      : 'Donate a Peer Pass'}
                </button>
              </div>
            ) : null}

            <LeadersRow leaders={state.community.leaders} />

            {/* One Primary Squash CTA + Quiet Secondary Actions */}
            <div className="grid grid-cols-2 @[540px]:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={onCopyResult}
                className="btn-primary-squash min-h-11 px-3 rounded-lg text-xs font-bold cursor-pointer"
              >
                {copied ? 'Copied grid ✓' : 'Copy score card'}
              </button>

              <button
                type="button"
                onClick={onOpenComments}
                className="btn-secondary-quiet min-h-11 px-3 rounded-lg text-xs font-medium cursor-pointer"
              >
                Open comments
              </button>

              <button
                type="button"
                onClick={onShare}
                className="btn-secondary-quiet min-h-11 px-3 rounded-lg text-xs font-medium cursor-pointer"
              >
                Share post
              </button>

              <button
                type="button"
                disabled={subscribing}
                onClick={onSubscribe}
                className={`btn-secondary-quiet min-h-11 px-3 rounded-lg text-xs font-medium cursor-pointer disabled:opacity-60 ${
                  subscribed || followOpened
                    ? '!border-[var(--approval-forest)] !text-[var(--approval-forest)]'
                    : ''
                }`}
              >
                {subscribing
                  ? 'Subscribing…'
                  : subscribed
                    ? 'Subscribed ✓'
                    : followOpened
                      ? `Open r/${subredditName || 'sinspot_daily'} ↗`
                      : 'Subscribe'}
              </button>
            </div>

            <footer className="proof-rule-dashed flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)] pt-2">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="font-spec text-[10px] font-bold px-1.5 py-0.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-paper-sunk)] text-[var(--ink-secondary)] shrink-0">
                  NEXT {state.round.countdownUtc}
                </span>
                <span>{state.tomorrowHook}</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setArchiveOpen(true);
                  onOpenArchive?.();
                }}
                className="btn-secondary-quiet min-h-11 px-3 rounded-lg text-xs font-medium cursor-pointer"
              >
                Practice past issues
              </button>
            </footer>
          </div>
        </div>
      </div>

      {archiveOpen ? (
        <Suspense fallback={null}>
          <ArchiveModal
            open={archiveOpen}
            currentDay={state.puzzle.day}
            loading={archiveLoading}
            blitzBest={state.user.blitzBest}
            onStartBlitz={onStartBlitz}
            {...(archiveIssues ? { issues: archiveIssues } : {})}
            onSelectIssue={onSelectArchiveIssue}
            onClose={() => setArchiveOpen(false)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
