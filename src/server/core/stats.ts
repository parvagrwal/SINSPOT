import type {
  ActiveCrowdFocusSummary,
  CommunitySummary,
  LeaderEntry,
  TomorrowCrowdFocusSummary,
} from '../../shared/api';
import {
  ARCHIVE_LIMIT,
  COMMUNITY_MIN_PLAYS,
  CROWD_FOCUS_BY_ID,
  CROWD_FOCUS_OPTIONS,
  LEADERBOARD_LIMIT,
  LEADERS_MIN_ENTRIES,
  MAX_STREAK_SHIELDS,
  MIN_CROWD_FOCUS_DAY,
  STREAK_SHIELD_UNLOCK_STREAK,
  type CrowdFocusId,
} from '../../shared/config';
import type { GeneratedPuzzle } from './generator';
import type { RedditApi } from './reddit';
import { isLeaderboardTimingEligible, isTerminalStatus } from './session';
import {
  DAY_STATS_TTL_SECONDS,
  loadDayStats,
  loadUserRecord,
  REDIS_KEYS,
  saveSession,
  saveUserRecord,
  type Kv,
  type StoredSession,
  type StoredUserRecord,
} from './store';

export interface StreakTransitionResult {
  readonly record: StoredUserRecord;
  readonly updated: boolean;
}

/**
 * Compute updated streak, best streak, last qualifying day, play count, and sweep count.
 * Requires a non-practice finished round with at least 1 sin found; replays on the same
 * or earlier issue day never double-count.
 */
export function applyCompletedRoundToUser(
  record: StoredUserRecord,
  params: {
    readonly day: number;
    readonly session: StoredSession;
    readonly isPractice: boolean;
    readonly archetypeId?: string | undefined;
  },
): StreakTransitionResult {
  if (!isTerminalStatus(params.session.status)) {
    return { record, updated: false };
  }
  if (params.session.foundSinIds.length < 1) {
    return { record, updated: false };
  }

  const prevStamps = record.unlockedArchetypes ?? [];
  const nextStamps =
    params.archetypeId && !prevStamps.includes(params.archetypeId)
      ? [...prevStamps, params.archetypeId]
      : prevStamps;
  const stampAdded = nextStamps.length > prevStamps.length;

  if (params.isPractice) {
    if (!stampAdded) {
      return { record, updated: false };
    }
    return {
      updated: true,
      record: {
        ...record,
        unlockedArchetypes: nextStamps,
      },
    };
  }

  if (record.lastDay !== null && params.day <= record.lastDay) {
    if (!stampAdded) {
      return { record, updated: false };
    }
    return {
      updated: true,
      record: {
        ...record,
        unlockedArchetypes: nextStamps,
      },
    };
  }

  const gap = record.lastDay === null ? 0 : params.day - record.lastDay;
  const heldShields = Math.max(0, record.streakShields ?? 0);
  let nextStreak = 1;
  let nextShields = heldShields;
  let shieldConsumed = false;

  if (record.lastDay !== null) {
    if (gap === 1) {
      nextStreak = record.streak + 1;
    } else if (gap === 2 && heldShields >= 1) {
      nextStreak = record.streak + 1;
      nextShields = Math.max(0, heldShields - 1);
      shieldConsumed = true;
    }
  }

  if (!shieldConsumed && nextStreak >= STREAK_SHIELD_UNLOCK_STREAK) {
    nextShields = Math.min(MAX_STREAK_SHIELDS, Math.max(nextShields, 1));
  }

  const nextBest = Math.max(record.bestStreak, nextStreak);
  const nextSweeps = record.sweeps + (params.session.status === 'clean-sweep' ? 1 : 0);

  return {
    updated: true,
    record: {
      ...record,
      streak: nextStreak,
      bestStreak: nextBest,
      lastDay: params.day,
      plays: record.plays + 1,
      sweeps: nextSweeps,
      subscribed: record.subscribed,
      streakShields: nextShields,
      shieldSavedDay: shieldConsumed ? params.day : record.shieldSavedDay ?? null,
      unlockedArchetypes: nextStamps,
    },
  };
}

/**
 * Record an authenticated clean sweep in the daily fastest-sweep zset.
 * Stores strictly userId (`t2_...`) and elapsedMs — never usernames.
 */
