import { useState } from 'react';
import type { MockScreenState } from '../fixtures/mockStates';
import { ArchiveModal } from './ArchiveModal';
import { Avatar } from './Avatar';
import { CommunityRow } from './CommunityRow';
import { UnsavedStreakBanner } from './ErrorState';
import { LeadersRow } from './LeadersRow';
import { ProofTile, RubberStamp } from './ProofMarks';
import { PracticeBanner } from './StartCard';
import { WorstSinVote } from './WorstSinVote';

export interface ResultCardProps {
  state: MockScreenState;
  replayKey?: number;
  copied?: boolean;
  subscribed?: boolean;
  onCopyResult?: (() => void) | undefined;
  onOpenComments?: (() => void) | undefined;
  onShare?: (() => void) | undefined;
  onSubscribe?: (() => void) | undefined;
  onSignIn?: (() => void) | undefined;
  onVoteSin?: ((sinId: string) => void) | undefined;
  onSelectArchiveIssue?: ((day: number) => void) | undefined;
  onPlayToday?: (() => void) | undefined;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Single cohesive end-of-round Result Card:
 * Verdict + Stamp, Proof Strip, Streak/Sign-In, Community Benchmark,
 * Marked-Up Answer Key, Worst-Sin Poll, Top-3 Leaders, 4 Separate Actions,
 * Tomorrow Hook, and Practice Archive trigger.
 */
export function ResultCard({
  state,
  replayKey = 0,
  copied = false,
  subscribed = false,
  onCopyResult,
  onOpenComments,
  onShare,
  onSubscribe,
  onSignIn,
  onVoteSin,
  onSelectArchiveIssue,
  onPlayToday,
}: ResultCardProps) {
  const [archiveOpen, setArchiveOpen] = useState(false);

  const foundCount = state.sins.filter((s) => s.found).length;
  const isSweep = state.round.status === 'clean-sweep';
  const isGaveUp = state.round.status === 'gave-up';
  const verdictHeading = isSweep
    ? 'Clean Sweep'
    : isGaveUp
      ? 'Audit Ended'
      : 'Out of Strikes';
  const stampText = isSweep ? 'SINSPOTTED' : 'CLOSED';
  const stampSubtext = isSweep
    ? `${state.puzzle.issueCode} · CLEAN SWEEP`
    : isGaveUp
      ? 'ENDED EARLY'
      : `${state.round.strikes}/${state.round.maxStrikes} STRIKES`;

  const showUnsavedBanner =
    !state.isPractice &&
    state.user.loggedIn &&
    (!state.round.saved || state.error?.code === 'unsaved');

  return (
    <div className="@container surface-desk relative h-full w-full overflow-hidden">
      <div className="h-full w-full overflow-y-auto p-3 @[640px]:p-5">
        <div className="max-w-2xl mx-auto surface-paper rounded-xl p-4 @[640px]:p-5 space-y-3.5">
        {state.isPractice ? <PracticeBanner onPlayToday={() => onPlayToday?.()} /> : null}

        {showUnsavedBanner ? (
          <UnsavedStreakBanner
            title={state.error?.code === 'unsaved' ? state.error.title : undefined}
            message={state.error?.code === 'unsaved' ? state.error.message : undefined}
          />
        ) : null}

        {/* 1. Verdict Header + Rubber Stamp */}
        <header className="flex items-start justify-between gap-2 @[640px]:gap-3 border-b border-[var(--border-hairline)] pb-3">
          <div className="min-w-0">
            <div className="font-spec text-[10px] @[640px]:text-[11px] text-[var(--ink-secondary)]">
              {state.puzzle.issueCode} · {state.puzzle.dateLabel} · {state.puzzle.category}
            </div>
            <h1 className="font-display text-2xl @[640px]:text-[28px] leading-tight mt-0.5 mb-0">
              {verdictHeading}
            </h1>
            <div className="font-spec text-[11px] @[640px]:text-xs font-bold text-[var(--ink-secondary)] mt-1">
              {foundCount}/{state.puzzle.sinCount} SINS · {formatDuration(state.round.elapsedMs)} ·{' '}
              {state.round.strikes} STRIKE{state.round.strikes === 1 ? '' : 'S'}
            </div>
          </div>

          <RubberStamp
            key={replayKey}
            text={stampText}
            subtext={stampSubtext}
            tone={isSweep ? 'red' : 'ochre'}
            animated
            className="shrink-0 scale-[0.74] @[640px]:scale-100 origin-top-right -mr-1 @[640px]:mr-0"
          />
        </header>

        {/* 2. Proof Tile Strip + Player & Streak Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex items-center gap-2"
            aria-label={`Proof strip: ${foundCount} of ${state.sins.length} sins found`}
          >
            {state.sins.map((sin) => (
              <ProofTile
                key={sin.id}
                status={sin.found ? 'found' : 'missed'}
                size="md"
                animated={sin.found}
              />
            ))}
          </div>

          {state.user.loggedIn ? (
            <div className="inline-flex items-center gap-2 rounded-full surface-paper-sunk pl-1.5 pr-3 py-1 max-w-full">
              <Avatar
                username={state.user.username}
                avatarUrl={state.user.avatarUrl}
                size="xs"
              />
              <span className="font-spec text-[10px] @[640px]:text-[10.5px] text-[var(--ink-primary)]">
                u/{state.user.username} ·{' '}
                {state.isPractice
                  ? 'PRACTICE · STREAK SAFE'
                  : `🔥 ${state.user.streak}D · BEST ${state.user.bestStreak}`}
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="btn-press min-h-11 px-3.5 rounded-lg border border-[var(--proof-red)] bg-[var(--proof-red-soft)] text-[var(--proof-red)] text-xs font-bold cursor-pointer"
            >
              Sign in to save your streak
            </button>
          )}
        </div>

        {/* 3. Community Benchmark Row */}
        <CommunityRow community={state.community} isPractice={state.isPractice} />

        {/* 4. Marked-Up Answer Key */}
        <section className="space-y-2" aria-label="Marked-up answer key">
          <div className="font-spec text-[10.5px] uppercase tracking-wide text-[var(--ink-secondary)]">
            Marked-up Answer Key
          </div>
          <div className="space-y-2">
            {state.sins.map((sin) => (
              <div
                key={sin.id}
                className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-paper-elevated)] p-2.5 flex items-start gap-2.5"
              >
                <ProofTile
                  status={sin.found ? 'found' : 'missed'}
                  size="sm"
                  className="mt-0.5"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-margin text-sm text-[var(--proof-red)]">
                      {sin.title}
                    </span>
                    <span className="font-spec text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--bg-paper-sunk)] border border-[var(--border-hairline)] text-[var(--ink-secondary)]">
                      {sin.spec}
                    </span>
                    <span className="font-spec text-[9.5px] text-[var(--ink-muted)] ml-auto">
                      {sin.level}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--ink-secondary)] leading-snug">
                    <strong className="font-medium text-[var(--ink-primary)]">
                      {sin.location}
                    </strong>{' '}
                    — {sin.reason}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Interactive Worst-Sin Vote + Top-3 Leaders */}
        <WorstSinVote
          sins={state.sins}
          userVoteId={state.community.userVoteId}
          onVote={onVoteSin}
        />

