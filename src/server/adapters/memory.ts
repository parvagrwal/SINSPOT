import type {
  Kv,
  KvSetOptions,
  KvZMember,
  KvZRangeOptions,
} from '../core/store';
import type {
  CreatedPost,
  RedditApi,
  RedditUserProfile,
  RequestContextInfo,
  SubmitCustomPostInput,
  SubmittedComment,
  SubscribeResult,
  UserFlairInfo,
} from '../core/reddit';
import type {
  JourneyReceiptStatus,
  TelemetryEndInput,
  TelemetryEventResult,
  TelemetryInteractionInput,
  TelemetryPort,
  TelemetryProgressInput,
  TelemetryStartResult,
} from '../core/telemetry';

interface MemoryEntry {
  kind: 'string' | 'hash' | 'zset';
  str?: string;
  hash?: Map<string, string>;
  zset?: Map<string, number>;
  expiresAtMs?: number;
}

/**
 * Deterministic in-memory `Kv` implementation for unit tests and offline verification.
 * Mirrors Devvit Redis semantics (TTL expiration, NX locks, hashes, zsets).
 */
export class MemoryKv implements Kv {
  private readonly store = new Map<string, MemoryEntry>();
  private readonly clock: () => number;

  constructor(nowMs: () => number = () => Date.now()) {
    this.clock = nowMs;
  }

