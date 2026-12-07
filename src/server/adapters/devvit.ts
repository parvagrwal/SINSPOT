import { JourneyReceiptStatus as ProtoJourneyReceiptStatus } from '@devvit/protos/json/devvit/plugin/telemetry/telemetry.js';
import { WebViewUserProgressEffect_State } from '@devvit/protos/json/devvit/ui/effects/web_view/v1alpha/user_progress.js';
import {
  TelemetryPluginDefinition,
  type TelemetryPlugin,
} from '@devvit/protos/types/devvit/plugin/telemetry/telemetry.js';
import { getDevvitConfig } from '@devvit/shared-types/server/get-devvit-config.js';
import { userProgressStateHeader } from '@devvit/shared-types/user-progress.js';
import { context, getContextCache, reddit, redis, settings } from '@devvit/web/server';
import { isT1, isT2, isT3 } from '@devvit/web/shared';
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
  Kv,
  KvSetOptions,
  KvZMember,
  KvZRangeOptions,
} from '../core/store';
import type {
  JourneyReceipt,
  JourneyReceiptStatus,
  TelemetryEndInput,
  TelemetryEventResult,
  TelemetryInteractionInput,
  TelemetryPort,
  TelemetryProgressInput,
  TelemetryStartResult,
} from '../core/telemetry';

export interface ServerDeps {
  readonly kv: Kv;
  readonly reddit: RedditApi;
  readonly telemetry?: TelemetryPort | undefined;
  readonly nowMs?: (() => number) | undefined;
}

/**
 * Production `@devvit/redis` adapter implementing the pure `Kv` seam.
 */
export class DevvitKv implements Kv {
  async get(key: string): Promise<string | null> {
    const val = await redis.get(key);
    return val ?? null;
  }

  async set(key: string, value: string, options?: KvSetOptions): Promise<boolean> {
    const setOpts: { nx?: boolean; expiration?: Date } = {};
    if (options?.nx) setOpts.nx = true;
    if (options?.ttlSeconds !== undefined) {
      setOpts.expiration = new Date(Date.now() + options.ttlSeconds * 1000);
    }
    const res = await redis.set(key, value, setOpts);
    return typeof res === 'string' && res.length > 0;
  }

  async del(...keys: string[]): Promise<void> {
    if (keys.length === 0) return;
    await redis.del(...keys);
  }

  async expire(key: string, ttlSeconds: number): Promise<void> {
    await redis.expire(key, ttlSeconds);
  }

  async incrBy(key: string, delta: number): Promise<number> {
    return redis.incrBy(key, delta);
  }

  async hGet(key: string, field: string): Promise<string | null> {
    const val = await redis.hGet(key, field);
    return val ?? null;
  }

  async hSet(key: string, fieldValues: Readonly<Record<string, string>>): Promise<number> {
    return redis.hSet(key, { ...fieldValues });
  }

  async hSetNX(key: string, field: string, value: string): Promise<boolean> {
    const inserted = await redis.hSetNX(key, field, value);
    return inserted === 1;
  }

  async hDel(key: string, ...fields: string[]): Promise<number> {
    if (fields.length === 0) return 0;
    return redis.hDel(key, fields);
  }

  async watchClaimHashField(key: string, field: string, value: string): Promise<boolean> {
    const txn = await redis.watch(key);
    try {
      const existing = await redis.hGet(key, field);
      if (existing !== undefined && existing.length > 0) {
        await txn.unwatch();
        return false;
      }
      await txn.multi();
      await txn.hSet(key, { [field]: value });
      const res = await txn.exec();
      return Array.isArray(res) && res.length > 0;
    } catch (error) {
      await txn.discard().catch(() => {});
      throw error;
    }
  }

  async hGetAll(key: string): Promise<Record<string, string>> {
    return redis.hGetAll(key);
  }

  async hIncrBy(key: string, field: string, delta: number): Promise<number> {
    return redis.hIncrBy(key, field, delta);
  }

  async zAdd(key: string, member: string, score: number): Promise<number> {
    return redis.zAdd(key, { member, score });
  }

