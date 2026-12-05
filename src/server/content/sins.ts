import type { SinLevel } from '../../shared/config';
import { hashSeed, mulberry32, pickOne } from '../../shared/rng';
import type {
  ButtonNode,
  IconName,
  IconNode,
  InputNode,
  ProductPalette,
  SceneNode,
  ScreenNode,
  SinVisualFlag,
  TextNode,
  ToggleNode,
} from '../../shared/scene';

export type EnclosingSurfaceKind = 'bg' | 'card' | 'subtle' | 'accent';

export interface DonorTextCandidate {
  readonly id: string;
  readonly text: string;
}

export interface NodeTransformContext {
  readonly theme: ProductPalette;
  readonly root: ScreenNode | null;
  readonly parent: SceneNode | null;
  readonly enclosingSurface: EnclosingSurfaceKind;
  readonly indexInParent: number;
  readonly inThreeColGrid: boolean;
  readonly rightAlignedRowChild: boolean;
  readonly inLeftAlignedStack: boolean;
  readonly hasHeadingTextOnScreen: boolean;
  readonly donorTexts: readonly DonorTextCandidate[];
  readonly seed: number;
}

export type SinEvidenceKind =
  | 'layout-shift'
  | 'text-mutation'
  | 'icon-mutation'
  | 'asset-defect'
  | 'contrast-drop'
  | 'target-shrink'
  | 'typography-mismatch'
  | 'hierarchy-inversion'
  | 'affordance-loss'
  | 'icon-style-mismatch';

export interface SinEvidence {
  readonly sinId: SinVisualFlag;
  readonly level: SinLevel;
  readonly kind: SinEvidenceKind;
  readonly detail: string;
  readonly visualFlag?: SinVisualFlag | undefined;
  readonly beforeValue?: string | undefined;
  readonly afterValue?: string | undefined;
  readonly contrastRatio?: number | undefined;
}

export interface SinTransformResult {
  readonly node: SceneNode;
  readonly evidence: SinEvidence;
  readonly title: string;
  readonly spec: string;
  readonly reason: string;
  readonly hint: string;
}

export interface SinTransform {
  readonly id: SinVisualFlag;
  readonly level: SinLevel;
  readonly title: string;
  isEligible(node: SceneNode, ctx: NodeTransformContext): boolean;
  apply(
    node: SceneNode,
    theme: ProductPalette,
    ctx?: Partial<NodeTransformContext>,
  ): SinTransformResult;
}

const CURRENCY_PATTERN = /\$(\d+(?:,\d{3})*\.\d{2})/;

const TYPO_MAP: Readonly<Record<string, string>> = {
  Delivery: 'Delviery',
  Service: 'Servcie',
  Total: 'Totla',
  Amount: 'Amoutn',
  Checkout: 'Checkuot',
  Confirm: 'Confrim',
  Place: 'Plaec',
  Order: 'Ordr',
  Receipt: 'Reciept',
  Summary: 'Summray',
  Transfer: 'Transfre',
  Recipient: 'Recipinet',
  Completed: 'Complted',
  Distance: 'Distnace',
  Morning: 'Monring',
  Workout: 'Workuot',
  Boarding: 'Baording',
  Terminal: 'Termnial',
  Passenger: 'Passneger',
  Upgrade: 'Upgarde',
  Design: 'Desgin',
  Critique: 'Critqiue',
  Meeting: 'Meetign',
  Forecast: 'Forcast',
  Account: 'Accoutn',
  Security: 'Secruity',
  Workspace: 'Workspcae',
  Station: 'Staton',
  Platform: 'Platfrom',
  Express: 'Exprses',
  Message: 'Messgae',
  Channel: 'Channle',
  Download: 'Downlaod',
  Subscribe: 'Subscrbie',
  Discount: 'Discuot',
  Estimated: 'Estimtaed',
  Subtotal: 'Subtotla',
  Playing: 'Playnig',
  Shipping: 'Shippnig',
  Create: 'Craete',
  Search: 'Serach',
  Instant: 'Instnat',
  Profile: 'Porfile',
  Release: 'Relase',
  Departures: 'Depatrure',
  Verified: 'Verfiied',
  Available: 'Availbale',
  Reminder: 'Remidner',
  Weekly: 'Weekyl',
  Priority: 'Prioirty',
  Wallet: 'Wallte',
  Studio: 'Stduio',
  Connect: 'Conncet',
  Connected: 'Connetced',
  Negative: 'Negaitve',
  Afternoon: 'Afternono',
  Complimentary: 'Complimnetary',
  Auto: 'Atuo',
  Unlock: 'Unlcok',
  Unlocked: 'Unlokced',
  Check: 'Chekc',
  Checking: 'Chekcing',
  Balance: 'Balacne',
  Driver: 'Drvier',
  Rating: 'Ratnig',
  Resume: 'Resmue',
  Episode: 'Epsiode',
  Synopsis: 'Synposis',
  Mobile: 'Mobiel',
  Save: 'Saev',
  Send: 'Sned',
  Open: 'Opne',
  Join: 'Joni',
  Buy: 'Byu',
};

