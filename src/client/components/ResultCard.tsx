import { Suspense, lazy, useState } from 'react';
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
  subscribing?: boolean;
  symbolsMode?: boolean;
  voteDisabled?: boolean | undefined;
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
  onOpenArchive?: (() => void) | undefined;
  onSelectArchiveIssue?: ((day: number) => void) | undefined;
  onPlayToday?: (() => void) | undefined;
}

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
  subscribing = false,
  symbolsMode: controlledSymbols,
  voteDisabled = false,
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
  onOpenArchive,
  onSelectArchiveIssue,
  onPlayToday,
}: ResultCardProps) {
  const [archiveOpen, setArchiveOpen] = useState(false);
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
                  {formatDuration(state.round.elapsedMs)} · {state.round.strikes} STRIKE
                  {state.round.strikes === 1 ? '' : 'S'}
                </div>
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
                    </span>
                  </div>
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
                  subscribed
                    ? '!border-[var(--approval-forest)] !text-[var(--approval-forest)]'
                    : ''
                }`}
              >
                {subscribing ? 'Subscribing…' : subscribed ? 'Subscribed ✓' : 'Subscribe'}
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
            {...(archiveIssues ? { issues: archiveIssues } : {})}
            onSelectIssue={onSelectArchiveIssue}
            onClose={() => setArchiveOpen(false)}
          />
        </Suspense>
      ) : null}
    </div>
  );
}