export async function recordDaySweepLeader(
  kv: Kv,
  options: {
    readonly day: number;
    readonly userId: string | null;
    readonly session: StoredSession;
    readonly isPractice: boolean;
    readonly sinCount?: number | undefined;
    readonly nowMs?: number | undefined;
  },
): Promise<boolean> {
  if (
    options.isPractice ||
    !options.userId ||
    options.session.status !== 'clean-sweep'
  ) {
    return false;
  }

  const effectiveNow = options.nowMs ?? options.session.finishedAtMs ?? Date.now();
  if (!isLeaderboardTimingEligible(options.session, options.sinCount ?? 3, effectiveNow)) {
    return false;
  }

  try {
    const lbKey = REDIS_KEYS.dayLeaders(options.day);
    const elapsedMs = Math.max(0, Math.round(options.session.elapsedMs));
    await kv.zAdd(lbKey, options.userId, elapsedMs);
    await kv.expire(lbKey, DAY_STATS_TTL_SECONDS);
    return true;
  } catch (error) {
    console.error('[stats] Failed to record clean-sweep leaderboard entry:', error);
    return false;
  }
}

/**
 * Resolve top-3 fastest clean sweeps for `day` with usernames resolved live from Reddit.
 * Hidden (`[]`) whenever fewer than `LEADERS_MIN_ENTRIES` (3) resolved clean sweeps exist.
 */
export async function resolveTopCleanSweepLeaders(
  kv: Kv,
  puzzle: GeneratedPuzzle,
  options?: {
    readonly redditApi?: RedditApi | undefined;
    readonly currentUserId?: string | null | undefined;
    readonly currentUsername?: string | null | undefined;
  },
): Promise<LeaderEntry[]> {
  let members;
  try {
    members = await kv.zRange(
      REDIS_KEYS.dayLeaders(puzzle.day),
      0,
      LEADERBOARD_LIMIT - 1,
      { by: 'rank' },
    );
  } catch {
    return [];
  }

  if (members.length < LEADERS_MIN_ENTRIES) {
    return [];
  }

  const resolved: Array<{
    readonly memberId: string;
    readonly username: string;
    readonly elapsedMs: number;
  }> = [];

  for (const m of members) {
    let username: string | null = null;
    if (options?.currentUserId && m.member === options.currentUserId && options.currentUsername) {
      username = options.currentUsername;
    } else if (options?.redditApi) {
      try {
        const profile = await options.redditApi.getUserById(m.member);
        username = profile?.username ?? null;
      } catch {
        username = null;
      }
    }
    if (!username) continue;
    resolved.push({
      memberId: m.member,
      username,
      elapsedMs: Math.max(0, Math.round(m.score)),
    });
    if (resolved.length >= LEADERS_MIN_ENTRIES) {
      break;
    }
  }

  if (resolved.length < LEADERS_MIN_ENTRIES) {
    return [];
  }

  return resolved.slice(0, LEADERS_MIN_ENTRIES).map((entry, idx) => ({
    rank: idx + 1,
    username: entry.username,
    score: entry.elapsedMs,
    foundCount: puzzle.sinCount,
    totalSins: puzzle.sinCount,
    strikes: 0,
    elapsedMs: entry.elapsedMs,
    isCurrentUser: Boolean(options?.currentUserId && entry.memberId === options.currentUserId),
  }));
}

export interface CastVoteResult {
  readonly userVoteId: string;
  readonly recordedNewVote: boolean;
  readonly votesBySin: Readonly<Record<string, number>>;
  readonly totalVotes: number;
}

/**
 * Cast at most 1 vote per day per voter using `hSetNX`, then return updated vote tallies.
 */
export async function castWorstSinVote(
  kv: Kv,
  options: {
    readonly day: number;
    readonly sinId: string;
    readonly voterKey: string;
  },
): Promise<CastVoteResult> {
  const userVoteKey = REDIS_KEYS.dayUserVote(options.day);
  const voteKey = REDIS_KEYS.dayVote(options.day);

  const firstVote = await kv.hSetNX(userVoteKey, options.voterKey, options.sinId);
  await kv.expire(userVoteKey, DAY_STATS_TTL_SECONDS);

  let effectiveVoteId = options.sinId;
  if (firstVote) {
    await kv.hIncrBy(voteKey, options.sinId, 1);
    await kv.expire(voteKey, DAY_STATS_TTL_SECONDS);
  } else {
    effectiveVoteId = (await kv.hGet(userVoteKey, options.voterKey)) ?? options.sinId;
  }

  const rawVotes = await kv.hGetAll(voteKey);
  const votesBySin: Record<string, number> = {};
  let totalVotes = 0;
  for (const [k, v] of Object.entries(rawVotes)) {
    const parsed = Number.parseInt(v, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      votesBySin[k] = parsed;
      totalVotes += parsed;
    }
  }

  return {
    userVoteId: effectiveVoteId,
    recordedNewVote: firstVote,
    votesBySin,
    totalVotes,
  };
}