  private getLiveEntry(key: string): MemoryEntry | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (entry.expiresAtMs !== undefined && this.clock() >= entry.expiresAtMs) {
      this.store.delete(key);
      return null;
    }
    return entry;
  }

  private ensureType<K extends MemoryEntry['kind']>(
    key: string,
    kind: K,
  ): MemoryEntry {
    const existing = this.getLiveEntry(key);
    if (existing) {
      if (existing.kind !== kind) {
        throw new Error(`WRONGTYPE: key "${key}" is ${existing.kind}, expected ${kind}`);
      }
      return existing;
    }
    const created: MemoryEntry =
      kind === 'string'
        ? { kind: 'string', str: '' }
        : kind === 'hash'
          ? { kind: 'hash', hash: new Map() }
          : { kind: 'zset', zset: new Map() };
    this.store.set(key, created);
    return created;
  }

  async get(key: string): Promise<string | null> {
    const entry = this.getLiveEntry(key);
    if (!entry) return null;
    if (entry.kind !== 'string') {
      throw new Error(`WRONGTYPE: key "${key}" is ${entry.kind}`);
    }
    return entry.str ?? null;
  }

  async set(key: string, value: string, options?: KvSetOptions): Promise<boolean> {
    const existing = this.getLiveEntry(key);
    if (options?.nx && existing !== null) {
      return false;
    }
    const expiresAtMs =
      options?.ttlSeconds !== undefined
        ? this.clock() + options.ttlSeconds * 1000
        : existing?.expiresAtMs;
    const entry: MemoryEntry = { kind: 'string', str: value };
    if (expiresAtMs !== undefined) {
      entry.expiresAtMs = expiresAtMs;
    }
    this.store.set(key, entry);
    return true;
  }

  async del(...keys: string[]): Promise<void> {
    for (const k of keys) {
      this.store.delete(k);
    }
  }

  async expire(key: string, ttlSeconds: number): Promise<void> {
    const entry = this.getLiveEntry(key);
    if (!entry) return;
    entry.expiresAtMs = this.clock() + ttlSeconds * 1000;
  }

  async incrBy(key: string, delta: number): Promise<number> {
    const existing = this.getLiveEntry(key);
    const cur = existing?.kind === 'string' ? Number(existing.str ?? '0') : 0;
    if (existing && existing.kind !== 'string') {
      throw new Error(`WRONGTYPE: key "${key}" is ${existing.kind}`);
    }
    const next = (Number.isFinite(cur) ? cur : 0) + Math.trunc(delta);
    const nextEntry: MemoryEntry = { kind: 'string', str: String(next) };
    if (existing?.expiresAtMs !== undefined) {
      nextEntry.expiresAtMs = existing.expiresAtMs;
    }
    this.store.set(key, nextEntry);
    return next;
  }

  async hGet(key: string, field: string): Promise<string | null> {
    const entry = this.getLiveEntry(key);
    if (!entry) return null;
    if (entry.kind !== 'hash' || !entry.hash) {
      throw new Error(`WRONGTYPE: key "${key}" is ${entry.kind}`);
    }
    return entry.hash.get(field) ?? null;
  }

  async hSet(key: string, fieldValues: Readonly<Record<string, string>>): Promise<number> {
    const entry = this.ensureType(key, 'hash');
    let added = 0;
    for (const [k, v] of Object.entries(fieldValues)) {
      if (!entry.hash!.has(k)) added += 1;
      entry.hash!.set(k, v);
    }
    return added;
  }

  async hSetNX(key: string, field: string, value: string): Promise<boolean> {
    const entry = this.ensureType(key, 'hash');
    if (entry.hash!.has(field)) return false;
    entry.hash!.set(field, value);
    return true;
  }

  async hDel(key: string, ...fields: string[]): Promise<number> {
    const entry = this.getLiveEntry(key);
    if (!entry || fields.length === 0) return 0;
    if (entry.kind !== 'hash' || !entry.hash) {
      throw new Error(`WRONGTYPE: key "${key}" is ${entry.kind}`);
    }
    let removed = 0;
    for (const f of fields) {
      if (entry.hash.delete(f)) removed += 1;
    }
    return removed;
  }

  async watchClaimHashField(key: string, field: string, value: string): Promise<boolean> {
    const entry = this.ensureType(key, 'hash');
    if (entry.hash!.has(field)) return false;
    entry.hash!.set(field, value);
    return true;
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    const entry = this.getLiveEntry(key);
    if (!entry) return {};
    if (entry.kind !== 'hash' || !entry.hash) {
      throw new Error(`WRONGTYPE: key "${key}" is ${entry.kind}`);
    }
    return Object.fromEntries(entry.hash.entries());
  }

  async hIncrBy(key: string, field: string, delta: number): Promise<number> {
    const entry = this.ensureType(key, 'hash');
    const cur = Number(entry.hash!.get(field) ?? '0');
    const next = (Number.isFinite(cur) ? cur : 0) + Math.trunc(delta);
    entry.hash!.set(field, String(next));
    return next;
  }

  async zAdd(key: string, member: string, score: number): Promise<number> {
    const entry = this.ensureType(key, 'zset');
    const existed = entry.zset!.has(member);
    entry.zset!.set(member, score);
    return existed ? 0 : 1;
  }

  async zRange(
    key: string,
    start: number,
    stop: number,
    options?: KvZRangeOptions,
  ): Promise<readonly KvZMember[]> {
    const entry = this.getLiveEntry(key);
    if (!entry) return [];
    if (entry.kind !== 'zset' || !entry.zset) {
      throw new Error(`WRONGTYPE: key "${key}" is ${entry.kind}`);
    }
    const sorted = Array.from(entry.zset.entries())
      .map(([member, score]) => ({ member, score }))
      .sort((a, b) =>
        a.score !== b.score
          ? a.score - b.score
          : a.member.localeCompare(b.member),
      );

    if (options?.reverse) {
      sorted.reverse();
    }

    if (options?.by === 'score') {
      return sorted.filter((item) => item.score >= start && item.score <= stop);
    }

    const len = sorted.length;
    if (len === 0) return [];
    const normStart = start < 0 ? Math.max(0, len + start) : start;
    const normStop = stop < 0 ? len + stop : stop;
    if (normStart > normStop || normStart >= len) return [];
    return sorted.slice(normStart, normStop + 1);
  }
}

export interface MemoryRedditConfig {
  context?: Partial<RequestContextInfo>;
  users?: Readonly<Record<string, RedditUserProfile>>;
  settings?: Readonly<Record<string, number>>;
  flairs?: Readonly<Record<string, UserFlairInfo>>;
  allowSubscribe?: boolean;
  allowDistinguish?: boolean;
}

/**
 * Deterministic in-memory `RedditApi` implementation for tests.
 */