  async zRange(
    key: string,
    start: number,
    stop: number,
    options?: KvZRangeOptions,
  ): Promise<readonly KvZMember[]> {
    const rangeOpts: { by: 'rank' | 'score'; reverse?: boolean } = {
      by: options?.by ?? 'rank',
    };
    if (options?.reverse !== undefined) {
      rangeOpts.reverse = options.reverse;
    }
    return redis.zRange(key, start, stop, rangeOpts);
  }
}

/**
 * Production `@devvit/reddit` / `@devvit/server` adapter implementing `RedditApi`.
 * Safely wraps optional or unpublished-restricted Reddit capabilities so requests never 500.
 */
export class DevvitRedditApi implements RedditApi {
  getContext(): RequestContextInfo {
    const rawDay =
      context.postData && typeof context.postData === 'object'
        ? (context.postData as Record<string, unknown>).day
        : undefined;
    const postDataDay =
      typeof rawDay === 'number' && Number.isFinite(rawDay) ? Math.floor(rawDay) : null;

    return {
      subredditName: context.subredditName,
      subredditId: context.subredditId,
      userId: context.userId ?? null,
      username: context.username ?? null,
      snoovatar: context.snoovatar ?? null,
      postId: context.postId ?? null,
      postDataDay,
      loid: context.loid ?? null,
    };
  }

  async getCurrentUsername(): Promise<string | null> {
    try {
      const username = await reddit.getCurrentUsername();
      return username ?? null;
    } catch {
      return null;
    }
  }

  async getUserById(userId: string): Promise<RedditUserProfile | null> {
    if (!isT2(userId)) return null;
    try {
      const user = await reddit.getUserById(userId);
      if (!user) return null;
      let snoovatarUrl: string | null = null;
      try {
        snoovatarUrl = (await user.getSnoovatarUrl()) ?? null;
      } catch {
        snoovatarUrl = null;
      }
      return {
        id: user.id,
        username: user.username,
        snoovatarUrl,
      };
    } catch {
      return null;
    }
  }

  async getSnoovatarUrl(username: string): Promise<string | null> {
    try {
      const url = await reddit.getSnoovatarUrl(username);
      return url ?? null;
    } catch {
      return null;
    }
  }

  async getSettingNumber(name: string, fallback = 0): Promise<number> {
    try {
      const raw = await settings.get<number | string>(name);
      if (typeof raw === 'number' && Number.isFinite(raw)) {
        return Math.trunc(raw);
      }
      if (typeof raw === 'string' && raw.trim() !== '') {
        const parsed = Number(raw);
        if (Number.isFinite(parsed)) return Math.trunc(parsed);
      }
      return fallback;
    } catch {
      return fallback;
    }
  }

  async submitCustomPost(opts: SubmitCustomPostInput): Promise<CreatedPost> {
    const post = await reddit.submitCustomPost({
      subredditName: opts.subredditName,
      title: opts.title,
      postData: { ...opts.postData },
      ...(opts.textFallback ? { textFallback: { text: opts.textFallback } } : {}),
    });
    return {
      id: post.id,
      permalink: post.permalink,
      url: post.url,
    };
  }

  async getPostPermalink(postId: string): Promise<string | null> {
    if (!isT3(postId)) return null;
    try {
      const post = await reddit.getPostById(postId);
      return post.permalink ?? null;
    } catch {
      return null;
    }
  }

  async submitAppComment(postId: string, text: string): Promise<SubmittedComment | null> {
    if (!isT3(postId)) return null;
    try {
      const comment = await reddit.submitComment({
        id: postId,
        text,
        runAs: 'APP',
      });
      return { id: comment.id };
    } catch {
      return null;
    }
  }

  async distinguishComment(commentId: string, sticky: boolean): Promise<boolean> {
    if (!isT1(commentId)) return false;
    try {
      const comment = await reddit.getCommentById(commentId);
      await comment.distinguish(sticky);
      return true;
    } catch (error) {
      console.warn(`[reddit] distinguishComment(${commentId}, sticky=${sticky}) failed:`, error);
      return false;
    }
  }

  async subscribeCurrentSubreddit(): Promise<SubscribeResult> {
    const sub = context.subredditName;
    try {
      await reddit.subscribeToCurrentSubreddit();
      console.info(`[reddit] subscribeCurrentSubreddit(${sub}) -> ok`);
      return { subscribed: true };
    } catch (error) {
      console.warn(`[reddit] subscribeCurrentSubreddit(${sub}) fallback:`, error);
      return {
        subscribed: false,
        fallbackUrl: `https://www.reddit.com/r/${encodeURIComponent(sub)}/`,
      };
    }
  }