const WRONG_ICON_MAP: Readonly<Record<IconName, IconName>> = {
  heart: 'trash',
  bookmark: 'trash',
  star: 'trash',
  check: 'trash',
  shield: 'flame',
  send: 'trash',
  edit: 'trash',
  'credit-card': 'trash',
  plus: 'trash',
  share: 'trash',
  message: 'trash',
  bell: 'trash',
  calendar: 'trash',
  clock: 'trash',
  lock: 'flame',
  play: 'trash',
  pause: 'trash',
  volume: 'trash',
  'skip-forward': 'trash',
  'chevron-right': 'trash',
  'arrow-right': 'trash',
  'arrow-left': 'trash',
  'map-pin': 'trash',
  search: 'trash',
  settings: 'trash',
  'shopping-bag': 'trash',
  sparkles: 'trash',
  sun: 'trash',
  train: 'trash',
  user: 'trash',
  wifi: 'trash',
  zap: 'trash',
  flame: 'heart',
  home: 'trash',
  menu: 'trash',
  trash: 'heart',
};

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const expanded =
    clean.length === 3
      ? `${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`
      : clean.slice(0, 6);
  const channels = [0, 2, 4].map((offset) => {
    const channel = parseInt(expanded.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

/**
 * Compute WCAG 2.1 contrast ratio between two hex colors.
 */
export function wcagContrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function resolveBackgroundHex(
  theme: ProductPalette,
  surface: EnclosingSurfaceKind = 'bg',
): string {
  switch (surface) {
    case 'card':
      return theme.surface;
    case 'subtle':
      return theme.surfaceSubtle;
    case 'accent':
      return theme.accentSoft;
    case 'bg':
      return theme.bg;
  }
}

function appendVisualFlag(
  existing: readonly SinVisualFlag[] | undefined,
  flag: SinVisualFlag,
): SinVisualFlag[] {
  const next = existing ? existing.slice() : [];
  if (!next.includes(flag)) {
    next.push(flag);
  }
  return next;
}

function cloneNodeShallow<T extends SceneNode>(node: T): T {
  return structuredClone(node);
}

function defaultContext(
  theme: ProductPalette,
  override?: Partial<NodeTransformContext>,
): NodeTransformContext {
  return {
    theme,
    root: override?.root ?? null,
    parent: override?.parent ?? null,
    enclosingSurface: override?.enclosingSurface ?? 'bg',
    indexInParent: override?.indexInParent ?? 0,
    inThreeColGrid: override?.inThreeColGrid ?? false,
    rightAlignedRowChild: override?.rightAlignedRowChild ?? false,
    inLeftAlignedStack: override?.inLeftAlignedStack ?? false,
    hasHeadingTextOnScreen: override?.hasHeadingTextOnScreen ?? true,
    donorTexts: override?.donorTexts ?? [],
    seed: override?.seed ?? 1,
  };
}

function findTypoCandidate(input: string): {
  replaced: string;
  beforeWord: string;
  afterWord: string;
} | null {
  const words = input.match(/\b[A-Za-z]{4,}\b/g);
  if (!words || words.length === 0) return null;

  for (const word of words) {
    const mapped = TYPO_MAP[word];
    if (mapped) {
      return {
        replaced: input.replace(new RegExp(`\\b${word}\\b`), mapped),
        beforeWord: word,
        afterWord: mapped,
      };
    }
  }

  for (const word of words) {
    if (word.length >= 6 && !word.includes('@') && !word.includes('.')) {
      const mid = Math.floor(word.length / 2);
      const a = word[mid - 1]!;
      const b = word[mid]!;
      if (a.toLowerCase() !== b.toLowerCase()) {
        const swapped = `${word.slice(0, mid - 1)}${b}${a}${word.slice(mid + 1)}`;
        return {
          replaced: input.replace(new RegExp(`\\b${word}\\b`), swapped),
          beforeWord: word,
          afterWord: swapped,
        };
      }
    }
  }

  return null;
}

function extractReadableText(node: SceneNode): string | null {
  switch (node.type) {
    case 'text':
      return node.text;
    case 'button':
      return node.label;
    case 'chip':
      return node.label;
    case 'toggle':
      return node.description ?? node.label;
    case 'input':
      return node.label ?? null;
    default:
      return null;
  }
}

function isSurfaceBlock(node: SceneNode): boolean {
  return (
    (node.type === 'stack' || node.type === 'row' || node.type === 'list') &&
    (node.surface === 'card' || node.surface === 'subtle' || node.surface === 'accent')
  );
}

function hasVisibleRoundedChrome(node: SceneNode): boolean {
  if (isSurfaceBlock(node)) return true;
  if (node.type === 'image' || node.type === 'chip' || node.type === 'tabs' || node.type === 'avatar') {
    return true;
  }
  if (node.type === 'button' && (node.variant ?? 'primary') !== 'ghost') {
    return true;
  }
  return false;
}

function hasCurrencyAmount(node: SceneNode): boolean {
  if (node.type === 'text') return CURRENCY_PATTERN.test(node.text);
  if (node.type === 'button') return CURRENCY_PATTERN.test(node.label);
  if (node.type === 'toggle' && node.description) {
    return CURRENCY_PATTERN.test(node.description);
  }
  return false;
}

function breakCurrencyString(raw: string, seed: number): { after: string; tokenAfter: string } {
  const match = raw.match(CURRENCY_PATTERN);
  if (!match) {
    return { after: '$NaN', tokenAfter: '$NaN' };
  }
  const full = match[0];
  const digits = match[1]!;
  const variantIdx = seed % 3;
  let broken = '$NaN';
  if (variantIdx === 1 && !digits.endsWith('.00')) {
    // Drop trailing decimal digit (e.g. $19.75 -> $19.7)
    broken = `$${digits.slice(0, -1)}`;
  } else if (variantIdx === 2) {
    broken = 'USD --.--';
  }
  return {
    after: raw.replace(full, broken),
    tokenAfter: broken,
  };
}

function hintForNode(node: SceneNode, fallbackHint: string): string {
  const loc = node.location;
  if (!loc) return fallbackHint;
  const lower = loc.toLowerCase();
  if (lower.includes('top')) return `Inspect the upper section (${fallbackHint.toLowerCase()}).`;
  if (lower.includes('bottom')) return `Look near the bottom section (${fallbackHint.toLowerCase()}).`;
  if (lower.includes('middle') || lower.includes('center')) {
    return `Scan the middle card area (${fallbackHint.toLowerCase()}).`;
  }
  return fallbackHint;
}

export const SIN_TRANSFORMS: readonly SinTransform[] = [
  // ================= L1 (8) =================
  {
    id: 'sin-clip',
    level: 'L1',
    title: 'Clipped text',
    isEligible: (node, ctx) => {
      if (node.type !== 'text' || ctx.inThreeColGrid) return false;
      if (node.variant === 'mono' || node.variant === 'label' || node.variant === 'price') {
        return false;
      }
      const minChars =
        node.variant === 'title'
          ? 16
          : node.variant === 'heading'
            ? 19
            : node.variant === 'caption'
              ? 26
              : 22;
      return node.text.length >= minChars;
    },
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node) as TextNode;
      cloned.truncate = false;
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-clip');
      return {
        node: cloned,
        title: 'Clipped text',
        spec: 'CLIPPED 104px · NO ELLIPSIS',
        reason: 'Copy exceeds its 104px box and gets hard-clipped mid-word without wrapping.',
        hint: hintForNode(node, 'Check for text abruptly cut off mid-word'),
        evidence: {
          sinId: 'sin-clip',
          level: 'L1',
          kind: 'layout-shift',
          visualFlag: 'sin-clip',
          beforeValue: cloned.text,
          detail: `max-width=104px overflow=clip textLen=${cloned.text.length}`,
        },
      };
    },
  },
  {
    id: 'sin-overlap',
    level: 'L1',
    title: 'Overlapping elements',
    isEligible: (node, ctx) =>
      ctx.indexInParent >= 1 &&
      ctx.parent !== null &&
      (ctx.parent.type === 'screen' || ctx.parent.type === 'stack') &&
      node.type !== 'button' &&
      (isSurfaceBlock(node) ||
        node.type === 'image' ||
        node.type === 'input' ||
        node.type === 'tabs' ||
        node.type === 'progress'),
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-overlap');
      return {
        node: cloned,
        title: 'Overlapping elements',
        spec: 'OVERLAP -16px TOP',
        reason: 'Negative top margin pulls this block over the element directly above it.',
        hint: hintForNode(node, 'Spot two stacked sections colliding at their boundary'),
        evidence: {
          sinId: 'sin-overlap',
          level: 'L1',
          kind: 'layout-shift',
          visualFlag: 'sin-overlap',
          detail: 'margin-top=-12px translateY=-4px zIndex=15',
        },
      };
    },
  },
  {
    id: 'sin-typo',
    level: 'L1',
    title: 'Spelling typo',
    isEligible: (node) => {
      if (node.type === 'text' && node.variant === 'mono') return false;
      const text = extractReadableText(node);
      if (!text) return false;
      return findTypoCandidate(text) !== null;
    },
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      const raw = extractReadableText(cloned) ?? 'Checkout';
      const cand = findTypoCandidate(raw) ?? {
        replaced: `${raw.slice(0, -2)}${raw.slice(-1)}${raw.slice(-2, -1)}`,
        beforeWord: raw,
        afterWord: `${raw.slice(0, -2)}${raw.slice(-1)}${raw.slice(-2, -1)}`,
      };

      if (cloned.type === 'text') cloned.text = cand.replaced;
      else if (cloned.type === 'button' || cloned.type === 'chip') cloned.label = cand.replaced;
      else if (cloned.type === 'toggle') {
        if (cloned.description && findTypoCandidate(cloned.description)) {
          cloned.description = cand.replaced;
        } else {
          cloned.label = cand.replaced;
        }
      } else if (cloned.type === 'input') {
        cloned.label = cand.replaced;
      }

      return {
        node: cloned,
        title: 'Spelling typo',
        spec: `TYPO · "${cand.afterWord}"`,
        reason: `Visible spelling error ("${cand.afterWord}" instead of "${cand.beforeWord}") ships in live copy.`,
        hint: hintForNode(node, 'Read labels and headlines closely for misspelled words'),
        evidence: {
          sinId: 'sin-typo',
          level: 'L1',
          kind: 'text-mutation',
          beforeValue: cand.beforeWord,
          afterValue: cand.afterWord,
          detail: `typo "${cand.beforeWord}" -> "${cand.afterWord}"`,
        },
      };
    },
  },
  {
    id: 'sin-offedge',
    level: 'L1',
    title: 'Cut off at edge',
    isEligible: (node, ctx) => {
      if (ctx.inThreeColGrid || !ctx.parent || ctx.parent.type !== 'screen') {
        return false;
      }
      if (node.type === 'button' && Boolean(node.fullWidth)) return true;
      if (node.type === 'input' || node.type === 'tabs' || node.type === 'progress') return true;
      return isSurfaceBlock(node);
    },
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-offedge');
      return {
        node: cloned,
        title: 'Cut off at edge',
        spec: 'CLIPPED +30px RIGHT',
        reason: 'Element overflows 30px past the right viewport margin without horizontal inset.',
        hint: hintForNode(node, 'Check the right screen border for a shifted control'),
        evidence: {
          sinId: 'sin-offedge',
          level: 'L1',
          kind: 'layout-shift',
          visualFlag: 'sin-offedge',
          detail: 'translateX=30px overflows container viewport edge',
        },
      };
    },
  },
  {
    id: 'sin-broken-img',
    level: 'L1',
    title: 'Broken image',
    isEligible: (node) => node.type === 'image',
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-broken-img');
      return {
        node: cloned,
        title: 'Broken image',
        spec: '404 ASSET MISSING',
        reason: 'Primary illustration fails to load and exposes a raw 404 placeholder box.',
        hint: hintForNode(node, 'Inspect media cards for failed artwork'),
        evidence: {
          sinId: 'sin-broken-img',
          level: 'L1',
          kind: 'asset-defect',
          visualFlag: 'sin-broken-img',
          beforeValue: node.type === 'image' ? node.art : 'image',
          afterValue: 'IMG_ERR · 404 NOT FOUND',
          detail: 'renders 404 broken asset placeholder SVG',
        },
      };
    },
  },
  {
    id: 'sin-stretched',
    level: 'L1',
    title: 'Stretched image',
    isEligible: (node) => node.type === 'image',
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-stretched');
      return {
        node: cloned,
        title: 'Stretched image',
        spec: 'ASPECT SKEWED 1.36× / 0.68×',
        reason: 'Artwork is stretched horizontally and squashed vertically out of its natural aspect ratio.',
        hint: hintForNode(node, 'Check artwork proportions for distortion'),
        evidence: {
          sinId: 'sin-stretched',
          level: 'L1',
          kind: 'asset-defect',
          visualFlag: 'sin-stretched',
          detail: 'scaleX=1.36 scaleY=0.68',
        },
      };
    },
  },
  {
    id: 'sin-wrong-icon',
    level: 'L1',
    title: 'Wrong icon',
    isEligible: (node) =>
      node.type === 'icon' || (node.type === 'button' && Boolean(node.icon)),
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      let beforeIcon: IconName = 'heart';
      let afterIcon: IconName = 'trash';
      if (cloned.type === 'icon') {
        beforeIcon = cloned.name;
        afterIcon = WRONG_ICON_MAP[beforeIcon] ?? 'trash';
        cloned.name = afterIcon;
      } else if (cloned.type === 'button' && cloned.icon) {
        beforeIcon = cloned.icon;
        afterIcon = WRONG_ICON_MAP[beforeIcon] ?? 'trash';
        cloned.icon = afterIcon;
      }
      return {
        node: cloned,
        title: 'Wrong icon',
        spec: `ICON "${afterIcon.toUpperCase()}" ON "${beforeIcon.toUpperCase()}"`,
        reason: `Uses a "${afterIcon}" icon where "${beforeIcon}" is expected, signaling the wrong action.`,
        hint: hintForNode(node, 'Compare icon meanings against their labels and context'),
        evidence: {
          sinId: 'sin-wrong-icon',
          level: 'L1',
          kind: 'icon-mutation',
          beforeValue: beforeIcon,
          afterValue: afterIcon,
          detail: `icon swapped ${beforeIcon} -> ${afterIcon}`,
        },
      };
    },
  },
  {
    id: 'sin-duplicate-label',
    level: 'L1',
    title: 'Duplicate label',
    isEligible: (node, ctx) =>
      node.type === 'text' &&
      node.variant !== 'mono' &&
      node.text.length >= 4 &&
      !CURRENCY_PATTERN.test(node.text) &&
      ctx.donorTexts.some((d) => d.id !== node.id && d.text !== node.text),
    apply: (node, theme, partialCtx) => {
      const ctx = defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node) as TextNode;
      const before = cloned.text;
      const validDonors = ctx.donorTexts.filter((d) => d.id !== node.id && d.text !== before);
      const donor =
        validDonors.length > 0
          ? pickOne(validDonors, mulberry32(hashSeed(ctx.seed, node.id, 'dup')))
          : { id: 'fallback', text: before };
      cloned.text = donor.text;
      return {
        node: cloned,
        title: 'Duplicate label',
        spec: 'REPEATED LABEL COPY',
        reason: `Duplicates "${donor.text}" from another row instead of naming this item uniquely.`,
        hint: hintForNode(node, 'Look for two rows or headings showing identical copy'),
        evidence: {
          sinId: 'sin-duplicate-label',
          level: 'L1',
          kind: 'text-mutation',
          beforeValue: before,
          afterValue: donor.text,
          detail: `copied label from ${donor.id}: "${donor.text}"`,
        },
      };
    },
  },

  // ================= L2 (7) =================
  {
    id: 'sin-low-contrast',
    level: 'L2',
    title: 'Low contrast text',
    isEligible: (node) =>
      (node.type === 'text' && node.tone !== 'onAccent' && node.text.length >= 4) ||
      (node.type === 'chip' && !node.active) ||
      node.type === 'toggle',
    apply: (node, theme, partialCtx) => {
      const ctx = defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-low-contrast');
      const bgHex = resolveBackgroundHex(theme, ctx.enclosingSurface);
      const ratio = wcagContrastRatio(theme.lowContrastText, bgHex);
      return {
        node: cloned,
        title: 'Low contrast text',
        spec: `${ratio.toFixed(1)}:1 · MIN 4.5:1`,
        reason: `Text fades to ${ratio.toFixed(1)}:1 contrast against its surface, failing WCAG AA readability.`,
        hint: hintForNode(node, 'Check for washed-out, barely legible text'),
        evidence: {
          sinId: 'sin-low-contrast',
          level: 'L2',
          kind: 'contrast-drop',
          visualFlag: 'sin-low-contrast',
          beforeValue: theme.textSecondary,
          afterValue: theme.lowContrastText,
          contrastRatio: Number(ratio.toFixed(2)),
          detail: `contrast=${ratio.toFixed(2)}:1 (${theme.lowContrastText} on ${bgHex})`,
        },
      };
    },
  },
  {
    id: 'sin-misaligned',
    level: 'L2',
    title: 'Misaligned row',
    isEligible: (node, ctx) => {
      if (ctx.inThreeColGrid) return false;
      if (
        node.type === 'text' &&
        ctx.parent?.type === 'stack' &&
        (ctx.parent.gap ?? 'sm') === 'none'
      ) {
        return false;
      }
      return (
        node.type === 'input' ||
        node.type === 'toggle' ||
        node.type === 'chip' ||
        (node.type === 'row' && node.role !== 'card') ||
        (node.type === 'text' && ctx.inLeftAlignedStack)
      );
    },
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-misaligned');
      return {
        node: cloned,
        title: 'Misaligned row',
        spec: 'OFFSET +12px / -3px',
        reason: 'Element sits 12px horizontally and 3px vertically off the surrounding layout grid.',
        hint: hintForNode(node, 'Follow vertical left edges to spot a shifted row or chip'),
        evidence: {
          sinId: 'sin-misaligned',
          level: 'L2',
          kind: 'layout-shift',
          visualFlag: 'sin-misaligned',
          detail: 'translate(12px, -3px) breaks baseline alignment',
        },
      };
    },
  },
  {
    id: 'sin-mismatched-corners',
    level: 'L2',
    title: 'Mismatched corners',
    isEligible: (node) => hasVisibleRoundedChrome(node),
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-mismatched-corners');
      return {
        node: cloned,
        title: 'Mismatched corners',
        spec: 'RADIUS 0px IN ROUNDED UI',
        reason: 'Sharp 0px square corners break the rounded radius rhythm used across every sibling.',
        hint: hintForNode(node, 'Check card, chip, or button corners for hard 0px edges'),
        evidence: {
          sinId: 'sin-mismatched-corners',
          level: 'L2',
          kind: 'layout-shift',
          visualFlag: 'sin-mismatched-corners',
          detail: 'border-radius=0px inside rounded token hierarchy',
        },
      };
    },
  },
  {
    id: 'sin-tiny-target',
    level: 'L2',
    title: 'Tiny tap target',
    isEligible: (node) =>
      (node.type === 'icon' && node.interactive !== false) ||
      (node.type === 'button' && !node.fullWidth && node.variant !== 'primary' && Boolean(node.icon)),
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-tiny-target');
      return {
        node: cloned,
        title: 'Tiny tap target',
        spec: '20×20px · MIN 44px',
        reason: 'Interactive control shrinks to 20×20px, well below the 44×44px touch target floor.',
        hint: hintForNode(node, 'Check small interactive icons or secondary controls'),
        evidence: {
          sinId: 'sin-tiny-target',
          level: 'L2',
          kind: 'target-shrink',
          visualFlag: 'sin-tiny-target',
          detail: 'size=20x20px (< 44x44px minimum touch target)',
        },
      };
    },
  },
  {
    id: 'sin-wrong-font',
    level: 'L2',
    title: 'Wrong typeface',
    isEligible: (node, ctx) =>
      !ctx.inThreeColGrid &&
      ((node.type === 'text' && node.variant !== 'mono' && node.text.length >= 8) ||
        (node.type === 'button' && node.label.length >= 6)),
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-wrong-font');
      return {
        node: cloned,
        title: 'Wrong typeface',
        spec: 'SERIF ITALIC IN SANS UI',
        reason: 'Falls back to unstyled italic Georgia serif inside a clean geometric sans interface.',
        hint: hintForNode(node, 'Spot copy rendered in a mismatched italic serif font'),
        evidence: {
          sinId: 'sin-wrong-font',
          level: 'L2',
          kind: 'typography-mismatch',
          visualFlag: 'sin-wrong-font',
          detail: "fontFamily='Georgia, serif' fontStyle='italic'",
        },
      };
    },
  },
  {
    id: 'sin-mixed-align',
    level: 'L2',
    title: 'Mixed alignment',
    isEligible: (node, ctx) =>
      node.type === 'text' &&
      !ctx.inThreeColGrid &&
      !ctx.rightAlignedRowChild &&
      ctx.inLeftAlignedStack &&
      node.align !== 'right' &&
      node.text.length <= 36,
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-mixed-align');
      return {
        node: cloned,
        title: 'Mixed alignment',
        spec: 'RIGHT-ALIGNED IN LEFT STACK',
        reason: 'Right-aligned text breaks flow inside an otherwise left-aligned vertical stack.',
        hint: hintForNode(node, 'Check left-aligned stacks for text drifting to the right edge'),
        evidence: {
          sinId: 'sin-mixed-align',
          level: 'L2',
          kind: 'layout-shift',
          visualFlag: 'sin-mixed-align',
          detail: 'text-align=right align-self=flex-end in left stack',
        },
      };
    },
  },
  {
    id: 'sin-broken-price',
    level: 'L2',
    title: 'Broken price',
    isEligible: (node) => hasCurrencyAmount(node),
    apply: (node, theme, partialCtx) => {
      const ctx = defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      let before = '$0.00';
      let after = '$NaN';
      let tokenAfter = '$NaN';

      if (cloned.type === 'text') {
        before = cloned.text;
        const broken = breakCurrencyString(before, ctx.seed);
        after = broken.after;
        tokenAfter = broken.tokenAfter;
        cloned.text = after;
      } else if (cloned.type === 'button') {
        before = cloned.label;
        const broken = breakCurrencyString(before, ctx.seed);
        after = broken.after;
        tokenAfter = broken.tokenAfter;
        cloned.label = after;
      } else if (cloned.type === 'toggle' && cloned.description) {
        before = cloned.description;
        const broken = breakCurrencyString(before, ctx.seed);
        after = broken.after;
        tokenAfter = broken.tokenAfter;
        cloned.description = after;
      }

      return {
        node: cloned,
        title: 'Broken price',
        spec: `MALFORMED "${tokenAfter}"`,
        reason: `Currency value renders unformatted (${tokenAfter}) instead of a valid two-decimal price.`,
        hint: hintForNode(node, 'Inspect prices and currency figures for formatting errors'),
        evidence: {
          sinId: 'sin-broken-price',
          level: 'L2',
          kind: 'text-mutation',
          beforeValue: before,
          afterValue: after,
          detail: `malformed price "${before}" -> "${after}"`,
        },
      };
    },
  },

  // ================= L3 (3) =================
  {
    id: 'sin-inverted-hierarchy',
    level: 'L3',
    title: 'Inverted hierarchy',
    isEligible: (node, ctx) => {
      if (node.type !== 'text') return false;
      if (node.variant === 'title' || node.variant === 'heading') {
        return true;
      }
      // Fallback for templates like signup-form with no title/heading text nodes in body
      return !ctx.hasHeadingTextOnScreen && node.variant === 'price';
    },
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node);
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-inverted-hierarchy');
      return {
        node: cloned,
        title: 'Inverted hierarchy',
        spec: 'HEADING 10.5px · OPACITY 0.78',
        reason: 'Key heading shrinks to muted 10.5px copy, making secondary text look more prominent.',
        hint: hintForNode(node, 'Look for a primary title or key figure that feels smaller than its caption'),
        evidence: {
          sinId: 'sin-inverted-hierarchy',
          level: 'L3',
          kind: 'hierarchy-inversion',
          visualFlag: 'sin-inverted-hierarchy',
          beforeValue: (node as TextNode).variant ?? 'heading',
          afterValue: '10.5px weight=400 opacity=0.78',
          detail: 'fontSize=10.5px fontWeight=400 opacity=0.78',
        },
      };
    },
  },
  {
    id: 'sin-no-affordance',
    level: 'L3',
    title: 'No tap affordance',
    isEligible: (node) =>
      node.type === 'button' && (node.variant ?? 'primary') !== 'ghost',
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node) as ButtonNode;
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-no-affordance');
      return {
        node: cloned,
        title: 'No tap affordance',
        spec: 'FLAT TEXT · NO CHROME',
        reason: 'Interactive action button strips its fill and border, disguising itself as inert body text.',
        hint: hintForNode(node, 'Check primary actions for a button missing its background or border'),
        evidence: {
          sinId: 'sin-no-affordance',
          level: 'L3',
          kind: 'affordance-loss',
          visualFlag: 'sin-no-affordance',
          beforeValue: cloned.variant ?? 'primary',
          afterValue: 'transparent bg + no border',
          detail: 'background=transparent border=none strips clickable affordance',
        },
      };
    },
  },
  {
    id: 'sin-inconsistent-icon',
    level: 'L3',
    title: 'Inconsistent icon',
    isEligible: (node) => node.type === 'icon',
    apply: (node, theme, partialCtx) => {
      void defaultContext(theme, partialCtx);
      const cloned = cloneNodeShallow(node) as IconNode;
      cloned.sinFlags = appendVisualFlag(cloned.sinFlags, 'sin-inconsistent-icon');
      return {
        node: cloned,
        title: 'Inconsistent icon',
        spec: '3px FILLED IN 1.9px SET',
        reason: 'Uses a heavy 3px solid-filled glyph at 1.22× scale beside thin 1.9px outline icons.',
        hint: hintForNode(node, 'Compare icon stroke weights and fills closely'),
        evidence: {
          sinId: 'sin-inconsistent-icon',
          level: 'L3',
          kind: 'icon-style-mismatch',
          visualFlag: 'sin-inconsistent-icon',
          detail: 'strokeWidth=3px fill=solid scale=1.22 vs 1.9px outline set',
        },
      };
    },
  },
];

export const SIN_BY_ID: Readonly<Record<SinVisualFlag, SinTransform>> = Object.fromEntries(
  SIN_TRANSFORMS.map((t) => [t.id, t]),
) as Record<SinVisualFlag, SinTransform>;

export type { InputNode, ToggleNode };