export class MemoryRedditApi implements RedditApi {
  public readonly posts: CreatedPost[] = [];
  public readonly comments: Array<{ postId: string; id: string; text: string; sticky: boolean }> = [];
  public readonly setFlairCalls: Array<{ subredditName: string; username: string; text: string; cssClass?: string | undefined }> = [];

  private ctx: RequestContextInfo;
  private readonly users = new Map<string, RedditUserProfile>();
  private readonly settings = new Map<string, number>();
  private readonly flairs = new Map<string, UserFlairInfo>();
  private readonly allowSubscribe: boolean;
  private readonly allowDistinguish: boolean;
  private seq = 1;

  constructor(config: MemoryRedditConfig = {}) {
    const ctxOverride = config.context;
    this.ctx = {
      subredditName: ctxOverride?.subredditName ?? 'sinspot_dev',
      subredditId: ctxOverride?.subredditId ?? 't5_sinspot_dev',
      userId: ctxOverride && 'userId' in ctxOverride ? (ctxOverride.userId ?? null) : 't2_testuser',
      username:
        ctxOverride && 'username' in ctxOverride
          ? (ctxOverride.username ?? null)
          : 'test_auditor',
      snoovatar: ctxOverride?.snoovatar ?? null,
      postId: ctxOverride && 'postId' in ctxOverride ? (ctxOverride.postId ?? null) : 't3_testpost',
      postDataDay: ctxOverride?.postDataDay ?? null,
      loid: ctxOverride?.loid ?? null,
    };
    if (config.users) {
      for (const [id, profile] of Object.entries(config.users)) {
        this.users.set(id, profile);
      }
    }
    if (this.ctx.userId && this.ctx.username && !this.users.has(this.ctx.userId)) {
      this.users.set(this.ctx.userId, {
        id: this.ctx.userId,
        username: this.ctx.username,
        snoovatarUrl: this.ctx.snoovatar,
      });
    }
    if (config.settings) {
      for (const [k, v] of Object.entries(config.settings)) {
        this.settings.set(k, v);
      }
    }
    if (config.flairs) {
      for (const [u, f] of Object.entries(config.flairs)) {
        this.flairs.set(u, f);
      }
    }
    this.allowSubscribe = config.allowSubscribe ?? true;
    this.allowDistinguish = config.allowDistinguish ?? true;
  }

  setContext(patch: Partial<RequestContextInfo>): void {
    this.ctx = { ...this.ctx, ...patch };
  }

  getContext(): RequestContextInfo {
    return this.ctx;
  }

  async getCurrentUsername(): Promise<string | null> {
    return this.ctx.username;
  }

  async getUserById(userId: string): Promise<RedditUserProfile | null> {
    return this.users.get(userId) ?? null;
  }

  async getSnoovatarUrl(username: string): Promise<string | null> {
    for (const u of this.users.values()) {
      if (u.username === username) return u.snoovatarUrl;
    }
    return null;
  }

  async getSettingNumber(name: string, fallback = 0): Promise<number> {
    return this.settings.get(name) ?? fallback;
  }

  async submitCustomPost(opts: SubmitCustomPostInput): Promise<CreatedPost> {
    const id = `t3_mem${this.seq++}`;
    const permalink = `/r/${opts.subredditName}/comments/${id.replace('t3_', '')}/`;
    const created: CreatedPost = {
      id,
      permalink,
      url: `https://reddit.com${permalink}`,
    };
    this.posts.push(created);
    return created;
  }

  async getPostPermalink(postId: string): Promise<string | null> {
    const found = this.posts.find((p) => p.id === postId);
    if (found) return found.permalink;
    return `/r/${this.ctx.subredditName}/comments/${postId.replace('t3_', '')}/`;
  }

  async submitAppComment(postId: string, text: string): Promise<SubmittedComment | null> {
    const id = `t1_mem${this.seq++}`;
    this.comments.push({ postId, id, text, sticky: false });
    return { id };
  }

  async distinguishComment(commentId: string, sticky: boolean): Promise<boolean> {
    if (!this.allowDistinguish) return false;
    const comment = this.comments.find((c) => c.id === commentId);
    if (comment) {
      comment.sticky = sticky;
      return true;
    }
    return false;
  }

