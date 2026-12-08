import {
  ARCHETYPE_ROTATION_DAYS,
  MIN_CROWD_FOCUS_DAY,
  type CrowdFocusId,
  type SinLevel,
  type WeekdayKey,
  type WeekdaySpec,
  type WeekdayTierMix,
} from '../../shared/config';
import {
  clampDayIndex,
  dateLabel,
  issueCodeOf,
  issueNumberOf,
  shortDateOf,
  weekdayOf,
} from '../../shared/day';
import { hashSeed, mulberry32, nextInt, seededShuffle, type Rng } from '../../shared/rng';
import {
  getProductPalette,
  type ProductArchetype,
  type ProductPalette,
  type ProductPaletteId,
  type ProductScene,
  type SceneNode,
  type ScreenNode,
  type SinVisualFlag,
} from '../../shared/scene';
import { ARCHETYPES } from '../content/archetypes/index';
import {
  SIN_TRANSFORMS,
  type DonorTextCandidate,
  type EnclosingSurfaceKind,
  type NodeTransformContext,
  type SinEvidence,
  type SinTransform,
} from '../content/sins';

const CURRENCY_PATTERN = /\$(\d+(?:,\d{3})*\.\d{2})/;

export interface GeneratedSin {
  readonly id: string;
  readonly sinId: SinVisualFlag;
  readonly level: SinLevel;
  readonly targetId: string;
  readonly sourceNodeId: string;
  readonly nodeType: SceneNode['type'];
  readonly title: string;
  readonly spec: string;
  readonly location: string;
  readonly reason: string;
  readonly hint: string;
  readonly evidence: SinEvidence;
}

export interface GeneratedPuzzle {
  readonly day: number;
  readonly issueNumber: number;
  readonly issueCode: string;
  readonly shortDate: string;
  readonly dateLabel: string;
  readonly weekday: WeekdayKey;
  readonly weekdaySpec: WeekdaySpec;
  readonly editionTag: string | null;
  readonly archetypeId: string;
  readonly category: string;
  readonly productName: string;
  readonly paletteId: ProductPaletteId;
  readonly palette: ProductPalette;
  readonly sinCount: number;
  readonly tierMix: WeekdayTierMix;
  readonly decoyCount: number;
  readonly scene: ProductScene;
  readonly sins: readonly GeneratedSin[];
  readonly ancestorMap: Readonly<Record<string, readonly string[]>>;
}

interface IndexedNode {
  readonly order: number;
  readonly sourceId: string;
  readonly node: SceneNode;
  readonly depth: number;
  readonly parent: SceneNode | null;
  readonly indexInParent: number;
  readonly prevSiblingSubtree: ReadonlySet<string> | null;
  readonly ancestorIds: readonly string[];
  readonly ancestorSet: ReadonlySet<string>;
  readonly subtreeIds: ReadonlySet<string>;
  readonly enclosingSurface: EnclosingSurfaceKind;
  readonly inThreeColGrid: boolean;
  readonly rightAlignedRowChild: boolean;
  readonly inLeftAlignedStack: boolean;
  readonly location: string;
}

interface PlacedSin {
  readonly sin: SinTransform;
  readonly indexed: IndexedNode;
  readonly resultNode: SceneNode;
  readonly title: string;
  readonly spec: string;
  readonly reason: string;
  readonly hint: string;
  readonly evidence: SinEvidence;
}

function shuffledArchetypeBlock(blockIndex: number): ProductArchetype[] {
  const rng = mulberry32(hashSeed('sinspot', 'archetype-block', blockIndex));
  const shuffled = seededShuffle(ARCHETYPES, rng);
  if (blockIndex > 0) {
    const prevBlock = shuffledArchetypeBlock(blockIndex - 1);
    const n = shuffled.length;
    const prevPosById = new Map<string, number>();
    for (let p = 0; p < prevBlock.length; p += 1) {
      prevPosById.set(prevBlock[p]!.archetypeId, p);
    }

    // Enforce min spacing > 3 days across block seams:
    // day index inside current block (n + pos) minus prevPos must be >= 4.
    for (let pos = 0; pos < 3 && pos < n; pos += 1) {
      const cur = shuffled[pos]!;
      const prevPos = prevPosById.get(cur.archetypeId);
      if (prevPos !== undefined && n + pos - prevPos <= 3) {
        // Any candidate currently at index >= 3 satisfies (n + 3 - prevPos >= 4) and
        // swapping an earlier index >= 3 into `pos` satisfies (n + pos - prevPosCandidate > 3).
        const safeIndices: number[] = [];
        for (let k = 3; k < n; k += 1) {
          const candPrevPos = prevPosById.get(shuffled[k]!.archetypeId);
          if (candPrevPos === undefined || n + pos - candPrevPos > 3) {
            safeIndices.push(k);
          }
        }
        if (safeIndices.length > 0) {
          const pickIdx =
            safeIndices[hashSeed('sinspot', 'boundary-swap', blockIndex, pos) % safeIndices.length]!;
          shuffled[pos] = shuffled[pickIdx]!;
          shuffled[pickIdx] = cur;
        }
      }
    }
  }
  return shuffled;
}

