import type { CrowdFocusId } from '../../shared/config';

export type WorkbenchTheme = 'light' | 'dark';

export type ViewportPresetId =
  | 'inline-mobile'
  | 'inline-desktop'
  | 'expanded-mobile'
  | 'expanded-modal';

export interface ViewportPreset {
  id: ViewportPresetId;
  label: string;
  shortLabel: string;
  width: number;
  height: number;
  surface: 'inline' | 'expanded';
}

export const VIEWPORT_PRESETS: readonly ViewportPreset[] = [
  {
    id: 'inline-mobile',
    label: '320×512 inline',
    shortLabel: '320×512',
    width: 320,
    height: 512,
    surface: 'inline',
  },
  {
    id: 'inline-desktop',
    label: '880×512 inline',
    shortLabel: '880×512',
    width: 880,
    height: 512,
    surface: 'inline',
  },
  {
    id: 'expanded-mobile',
    label: '360×640 expanded',
    shortLabel: '360×640',
    width: 360,
    height: 640,
    surface: 'expanded',
  },
  {
    id: 'expanded-modal',
    label: '880×680 modal',
    shortLabel: '880×680',
    width: 880,
    height: 680,
    surface: 'expanded',
  },
] as const;

export type ScreenStateId =
  | 'loading'
  | 'start-fresh'
  | 'coach-mark'
  | 'active-play'
  | 'tap-feedback-hit'
  | 'tap-feedback-miss'
  | 'give-up-confirm'
  | 'result-sweep'
  | 'result-strikes'
  | 'already-played'
  | 'practice'
  | 'practice-result'
  | 'logged-out'
  | 'error-network'
  | 'error-unsaved'
  | 'error-missing';

export type SinLevel = 'L1' | 'L2' | 'L3';

export interface SinAnswerItem {
  id: string;
  level: SinLevel;
  title: string;
  spec: string;
  location: string;
  reason: string;
  elementId: string;
  found: boolean;
  foundAtMs?: number;
  votes: number;
}

export interface MockPuzzleSummary {
  day: number;
  issueNumber: number;
  issueCode: string;
  dateLabel: string;
  category: string;
  archetypeId: string;
  productName: string;
  premise: string;
  sinCount: number;
  polarity: 'light' | 'dark';
  editionTag?: string;
  builderName: string;
}

export interface MockUserStats {
  username: string | null;
  avatarUrl: string | null;
  loggedIn: boolean;
  streak: number;
  bestStreak: number;
  plays: number;
  flairLabel: string | null;
  streakShields?: number | undefined;
  shieldSavedNotice?: boolean | undefined;
  unlockedArchetypes?: readonly string[] | undefined;
  blitzBest?: number | undefined;
}

export interface MockCommunityStats {
  plays: number;
  avgFound: number;
  winRate?: number | undefined;
  totalSins: number;
  mostMissedTitle: string | null;
  mostMissedPct: number | null;
  leaders: Array<{
    rank: number;
    username: string;
    timeMs: number;
    isCurrentUser?: boolean | undefined;
  }>;
  userVoteId: string | null;
  activeFocus?: {
    id: CrowdFocusId;
    label: string;
    shortLabel: string;
    pct: number;
    totalVotes: number;
  } | null | undefined;
  tomorrowFocus?: {
    votesByFocus: Readonly<Record<CrowdFocusId, number>>;
    totalVotes: number;
    userFocusVoteId: CrowdFocusId | null;
  } | undefined;
  peerPassPool?: number | undefined;
  peerPassDonors?: readonly string[] | undefined;
  userDonatedPeerPass?: boolean | undefined;
}

export interface MockTapFeedback {
  kind: 'hit' | 'miss' | 'retry';
  headline: string;
  spec?: string;
  detail: string;
  targetElementId?: string;
}

export interface MockErrorNotice {
  code: 'network' | 'unsaved' | 'missing-post';
  title: string;
  message: string;
  actionLabel: string;
  secondaryLabel?: string;
}

