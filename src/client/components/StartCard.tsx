import type { MouseEvent, ReactNode } from 'react';
import type { MockScreenState, SinAnswerItem } from '../fixtures/mockStates';
import { Avatar } from './Avatar';
import {
  CornerCropMarks,
  DeviceStatusBar,
  ProofPen,
  ProofTile,
  RedPenOval,
  RubberStamp,
  SinspotWordmark,
} from './ProofMarks';

export interface StartCardProps {
  state: MockScreenState;
  replayKey?: number;
  previewSlot?: ReactNode;
  onStart?: (event: MouseEvent<HTMLButtonElement>) => void;
  onPractice?: (event: MouseEvent<HTMLButtonElement>) => void;
  onPlayToday?: (event: MouseEvent<HTMLButtonElement>) => void;
  onFallbackAction?: (event: MouseEvent<HTMLButtonElement>) => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface PracticeBannerProps {
  onPlayToday?: ((event: MouseEvent<HTMLButtonElement>) => void) | undefined;
}

/**
 * Editorial banner shown on older archived issues played in unscored practice mode.
 */
export function PracticeBanner({ onPlayToday }: PracticeBannerProps) {
  return (
    <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] px-2.5 text-xs">
      <span className="font-spec text-[10.5px] font-bold tracking-wide text-[var(--warning-ochre)] py-1.5">
        PRACTICE · NOT SCORED
      </span>
      <span aria-hidden="true" className="text-[var(--ink-muted)]">
        ·
      </span>
      <button
        type="button"
        onClick={onPlayToday}
        className="min-h-11 inline-flex items-center font-sans-ui text-xs font-medium underline underline-offset-2 text-[var(--ink-primary)] hover:text-[var(--proof-red)] cursor-pointer bg-transparent border-0 p-0"
      >
        Play today’s issue
      </button>
    </div>
  );
}

export interface AlreadyPlayedStripProps {
  sins: SinAnswerItem[];
  elapsedMs: number;
  strikes: number;
  countdownUtc: string;
  isSweep: boolean;
}

/**
 * Collapsed post-play summary strip shown on the inline card once today's round is finished.
 */