function emptyFocusVotesMap(): Record<CrowdFocusId, number> {
  return {
    'typography-contrast': 0,
    'targets-layout': 0,
    'strict-two-strikes': 0,
  };
}

function parseFocusTallies(raw: Readonly<Record<string, string>>): {
  readonly votesByFocus: Readonly<Record<CrowdFocusId, number>>;
  readonly totalVotes: number;
} {
  const votesByFocus = emptyFocusVotesMap();
  let totalVotes = 0;
  for (const option of CROWD_FOCUS_OPTIONS) {
    const parsed = Number.parseInt(raw[option.id] ?? '0', 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      votesByFocus[option.id] = parsed;
      totalVotes += parsed;
    }
  }
  return { votesByFocus, totalVotes };
}

function isCrowdFocusId(value: string | null | undefined): value is CrowdFocusId {
  return (
    value === 'typography-contrast' ||
    value === 'targets-layout' ||
    value === 'strict-two-strikes'
  );
}

/**
 * Load today's Crowd Focus tallies for tomorrow's issue (`day + 1`) and the voter's choice.
 */
export async function loadTomorrowFocusSummary(
  kv: Kv,
  day: number,
  voterKey: string | null,
): Promise<TomorrowCrowdFocusSummary> {
  const [rawVotes, rawUserVote] = await Promise.all([
    kv.hGetAll(REDIS_KEYS.dayFocusVote(day)),
    voterKey ? kv.hGet(REDIS_KEYS.dayUserFocusVote(day), voterKey) : Promise.resolve(null),
  ]);
  const { votesByFocus, totalVotes } = parseFocusTallies(rawVotes);
  return {
    votesByFocus,
    totalVotes,
    userFocusVoteId: isCrowdFocusId(rawUserVote) ? rawUserVote : null,
  };
}

/**
 * Cast at most 1 Crowd Focus modifier vote per player per day using `hSetNX` (shapes `day + 1`).
 */
export async function castCrowdFocusVote(
  kv: Kv,
  options: {
    readonly day: number;
    readonly focusId: CrowdFocusId;
    readonly voterKey: string;
  },
): Promise<TomorrowCrowdFocusSummary> {
  const userKey = REDIS_KEYS.dayUserFocusVote(options.day);
  const tallyKey = REDIS_KEYS.dayFocusVote(options.day);
  const firstVote = await kv.hSetNX(userKey, options.voterKey, options.focusId);
  await kv.expire(userKey, DAY_STATS_TTL_SECONDS);

  if (firstVote) {
    await kv.hIncrBy(tallyKey, options.focusId, 1);
    await kv.expire(tallyKey, DAY_STATS_TTL_SECONDS);
  }
  return loadTomorrowFocusSummary(kv, options.day, options.voterKey);
}

/**
 * Resolve yesterday's (`day - 1`) winning Crowd Focus modifier active for `day` (`day >= MIN_CROWD_FOCUS_DAY`).
 */
export async function resolveActiveCrowdFocusForDay(
  kv: Kv,
  day: number,
): Promise<ActiveCrowdFocusSummary | null> {
  if (day < MIN_CROWD_FOCUS_DAY) {
    return null;
  }
  try {
    const rawVotes = await kv.hGetAll(REDIS_KEYS.dayFocusVote(day - 1));
    const { votesByFocus, totalVotes } = parseFocusTallies(rawVotes);
    if (totalVotes <= 0) {
      return null;
    }
    let winner = CROWD_FOCUS_OPTIONS[0]!.id;
    let bestCount = -1;
    for (const opt of CROWD_FOCUS_OPTIONS) {
      const count = votesByFocus[opt.id];
      if (count > bestCount) {
        bestCount = count;
        winner = opt.id;
      }
    }
    if (bestCount <= 0) return null;
    const optMeta = CROWD_FOCUS_BY_ID[winner];
    return {
      id: winner,
      label: optMeta.label,
      shortLabel: optMeta.shortLabel,
      pct: Math.round((bestCount / totalVotes) * 100),
      totalVotes,
    };
  } catch {
    return null;
  }
}

