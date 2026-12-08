import type { CrowdFocusId, SinLevel, WeekdayKey, WeekdayTierMix } from './config';
import type { ProductPaletteId, ProductScene } from './scene';

/**
 * Lifecycle state of a single SINSPOT round (daily or practice).
 */
export type RoundStatus =
  | 'ready'
  | 'in-progress'
  | 'clean-sweep'
  | 'struck-out'
  | 'gave-up';

/**
 * Chronological per-tap result recorded on a round for share grids and proof strips.
 */
export type TapOutcomeKind = 'found' | 'strike';

/**
 * Revealed UX sin metadata returned progressively as found, and in full once a round ends.
 */
export interface RevealSin {
  readonly id: string;
  readonly targetId: string;
  readonly level: SinLevel;
  readonly title: string;
  readonly spec: string;
  readonly location: string;
  readonly reason: string;
  readonly found: boolean;
}

/**
 * Client-safe puzzle payload (never contains unrevealed answer keys).
 */
export interface PublicPuzzlePayload {
  readonly day: number;
  readonly issueNumber: number;
  readonly issueCode: string;
  readonly shortDate: string;
  readonly dateLabel: string;
  readonly weekday: WeekdayKey;
  readonly editionTag: string | null;
  readonly archetypeId: string;
  readonly category: string;
  readonly productName: string;
  readonly paletteId: ProductPaletteId;
  readonly sinCount: number;
  readonly tierMix: WeekdayTierMix;
  readonly scene: ProductScene;
}

/**
 * Authoritative round progress snapshot owned by the server.
 */
export interface RoundSnapshot {
  readonly status: RoundStatus;
  readonly foundSinIds: readonly string[];
  readonly foundTargetIds: readonly string[];
  readonly strikes: number;
  readonly maxStrikes: number;
  readonly elapsedMs: number;
  readonly hintUsed: boolean;
  readonly hintedTargetId: string | null;
  readonly startedAtMs: number | null;
  readonly finishedAtMs: number | null;
  readonly tapHistory: readonly TapOutcomeKind[];
  readonly peerPassUsed?: boolean | undefined;
  readonly peerPassDonor?: string | null | undefined;
}

/**
 * Current player profile & streak summary (Reddit username resolved live at read time).
 */
export interface UserSummary {
  readonly authenticated: boolean;
  readonly username: string;
  readonly displayName: string;
  readonly avatarSeed: string;
  readonly avatarUrl?: string | null | undefined;
  readonly flairLabel?: string | null | undefined;
  readonly streak: number;
  readonly bestStreak: number;
  readonly lastDay?: number | null | undefined;
  readonly totalPlayed: number;
  readonly totalSweeps: number;
  readonly subscribed: boolean;
  readonly followOpened?: boolean | undefined;
  readonly unsavedGuestNotice: boolean;
  readonly showLoginPrompt: boolean;
  readonly streakShields?: number | undefined;
  readonly shieldSavedNotice?: boolean | undefined;
  readonly unlockedArchetypes?: readonly string[] | undefined;
  readonly blitzBest?: number | undefined;
}

/**
 * Single daily leaderboard entry (usernames resolved live at read time, never cached in Redis).
 */
export interface LeaderEntry {
  readonly rank: number;
  readonly username: string;
  readonly score: number;
  readonly foundCount: number;
  readonly totalSins: number;
  readonly strikes: number;
  readonly elapsedMs: number;
  readonly isCurrentUser?: boolean | undefined;
}

export interface ActiveCrowdFocusSummary {
  readonly id: CrowdFocusId;
  readonly label: string;
  readonly shortLabel: string;
  readonly pct: number;
  readonly totalVotes: number;
}

export interface TomorrowCrowdFocusSummary {
  readonly votesByFocus: Readonly<Record<CrowdFocusId, number>>;
  readonly totalVotes: number;
  readonly userFocusVoteId: CrowdFocusId | null;
}

/**
 * Daily aggregate stats across Reddit players for the active puzzle day.
 */
export interface CommunitySummary {
  readonly plays: number;
  readonly minPlaysForBenchmark: number;
  readonly avgFound: number;
  readonly winRate?: number | undefined;
  readonly avgElapsedMs: number;
  readonly mostMissedSinId: string | null;
  readonly mostMissedTitle: string | null;
  readonly mostMissedPct: number | null;
  readonly votesBySin: Readonly<Record<string, number>>;
  readonly totalVotes: number;
  readonly userVoteId: string | null;
  readonly leaders: readonly LeaderEntry[];
  readonly activeFocus?: ActiveCrowdFocusSummary | null | undefined;
  readonly tomorrowFocus?: TomorrowCrowdFocusSummary | undefined;
  readonly peerPassPool?: number | undefined;
  readonly peerPassDonors?: readonly string[] | undefined;
  readonly userDonatedPeerPass?: boolean | undefined;
}

/**
 * Summary metadata for a past or current issue listed in the Practice Archive drawer.
 */
export interface ArchiveIssueSummary {
  readonly day: number;
  readonly issueCode: string;
  readonly dateLabel: string;
  readonly category: string;
  readonly productName: string;
  readonly sinCount: number;
  readonly editionTag: string | null;
  readonly isToday: boolean;
  readonly completed: boolean;
  readonly foundCount?: number | undefined;
}