interface ArchetypeCycleVariant {
  readonly productName?: string;
  readonly rootTitle?: string;
  readonly texts?: Readonly<Record<string, string>>;
}

const CYCLE_VARIANTS: Readonly<Record<string, readonly [ArchetypeCycleVariant, ArchetypeCycleVariant]>> = {
  'bank-transfer': [
    {
      productName: 'ClearLedger',
      texts: { 'bt-recipient-name': 'Omar Hassan', 'bt-recipient-handle': '@omarhassan · Instant wire' },
    },
    {
      productName: 'Harbor Pay',
      texts: { 'bt-recipient-name': 'Elena Rostova', 'bt-recipient-handle': '@erostova · Checking' },
    },
  ],
  'boarding-pass': [
    {
      productName: 'Meridian Air',
      texts: { 'bp-route-title': 'LAX → NRT', 'bp-aircraft-sub': 'Los Angeles to Tokyo · Airbus A350' },
    },
    {
      productName: 'Nordic Jet',
      texts: { 'bp-route-title': 'BOS → LHR', 'bp-aircraft-sub': 'Boston to London · Dreamliner' },
    },
  ],
  'calendar-event': [
    {
      productName: 'Daybook',
      rootTitle: 'Sprint Handoff',
      texts: { 'ce-location-title': 'Studio B · West Wing', 'ce-guest-1-name': 'Soren Park · Lead' },
    },
    {
      productName: 'Cadence',
      rootTitle: 'Release Check',
      texts: { 'ce-location-title': 'Room 204 · Hybrid', 'ce-guest-1-name': 'Maya Chen · PM' },
    },
  ],
  'chat-thread': [
    {
      productName: 'Threadline',
      rootTitle: '#design-qa',
      texts: { 'ct-msg-1-name': 'Mateo Silva', 'ct-msg-1-time': '14:20' },
    },
    {
      productName: 'PylonChat',
      rootTitle: '#release-room',
      texts: { 'ct-msg-1-name': 'Priya Nair', 'ct-msg-1-time': '16:05' },
    },
  ],
  'fitness-summary': [
    {
      productName: 'StrideLog',
      rootTitle: 'Tempo Trail',
      texts: { 'fs-dist-val': '8.2 km', 'fs-time-val': '39:45' },
    },
    {
      productName: 'PulseTrack',
      rootTitle: 'Track Intervals',
      texts: { 'fs-dist-val': '5.0 km', 'fs-time-val': '22:10' },
    },
  ],
  'food-checkout': [
    {
      productName: 'Nori & Broth',
      rootTitle: 'Nori & Broth',
      texts: { 'fc-item-title': 'Yuzu Ramen Bowl' },
    },
    {
      productName: 'Hearth & Grain',
      rootTitle: 'Hearth & Grain',
      texts: { 'fc-item-title': 'Roasted Harvest Plate' },
    },
  ],
  'music-player': [
    {
      productName: 'Fidelity',
      texts: { 'mp-track-title': 'Velvet Static', 'mp-artist-name': 'Kaito · Studio Master' },
    },
    {
      productName: 'Monolith Audio',
      texts: { 'mp-track-title': 'Northern Drift', 'mp-artist-name': 'Aria Lin · FLAC' },
    },
  ],
  'profile-settings': [
    {
      productName: 'Atelier ID',
      texts: { 'ps-name': 'Devon Alverez', 'ps-plan-price': 'Plus Plan · $12.00 / mo' },
    },
    {
      productName: 'Relay Profile',
      texts: { 'ps-name': 'Hannah Cho', 'ps-plan-price': 'Team Plan · $12.00 / mo' },
    },
  ],
  'ride-summary': [
    {
      productName: 'SwiftCab',
      texts: { 'rs-driver-name': 'Priya S. · Charcoal EV', 'rs-driver-rating': '4.98 Rating · 890 completed trips' },
    },
    {
      productName: 'CurbLink',
      texts: { 'rs-driver-name': 'Marco R. · White Sedan', 'rs-driver-rating': '4.94 Rating · 640 completed trips' },
    },
  ],
  'shopping-cart': [
    {
      productName: 'Fieldwork Goods',
      texts: { 'sc-item-1-title': 'Waxed Canvas Tote', 'sc-item-1-sub': 'Moss Green · One Size · Qty 1' },
    },
    {
      productName: 'Kiln & Thread',
      texts: { 'sc-item-1-title': 'Brushed Wool Overshirt', 'sc-item-1-sub': 'Heather Grey · Size L · Qty 1' },
    },
  ],
  'signup-form': [
    {
      productName: 'VectorBase',
      texts: { 'sf-trial-label': 'Pro workspace · 14-day free trial' },
    },
    {
      productName: 'LedgerOS',
      texts: { 'sf-trial-label': 'Studio workspace · 14-day free trial' },
    },
  ],
  'streaming-episode': [
    {
      productName: 'KinoVault',
      rootTitle: 'Static Harbor',
      texts: { 'se-ep-title': 'Amber Beacon' },
    },
    {
      productName: 'FrameHouse',
      rootTitle: 'Winter Relay',
      texts: { 'se-ep-title': 'Quiet Horizon' },
    },
  ],
  'transit-departures': [
    {
      productName: 'RailPulse',
      rootTitle: 'Union Concourse',
      texts: { 'td-route-text': 'Line B → West Harbor', 'td-dep-1-title': 'EXP 118 · Midtown' },
    },
    {
      productName: 'CityLink',
      rootTitle: 'South Terminal',
      texts: { 'td-route-text': 'Line C → Civic Center', 'td-dep-1-title': 'EXP 209 · Bayside' },
    },
  ],
  'weather-dashboard': [
    {
      productName: 'Barometer',
      rootTitle: 'Seattle',
      texts: { 'wd-temp-now': '14°C · Light Drizzle', 'wd-temp-feels': 'Feels like 13° · High 16° / Low 9°' },
    },
    {
      productName: 'Cirrus',
      rootTitle: 'Chicago',
      texts: { 'wd-temp-now': '22°C · Crisp Breeze', 'wd-temp-feels': 'Feels like 21° · High 24° / Low 14°' },
    },
  ],
};