async function resolveDonorUsernamesLive(
  donorIds: readonly string[],
  redditApi?: RedditApi,
  currentUserId?: string | null,
  currentUsername?: string | null,
): Promise<string[]> {
  if (donorIds.length === 0) return [];
  const slice = donorIds.slice(-3).reverse();
  const names: string[] = [];
  for (const uid of slice) {
    if (currentUserId && uid === currentUserId && currentUsername) {
      names.push(currentUsername);
      continue;
    }
    if (redditApi) {
      try {
        const profile = await redditApi.getUserById(uid);
        if (profile?.username) {
          names.push(profile.username);
        }
      } catch {
        // Ignore unavailable donor lookup
      }
    }
  }
  return names;
}

export async function loadPeerPassSummary(
  kv: Kv,
  day: number,
  options?: {
    readonly redditApi?: RedditApi | undefined;
    readonly currentUserId?: string | null | undefined;
    readonly currentUsername?: string | null | undefined;
  },
): Promise<{
  readonly pool: number;
  readonly donors: readonly string[];
  readonly userDonated: boolean;
}> {
  const [rawPool, donorsHash] = await Promise.all([
    kv.get(REDIS_KEYS.dayPeerPool(day)),
    kv.hGetAll(REDIS_KEYS.dayPeerDonors(day)),
  ]);
  const pool = Math.max(0, Number.parseInt(rawPool ?? '0', 10) || 0);
  const donorIds = Object.keys(donorsHash);
  const userDonated = Boolean(options?.currentUserId && donorsHash[options.currentUserId]);
  const donors = await resolveDonorUsernamesLive(
    donorIds,
    options?.redditApi,
    options?.currentUserId,
    options?.currentUsername,
  );
  return { pool, donors, userDonated };
}

async function resolvePracticePeerPoolSummary(
  kv: Kv,
  primaryDay: number,
  fallbackDay: number | undefined,
  options?: {
    readonly redditApi?: RedditApi | undefined;
    readonly currentUserId?: string | null | undefined;
    readonly currentUsername?: string | null | undefined;
  },
): Promise<{
  readonly pool: number;
  readonly donors: readonly string[];
  readonly userDonated: boolean;
  readonly resolvedDay: number;
}> {
  const summary = await loadPeerPassSummary(kv, primaryDay, options).catch((error) => {
    console.warn('[stats] Peer Pass primary summary failed:', error);
    return { pool: 0, donors: [] as readonly string[], userDonated: false };
  });
  if (summary.pool > 0 || fallbackDay === undefined) {
    return { ...summary, resolvedDay: primaryDay };
  }

  const minDay = Math.max(0, fallbackDay - (ARCHIVE_LIMIT - 1));
  const candidateDays: number[] = [];
  for (let d = fallbackDay; d >= minDay; d -= 1) {
    if (d !== primaryDay) candidateDays.push(d);
  }
  for (const d of candidateDays) {
    const candidate = await loadPeerPassSummary(kv, d, options).catch((error) => {
      console.warn(`[stats] Peer Pass fallback lookup failed (day=${d}):`, error);
      return null;
    });
    if (candidate && candidate.pool > 0) {
      return { ...candidate, resolvedDay: d };
    }
  }
  return { ...summary, resolvedDay: primaryDay };
}

/**
 * Donate 1 Peer Pass into today's rescue pool after earning a Clean Sweep (`hSetNX` 1 per user/day).
 */
export async function donatePeerPassToPool(
  kv: Kv,
  redditApi: RedditApi,
  options: {
    readonly day: number;
    readonly userId: string;
    readonly username: string;
    readonly nowMs: number;
  },
): Promise<{
  readonly donatedNow: boolean;
  readonly peerPassPool: number;
  readonly peerPassDonors: readonly string[];
}> {
  const donorsKey = REDIS_KEYS.dayPeerDonors(options.day);
  const poolKey = REDIS_KEYS.dayPeerPool(options.day);
  const donatedNow = await kv.hSetNX(donorsKey, options.userId, String(options.nowMs));
  await kv.expire(donorsKey, DAY_STATS_TTL_SECONDS);

  if (donatedNow) {
    await kv.incrBy(poolKey, 1);
    await kv.expire(poolKey, DAY_STATS_TTL_SECONDS);
  }

  const summary = await loadPeerPassSummary(kv, options.day, {
    redditApi,
    currentUserId: options.userId,
    currentUsername: options.username,
  });
  return {
    donatedNow,
    peerPassPool: summary.pool,
    peerPassDonors: summary.donors,
  };
}