/**
 * Navigation target pointing back to today's active scored Reddit post when viewing an older practice issue.
 */
export interface TodayPostLink {
  readonly day: number;
  readonly postId: string;
  readonly permalink: string;
}

export interface ArchiveResponse {
  readonly type: 'archive';
  readonly todayDay: number;
  readonly issues: readonly ArchiveIssueSummary[];
}

export interface InitResponse {
  readonly type: 'init';
  readonly postId: string;
  readonly postPermalink?: string | null | undefined;
  readonly day: number;
  readonly todayDay: number;
  readonly isPractice: boolean;
  readonly todayPost: TodayPostLink | null;
  readonly countdownUtc: string;
  readonly msUntilReset: number;
  readonly puzzle: PublicPuzzlePayload;
  readonly round: RoundSnapshot;
  readonly revealedSins: readonly RevealSin[];
  readonly user: UserSummary;
  readonly community: CommunitySummary;
  readonly archive: readonly ArchiveIssueSummary[];
  readonly coachTargetId?: string | null | undefined;
  readonly tomorrowHook: string;
}

export interface TapRequest {
  readonly day: number;
  readonly targetId: string;
  readonly nodeLabel?: string | undefined;
  readonly elapsedMs: number;
  readonly practice?: boolean | undefined;
}

export interface TapResponse {
  readonly type: 'tap';
  readonly outcome: 'hit' | 'duplicate' | 'miss';
  readonly targetId: string;
  readonly sin: RevealSin | null;
  readonly decoyHint: string | null;
  readonly round: RoundSnapshot;
  readonly completed: boolean;
  readonly saved?: boolean | undefined;
  readonly revealedSins: readonly RevealSin[];
  readonly user: UserSummary;
  readonly community: CommunitySummary;
}

export interface FinishRequest {
  readonly day: number;
  readonly reason: 'give-up' | 'complete';
  readonly elapsedMs: number;
  readonly practice?: boolean | undefined;
}

export interface FinishResponse {
  readonly type: 'finish';
  readonly round: RoundSnapshot;
  readonly saved?: boolean | undefined;
  readonly revealedSins: readonly RevealSin[];
  readonly user: UserSummary;
  readonly community: CommunitySummary;
}

export interface HintRequest {
  readonly day: number;
  readonly practice?: boolean | undefined;
}

export interface HintResponse {
  readonly type: 'hint';
  readonly targetId: string | null;
  readonly hintText: string | null;
  readonly round: RoundSnapshot;
}

export interface VoteRequest {
  readonly day: number;
  readonly sinId: string;
}

export interface VoteResponse {
  readonly type: 'vote';
  readonly day: number;
  readonly userVoteId: string;
  readonly votesBySin: Readonly<Record<string, number>>;
  readonly totalVotes: number;
}

export interface SubscribeResponse {
  readonly type: 'subscribe';
  readonly subscribed: boolean;
  readonly fallbackUrl?: string | undefined;
}

export interface FocusVoteRequest {
  readonly day: number;
  readonly focusId: CrowdFocusId;
}

export interface FocusVoteResponse {
  readonly type: 'focus-vote';
  readonly day: number;
  readonly tomorrowFocus: TomorrowCrowdFocusSummary;
}

export interface PeerPassDonateRequest {
  readonly day: number;
}

export interface PeerPassDonateResponse {
  readonly type: 'peer-pass-donate';
  readonly day: number;
  readonly donatedNow: boolean;
  readonly peerPassPool: number;
  readonly peerPassDonors: readonly string[];
  readonly userDonatedPeerPass: boolean;
}

export interface PeerPassUseRequest {
  readonly day: number;
  readonly practice?: boolean | undefined;
}

export interface PeerPassUseResponse {
  readonly type: 'peer-pass-use';
  readonly targetId: string;
  readonly hintText: string;
  readonly donorUsername: string | null;
  readonly round: RoundSnapshot;
  readonly peerPassPool: number;
}

export interface BlitzRoundDeal {
  readonly type: 'blitz-next';
  readonly token: string;
  readonly puzzle: PublicPuzzlePayload;
  readonly bestScore: number;
}

export interface BlitzTapRequest {
  readonly token: string;
  readonly targetId: string;
  readonly foundTargetIds: readonly string[];
  readonly strikes: number;
  readonly score: number;
}

export interface BlitzTapResponse {
  readonly type: 'blitz-tap';
  readonly outcome: 'hit' | 'duplicate' | 'miss';
  readonly targetId: string;
  readonly sin: RevealSin | null;
  readonly decoyHint: string | null;
  readonly screenCompleted: boolean;
  readonly gameOver: boolean;
  readonly nextScore: number;
  readonly nextStrikes: number;
  readonly bestScore: number;
  readonly revealedSins: readonly RevealSin[];
}

export type ApiErrorCode =
  | 'BAD_REQUEST'
  | 'INVALID_DAY'
  | 'ROUND_LOCKED'
  | 'UNAUTHORIZED'
  | 'RATE_LIMITED'
  | 'NOT_IMPLEMENTED'
  | 'INTERNAL';

export interface ApiErrorResponse {
  readonly type: 'error';
  readonly code: ApiErrorCode;
  readonly message: string;
}