function applyCycleCopyVariant(base: ProductArchetype, cycleIndex: number): ProductArchetype {
  const slot = cycleIndex % 3;
  if (slot === 0) return base;
  const pair = CYCLE_VARIANTS[base.archetypeId];
  const variant = pair?.[slot - 1];
  if (!variant) return base;

  const cloned = structuredClone(base);
  if (variant.productName) {
    (cloned as { productName: string }).productName = variant.productName;
  }
  if (variant.rootTitle) {
    cloned.root.title = variant.rootTitle;
  }
  if (variant.texts) {
    const patchTexts = (node: SceneNode) => {
      if (node.type === 'text' && variant.texts && variant.texts[node.id]) {
        node.text = variant.texts[node.id]!;
      }
      if ('children' in node && Array.isArray(node.children)) {
        for (const child of node.children) patchTexts(child);
      }
    };
    patchTexts(cloned.root);
  }
  return cloned;
}

/**
 * Deterministic 14-day block shuffle with zero repeats inside any 14-day block
 * and zero back-to-back repeats across block boundaries.
 */
export function archetypeForDay(day: number): ProductArchetype {
  const safeDay = clampDayIndex(day);
  const blockSize = Math.min(ARCHETYPE_ROTATION_DAYS, ARCHETYPES.length);
  const blockIndex = Math.floor(safeDay / blockSize);
  const posInBlock = safeDay % blockSize;
  const order = shuffledArchetypeBlock(blockIndex);
  return order[posInBlock]!;
}

function deriveSurface(
  node: SceneNode,
  inherited: EnclosingSurfaceKind,
): EnclosingSurfaceKind {
  if ('surface' in node && node.surface && node.surface !== 'none') {
    return node.surface;
  }
  return inherited;
}

function formatSnippetText(node: SceneNode): string | null {
  switch (node.type) {
    case 'text':
      return node.text;
    case 'button':
    case 'chip':
    case 'toggle':
      return node.label;
    case 'input':
      return node.label ?? node.placeholder ?? node.value;
    case 'icon':
      return node.label ?? `${node.name} icon`;
    case 'image':
      return node.caption ?? `${node.art} visual`;
    case 'progress':
      return node.label ?? 'progress bar';
    default:
      return null;
  }
}

function resolveHumanLocation(
  node: SceneNode,
  ancestors: readonly SceneNode[],
  screen: ScreenNode,
): string {
  if (node.location && node.location.trim().length > 0) {
    return node.location.trim();
  }

  let sectionLocation: string | null = null;
  for (let i = ancestors.length - 1; i >= 1; i -= 1) {
    const anc = ancestors[i];
    if (anc?.location && anc.location.trim().length > 0) {
      sectionLocation = anc.location.trim();
      break;
    }
  }

  const snippet = formatSnippetText(node);
  const section = sectionLocation ?? (screen.title ? `${screen.title} screen` : 'screen body');
  if (snippet && snippet.trim().length > 0) {
    const clean = snippet.trim().slice(0, 32);
    return `"${clean}", ${section}`;
  }
  return `${node.type} element, ${section}`;
}