        <LeadersRow leaders={state.community.leaders} />

        {/* 6. Four Visually Distinct Actions */}
        <div className="grid grid-cols-2 @[540px]:grid-cols-4 gap-2 pt-0.5">
          <button
            type="button"
            onClick={onCopyResult}
            className="btn-press min-h-11 px-3 rounded-lg bg-[var(--ink-primary)] text-[var(--bg-paper)] shadow-[var(--shadow-btn-ink)] text-xs font-bold cursor-pointer"
          >
            {copied ? 'Copied grid ✓' : 'Copy result'}
          </button>

          <button
            type="button"
            onClick={onOpenComments}
            className="btn-press min-h-11 px-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper-elevated)] text-[var(--ink-primary)] text-xs font-medium cursor-pointer"
          >
            Open comments
          </button>

          <button
            type="button"
            onClick={onShare}
            className="btn-press min-h-11 px-3 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-paper-elevated)] text-[var(--ink-primary)] text-xs font-medium cursor-pointer"
          >
            Share
          </button>

          <button
            type="button"
            onClick={onSubscribe}
            className={`btn-press min-h-11 px-3 rounded-lg border text-xs font-bold cursor-pointer ${
              subscribed
                ? 'border-[var(--approval-forest)] bg-[var(--approval-forest-soft)] text-[var(--approval-forest)]'
                : 'border-[var(--proof-red)] bg-[var(--proof-red-soft)] text-[var(--proof-red)]'
            }`}
          >
            {subscribed ? 'Subscribed ✓' : 'Subscribe'}
          </button>
        </div>

        {/* 7. Tomorrow Hook & Practice Archive Link */}
        <footer className="proof-rule-dashed flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)] pt-2">
          <span>{state.tomorrowHook}</span>
          <button
            type="button"
            onClick={() => setArchiveOpen(true)}
            className="min-h-11 px-1 text-xs font-medium underline underline-offset-2 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer bg-transparent border-0"
          >
            Practice past issues
          </button>
        </footer>
        </div>
      </div>

      <ArchiveModal
        open={archiveOpen}
        currentDay={state.puzzle.day}
        onSelectIssue={onSelectArchiveIssue}
        onClose={() => setArchiveOpen(false)}
      />
    </div>
  );
}