/**
 * Consume 1 Peer Pass from today's rescue pool on behalf of `actorId`, returning live donor username.
 */
export async function consumePeerPassFromPool(
  kv: Kv,
  redditApi: RedditApi,
  options: {
    readonly day: number;
    readonly actorId: string;
    readonly currentUserId?: string | null | undefined;
    readonly currentUsername?: string | null | undefined;
    readonly practice?: boolean | undefined;
    readonly fallbackDay?: number | undefined;
  },
): Promise<{
  readonly ok: boolean;
  readonly donorUsername: string | null;
  readonly peerPassPool: number;
}> {
  if (options.practice) {
    const summary = await resolvePracticePeerPoolSummary(
      kv,
      options.day,
      options.fallbackDay,
      {
        redditApi,
        currentUserId: options.currentUserId,
        currentUsername: options.currentUsername,
      },
    );
    if (summary.pool <= 0) {
      return { ok: false, donorUsername: null, peerPassPool: 0 };
    }
    const donorUsername =
      summary.donors.find((name) => name !== options.currentUsername) ??
      summary.donors[0] ??
      null;
    return {
      ok: true,
      donorUsername,
      peerPassPool: summary.pool,
    };
  }

  const poolKey = REDIS_KEYS.dayPeerPool(options.day);
  const usedKey = REDIS_KEYS.dayPeerUsed(options.day);
  const currentPool = Math.max(0, Number.parseInt((await kv.get(poolKey)) ?? '0', 10) || 0);
  if (currentPool <= 0) {
    return { ok: false, donorUsername: null, peerPassPool: 0 };
  }

  const firstUse = await kv.hSetNX(usedKey, options.actorId, '1');
  await kv.expire(usedKey, DAY_STATS_TTL_SECONDS);
  if (!firstUse) {
    return { ok: false, donorUsername: null, peerPassPool: currentPool };
  }

  const nextPool = await kv.incrBy(poolKey, -1);
  if (nextPool < 0) {
    await kv.incrBy(poolKey, 1);
    await kv.hDel(usedKey, options.actorId);
    return { ok: false, donorUsername: null, peerPassPool: 0 };
  }

  const donorsHash = await kv.hGetAll(REDIS_KEYS.dayPeerDonors(options.day));
  const donorIds = Object.keys(donorsHash);
  const preferredId =
    donorIds.find((id) => id !== options.currentUserId) ?? donorIds[donorIds.length - 1] ?? null;
  let donorUsername: string | null = null;
  if (preferredId) {
    const names = await resolveDonorUsernamesLive(
      [preferredId],
      redditApi,
      options.currentUserId,
      options.currentUsername,
    );
    donorUsername = names[0] ?? null;
  }

  return {
    ok: true,
    donorUsername,
    peerPassPool: Math.max(0, nextPool),
  };
}

/**
 * Record anonymous per-day community counters (`plays`, `sumFound`, `sumElapsedMs`, `sweeps`,
 * and per-sin miss tallies) when a non-practice round finishes cleanly.
 */