function collectSubtreeIds(node: SceneNode): Set<string> {
  const ids = new Set<string>([node.id]);
  if ('children' in node && Array.isArray(node.children)) {
    for (const child of node.children) {
      for (const id of collectSubtreeIds(child)) {
        ids.add(id);
      }
    }
  }
  return ids;
}

function indexArchetypeTree(root: ScreenNode): {
  readonly items: readonly IndexedNode[];
  readonly byId: ReadonlyMap<string, IndexedNode>;
  readonly donorTexts: readonly DonorTextCandidate[];
  readonly hasHeadingTextOnScreen: boolean;
} {
  const items: IndexedNode[] = [];
  const byId = new Map<string, IndexedNode>();
  const donorTexts: DonorTextCandidate[] = [];
  let hasHeadingTextOnScreen = false;
  let orderCounter = 0;

  function visit(
    node: SceneNode,
    depth: number,
    parent: SceneNode | null,
    indexInParent: number,
    prevSiblingSubtree: ReadonlySet<string> | null,
    ancestorNodes: readonly SceneNode[],
    enclosingSurface: EnclosingSurfaceKind,
    inThreeColGrid: boolean,
  ): void {
    const myOrder = orderCounter;
    orderCounter += 1;
    const ancestorIds = [...ancestorNodes.map((a) => a.id), node.id];
    const ancestorSet = new Set(ancestorIds);
    const subtreeIds = collectSubtreeIds(node);

    const siblingCount =
      parent && 'children' in parent && Array.isArray(parent.children)
        ? parent.children.length
        : 0;
    const rightAlignedRowChild =
      parent?.type === 'row' &&
      parent.justify === 'between' &&
      siblingCount >= 2 &&
      indexInParent === siblingCount - 1;

    const inLeftAlignedStack =
      parent !== null &&
      (parent.type === 'screen' ||
        (parent.type === 'stack' &&
          parent.align !== 'end' &&
          parent.align !== 'center'));

    const indexed: IndexedNode = {
      order: myOrder,
      sourceId: node.id,
      node,
      depth,
      parent,
      indexInParent,
      prevSiblingSubtree,
      ancestorIds,
      ancestorSet,
      subtreeIds,
      enclosingSurface,
      inThreeColGrid,
      rightAlignedRowChild,
      inLeftAlignedStack,
      location: resolveHumanLocation(node, ancestorNodes, root),
    };

    items.push(indexed);
    byId.set(node.id, indexed);

    if (depth >= 1 && node.type === 'text') {
      if (node.variant === 'title' || node.variant === 'heading') {
        hasHeadingTextOnScreen = true;
      }
      if (
        node.variant !== 'mono' &&
        !CURRENCY_PATTERN.test(node.text) &&
        node.text.length >= 4 &&
        node.text.length <= 36
      ) {
        donorTexts.push({ id: node.id, text: node.text });
      }
    }

    if ('children' in node && Array.isArray(node.children)) {
      const nextSurface = deriveSurface(node, enclosingSurface);
      const nextGrid = inThreeColGrid || (node.type === 'grid' && node.columns === 3);
      const nextAncestors = [...ancestorNodes, node];
      let prevChildSubtree: ReadonlySet<string> | null = null;
      for (let i = 0; i < node.children.length; i += 1) {
        const child = node.children[i]!;
        visit(
          child,
          depth + 1,
          node,
          i,
          prevChildSubtree,
          nextAncestors,
          nextSurface,
          nextGrid,
        );
        prevChildSubtree = collectSubtreeIds(child);
      }
    }
  }

  visit(root, 0, null, 0, null, [], 'bg', false);
  return { items, byId, donorTexts, hasHeadingTextOnScreen };
}

function buildTransformContext(
  indexed: IndexedNode,
  root: ScreenNode,
  theme: ProductPalette,
  hasHeadingTextOnScreen: boolean,
  donorTexts: readonly DonorTextCandidate[],
  seed: number,
): NodeTransformContext {
  return {
    theme,
    root,
    parent: indexed.parent,
    enclosingSurface: indexed.enclosingSurface,
    indexInParent: indexed.indexInParent,
    inThreeColGrid: indexed.inThreeColGrid,
    rightAlignedRowChild: indexed.rightAlignedRowChild,
    inLeftAlignedStack: indexed.inLeftAlignedStack,
    hasHeadingTextOnScreen,
    donorTexts,
    seed,
  };
}