export interface MockScreenState {
  id: ScreenStateId;
  sectionRef: string;
  label: string;
  description: string;
  surfaceMode: 'inline' | 'expanded';
  loading: boolean;
  isPractice: boolean;
  puzzle: MockPuzzleSummary;
  user: MockUserStats;
  round: {
    status: 'idle' | 'playing' | 'clean-sweep' | 'out-of-strikes' | 'gave-up';
    elapsedMs: number;
    strikes: number;
    maxStrikes: number;
    hintAvailable: boolean;
    hintText?: string;
    showCoachMark: boolean;
    showGiveUpConfirm: boolean;
    countdownUtc: string;
    saved: boolean;
    peerPassUsed?: boolean | undefined;
    peerPassDonor?: string | null | undefined;
  };
  sins: SinAnswerItem[];
  tapFeedback?: MockTapFeedback;
  community: MockCommunityStats;
  error?: MockErrorNotice;
  tomorrowHook: string;
}

const CHECKOUT_PUZZLE: MockPuzzleSummary = {
  day: 5,
  issueNumber: 6,
  issueCode: 'NO. 006',
  dateLabel: 'TUE 8 DEC',
  category: 'CHECKOUT',
  archetypeId: 'food-checkout',
  productName: 'Food-delivery checkout',
  premise: '3 UX sins are hiding in today’s food-delivery checkout. Tap them.',
  sinCount: 3,
  polarity: 'light',
  builderName: 'Advanced-Cookie7251',
};

const BANK_PRACTICE_PUZZLE: MockPuzzleSummary = {
  day: 1,
  issueNumber: 2,
  issueCode: 'NO. 002',
  dateLabel: 'FRI 4 DEC',
  category: 'FINANCE',
  archetypeId: 'bank-transfer',
  productName: 'Instant bank transfer',
  premise: '3 UX sins are hiding in this bank transfer review sheet.',
  sinCount: 3,
  polarity: 'light',
  editionTag: 'PRACTICE · NOT SCORED',
  builderName: 'Advanced-Cookie7251',
};

const BASE_USER: MockUserStats = {
  username: 'design_hawk',
  avatarUrl: null,
  loggedIn: true,
  streak: 3,
  bestStreak: 5,
  plays: 6,
  flairLabel: 'Sharp eye',
};

const NEW_USER: MockUserStats = {
  username: 'fresh_reviewer',
  avatarUrl: null,
  loggedIn: true,
  streak: 0,
  bestStreak: 0,
  plays: 0,
  flairLabel: null,
};

const LOGGED_OUT_USER: MockUserStats = {
  username: null,
  avatarUrl: null,
  loggedIn: false,
  streak: 0,
  bestStreak: 0,
  plays: 0,
  flairLabel: null,
};

const BASE_SINS: SinAnswerItem[] = [
  {
    id: 'sin-clipped-cta',
    level: 'L1',
    title: 'Cut off at edge',
    spec: 'CLIPPED 18px RIGHT',
    location: 'Place Order button, bottom bar',
    reason: 'Primary checkout CTA overflows the viewport edge without horizontal padding.',
    elementId: 'checkout-cta',
    found: true,
    foundAtMs: 9200,
    votes: 11,
  },
  {
    id: 'sin-tiny-tip',
    level: 'L2',
    title: 'Tiny tap target',
    spec: '20×20px · MIN 44px',
    location: 'Edit delivery note icon, card header',
    reason: 'Interactive pencil button measures 20×20px, well below the 44px touch minimum.',
    elementId: 'edit-note-btn',
    found: true,
    foundAtMs: 24800,
    votes: 19,
  },
  {
    id: 'sin-low-contrast-fee',
    level: 'L2',
    title: 'Low contrast text',
    spec: '2.1:1 · MIN 4.5:1',
    location: 'Service fee line item, totals',
    reason: 'Muted grey price text drops to 2.1:1 against warm stone, hiding a mandatory fee.',
    elementId: 'service-fee-value',
    found: false,
    votes: 7,
  },
];

const BASE_COMMUNITY: MockCommunityStats = {
  plays: 18,
  avgFound: 2.4,
  totalSins: 3,
  mostMissedTitle: 'Tiny tap target',
  mostMissedPct: 58,
  leaders: [
    { rank: 1, username: 'grid_police', timeMs: 19400 },
    { rank: 2, username: 'px_hunter', timeMs: 26100 },
    { rank: 3, username: 'design_hawk', timeMs: 41200 },
  ],
  userVoteId: null,
};