export async function recordDayCommunityStats(
  kv: Kv,
  options: {
    readonly day: number;
    readonly puzzle: GeneratedPuzzle;
    readonly session: StoredSession;
    readonly isPractice: boolean;
    readonly persistActorId?: string | null | undefined;
  },
): Promise<boolean> {
  if (options.isPractice || !isTerminalStatus(options.session.status)) {
    return false;
  }

  try {
    if (options.persistActorId) {
      const countedKey = REDIS_KEYS.dayCounted(options.day);
      const firstCount = await kv.hSetNX(countedKey, options.persistActorId, '1');
      await kv.expire(countedKey, DAY_STATS_TTL_SECONDS);
      if (!firstCount) {
        return false;
      }
    }

    const statsKey = REDIS_KEYS.dayStats(options.day);
    const missKey = REDIS_KEYS.dayMiss(options.day);
    const foundSet = new Set(options.session.foundSinIds);
    const foundCount = options.session.foundSinIds.length;
    const elapsedMs = Math.max(0, Math.round(options.session.elapsedMs));
    const sweepDelta = options.session.status === 'clean-sweep' ? 1 : 0;

    await Promise.all([
      kv.hIncrBy(statsKey, 'plays', 1),
      kv.hIncrBy(statsKey, 'sumFound', foundCount),
      kv.hIncrBy(statsKey, 'sumElapsedMs', elapsedMs),
      ...(sweepDelta > 0 ? [kv.hIncrBy(statsKey, 'sweeps', sweepDelta)] : []),
      ...options.puzzle.sins
        .filter((sin) => !foundSet.has(sin.id))
        .map((sin) => kv.hIncrBy(missKey, sin.id, 1)),
    ]);

    await Promise.all([
      kv.expire(statsKey, DAY_STATS_TTL_SECONDS),
      kv.expire(missKey, DAY_STATS_TTL_SECONDS),
    ]);
    return true;
  } catch (error) {
    console.error('[stats] Failed to record daily community aggregates:', error);
    return false;
  }
}

/**
 * Build anonymous daily `CommunitySummary` with benchmark stats hidden below `COMMUNITY_MIN_PLAYS` (3)
 * and clean-sweep leaders hidden below `LEADERS_MIN_ENTRIES` (3).
 */
export async function computeCommunitySummary(
  kv: Kv,
  puzzle: GeneratedPuzzle,
  voterKey: string | null,
  leaderOptions?: {
    readonly redditApi?: RedditApi | undefined;
    readonly currentUserId?: string | null | undefined;
    readonly currentUsername?: string | null | undefined;
    readonly practiceFallbackDay?: number | undefined;
  },
): Promise<CommunitySummary> {
  let stats = {
    plays: 0,
    sumFound: 0,
    sumElapsedMs: 0,
    sweeps: 0,
    missBySin: {} as Record<string, number>,
    votesBySin: {} as Record<string, number>,
  };
  let userVoteId: string | null = null;
  let leaders: LeaderEntry[] = [];
  let activeFocus: ActiveCrowdFocusSummary | null = null;
  let tomorrowFocus: TomorrowCrowdFocusSummary | undefined;
  let peerPassPool = 0;
  let peerPassDonors: readonly string[] = [];
  let userDonatedPeerPass = false;

  try {
    const [loadedStats, loadedVote, loadedLeaders, loadedActiveFocus, loadedTomorrowFocus, peerSummary] =
      await Promise.all([
        loadDayStats(kv, puzzle.day),
        voterKey ? kv.hGet(REDIS_KEYS.dayUserVote(puzzle.day), voterKey) : Promise.resolve(null),
        resolveTopCleanSweepLeaders(kv, puzzle, leaderOptions),
        resolveActiveCrowdFocusForDay(kv, puzzle.day),
        loadTomorrowFocusSummary(kv, puzzle.day, voterKey).catch(() => undefined),
        loadPeerPassSummary(kv, puzzle.day, leaderOptions).catch(() => ({
          pool: 0,
          donors: [],
          userDonated: false,
        })),
      ]);
    stats = loadedStats;
    userVoteId = loadedVote;
    leaders = loadedLeaders;
    activeFocus = loadedActiveFocus;
    tomorrowFocus = loadedTomorrowFocus;
    let effectivePeerSummary = peerSummary;
    if (
      effectivePeerSummary.pool <= 0 &&
      leaderOptions?.practiceFallbackDay !== undefined
    ) {
      effectivePeerSummary = await resolvePracticePeerPoolSummary(
        kv,
        puzzle.day,
        leaderOptions.practiceFallbackDay,
        leaderOptions,
      );
    }
    peerPassPool = effectivePeerSummary.pool;
    peerPassDonors = effectivePeerSummary.donors;
    userDonatedPeerPass = effectivePeerSummary.userDonated;
  } catch (error) {
    console.error('[stats] Failed to compute community summary:', error);
  }

  const crowdAndPeerExtras = {
    ...(activeFocus ? { activeFocus } : {}),
    ...(tomorrowFocus ? { tomorrowFocus } : {}),
    ...(peerPassPool > 0 ? { peerPassPool } : {}),
    ...(peerPassDonors.length > 0 ? { peerPassDonors } : {}),
    ...(userDonatedPeerPass ? { userDonatedPeerPass: true } : {}),
  };

  let totalVotes = 0;
  for (const v of Object.values(stats.votesBySin)) {
    totalVotes += v;
  }

  if (stats.plays < COMMUNITY_MIN_PLAYS) {
    return {
      plays: stats.plays,
      minPlaysForBenchmark: COMMUNITY_MIN_PLAYS,
      avgFound: 0,
      winRate: 0,
      avgElapsedMs: 0,
      mostMissedSinId: null,
      mostMissedTitle: null,
      mostMissedPct: null,
      votesBySin: stats.votesBySin,
      totalVotes,
      userVoteId,
      leaders,
      ...crowdAndPeerExtras,
    };
  }

  let mostMissedSinId: string | null = null;
  let mostMissedTitle: string | null = null;
  let mostMissedPct: number | null = null;
  let highestMiss = 0;

  for (const sin of puzzle.sins) {
    const misses = stats.missBySin[sin.id] ?? 0;
    if (misses > highestMiss) {
      highestMiss = misses;
      mostMissedSinId = sin.id;
      mostMissedTitle = sin.title;
    }
  }
  if (highestMiss > 0) {
    mostMissedPct = Math.round((highestMiss / stats.plays) * 100);
  }

  return {
    plays: stats.plays,
    minPlaysForBenchmark: COMMUNITY_MIN_PLAYS,
    avgFound: Number((stats.sumFound / stats.plays).toFixed(2)),
    winRate: Math.round((stats.sweeps / stats.plays) * 100),
    avgElapsedMs: Math.round(stats.sumElapsedMs / stats.plays),
    mostMissedSinId,
    mostMissedTitle,
    mostMissedPct,
    votesBySin: stats.votesBySin,
    totalVotes,
    userVoteId,
    leaders,
    ...crowdAndPeerExtras,
  };
}