  async getUserFlair(subredditName: string, username: string): Promise<UserFlairInfo | null> {
    try {
      const user = await reddit.getUserByUsername(username);
      if (!user) return null;
      const flair = await user.getUserFlairBySubreddit(subredditName);
      if (!flair) return null;
      return {
        text: flair.flairText ?? null,
        cssClass: flair.flairCssClass ?? null,
      };
    } catch {
      return null;
    }
  }

  async setUserFlair(opts: {
    readonly subredditName: string;
    readonly username: string;
    readonly text: string;
    readonly cssClass?: string | undefined;
  }): Promise<boolean> {
    try {
      await reddit.setUserFlair({
        subredditName: opts.subredditName,
        username: opts.username,
        text: opts.text,
        ...(opts.cssClass ? { cssClass: opts.cssClass } : {}),
      });
      console.info(`[reddit] setUserFlair("${opts.text}") -> ok`);
      return true;
    } catch (error) {
      console.warn(`[reddit] setUserFlair("${opts.text}") failed:`, error);
      return false;
    }
  }
}

function mapReceiptStatus(status: ProtoJourneyReceiptStatus | undefined): JourneyReceiptStatus {
  switch (status) {
    case ProtoJourneyReceiptStatus.JOURNEY_RECEIPT_VALID:
      return 'JOURNEY_RECEIPT_VALID';
    case ProtoJourneyReceiptStatus.JOURNEY_RECEIPT_DENIED_NOT_ALLOWLISTED:
      return 'JOURNEY_RECEIPT_DENIED_NOT_ALLOWLISTED';
    case ProtoJourneyReceiptStatus.JOURNEY_RECEIPT_DENIED_RATE_LIMITED:
      return 'JOURNEY_RECEIPT_DENIED_RATE_LIMITED';
    case ProtoJourneyReceiptStatus.JOURNEY_RECEIPT_DENIED_DUPLICATE:
      return 'JOURNEY_RECEIPT_DENIED_DUPLICATE';
    case ProtoJourneyReceiptStatus.JOURNEY_RECEIPT_INVALID:
      return 'JOURNEY_RECEIPT_INVALID';
    case ProtoJourneyReceiptStatus.JOURNEY_RECEIPT_DENIED_DISABLED:
      return 'JOURNEY_RECEIPT_DENIED_DISABLED';
    case ProtoJourneyReceiptStatus.JOURNEY_RECEIPT_DENIED_PLAYTEST:
      return 'JOURNEY_RECEIPT_DENIED_PLAYTEST';
    default:
      return 'JOURNEY_RECEIPT_UNSPECIFIED';
  }
}

function toReceipt(raw?: { status?: ProtoJourneyReceiptStatus; message?: string }): JourneyReceipt {
  return {
    status: mapReceiptStatus(raw?.status),
    message: raw?.message ?? 'No telemetry receipt message.',
  };
}

/**
 * Production Devvit Journeys telemetry adapter backed by `TelemetryPluginDefinition`
 * and `@devvit/server` `x-devvit-user-progress` response headers.
 */
export class DevvitTelemetryPort implements TelemetryPort {
  private plugin(): TelemetryPlugin {
    return getDevvitConfig().use<TelemetryPlugin>(TelemetryPluginDefinition);
  }

  private emitHeaderProgress(receipt: JourneyReceipt, shouldNotifyClient: boolean, complete: boolean): void {
    if (receipt.status !== 'JOURNEY_RECEIPT_VALID' || !shouldNotifyClient) return;
    const state = complete
      ? WebViewUserProgressEffect_State.COMPLETED
      : WebViewUserProgressEffect_State.STARTED;
    getContextCache(userProgressStateHeader)?.(state);
  }

