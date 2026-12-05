import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCHETYPES } from '../src/server/content/archetypes/index';
import {
  SIN_BY_ID,
  SIN_TRANSFORMS,
  wcagContrastRatio,
  type DonorTextCandidate,
} from '../src/server/content/sins';
import { PRODUCT_PALETTES, type SceneNode, type SinVisualFlag } from '../src/shared/scene';

const ALL_EXPECTED_SIN_IDS: readonly SinVisualFlag[] = [
  'sin-clip',
  'sin-overlap',
  'sin-typo',
  'sin-offedge',
  'sin-broken-img',
  'sin-stretched',
  'sin-wrong-icon',
  'sin-duplicate-label',
  'sin-low-contrast',
  'sin-misaligned',
  'sin-mismatched-corners',
  'sin-tiny-target',
  'sin-wrong-font',
  'sin-mixed-align',
  'sin-broken-price',
  'sin-inverted-hierarchy',
  'sin-no-affordance',
  'sin-inconsistent-icon',
];

function collectSubtrees(
  node: SceneNode,
  parent: SceneNode | null = null,
  indexInParent = 0,
  inThreeColGrid = false,
): Array<{
  node: SceneNode;
  parent: SceneNode | null;
  indexInParent: number;
  inThreeColGrid: boolean;
}> {
  const out = [{ node, parent, indexInParent, inThreeColGrid }];
  if ('children' in node && Array.isArray(node.children)) {
    const nextGrid = inThreeColGrid || (node.type === 'grid' && node.columns === 3);
    for (let i = 0; i < node.children.length; i += 1) {
      out.push(...collectSubtrees(node.children[i]!, node, i, nextGrid));
    }
  }
  return out;
}

test('T14 sins: exact 18 transforms covering L1(8), L2(7), L3(3)', () => {
  assert.equal(SIN_TRANSFORMS.length, 18);
  const counts = { L1: 0, L2: 0, L3: 0 };
  const ids = new Set<SinVisualFlag>();

  for (const t of SIN_TRANSFORMS) {
    counts[t.level] += 1;
    ids.add(t.id);
    assert.equal(SIN_BY_ID[t.id], t);
  }

  assert.equal(counts.L1, 8);
  assert.equal(counts.L2, 7);
  assert.equal(counts.L3, 3);
  for (const id of ALL_EXPECTED_SIN_IDS) {
    assert.ok(ids.has(id), `Missing transform for ${id}`);
  }
});

test('T14 sins: every apply(node, theme) is pure and returns structured evidence across templates', () => {
  const lightTheme = PRODUCT_PALETTES['warm-stone'];
  const darkTheme = PRODUCT_PALETTES['studio-obsidian'];
  const covered = new Set<SinVisualFlag>();

  for (const archetype of ARCHETYPES) {
    const entries = collectSubtrees(archetype.root);
    const donors: DonorTextCandidate[] = entries
      .filter((e) => e.parent !== null && e.node.type === 'text' && e.node.text.length >= 4)
      .map((e) => ({ id: e.node.id, text: (e.node as { text: string }).text }));

    for (const sin of SIN_TRANSFORMS) {
      for (const entry of entries) {
        if (!entry.parent) continue;
        const ctx = {
          theme: lightTheme,
          root: archetype.root,
          parent: entry.parent,
          enclosingSurface: 'card' as const,
          indexInParent: entry.indexInParent,
          inThreeColGrid: entry.inThreeColGrid,
          rightAlignedRowChild:
            entry.parent.type === 'row' &&
            entry.parent.justify === 'between' &&
            entry.indexInParent > 0,
          inLeftAlignedStack:
            entry.parent.type === 'screen' || entry.parent.type === 'stack',
          hasHeadingTextOnScreen: entries.some(
            (x) =>
              x.parent !== null &&
              x.node.type === 'text' &&
              (x.node.variant === 'title' || x.node.variant === 'heading'),
          ),
          donorTexts: donors,
          seed: 42,
        };

        if (!sin.isEligible(entry.node, ctx)) continue;

        const beforeNodeJson = JSON.stringify(entry.node);
        const beforeThemeJson = JSON.stringify(darkTheme);
        const res = sin.apply(entry.node, darkTheme, ctx);

        // Input node and theme must remain untouched
        assert.equal(JSON.stringify(entry.node), beforeNodeJson, `${sin.id} mutated input node`);
        assert.equal(JSON.stringify(darkTheme), beforeThemeJson, `${sin.id} mutated theme`);

        assert.equal(res.evidence.sinId, sin.id);
        assert.equal(res.evidence.level, sin.level);
        assert.ok(res.evidence.detail.length > 0);
        assert.ok(res.title.length > 0);
        assert.ok(res.spec.length > 0);
        assert.ok(res.reason.length > 0);
        assert.ok(res.hint.length > 0);

        // Mutated clone actually differs structurally/content-wise from baseline
        assert.notEqual(JSON.stringify(res.node), beforeNodeJson, `${sin.id} produced a no-op node`);
        covered.add(sin.id);
        break;
      }
    }
  }

  for (const id of ALL_EXPECTED_SIN_IDS) {
    assert.ok(covered.has(id), `Transform ${id} never matched any node across all 14 archetypes`);
  }
});

test('T14 sins: low-contrast transform computes sub-2.6:1 contrast across all 8 palettes', () => {
  const sampleText: SceneNode = {
    id: 'sample-fee',
    type: 'text',
    text: 'Service fee',
    variant: 'caption',
    tone: 'secondary',
  };

  for (const palette of Object.values(PRODUCT_PALETTES)) {
    const resBg = SIN_BY_ID['sin-low-contrast'].apply(sampleText, palette, {
      enclosingSurface: 'bg',
    });
    const resSurface = SIN_BY_ID['sin-low-contrast'].apply(sampleText, palette, {
      enclosingSurface: 'card',
    });
    assert.ok(
      typeof resBg.evidence.contrastRatio === 'number' && resBg.evidence.contrastRatio < 2.6,
      `Expected low contrast ratio < 2.6 on ${palette.id} bg, got ${resBg.evidence.contrastRatio}`,
    );
    assert.ok(
      typeof resSurface.evidence.contrastRatio === 'number' && resSurface.evidence.contrastRatio < 2.6,
      `Expected low contrast ratio < 2.6 on ${palette.id} card, got ${resSurface.evidence.contrastRatio}`,
    );
    assert.ok(wcagContrastRatio('#FFFFFF', '#000000') > 20);
  }
});