function conflictsWithPlaced(
  candSin: SinTransform,
  candNode: IndexedNode,
  placed: readonly PlacedSin[],
): boolean {
  const shiftsIntoPrev = candSin.id === 'sin-overlap' || candSin.id === 'sin-misaligned';
  for (const prev of placed) {
    if (prev.sin.id === candSin.id) return true;
    if (prev.indexed.sourceId === candNode.sourceId) return true;
    // Mutual ancestor-descendant exclusion so tapping one sin never hits another.
    if (
      prev.indexed.ancestorSet.has(candNode.sourceId) ||
      candNode.ancestorSet.has(prev.indexed.sourceId)
    ) {
      return true;
    }
    // Spatial shift sins (sin-overlap -16px, sin-misaligned +12px/-3px) must stay clear of
    // preceding siblings and adjacent children inside the same tight parent container.
    if (shiftsIntoPrev && candNode.prevSiblingSubtree?.has(prev.indexed.sourceId)) {
      return true;
    }
    const prevShiftsIntoPrev =
      prev.sin.id === 'sin-overlap' || prev.sin.id === 'sin-misaligned';
    if (prevShiftsIntoPrev && prev.indexed.prevSiblingSubtree?.has(candNode.sourceId)) {
      return true;
    }
    if (
      (candSin.id === 'sin-misaligned' || prev.sin.id === 'sin-misaligned') &&
      candNode.parent &&
      prev.indexed.parent &&
      candNode.parent.id === prev.indexed.parent.id &&
      (candNode.parent.type === 'row' ||
        candNode.parent.type === 'grid' ||
        (candNode.parent.type === 'stack' &&
          (candNode.parent.gap === 'none' || candNode.parent.gap === 'xs')))
    ) {
      return true;
    }
  }
  return false;
}

const FOCUS_PREFERRED_SINS: Partial<Record<CrowdFocusId, ReadonlySet<SinVisualFlag>>> = {
  'typography-contrast': new Set<SinVisualFlag>([
    'sin-low-contrast',
    'sin-wrong-font',
    'sin-inverted-hierarchy',
    'sin-typo',
    'sin-mixed-align',
  ]),
  'targets-layout': new Set<SinVisualFlag>([
    'sin-tiny-target',
    'sin-clip',
    'sin-overlap',
    'sin-misaligned',
    'sin-offedge',
    'sin-mismatched-corners',
  ]),
};

function solveTieredAssignments(
  tierRequests: readonly SinLevel[],
  candidates: readonly IndexedNode[],
  root: ScreenNode,
  theme: ProductPalette,
  hasHeadingTextOnScreen: boolean,
  donorTexts: readonly DonorTextCandidate[],
  rng: Rng,
  baseSeed: number,
  focusMode?: CrowdFocusId | null,
): PlacedSin[] {
  const placed: PlacedSin[] = [];

  // Precompute eligible candidates per transform on this archetype
  const bySinId = new Map<SinVisualFlag, { sin: SinTransform; nodes: IndexedNode[] }>();
  for (const sin of SIN_TRANSFORMS) {
    const matching: IndexedNode[] = [];
    for (const item of candidates) {
      if (item.depth === 0) continue; // Root screen never owns a sin directly.
      const ctx = buildTransformContext(
        item,
        root,
        theme,
        hasHeadingTextOnScreen,
        donorTexts,
        baseSeed,
      );
      if (sin.isEligible(item.node, ctx)) {
        matching.push(item);
      }
    }
    bySinId.set(sin.id, { sin, nodes: matching });
  }

  const preferredSet = focusMode ? FOCUS_PREFERRED_SINS[focusMode] : undefined;

  function backtrack(slotIndex: number): boolean {
    if (slotIndex >= tierRequests.length) {
      return true;
    }
    const tier = tierRequests[slotIndex]!;
    const shuffledTransforms = seededShuffle(
      SIN_TRANSFORMS.filter((s) => s.level === tier),
      rng,
    );
    const tierTransforms = preferredSet
      ? [
          ...shuffledTransforms.filter((s) => preferredSet.has(s.id)),
          ...shuffledTransforms.filter((s) => !preferredSet.has(s.id)),
        ]
      : shuffledTransforms;

    for (const sin of tierTransforms) {
      if (placed.some((p) => p.sin.id === sin.id)) continue;
      const entry = bySinId.get(sin.id);
      if (!entry || entry.nodes.length === 0) continue;
      const nodeOrder = seededShuffle(entry.nodes, rng);

      for (const cand of nodeOrder) {
        if (conflictsWithPlaced(sin, cand, placed)) continue;

        const ctxSeed = hashSeed(baseSeed, sin.id, cand.sourceId, slotIndex);
        const ctx = buildTransformContext(
          cand,
          root,
          theme,
          hasHeadingTextOnScreen,
          donorTexts,
          ctxSeed,
        );
        const applied = sin.apply(cand.node, theme, ctx);
        placed.push({
          sin,
          indexed: cand,
          resultNode: applied.node,
          title: applied.title,
          spec: applied.spec,
          reason: applied.reason,
          hint: applied.hint,
          evidence: applied.evidence,
        });

        if (backtrack(slotIndex + 1)) {
          return true;
        }
        placed.pop();
      }
    }

    return false;
  }

  const solved = backtrack(0);
  if (!solved) {
    throw new Error(
      `Failed to solve ${tierRequests.join(',')} sins on archetype "${root.id}" (seed=${baseSeed})`,
    );
  }
  return placed;
}

