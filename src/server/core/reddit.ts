/**
 * Pure Reddit platform interface consumed by `src/server/core/*`.
 * Zero `@devvit/*` imports belong here or anywhere in `core/`.
 */

export interface RequestContextInfo {
  readonly subredditName: string;
  readonly subredditId: string;
  readonly userId: string | null;
  readonly username: string | null;
  readonly snoovatar: string | null;
  readonly postId: string | null;
  readonly postDataDay: number | null;
  readonly loid: string | null;
}

export interface RedditUserProfile {
  readonly id: string;
  readonly username: string;
  readonly snoovatarUrl: string | null;
}

export interface CreatedPost {
  readonly id: string;
  readonly permalink: string;
  readonly url: string;
}

export interface SubmittedComment {
  readonly id: string;
}

export interface SubmitCustomPostInput {
  readonly subredditName: string;
  readonly title: string;
  readonly postData: Readonly<Record<string, string | number | boolean>>;
  readonly textFallback?: string | undefined;
}

export interface SubscribeResult {
  readonly subscribed: boolean;
  readonly fallbackUrl?: string | undefined;
}

export interface UserFlairInfo {
  readonly text: string | null;
  readonly cssClass: string | null;
}

export interface RedditApi {
  getContext(): RequestContextInfo;
  getCurrentUsername(): Promise<string | null>;
  getUserById(userId: string): Promise<RedditUserProfile | null>;
  getSnoovatarUrl(username: string): Promise<string | null>;
  getSettingNumber(name: string, fallback?: number): Promise<number>;
  submitCustomPost(opts: SubmitCustomPostInput): Promise<CreatedPost>;
  getPostPermalink(postId: string): Promise<string | null>;
  submitAppComment(postId: string, text: string): Promise<SubmittedComment | null>;
  distinguishComment(commentId: string, sticky: boolean): Promise<boolean>;
  subscribeCurrentSubreddit(): Promise<SubscribeResult>;
  getUserFlair(subredditName: string, username: string): Promise<UserFlairInfo | null>;
  setUserFlair(opts: {
    readonly subredditName: string;
    readonly username: string;
    readonly text: string;
    readonly cssClass?: string | undefined;
  }): Promise<boolean>;
}