  async appReady(): Promise<TelemetryEventResult> {
    try {
      const startupTimeMs = Math.max(0, Math.round(performance.now()));
      const res = await this.plugin().AppReady({ startupTimeMs }, context.metadata);
      const receipt = toReceipt(res.receipt);
      if (receipt.status !== 'JOURNEY_RECEIPT_VALID') {
        console.info(`[telemetry] appReady -> ${receipt.status}: ${receipt.message}`);
      }
      return { receipt };
    } catch (error) {
      console.warn('[telemetry] appReady unavailable:', error);
      return {
        receipt: { status: 'JOURNEY_RECEIPT_UNSPECIFIED', message: 'Telemetry unavailable' },
      };
    }
  }

  async startJourney(): Promise<TelemetryStartResult> {
    try {
      const res = await this.plugin().StartJourney({}, context.metadata);
      const receipt = toReceipt(res.receipt);
      console.info(
        `[telemetry] startJourney id=${res.journeyId || 'none'} -> ${receipt.status}: ${receipt.message}`,
      );
      return {
        journeyId: res.journeyId ?? '',
        receipt,
      };
    } catch (error) {
      console.warn('[telemetry] startJourney unavailable:', error);
      return {
        journeyId: '',
        receipt: { status: 'JOURNEY_RECEIPT_UNSPECIFIED', message: 'Telemetry unavailable' },
      };
    }
  }

  async journeyProgress(input: TelemetryProgressInput): Promise<TelemetryEventResult> {
    try {
      const res = await this.plugin().JourneyProgress(
        {
          journeyId: input.journeyId,
          progress: input.progress,
          ...(input.action !== undefined ? { action: input.action } : {}),
          ...(input.actionDetails !== undefined ? { actionDetails: input.actionDetails } : {}),
        },
        context.metadata,
      );
      const receipt = toReceipt(res.receipt);
      const shouldNotifyClient = res.shouldNotifyClient === true;
      this.emitHeaderProgress(receipt, shouldNotifyClient, false);
      if (receipt.status !== 'JOURNEY_RECEIPT_VALID') {
        console.info(`[telemetry] progress -> ${receipt.status}: ${receipt.message}`);
      }
      return { receipt, shouldNotifyClient };
    } catch (error) {
      console.warn('[telemetry] journeyProgress unavailable:', error);
      return {
        receipt: { status: 'JOURNEY_RECEIPT_UNSPECIFIED', message: 'Telemetry unavailable' },
        shouldNotifyClient: false,
      };
    }
  }

  async journeyInteraction(input: TelemetryInteractionInput): Promise<TelemetryEventResult> {
    try {
      const res = await this.plugin().JourneyInteraction(
        {
          journeyId: input.journeyId ?? '',
          action: input.action,
          actionDetails: input.actionDetails ?? '',
        },
        context.metadata,
      );
      return { receipt: toReceipt(res.receipt) };
    } catch (error) {
      console.warn('[telemetry] journeyInteraction unavailable:', error);
      return {
        receipt: { status: 'JOURNEY_RECEIPT_UNSPECIFIED', message: 'Telemetry unavailable' },
      };
    }
  }

  async endJourney(input: TelemetryEndInput): Promise<TelemetryEventResult> {
    try {
      const res = await this.plugin().EndJourney(
        {
          journeyId: input.journeyId,
          complete: input.complete,
          ...(input.game !== undefined ? { game: input.game } : {}),
        },
        context.metadata,
      );
      const receipt = toReceipt(res.receipt);
      const shouldNotifyClient = res.shouldNotifyClient === true;
      if (input.complete) {
        this.emitHeaderProgress(receipt, shouldNotifyClient, true);
      }
      console.info(
        `[telemetry] endJourney complete=${input.complete} win=${input.game?.win ?? false} score=${input.game?.score ?? 0} -> ${receipt.status}: ${receipt.message}`,
      );
      return { receipt, shouldNotifyClient };
    } catch (error) {
      console.warn('[telemetry] endJourney unavailable:', error);
      return {
        receipt: { status: 'JOURNEY_RECEIPT_UNSPECIFIED', message: 'Telemetry unavailable' },
        shouldNotifyClient: false,
      };
    }
  }
}

const defaultDeps: ServerDeps = {
  kv: new DevvitKv(),
  reddit: new DevvitRedditApi(),
  telemetry: new DevvitTelemetryPort(),
};

/**
 * Resolve production Devvit dependencies at request time.
 */
export function getDevvitDeps(): ServerDeps {
  return defaultDeps;
}