function generateOpaqueNidMap(
  items: readonly IndexedNode[],
  seed: number,
): Map<string, string> {
  const rng = mulberry32(seed);
  const map = new Map<string, string>();
  const used = new Set<string>();

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i]!;
    let candidate: string;
    do {
      const hex = nextInt(rng, 0x1000, 0xffff + 1).toString(16);
      candidate = `n${String(i).padStart(2, '0')}_${hex}`;
    } while (used.has(candidate) || candidate === item.sourceId);
    used.add(candidate);
    map.set(item.sourceId, candidate);
  }

  return map;
}

function rewriteTreeWithMutations(
  node: SceneNode,
  nidMap: ReadonlyMap<string, string>,
  mutatedBySourceId: ReadonlyMap<string, SceneNode>,
  parentOpaqueChain: readonly string[],
  ancestorMap: Record<string, readonly string[]>,
): SceneNode {
  const replacement = mutatedBySourceId.get(node.id);
  const base = structuredClone(replacement ?? node);
  const opaqueId = nidMap.get(node.id);
  if (!opaqueId) {
    throw new Error(`Missing opaque nid mapping for source node "${node.id}"`);
  }
  const chain = [opaqueId, ...parentOpaqueChain];
  ancestorMap[opaqueId] = chain;
  base.id = opaqueId;

  if ('children' in base && Array.isArray(base.children)) {
    base.children = base.children.map((child) =>
      rewriteTreeWithMutations(child, nidMap, mutatedBySourceId, chain, ancestorMap),
    );
  }

  return base;
}

/**
 * Generate the complete, deterministic daily puzzle for any day index >= 0.
 * Pure & deterministic — zero I/O, zero mutation of source archetype templates.
 */
export function puzzleForDay(
  day: number,
  options?: {
    readonly archetypeOverride?: ProductArchetype;
    readonly paletteSlot?: 0 | 1;
    readonly salt?: string;
    readonly focusMode?: CrowdFocusId | null | undefined;
  },
): GeneratedPuzzle {
  const safeDay = clampDayIndex(day);
  const weekdaySpec = weekdayOf(safeDay);
  const rawArchetype = options?.archetypeOverride ?? archetypeForDay(safeDay);
  const cycleIndex = Math.floor(safeDay / ARCHETYPE_ROTATION_DAYS);
  const archetype = options?.archetypeOverride
    ? rawArchetype
    : applyCycleCopyVariant(rawArchetype, cycleIndex);
  const activeSalt = safeDay >= 7 && options?.salt ? options.salt : '';
  const activeFocus =
    safeDay >= MIN_CROWD_FOCUS_DAY && options?.focusMode ? options.focusMode : null;
  const seedFocus =
    activeFocus && FOCUS_PREFERRED_SINS[activeFocus] ? activeFocus : null;

  const seed = activeSalt || seedFocus
    ? hashSeed(
        'sinspot',
        'puzzle-v1',
        safeDay,
        archetype.archetypeId,
        activeSalt || '-',
        seedFocus ?? '-',
      )
    : hashSeed('sinspot', 'puzzle-v1', safeDay, archetype.archetypeId);
  const rng = mulberry32(seed);
  const paletteSlot = options?.paletteSlot ?? (nextInt(rng, 0, 2) as 0 | 1);
  const paletteId = archetype.palettes[paletteSlot] ?? archetype.palettes[0];
  const palette = getProductPalette(paletteId);

  const indexedTree = indexArchetypeTree(archetype.root);
  const eligibleCandidates = indexedTree.items.filter((item) => item.depth >= 1);

  // Solve most constrained tier first (L3 -> L2 -> L1) to avoid greedy lockouts.
  const tierRequests: SinLevel[] = [
    ...Array.from({ length: weekdaySpec.tiers.L3 }, () => 'L3' as const),
    ...Array.from({ length: weekdaySpec.tiers.L2 }, () => 'L2' as const),
    ...Array.from({ length: weekdaySpec.tiers.L1 }, () => 'L1' as const),
  ];

  const placed = solveTieredAssignments(
    tierRequests,
    eligibleCandidates,
    archetype.root,
    palette,
    indexedTree.hasHeadingTextOnScreen,
    indexedTree.donorTexts,
    rng,
    seed,
    activeFocus,
  );

  // Present found/answer sins in visual top-to-bottom DFS reading order.
  const sortedPlaced = placed.slice().sort((a, b) => a.indexed.order - b.indexed.order);

  const nidSeed = hashSeed('sinspot', 'runtime-nids', safeDay, archetype.archetypeId, seed);
  const nidMap = generateOpaqueNidMap(indexedTree.items, nidSeed);
  const mutatedBySourceId = new Map<string, SceneNode>();
  for (const item of sortedPlaced) {
    mutatedBySourceId.set(item.indexed.sourceId, item.resultNode);
  }

  const ancestorMap: Record<string, readonly string[]> = {};
  const generatedRoot = rewriteTreeWithMutations(
    archetype.root,
    nidMap,
    mutatedBySourceId,
    [],
    ancestorMap,
  ) as ScreenNode;

  const sins: GeneratedSin[] = sortedPlaced.map((item, idx) => {
    const runtimeTargetId = nidMap.get(item.indexed.sourceId);
    if (!runtimeTargetId) {
      throw new Error(`Missing runtime target id for ${item.indexed.sourceId}`);
    }
    return {
      id: `s${idx + 1}`,
      sinId: item.sin.id,
      level: item.sin.level,
      targetId: runtimeTargetId,
      sourceNodeId: item.indexed.sourceId,
      nodeType: item.indexed.node.type,
      title: item.title,
      spec: item.spec,
      location: item.indexed.location,
      reason: item.reason,
      hint: item.hint,
      evidence: item.evidence,
    };
  });

  const scene: ProductScene = {
    archetypeId: archetype.archetypeId,
    productName: archetype.productName,
    category: archetype.category,
    paletteId,
    root: generatedRoot,
  };

  return {
    day: safeDay,
    issueNumber: issueNumberOf(safeDay),
    issueCode: issueCodeOf(safeDay),
    shortDate: shortDateOf(safeDay),
    dateLabel: dateLabel(safeDay),
    weekday: weekdaySpec.key,
    weekdaySpec,
    editionTag: weekdaySpec.editionTag,
    archetypeId: archetype.archetypeId,
    category: archetype.category,
    productName: archetype.productName,
    paletteId,
    palette,
    sinCount: weekdaySpec.sinCount,
    tierMix: weekdaySpec.tierMix,
    decoyCount: Math.max(0, eligibleCandidates.length - sins.length),
    scene,
    sins,
    ancestorMap,
  };
}