export function AlreadyPlayedStrip({
  sins,
  elapsedMs,
  strikes,
  countdownUtc,
  isSweep,
}: AlreadyPlayedStripProps) {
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

export interface StartCardLoadingProps {
  issueCode?: string;
  dateLabel?: string;
}

/**
 * Drafting-desk loading scene matching StartCard geometry with honest proof-sheet progress.
 */
export function StartCardLoading({
  issueCode = 'NO. 006',
  dateLabel = 'LOADING',
}: StartCardLoadingProps) {
  return (
    <div
      style={{ touchAction: 'pan-y' }}
      className="@container surface-desk h-full w-full p-4 @[640px]:p-6 flex flex-col justify-between overflow-hidden"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 @[640px]:flex @[640px]:items-baseline @[640px]:gap-2.5">
          <div className="block @[640px]:inline-flex">
            <SinspotWordmark size="md" />
          </div>
          <span className="font-spec text-[10.5px] text-[var(--ink-secondary)] whitespace-nowrap block mt-1.5 @[640px]:mt-0 @[640px]:inline">
            {issueCode} · {dateLabel}
          </span>
        </div>
        <span className="font-spec text-[10px] font-bold uppercase px-2 py-0.5 rounded border border-[var(--border-strong)] bg-[var(--bg-paper)] text-[var(--ink-secondary)] shrink-0">
          PROOFING
        </span>
      </div>

      <div className="my-auto grid grid-cols-1 @[640px]:grid-cols-[1.06fr_0.94fr] gap-4 @[640px]:gap-7 items-center">
        <div className="space-y-3">
          <div className="surface-paper rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between font-spec text-[10.5px]">
              <span className="font-bold text-[var(--ink-primary)]">SETTING TYPE &amp; PROOFS</span>
              <span className="text-[var(--proof-red)] font-bold">3 / 3 ASSETS</span>
            </div>
            <div
              role="progressbar"
              aria-label="Preparing daily audit"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={68}
              className="h-2 w-full rounded-full bg-[var(--bg-paper-sunk)] border border-[var(--border-hairline)] overflow-hidden"
            >
              <div className="h-full w-2/3 rounded-full bg-[var(--proof-red)] paper-shimmer" />
            </div>
            <div className="font-spec text-[10px] text-[var(--ink-muted)]">
              Fonts ready · Isolating product palette…
            </div>
          </div>

          <div className="flex items-center gap-3 pt-0.5">
            <div className="h-11 w-36 rounded-lg paper-shimmer border border-[var(--border-hairline)]" />
            <div className="h-4 w-24 rounded paper-shimmer" />
          </div>
        </div>

        <div className="relative px-4 @[640px]:px-3 max-w-[254px] @[640px]:max-w-[300px] mx-auto w-full">
          <div className="relative -rotate-[1.5deg] surface-paper proof-blueprint rounded-xl p-3 space-y-2.5">
            <CornerCropMarks className="z-10" />
            <div className="flex items-center justify-between">
              <span className="font-spec text-[9.5px] font-bold text-[var(--ink-secondary)]">
                WIREFRAME SPEC
              </span>
              <span className="font-spec text-[9.5px] text-[var(--proof-red)]">9:41</span>
            </div>
            <div className="h-14 w-full rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-paper-sunk)]/45" />
            <div className="h-8 w-full rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-paper-sunk)]/60" />
          </div>
        </div>
      </div>

      <div className="proof-rule flex items-center justify-between gap-2 text-[10.5px] font-spec text-[var(--ink-muted)] pt-2">
        <span>DRAFTING DESK READY</span>
        <span>00:00 UTC SYNC</span>
      </div>
    </div>
  );
}

function DefaultProofCrop({
  state,
  showFoundMarks,
  replayKey,
}: {
  state: MockScreenState;
  showFoundMarks: boolean;
  replayKey: number;
}) {
  const isBank = state.puzzle.archetypeId === 'bank-transfer';
  const foundIds = new Set(state.sins.filter((s) => s.found).map((s) => s.elementId));

  return (
    <div
      key={replayKey}
      className="mock-screen-isolated rounded-xl overflow-hidden border border-[#d6d3cd] bg-[#ffffff] text-[#18181b] shadow-[var(--shadow-device)]"
    >
      <DeviceStatusBar polarity={state.puzzle.polarity} />
      <div className="px-3 pb-3 pt-1 space-y-2">
        <div className="flex items-center justify-between border-b border-[#eceae4] pb-1.5">
          <div>
            <div className="text-[11px] font-bold tracking-tight text-[#18181b]">
              {isBank ? 'Northstar Bank' : 'Bento & Bowl'}
            </div>
            <div className="text-[9.5px] text-[#71717a]">
              {isBank ? 'Instant transfer · Checking' : 'Delivery in 20–30 min'}
            </div>
          </div>
          <div className="relative inline-flex items-center justify-center">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded bg-[#f4f4f5] text-[10px] font-bold text-[#3f3f46]">
              ✎
            </span>
            {showFoundMarks && foundIds.has('edit-note-btn') && (
              <RedPenOval
                variant={1}
                animated={false}
                className="absolute -inset-1.5 w-[calc(100%+12px)] h-[calc(100%+12px)]"
              />
            )}
          </div>
        </div>

        <div className="rounded-lg bg-[#fafaf9] border border-[#eceae4] p-1.5 space-y-1 text-[10px]">
          <div className="flex justify-between">
            <span className="text-[#52525b]">
              {isBank ? 'Recipient · Maya Lin' : 'Spicy Katsu Bowl'}
            </span>
            <span className="font-medium">{isBank ? '$240.00' : '$16.50'}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#a1a1aa]">{isBank ? 'Routing fee' : 'Service fee'}</span>
            <span className="relative text-[#a1a1aa] px-0.5">
              {isBank ? '$0.00' : '$3.25'}
              {showFoundMarks && foundIds.has('service-fee-value') && (
                <RedPenOval
                  variant={2}
                  animated={false}
                  className="absolute -inset-1 w-[calc(100%+8px)] h-[calc(100%+8px)]"
                />
              )}
            </span>
          </div>
        </div>

        <div className="relative overflow-visible">
          <div className="relative rounded-lg bg-[#18181b] text-white text-center font-semibold text-[11px] py-1.5 translate-x-2.5">
            {isBank ? 'Send $240.00 Now' : 'Place Order · $19.75'}
            {showFoundMarks && foundIds.has('checkout-cta') && (
              <RedPenOval
                variant={0}
                animated={false}
                className="absolute -inset-1 w-[calc(100%+8px)] h-[calc(100%+8px)]"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Inline 512px post Start Card (`default` entrypoint).
 * Handles Loading, Fresh, Already-Played, Practice, and Inline Error states.
 */
export function StartCard({
  state,
  replayKey = 0,
  previewSlot,
  onStart,
  onPractice,
  onPlayToday,
  onFallbackAction,
}: StartCardProps) {
  if (state.loading) {
    return (
      <StartCardLoading
        issueCode={state.puzzle.issueCode}
        dateLabel={state.puzzle.dateLabel}
      />
    );
  }

  if (state.error && state.error.code === 'missing-post') {
    return (
      <div
        style={{ touchAction: 'pan-y' }}
        className="@container surface-desk h-full w-full p-4 @[640px]:p-6 flex items-center justify-center overflow-hidden"
      >
        <div className="surface-paper rounded-xl p-5 max-w-md w-full space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
            <SinspotWordmark size="sm" />
            <span className="font-spec text-[11px] uppercase px-2 py-0.5 rounded border border-[var(--proof-red)] bg-[var(--proof-red-soft)] text-[var(--proof-red)]">
              UNAVAILABLE
            </span>
          </div>
          <div className="space-y-1.5">
            <h2 className="font-display text-xl leading-tight">{state.error.title}</h2>
            <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
              {state.error.message}
            </p>
          </div>
          <button
            type="button"
            onClick={onFallbackAction}
            className="btn-primary-squash min-h-11 px-4 rounded-lg text-sm font-bold cursor-pointer"
          >
            {state.error.actionLabel}
          </button>
        </div>
      </div>
    );
  }

  const isCompleted =
    state.round.status === 'clean-sweep' ||
    state.round.status === 'out-of-strikes' ||
    state.round.status === 'gave-up';
  const isSweep = state.round.status === 'clean-sweep';
  const isInProgress = state.round.status === 'playing';
  const foundCount = state.sins.filter((s) => s.found).length;

  return (
    <div
      style={{ touchAction: 'pan-y' }}
      className="@container surface-desk h-full w-full p-4 @[640px]:p-6 flex flex-col justify-between overflow-hidden select-none"
    >
      {/* Top masthead strip */}
      <header className="flex items-start justify-between gap-2 shrink-0">
        <div className="min-w-0 @[640px]:flex @[640px]:items-baseline @[640px]:gap-2.5">
          <h1 className="m-0 block @[640px]:inline-flex">
            <SinspotWordmark size="md" />
          </h1>
          <span className="font-spec text-[10px] @[640px]:text-[11px] text-[var(--ink-secondary)] whitespace-nowrap block mt-1.5 @[640px]:mt-0 @[640px]:inline">
            {state.puzzle.issueCode} · {state.puzzle.dateLabel}
            {state.community.plays >= 3 && !state.isPractice
              ? ` · ${state.community.plays} AUDITED`
              : ''}
          </span>
        </div>

        <span
          className={`font-spec text-[10px] font-bold uppercase px-2 py-0.5 rounded border shrink-0 ${
            state.isPractice
              ? 'border-[var(--warning-ochre)] bg-[var(--warning-ochre-soft)] text-[var(--warning-ochre)]'
              : 'border-[var(--border-strong)] bg-[var(--bg-paper)] text-[var(--ink-secondary)]'
          }`}
        >
          {state.isPractice
            ? 'PRACTICE'
            : (state.puzzle.editionTag ?? state.puzzle.category)}
        </span>
      </header>

      {/* Main content area: stacked on <640px, balanced 2-column at >=640px */}
      <div className="my-auto grid grid-cols-1 @[640px]:grid-cols-[1.06fr_0.94fr] gap-4 @[640px]:gap-7 items-center animate-card-settle">
        <div className="space-y-2.5 @[640px]:space-y-3 min-w-0">
          {state.isPractice && <PracticeBanner onPlayToday={onPlayToday} />}

          <p className="text-[13px] @[640px]:text-[15px] leading-snug text-[var(--ink-primary)] m-0">
            {isCompleted
              ? `${state.isPractice ? 'Practice' : 'Today’s'} audit logged: ${foundCount}/${state.puzzle.sinCount} sins in ${formatDuration(state.round.elapsedMs)}.`
              : state.puzzle.premise}
          </p>

          {isCompleted ? (
            <AlreadyPlayedStrip
              sins={state.sins}
              elapsedMs={state.round.elapsedMs}
              strikes={state.round.strikes}
              countdownUtc={state.round.countdownUtc}
              isSweep={isSweep}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-full surface-paper pl-1.5 pr-3 py-1 max-w-full">
                <Avatar
                  username={state.user.username}
                  avatarUrl={state.user.avatarUrl}
                  size="xs"
                />
                <span className="font-spec text-[10px] @[640px]:text-[10.5px] text-[var(--ink-primary)] truncate">
                  {state.isPractice
                    ? 'UNSCORED ARCHIVE · STREAK SAFE'
                    : state.user.loggedIn
                      ? state.user.streak > 0
                        ? `🔥 ${state.user.streak}-DAY STREAK · BEST ${state.user.bestStreak}`
                        : `${state.user.plays} PLAYS · READY TO AUDIT`
                      : 'GUEST MODE · PLAY FREE'}
                </span>
              </div>

              <span className="hidden @[640px]:inline-flex items-center gap-1 font-spec text-[10px] text-[var(--ink-secondary)]">
                <span>AVG {state.community.avgFound.toFixed(1)}/{state.community.totalSins}</span>
                <span className="text-[var(--approval-forest)] font-bold">[✓]</span>
                <span className="text-[var(--approval-forest)] font-bold">[✓]</span>
                <span className="text-[var(--proof-red)] font-bold">[✗]</span>
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 pt-0.5">
            <button
              type="button"
              onClick={onStart}
              className="btn-primary-squash min-h-11 px-4 @[640px]:px-5 rounded-lg text-sm font-bold tracking-tight cursor-pointer"
            >
              {isCompleted
                ? 'View Review'
                : isInProgress
                  ? 'Resume Audit'
                  : state.isPractice
                    ? 'Start Practice'
                    : 'Start Audit'}
            </button>

            {!state.isPractice && (
              <button
                type="button"
                onClick={onPractice}
                className="min-h-11 px-1 text-xs underline underline-offset-2 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] cursor-pointer bg-transparent border-0"
              >
                Practice past issues
              </button>
            )}
          </div>
        </div>

        {/* Tilted proof-sheet crop preview */}
        <div className="relative px-4 @[640px]:px-3 mt-1 @[640px]:mt-0 max-w-[234px] @[640px]:max-w-[300px] mx-auto w-full">
          <div className="relative -rotate-[1.5deg]">
            {previewSlot ?? (
              <DefaultProofCrop
                state={state}
                showFoundMarks={isCompleted}
                replayKey={replayKey}
              />
            )}
            <CornerCropMarks className="z-10" />
            {isCompleted ? (
              <>
                <ProofPen
                  state="idle"
                  className="z-20 absolute -top-3 -left-3 w-7 h-7 pointer-events-none"
                />
                <div className="z-20 absolute -bottom-3 -right-2 pointer-events-none">
                  <RubberStamp
                    text={isSweep ? 'SINSPOTTED' : 'CLOSED'}
                    tone={isSweep ? 'red' : 'ochre'}
                    animated={false}
                    rotationDeg={-5}
                    className="scale-[0.62] origin-bottom-right"
                  />
                </div>
              </>
            ) : (
              <>
                <span className="z-20 absolute -top-2.5 right-2 rotate-[1.5deg] font-spec text-[10px] font-bold px-2 py-0.5 rounded bg-[var(--proof-red)] text-white border border-white/25 shadow-[var(--shadow-tag)]">
                  {state.puzzle.sinCount} SINS HIDING
                </span>
                <ProofPen
                  state="idle"
                  className="z-20 absolute -bottom-3 -left-3 w-7 h-7 @[640px]:w-8 @[640px]:h-8 pointer-events-none"
                />
              </>
            )}
          </div>
        </div>
      </div>

      {/* Footer attribution */}
      <footer className="proof-rule flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)] pt-2 shrink-0">
        <span className="truncate">by u/{state.puzzle.builderName}</span>
        <span className="font-spec shrink-0">{state.puzzle.productName}</span>
      </footer>
    </div>
  );
}