  async subscribeCurrentSubreddit(): Promise<SubscribeResult> {
    if (this.allowSubscribe) {
      return { subscribed: true };
    }
    return {
      subscribed: false,
      fallbackUrl: `https://www.reddit.com/r/${encodeURIComponent(this.ctx.subredditName)}/`,
    };
  }

  async getUserFlair(_subredditName: string, username: string): Promise<UserFlairInfo | null> {
    return this.flairs.get(username) ?? null;
  }

  async setUserFlair(opts: {
    readonly subredditName: string;
    readonly username: string;
    readonly text: string;
    readonly cssClass?: string | undefined;
  }): Promise<boolean> {
    this.setFlairCalls.push(opts);
    this.flairs.set(opts.username, {
      text: opts.text,
      cssClass: opts.cssClass ?? null,
    });
    return true;
  }
}

export type RecordedTelemetryEvent =
  | { readonly kind: 'appReady' }
  | { readonly kind: 'startJourney'; readonly journeyId: string }
  | {
      readonly kind: 'progress';
      readonly journeyId: string;
      readonly progress: number;
      readonly action?: string | undefined;
      readonly actionDetails?: string | undefined;
    }
  | {
      readonly kind: 'interaction';
      readonly journeyId?: string | undefined;
      readonly action: string;
      readonly actionDetails?: string | undefined;
    }
  | {
      readonly kind: 'endJourney';
      readonly journeyId: string;
      readonly complete: boolean;
      readonly win?: boolean | undefined;
      readonly score?: number | undefined;
    };

/**
 * Deterministic in-memory `TelemetryPort` for testing Devvit Journeys funnels.
 */
export class MemoryTelemetryPort implements TelemetryPort {
  public readonly events: RecordedTelemetryEvent[] = [];
  private seq = 1;
  private status: JourneyReceiptStatus;
  private shouldNotifyClient: boolean;

  constructor(options?: {
    readonly receiptStatus?: JourneyReceiptStatus | undefined;
    readonly shouldNotifyClient?: boolean | undefined;
  }) {
    this.status = options?.receiptStatus ?? 'JOURNEY_RECEIPT_VALID';
    this.shouldNotifyClient = options?.shouldNotifyClient ?? true;
  }

  setReceiptStatus(status: JourneyReceiptStatus, shouldNotifyClient: boolean = status === 'JOURNEY_RECEIPT_VALID'): void {
    this.status = status;
    this.shouldNotifyClient = shouldNotifyClient;
  }

  private receipt() {
    return {
      status: this.status,
      message:
        this.status === 'JOURNEY_RECEIPT_VALID'
          ? 'Valid telemetry event.'
          : `Simulated receipt status: ${this.status}`,
    };
  }

  async appReady(): Promise<TelemetryEventResult> {
    this.events.push({ kind: 'appReady' });
    return { receipt: this.receipt() };
  }

  async startJourney(): Promise<TelemetryStartResult> {
    const journeyId = `journey_mem_${this.seq++}`;
    this.events.push({ kind: 'startJourney', journeyId });
    return { journeyId, receipt: this.receipt() };
  }

  async journeyProgress(input: TelemetryProgressInput): Promise<TelemetryEventResult> {
    this.events.push({
      kind: 'progress',
      journeyId: input.journeyId,
      progress: input.progress,
      action: input.action,
      actionDetails: input.actionDetails,
    });
    return { receipt: this.receipt(), shouldNotifyClient: this.shouldNotifyClient };
  }

  async journeyInteraction(input: TelemetryInteractionInput): Promise<TelemetryEventResult> {
    this.events.push({
      kind: 'interaction',
      journeyId: input.journeyId,
      action: input.action,
      actionDetails: input.actionDetails,
    });
    return { receipt: this.receipt() };
  }

  async endJourney(input: TelemetryEndInput): Promise<TelemetryEventResult> {
    this.events.push({
      kind: 'endJourney',
      journeyId: input.journeyId,
      complete: input.complete,
      win: input.game?.win,
      score: input.game?.score,
    });
    return { receipt: this.receipt(), shouldNotifyClient: this.shouldNotifyClient };
  }
}