/**
 * Strip runtime node IDs and injected sin flags so generated scenes can be diffed
 * against clean archetypes in automated validation tests.
 */
function stripNodeToComparable(
  node: SceneNode,
  mutatedTargetIds: ReadonlySet<string>,
): unknown {
  const clone = structuredClone(node) as unknown as Record<string, unknown>;
  const isMutated = mutatedTargetIds.has(node.id);
  delete clone.id;
  delete clone.sinFlags;
  delete clone.fx;
  if (isMutated) {
    // Only non-mutated nodes must match verbatim; mutated node text/icon changes are verified separately.
    return { __mutatedSin: true, type: node.type };
  }
  if ('children' in clone && Array.isArray(clone.children)) {
    clone.children = (node as { children: SceneNode[] }).children.map((child) =>
      stripNodeToComparable(child, mutatedTargetIds),
    );
  }
  return clone;
}

/**
 * Validate a generated puzzle against every T14 structural and gameplay invariant.
 * Returns an empty array when valid, or human-readable error strings otherwise.
 */
export function validateGeneratedPuzzle(
  puzzle: GeneratedPuzzle,
  sourceArchetype?: ProductArchetype,
): readonly string[] {
  const errors: string[] = [];
  const expectedCurve = weekdayOf(puzzle.day);

  if (puzzle.sinCount !== expectedCurve.sinCount) {
    errors.push(
      `Day ${puzzle.day}: expected ${expectedCurve.sinCount} sins, got ${puzzle.sinCount}`,
    );
  }
  if (puzzle.sins.length !== expectedCurve.sinCount) {
    errors.push(
      `Day ${puzzle.day}: sins.length=${puzzle.sins.length} !== ${expectedCurve.sinCount}`,
    );
  }
  if (puzzle.editionTag !== expectedCurve.editionTag) {
    errors.push(
      `Day ${puzzle.day}: editionTag "${puzzle.editionTag}" !== "${expectedCurve.editionTag}"`,
    );
  }

  const tierCounts: Record<SinLevel, number> = { L1: 0, L2: 0, L3: 0 };
  const seenSinIds = new Set<SinVisualFlag>();
  const seenTargets = new Set<string>();
  const targetAncestors = new Map<string, ReadonlySet<string>>();

  for (const sin of puzzle.sins) {
    tierCounts[sin.level] += 1;
    if (seenSinIds.has(sin.sinId)) {
      errors.push(`Day ${puzzle.day}: duplicate sinId "${sin.sinId}"`);
    }
    seenSinIds.add(sin.sinId);

    if (seenTargets.has(sin.targetId)) {
      errors.push(`Day ${puzzle.day}: duplicate targetId "${sin.targetId}"`);
    }
    seenTargets.add(sin.targetId);

    if (sin.targetId === puzzle.scene.root.id) {
      errors.push(`Day ${puzzle.day}: sin "${sin.sinId}" targets root screen node`);
    }
    if (sin.targetId === sin.sourceNodeId) {
      errors.push(`Day ${puzzle.day}: non-opaque targetId "${sin.targetId}"`);
    }

    const chain = puzzle.ancestorMap[sin.targetId];
    if (!chain || chain.length < 2) {
      errors.push(`Day ${puzzle.day}: invalid ancestor chain for target "${sin.targetId}"`);
    } else {
      targetAncestors.set(sin.targetId, new Set(chain));
    }

    if (!sin.title || !sin.spec || !sin.location || !sin.reason || !sin.hint) {
      errors.push(`Day ${puzzle.day}: incomplete metadata on sin "${sin.id}"`);
    }
  }

  // Mutual ancestor-disjoint check across all sins
  for (let i = 0; i < puzzle.sins.length; i += 1) {
    for (let j = i + 1; j < puzzle.sins.length; j += 1) {
      const a = puzzle.sins[i]!;
      const b = puzzle.sins[j]!;
      const chainA = targetAncestors.get(a.targetId);
      const chainB = targetAncestors.get(b.targetId);
      if (chainA?.has(b.targetId) || chainB?.has(a.targetId)) {
        errors.push(
          `Day ${puzzle.day}: ancestor collision between ${a.sinId}(${a.targetId}) and ${b.sinId}(${b.targetId})`,
        );
      }
    }
  }

  if (
    tierCounts.L1 !== expectedCurve.tiers.L1 ||
    tierCounts.L2 !== expectedCurve.tiers.L2 ||
    tierCounts.L3 !== expectedCurve.tiers.L3
  ) {
    errors.push(
      `Day ${puzzle.day}: tier counts L1=${tierCounts.L1},L2=${tierCounts.L2},L3=${tierCounts.L3} !== ${expectedCurve.tierMix.join(',')}`,
    );
  }

  // Verify opaque unique IDs across the whole scene tree
  const runtimeIds = new Set<string>();
  const walkIds = (node: SceneNode): void => {
    if (runtimeIds.has(node.id)) {
      errors.push(`Day ${puzzle.day}: duplicate runtime nid "${node.id}"`);
    }
    runtimeIds.add(node.id);
    if ('children' in node && Array.isArray(node.children)) {
      for (const c of node.children) walkIds(c);
    }
  };
  walkIds(puzzle.scene.root);

  if (sourceArchetype) {
    const cycleIndex = Math.floor(clampDayIndex(puzzle.day) / ARCHETYPE_ROTATION_DAYS);
    const expectedBaseline = applyCycleCopyVariant(sourceArchetype, cycleIndex);
    const matchesRawOrVaried = (cmpTarget: ProductArchetype) => {
      if (!cmpTarget.palettes.includes(puzzle.paletteId)) {
        return false;
      }
      const mutatedRuntimeTargets = new Set(puzzle.sins.map((s) => s.targetId));
      const genComparable = stripNodeToComparable(puzzle.scene.root, mutatedRuntimeTargets);
      const mutatedSourceIds = new Set(puzzle.sins.map((s) => s.sourceNodeId));
      const stripClean = (n: SceneNode): unknown => {
        const c = structuredClone(n) as unknown as Record<string, unknown>;
        delete c.id;
        delete c.sinFlags;
        if (mutatedSourceIds.has(n.id)) {
          return { __mutatedSin: true, type: n.type };
        }
        if ('children' in c && Array.isArray(c.children)) {
          c.children = (n as { children: SceneNode[] }).children.map(stripClean);
        }
        return c;
      };
      const cleanComparable = stripClean(cmpTarget.root);
      return JSON.stringify(genComparable) === JSON.stringify(cleanComparable);
    };
    if (!matchesRawOrVaried(expectedBaseline) && !matchesRawOrVaried(sourceArchetype)) {
      errors.push(`Day ${puzzle.day}: non-sin nodes differ from clean template "${sourceArchetype.archetypeId}"`);
    }
  }

  return errors;
}

/**
 * Generate a randomized un-scored Endless Audit Blitz puzzle for any archetype index and seed.
 */
export function generateBlitzPuzzle(
  salt: string,
  archetypeIndex: number,
  paletteSlot: 0 | 1,
): GeneratedPuzzle {
  const safeIdx = Math.abs(archetypeIndex) % ARCHETYPES.length;
  const base = ARCHETYPES[safeIdx]!;
  const seedHash = hashSeed('blitz', salt, safeIdx);
  const varied = applyCycleCopyVariant(base, seedHash % 3);
  // Use synthetic Friday/Thursday-like day >= 7 so 3-4 sins deal quickly and salt isolates answers.
  const syntheticDay = 7 + (seedHash % 7);
  return puzzleForDay(syntheticDay, {
    archetypeOverride: varied,
    paletteSlot,
    salt,
  });
}