export interface PersistRoundCompletionOptions {
  readonly persistActorId: string | null;
  readonly userId: string | null;
  readonly day: number;
  readonly puzzle?: GeneratedPuzzle | undefined;
  readonly session: StoredSession;
  readonly isPractice: boolean;
  readonly nowMs?: number | undefined;
}

export interface PersistRoundCompletionResult {
  readonly saved: boolean;
  readonly userRecord: StoredUserRecord | null;
}

/**
 * Persist completed session, anonymous daily aggregates, clean-sweep leader zset, and
 * authenticated 180-day streak record. Degrades cleanly to `saved: false` on Redis write failure.
 */
export async function persistRoundCompletion(
  kv: Kv,
  options: PersistRoundCompletionOptions,
): Promise<PersistRoundCompletionResult> {
  let saved = true;

  if (options.persistActorId) {
    try {
      await saveSession(kv, options.persistActorId, options.session, options.isPractice);
    } catch (error) {
      console.error('[stats] Failed to save completed session:', error);
      saved = false;
    }
  } else {
    saved = false;
  }

  if (options.puzzle && !options.isPractice) {
    await Promise.all([
      recordDayCommunityStats(kv, {
        day: options.day,
        puzzle: options.puzzle,
        session: options.session,
        isPractice: options.isPractice,
        persistActorId: options.persistActorId,
      }),
      recordDaySweepLeader(kv, {
        day: options.day,
        userId: options.userId,
        session: options.session,
        isPractice: options.isPractice,
        sinCount: options.puzzle.sinCount,
        nowMs: options.nowMs,
      }),
    ]);
  }

  if (!options.userId) {
    return { saved, userRecord: null };
  }

  let currentRecord: StoredUserRecord;
  try {
    currentRecord = await loadUserRecord(kv, options.userId);
  } catch (error) {
    console.error('[stats] Failed to load user record for streak update:', error);
    return { saved: false, userRecord: null };
  }

  const transition = applyCompletedRoundToUser(currentRecord, {
    day: options.day,
    session: options.session,
    isPractice: options.isPractice,
    archetypeId: options.puzzle?.archetypeId,
  });

  if (!transition.updated) {
    return { saved, userRecord: currentRecord };
  }

  try {
    await saveUserRecord(kv, options.userId, transition.record);
    return { saved, userRecord: transition.record };
  } catch (error) {
    console.error('[stats] Failed to save streak record:', error);
    return { saved: false, userRecord: currentRecord };
  }
}