function cloneSins(foundIds: string[]): SinAnswerItem[] {
  const foundSet = new Set(foundIds);
  return BASE_SINS.map((sin) => {
    if (foundSet.has(sin.id)) {
      return {
        ...sin,
        found: true,
        foundAtMs: sin.foundAtMs ?? 12000,
      };
    }
    const { foundAtMs: _omit, ...rest } = sin;
    return {
      ...rest,
      found: false,
    };
  });
}

export const MOCK_STATES: Record<ScreenStateId, MockScreenState> = {
  loading: {
    id: 'loading',
    sectionRef: '§6.1 #1',
    label: '1 · Loading (Inline)',
    description: 'Ortica masthead + proof-sheet shimmer skeleton matching Start Card geometry (<1s).',
    surfaceMode: 'inline',
    loading: true,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: BASE_USER,
    round: {
      status: 'idle',
      elapsedMs: 0,
      strikes: 0,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: true,
    },
    sins: cloneSins([]),
    community: BASE_COMMUNITY,
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },

  'start-fresh': {
    id: 'start-fresh',
    sectionRef: '§6.1 #2',
    label: '2 · Start Card (Inline)',
    description: '512px inline post card with tilted proof crop, red corner marks, streak pill, Start Audit.',
    surfaceMode: 'inline',
    loading: false,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: BASE_USER,
    round: {
      status: 'idle',
      elapsedMs: 0,
      strikes: 0,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: true,
    },
    sins: cloneSins([]),
    community: BASE_COMMUNITY,
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },

  'coach-mark': {
    id: 'coach-mark',
    sectionRef: '§6.1 #3',
    label: '3 · First-Run Coach Mark',
    description: 'First-ever player sees one obvious L1 sin ringed in red pen + Excalifont note.',
    surfaceMode: 'expanded',
    loading: false,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: NEW_USER,
    round: {
      status: 'playing',
      elapsedMs: 3200,
      strikes: 0,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: true,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: true,
    },
    sins: cloneSins([]),
    community: BASE_COMMUNITY,
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },

  'active-play': {
    id: 'active-play',
    sectionRef: '§6.1 #4',
    label: '4 · Active Play HUD',
    description: 'Pinned header (NO. 006, 2/3 FOUND, timer, 3 strike pips) + framed screen + Hint/Give up footer.',
    surfaceMode: 'expanded',
    loading: false,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: BASE_USER,
    round: {
      status: 'playing',
      elapsedMs: 47200,
      strikes: 1,
      maxStrikes: 3,
      hintAvailable: true,
      hintText: 'Check the mandatory fee contrast near the bottom totals.',
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: true,
    },
    sins: cloneSins(['sin-clipped-cta', 'sin-tiny-tip']),
    community: BASE_COMMUNITY,
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },

  'tap-feedback-hit': {
    id: 'tap-feedback-hit',
    sectionRef: '§6.1 #5a',
    label: '5a · Tap Feedback (Hit)',
    description: 'Animated red-pen oval + Excalifont/Commit Mono margin callout on valid sin tap.',
    surfaceMode: 'expanded',
    loading: false,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: BASE_USER,
    round: {
      status: 'playing',
      elapsedMs: 24800,
      strikes: 0,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: true,
    },
    sins: cloneSins(['sin-clipped-cta', 'sin-tiny-tip']),
    tapFeedback: {
      kind: 'hit',
      headline: 'Tiny tap target',
      spec: '20×20px · MIN 44px',
      detail: 'Interactive edit icon is too small for reliable thumb taps.',
      targetElementId: 'edit-note-btn',
    },
    community: BASE_COMMUNITY,
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },

  'tap-feedback-miss': {
    id: 'tap-feedback-miss',
    sectionRef: '§6.1 #5b',
    label: '5b · Tap Feedback (Miss)',
    description: '120ms frame shake + ochre/red strike pip flash + crisp "Not a sin" callout.',
    surfaceMode: 'expanded',
    loading: false,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: BASE_USER,
    round: {
      status: 'playing',
      elapsedMs: 31400,
      strikes: 2,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: true,
    },
    sins: cloneSins(['sin-clipped-cta']),
    tapFeedback: {
      kind: 'miss',
      headline: 'Not a sin',
      spec: 'STRIKE 2 OF 3',
      detail: 'Delivery address row passes spacing and 7.4:1 contrast checks.',
    },
    community: BASE_COMMUNITY,
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },

  'give-up-confirm': {
    id: 'give-up-confirm',
    sectionRef: '§6.1 #4b',
    label: '4b · Give-Up Confirm',
    description: 'Tactile confirmation dialog explaining streak consequence before ending early.',
    surfaceMode: 'expanded',
    loading: false,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: BASE_USER,
    round: {
      status: 'playing',
      elapsedMs: 38600,
      strikes: 2,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: true,
      countdownUtc: '07:14:22',
      saved: true,
    },
    sins: cloneSins(['sin-clipped-cta']),
    community: BASE_COMMUNITY,
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },

  'result-sweep': {
    id: 'result-sweep',
    sectionRef: '§6.1 #6a',
    label: '6a · Result Card (Clean Sweep)',
    description: 'SINSPOTTED rubber stamp, 3/3 proof strip, streak, community row, answer key, 4 actions.',
    surfaceMode: 'expanded',
    loading: false,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: { ...BASE_USER, streak: 4 },
    round: {
      status: 'clean-sweep',
      elapsedMs: 41200,
      strikes: 1,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: true,
    },
    sins: cloneSins(['sin-clipped-cta', 'sin-tiny-tip', 'sin-low-contrast-fee']),
    community: { ...BASE_COMMUNITY, userVoteId: 'sin-tiny-tip' },
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },

  'result-strikes': {
    id: 'result-strikes',
    sectionRef: '§6.1 #6b',
    label: '6b · Result Card (Out of Strikes)',
    description: 'CLOSED stamp after 3 wrong taps; missed sins shown in red proof tiles + full answer key.',
    surfaceMode: 'expanded',
    loading: false,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: BASE_USER,
    round: {
      status: 'out-of-strikes',
      elapsedMs: 54000,
      strikes: 3,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: true,
    },
    sins: cloneSins(['sin-clipped-cta']),
    community: BASE_COMMUNITY,
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },

  'already-played': {
    id: 'already-played',
    sectionRef: '§6.1 #7',
    label: '7 · Already Played Today',
    description: 'Inline card collapses to today’s score summary, proof strip, UTC countdown, View Review.',
    surfaceMode: 'inline',
    loading: false,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: { ...BASE_USER, streak: 4 },
    round: {
      status: 'clean-sweep',
      elapsedMs: 41200,
      strikes: 1,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: true,
    },
    sins: cloneSins(['sin-clipped-cta', 'sin-tiny-tip', 'sin-low-contrast-fee']),
    community: BASE_COMMUNITY,
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },

  practice: {
    id: 'practice',
    sectionRef: '§6.1 #8',
    label: '8 · Practice (Older Issue)',
    description: 'PRACTICE · NOT SCORED pill; zero streak/community writes; links directly to today’s issue.',
    surfaceMode: 'inline',
    loading: false,
    isPractice: true,
    puzzle: BANK_PRACTICE_PUZZLE,
    user: BASE_USER,
    round: {
      status: 'idle',
      elapsedMs: 0,
      strikes: 0,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: false,
    },
    sins: cloneSins([]),
    community: { ...BASE_COMMUNITY, plays: 42 },
    tomorrowHook: 'Today’s live issue is open now — switch to NO. 006 to score your streak.',
  },

  'practice-result': {
    id: 'practice-result',
    sectionRef: '§6.1 #8b',
    label: '8b · Practice Result Card',
    description: 'Completed practice issue (NO. 002) showing full answer key without mutating streak.',
    surfaceMode: 'expanded',
    loading: false,
    isPractice: true,
    puzzle: BANK_PRACTICE_PUZZLE,
    user: BASE_USER,
    round: {
      status: 'clean-sweep',
      elapsedMs: 33900,
      strikes: 1,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: false,
    },
    sins: cloneSins(['sin-clipped-cta', 'sin-tiny-tip', 'sin-low-contrast-fee']),
    community: { ...BASE_COMMUNITY, plays: 42, userVoteId: 'sin-clipped-cta' },
    tomorrowHook: 'Today’s live issue is open now — play NO. 006 to advance your streak.',
  },

  'logged-out': {
    id: 'logged-out',
    sectionRef: '§6.1 #9',
    label: '9 · Logged-Out Visitor',
    description: 'Full round playable; Result Card swaps streak row for "Sign in to save your streak".',
    surfaceMode: 'expanded',
    loading: false,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: LOGGED_OUT_USER,
    round: {
      status: 'clean-sweep',
      elapsedMs: 36800,
      strikes: 0,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: false,
    },
    sins: cloneSins(['sin-clipped-cta', 'sin-tiny-tip', 'sin-low-contrast-fee']),
    community: BASE_COMMUNITY,
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },

  'error-network': {
    id: 'error-network',
    sectionRef: '§6.1 #10a',
    label: '10a · Error (Network Retry)',
    description: 'Designed archival paper-note retry card when tap validation or init loses network.',
    surfaceMode: 'expanded',
    loading: false,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: BASE_USER,
    round: {
      status: 'playing',
      elapsedMs: 18500,
      strikes: 1,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: true,
    },
    sins: cloneSins(['sin-clipped-cta']),
    community: BASE_COMMUNITY,
    error: {
      code: 'network',
      title: 'Connection hiccup on the drafting desk',
      message: 'We couldn’t reach the review server for that tap. Your progress is still intact.',
      actionLabel: 'Retry connection',
      secondaryLabel: 'Stay in review',
    },
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },

  'error-unsaved': {
    id: 'error-unsaved',
    sectionRef: '§6.1 #10b',
    label: '10b · Empty/Unsaved (<3 Plays)',
    description: 'Result Card with saved:false warning banner and <3 community plays encouragement.',
    surfaceMode: 'expanded',
    loading: false,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: BASE_USER,
    round: {
      status: 'clean-sweep',
      elapsedMs: 44100,
      strikes: 1,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: false,
    },
    sins: cloneSins(['sin-clipped-cta', 'sin-tiny-tip', 'sin-low-contrast-fee']),
    community: {
      plays: 2,
      avgFound: 2.5,
      totalSins: 3,
      mostMissedTitle: null,
      mostMissedPct: null,
      leaders: [{ rank: 1, username: 'design_hawk', timeMs: 44100 }],
      userVoteId: null,
    },
    error: {
      code: 'unsaved',
      title: 'Couldn’t save your streak',
      message: 'Your round finished cleanly, but storage was temporarily busy. Share your grid below.',
      actionLabel: 'Copy result anyway',
    },
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },

  'error-missing': {
    id: 'error-missing',
    sectionRef: '§6.1 #10c',
    label: '10c · Error (Missing Post)',
    description: 'Designed paper notice when postData or issue record is unavailable.',
    surfaceMode: 'inline',
    loading: false,
    isPractice: false,
    puzzle: CHECKOUT_PUZZLE,
    user: BASE_USER,
    round: {
      status: 'idle',
      elapsedMs: 0,
      strikes: 0,
      maxStrikes: 3,
      hintAvailable: false,
      showCoachMark: false,
      showGiveUpConfirm: false,
      countdownUtc: '07:14:22',
      saved: false,
    },
    sins: cloneSins([]),
    community: BASE_COMMUNITY,
    error: {
      code: 'missing-post',
      title: 'Issue sheet missing from archive',
      message: 'This post’s puzzle metadata isn’t ready yet. Check r/sinspot_daily for today’s live issue.',
      actionLabel: 'Open r/sinspot_daily',
    },
    tomorrowHook: 'Tomorrow: a new screen, 4 sins. Drops at 00:00 UTC.',
  },
};

export const MOCK_STATE_ORDER: readonly ScreenStateId[] = [
  'loading',
  'start-fresh',
  'coach-mark',
  'active-play',
  'tap-feedback-hit',
  'tap-feedback-miss',
  'give-up-confirm',
  'result-sweep',
  'result-strikes',
  'already-played',
  'practice',
  'practice-result',
  'logged-out',
  'error-network',
  'error-unsaved',
  'error-missing',
] as const;
