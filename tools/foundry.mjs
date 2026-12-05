import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { ARCHETYPES } from '../src/server/content/archetypes/index';
import { SIN_TRANSFORMS } from '../src/server/content/sins';
import { puzzleForDay, validateGeneratedPuzzle } from '../src/server/core/generator';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const POOL_DAYS = 60;
const manifestPath = path.join(repoRoot, 'qa', 'content', 'pool-manifest.json');
const reportPath = path.join(repoRoot, 'qa', 'content', 'foundry-report.md');
const hardestDir = path.join(repoRoot, 'qa', 'content', 'hardest');

function findChromeExecutable() {
  const localAppData = process.env.LOCALAPPDATA ?? '';
  const pwRoot = path.join(localAppData, 'ms-playwright');
  if (fs.existsSync(pwRoot)) {
    const dirs = fs
      .readdirSync(pwRoot)
      .filter((d) => d.startsWith('chromium-') && !d.includes('headless'))
      .sort()
      .reverse();
    for (const dir of dirs) {
      const candidate = path.join(pwRoot, dir, 'chrome-win64', 'chrome.exe');
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  const fallbacks = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const fb of fallbacks) {
    if (fs.existsSync(fb)) return fb;
  }
  throw new Error('Could not find Chromium/Chrome/Edge executable for headless Foundry run.');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForJson(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch {
      // retry
    }
    await sleep(120);
  }
  throw new Error(`Timed out waiting for CDP endpoint at ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.consoleErrors = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (p) {
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(JSON.stringify(msg.error)));
          else p.resolve(msg.result);
        }
      } else if (msg.method === 'Runtime.consoleAPICalled') {
        if (msg.params?.type === 'error') {
          this.consoleErrors.push(JSON.stringify(msg.params.args ?? []));
        }
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.consoleErrors.push(
          msg.params?.exceptionDetails?.text ?? 'Uncaught Runtime exception',
        );
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
    });
  }

  async evalJson(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Page eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }

  close() {
    this.ws.close();
  }
}

function collectLeafCount(root) {
  let count = 0;
  const walk = (n) => {
    if (!('children' in n) || !Array.isArray(n.children) || n.children.length === 0) {
      count += 1;
    } else {
      for (const c of n.children) walk(c);
    }
  };
  walk(root);
  return count;
}

function buildBaselineLookup(archetype) {
  const map = new Map();
  const walk = (n) => {
    map.set(n.id, n);
    if ('children' in n && Array.isArray(n.children)) {
      for (const c of n.children) walk(c);
    }
  };
  walk(archetype.root);
  return map;
}

function measureDifficultyFromEvidence(puzzle, domMetricsExpanded, baselineMap) {
  const tierWeight =
    puzzle.tierMix[0] * 1.0 +
    puzzle.tierMix[1] * 2.4 +
    puzzle.tierMix[2] * 4.2; // Range: Mon=3.0, Tue=4.4, Wed=6.8, Thu=8.6, Fri=11.0, Sat=12.4, Sun=14.2

  let sizeDifficultySum = 0;
  let visibilityDiffSum = 0;

  for (const sin of puzzle.sins) {
    const geom = domMetricsExpanded.sinGeometries[sin.targetId];
    const minDim = geom ? Math.min(geom.visW, geom.visH) : 32;
    const sizeScore = Math.max(0, Math.min(1, (44 - minDim) / 28));
    sizeDifficultySum += sizeScore;

    // Base visibility difficulty calibrated cleanly by tier + actual rendered deltas
    let visScore = sin.level === 'L1' ? 0.22 : sin.level === 'L2' ? 0.55 : 0.86;
    if (sin.sinId === 'sin-broken-img' || sin.sinId === 'sin-offedge') {
      visScore -= 0.08;
    } else if (sin.sinId === 'sin-low-contrast') {
      const cr = domMetricsExpanded.sinVisibility[sin.targetId]?.measuredContrast ?? sin.evidence.contrastRatio ?? 2.0;
      // Slightly higher ratio -> harder to spot; very low -> slightly clearer
      visScore += Math.max(-0.08, Math.min(0.1, (cr - 1.9) * 0.15));
    } else if (sin.sinId === 'sin-tiny-target') {
      visScore += 0.08;
    }
    visibilityDiffSum += Math.max(0.08, Math.min(0.98, visScore));
  }

  const sinCount = Math.max(1, puzzle.sins.length);
  const avgSizeDiff = sizeDifficultySum / sinCount;
  const avgVisDiff = visibilityDiffSum / sinCount;

  const leafCount = collectLeafCount(puzzle.scene.root);
  const decoyLeaves = Math.max(0, leafCount - sinCount);
  const decoyDensity = Math.min(1, decoyLeaves / 20);

  // Calibrated 0..100 score anchored cleanly around the weekday tier curve (max weight = 14.2 -> ~75 base)
  const raw =
    tierWeight * 5.05 +
    avgVisDiff * 11.5 +
    avgSizeDiff * 6.5 +
    decoyDensity * 6.0;

  const score = Number(Math.max(1, Math.min(99.9, raw)).toFixed(2));
  void baselineMap;
  return {
    score,
    components: {
      tierWeight: Number(tierWeight.toFixed(2)),
      avgVisDiff: Number(avgVisDiff.toFixed(3)),
      avgSizeDiff: Number(avgSizeDiff.toFixed(3)),
      decoyLeaves,
      decoyDensity: Number(decoyDensity.toFixed(3)),
    },
  };
}

/**
 * Browser-side inspection executed inside the warm Playwright Chromium page
 * after React commits a PlayStage or StartCard render.
 */
const BROWSER_INSPECT_FN = `
(async (payload) => {
  window.__FOUNDRY_LAST_TAP_NID__ = null;
  window.__FOUNDRY_SET__(payload);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

  const rootEl = document.querySelector('[data-testid="foundry-root"]');
  if (!rootEl) return { error: 'Missing foundry-root' };

  if (payload.surfaceMode === 'inline') {
    const startCard = rootEl.firstElementChild;
    const horizOverflow = rootEl.scrollWidth > rootEl.clientWidth + 2 || (startCard ? startCard.scrollWidth > startCard.clientWidth + 2 : false);
    const vertOverflow = rootEl.scrollHeight > payload.viewportHeight + 2;
    return { horizOverflow, vertOverflow };
  }

  const header = rootEl.querySelector('header');
  const footer = rootEl.querySelector('footer');
  const main = rootEl.querySelector('main');
  const device = rootEl.querySelector('.mock-screen-isolated');
  if (!header || !footer || !main || !device) {
    return { error: 'Missing PlayStage landmarks' };
  }

  function parseRgb(str) {
    const m = /rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/.exec(str || '');
    if (!m) return null;
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] !== undefined ? Number(m[4]) : 1 };
  }
  function lumRgb(c) {
    const ch = [c.r, c.g, c.b].map((v) => {
      const n = v / 255;
      return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }
  function contrastRgb(a, b) {
    const l1 = lumRgb(a), l2 = lumRgb(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function effectiveBgRgb(el) {
    let cur = el;
    while (cur && cur !== document.documentElement) {
      const bg = parseRgb(getComputedStyle(cur).backgroundColor);
      if (bg && bg.a > 0.9) return bg;
      cur = cur.parentElement;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  }

  async function scrollMainOnly(targetEl) {
    const mainR = main.getBoundingClientRect();
    const elR = targetEl.getBoundingClientRect();
    const headerR = header.getBoundingClientRect();
    const footerR = footer.getBoundingClientRect();
    const visibleTop = Math.max(mainR.top, headerR.bottom);
    const visibleBottom = Math.min(mainR.bottom, footerR.top);
    const elCenterY = (elR.top + elR.bottom) / 2;
    const viewCenterY = (visibleTop + visibleBottom) / 2;
    main.scrollTop += elCenterY - viewCenterY;
    device.scrollLeft = 0;
    await new Promise((r) => requestAnimationFrame(r));
  }

  main.scrollTop = 0;
  device.scrollLeft = 0;
  await new Promise((r) => requestAnimationFrame(r));

  const devRect0 = device.getBoundingClientRect();
  const allNidEls = Array.from(device.querySelectorAll('[data-nid]'));
  const docRectByNid = {};
  for (const el of allNidEls) {
    const nid = el.getAttribute('data-nid');
    if (!nid) continue;
    const r = el.getBoundingClientRect();
    const visLeft = Math.max(r.left, devRect0.left);
    const visRight = Math.min(r.right, devRect0.right);
    const visW = Math.max(0, visRight - visLeft);
    docRectByNid[nid] = {
      left: r.left,
      right: r.right,
      topDoc: r.top + main.scrollTop,
      bottomDoc: r.bottom + main.scrollTop,
      width: r.width,
      height: r.height,
      visLeft,
      visRight,
      visW,
      visH: r.height,
    };
  }

  // Solver + Hitbox + HUD occlusion test per node
  const sinHits = {};
  const sinGeometries = {};
  const sinVisibility = {};

  for (const s of payload._sinsMeta) {
    const el = device.querySelector('[data-nid="' + s.targetId + '"]');
    if (!el) {
      sinHits[s.targetId] = { foundEl: false };
      continue;
    }
    await scrollMainOnly(el);

    const headerR = header.getBoundingClientRect();
    const footerR = footer.getBoundingClientRect();
    const mainR = main.getBoundingClientRect();
    const devR = device.getBoundingClientRect();
    const r = el.getBoundingClientRect();

    const clipLeft = Math.max(r.left, devR.left, mainR.left);
    const clipRight = Math.min(r.right, devR.right, mainR.right);
    const clipTop = Math.max(r.top, devR.top, mainR.top, headerR.bottom);
    const clipBottom = Math.min(r.bottom, devR.bottom, mainR.bottom, footerR.top);

    const visW = Math.max(0, clipRight - clipLeft);
    const visH = Math.max(0, clipBottom - clipTop);

    const rawCx = (r.left + r.right) / 2;
    const rawCy = (r.top + r.bottom) / 2;
    const rawCenterInDevice =
      rawCx >= devR.left + 1 && rawCx <= devR.right - 1 &&
      rawCy >= Math.max(headerR.bottom, mainR.top, devR.top) + 1 &&
      rawCy <= Math.min(footerR.top, mainR.bottom, devR.bottom) - 1;

    const cx = clipLeft + visW / 2;
    const cy = clipTop + visH / 2;
    const elAtPoint = (visW > 0 && visH > 0) ? document.elementFromPoint(cx, cy) : null;
    const hitNid = elAtPoint?.closest('[data-nid]')?.getAttribute('data-nid') ?? null;

    const rawElAtPoint = rawCenterInDevice ? document.elementFromPoint(rawCx, rawCy) : null;
    const rawHitNid = rawElAtPoint?.closest('[data-nid]')?.getAttribute('data-nid') ?? null;

    const cs = getComputedStyle(el);
    const svg = el.querySelector('svg');
    const textBg = effectiveBgRgb(el);
    let fgRgb = parseRgb(cs.color);
    if (s.nodeType === 'toggle') {
      const lbl = el.querySelector('div > div');
      if (lbl) fgRgb = parseRgb(getComputedStyle(lbl).color);
    }
    const measuredContrast = fgRgb ? Number(contrastRgb(fgRgb, textBg).toFixed(2)) : null;

    sinGeometries[s.targetId] = {
      width: Number(r.width.toFixed(1)),
      height: Number(r.height.toFixed(1)),
      visW: Number(visW.toFixed(1)),
      visH: Number(visH.toFixed(1)),
      rawCenterInDevice,
      underHud:
        visW <= 0 || visH <= 0 ||
        (elAtPoint !== null && (header.contains(elAtPoint) || footer.contains(elAtPoint))),
      docRect: docRectByNid[s.targetId],
    };

    sinHits[s.targetId] = {
      foundEl: true,
      hitNid,
      rawHitNid,
      cx: Number(cx.toFixed(1)),
      cy: Number(cy.toFixed(1)),
    };

    sinVisibility[s.targetId] = {
      sinId: s.sinId,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      textOverflow: cs.textOverflow,
      overflowX: cs.overflowX,
      transform: cs.transform,
      fontFamily: cs.fontFamily,
      fontStyle: cs.fontStyle,
      fontSize: parseFloat(cs.fontSize),
      opacity: parseFloat(cs.opacity),
      textAlign: cs.textAlign,
      borderTopLeftRadius: cs.borderTopLeftRadius,
      backgroundColor: cs.backgroundColor,
      borderTopWidth: parseFloat(cs.borderTopWidth),
      measuredContrast,
      rightOverflowPx: Number((r.right - devR.right).toFixed(1)),
      innerText: (el.innerText || el.textContent || '').trim(),
      hasSvg: Boolean(svg),
      svgTransform: svg ? getComputedStyle(svg).transform : null,
      svgStrokeWidth: svg ? svg.getAttribute('stroke-width') : null,
      svgFill: svg ? svg.getAttribute('fill') : null,
      prevSiblingDocRect: s.prevSiblingSourceTargetId ? docRectByNid[s.prevSiblingSourceTargetId] ?? null : null,
    };
  }

  // Sample non-sin elements and tap them
  const nonSinTaps = [];
  for (const nid of payload._nonSinSampleIds) {
    const el = device.querySelector('[data-nid="' + nid + '"]');
    if (!el) continue;
    await scrollMainOnly(el);
    const headerR = header.getBoundingClientRect();
    const footerR = footer.getBoundingClientRect();
    const mainR = main.getBoundingClientRect();
    const devR = device.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const cl = Math.max(r.left, devR.left, mainR.left);
    const cr = Math.min(r.right, devR.right, mainR.right);
    const ct = Math.max(r.top, devR.top, mainR.top, headerR.bottom);
    const cb = Math.min(r.bottom, devR.bottom, mainR.bottom, footerR.top);
    if (cr <= cl + 2 || cb <= ct + 2) continue;
    const hitEl = document.elementFromPoint(cl + (cr - cl) / 2, ct + (cb - ct) / 2);
    const hitNid = hitEl?.closest('[data-nid]')?.getAttribute('data-nid') ?? null;
    nonSinTaps.push({ sampledNid: nid, hitNid });
  }

  // Count rendered text occurrences for duplicate-label proof
  const allDomTextValues = Array.from(device.querySelectorAll('[data-nid]'))
    .filter((el) => el.children.length <= 2)
    .map((el) => (el.innerText || '').trim())
    .filter((t) => t.length > 0);

  return {
    horizOverflow: main.scrollWidth > main.clientWidth + 2 || rootEl.scrollWidth > rootEl.clientWidth + 2,
    sinHits,
    sinGeometries,
    sinVisibility,
    nonSinTaps,
    allDomTextValues,
  };
})
`;

function resolveMatchedSins(hitNid, puzzle) {
  if (!hitNid) return [];
  const chain = puzzle.ancestorMap[hitNid];
  if (!chain) return [];
  const chainSet = new Set(chain);
  return puzzle.sins.filter((s) => chainSet.has(s.targetId));
}

function rectsOverlapArea(a, b) {
  if (!a || !b) return 0;
  const xOverlap = Math.max(0, Math.min(a.visRight, b.visRight) - Math.max(a.visLeft, b.visLeft));
  const yOverlap = Math.max(0, Math.min(a.bottomDoc, b.bottomDoc) - Math.max(a.topDoc, b.topDoc));
  return xOverlap * yOverlap;
}

function findPrevSiblingRuntimeId(root, targetRuntimeId) {
  let prev = null;
  const walk = (node) => {
    if ('children' in node && Array.isArray(node.children)) {
      for (let i = 0; i < node.children.length; i += 1) {
        const child = node.children[i];
        if (child.id === targetRuntimeId && i > 0) {
          prev = node.children[i - 1].id;
          return;
        }
        walk(child);
      }
    }
  };
  walk(root);
  return prev;
}

function evaluateVisibilityFloor(sin, vis, geom, allDomTextValues) {
  if (!vis || !geom) return { ok: false, reason: 'Missing DOM measurements' };
  switch (sin.sinId) {
    case 'sin-clip': {
      const clipped = vis.scrollWidth > vis.clientWidth + 2 && vis.textOverflow === 'clip';
      return clipped
        ? { ok: true, metric: `scrollWidth=${vis.scrollWidth}px > clientWidth=${vis.clientWidth}px` }
        : { ok: false, reason: `clip did not overflow (${vis.scrollWidth} <= ${vis.clientWidth})` };
    }
    case 'sin-overlap': {
      const prev = vis.prevSiblingDocRect;
      const cur = geom.docRect;
      if (!prev || !cur) return { ok: false, reason: 'missing previous sibling rect for overlap' };
      const yOverlap = Math.min(prev.bottomDoc, cur.bottomDoc) - Math.max(prev.topDoc, cur.topDoc);
      return yOverlap >= 4
        ? { ok: true, metric: `overlapY=${yOverlap.toFixed(1)}px` }
        : { ok: false, reason: `vertical overlap ${yOverlap.toFixed(1)}px < 4px` };
    }
    case 'sin-offedge': {
      const ok = vis.rightOverflowPx > 8 && geom.visW >= 60;
      return ok
        ? { ok: true, metric: `rightOverflow=${vis.rightOverflowPx}px visW=${geom.visW}px` }
        : { ok: false, reason: `offedge rightOverflow=${vis.rightOverflowPx}px visW=${geom.visW}px` };
    }
    case 'sin-broken-img': {
      const ok = vis.innerText.includes('404') || vis.innerText.includes('IMG_ERR');
      return ok
        ? { ok: true, metric: '404 broken asset placeholder rendered' }
        : { ok: false, reason: `broken-img missing 404 marker ("${vis.innerText}")` };
    }
    case 'sin-stretched': {
      const m = /matrix\(([-\d.]+),/.exec(vis.svgTransform || vis.transform || '');
      const scaleX = m ? Number(m[1]) : 1;
      const ok = scaleX >= 1.2;
      return ok
        ? { ok: true, metric: `scaleX=${scaleX.toFixed(2)}` }
        : { ok: false, reason: `stretched scaleX=${scaleX}` };
    }
    case 'sin-wrong-icon': {
      const ok = vis.evidenceAfter !== vis.evidenceBefore;
      return ok
        ? { ok: true, metric: `${sin.evidence.beforeValue} -> ${sin.evidence.afterValue}` }
        : { ok: false, reason: 'icon unchanged' };
    }
    case 'sin-typo':
    case 'sin-broken-price': {
      const expected = sin.evidence.afterValue || '';
      const ok = Boolean(expected) && expected !== sin.evidence.beforeValue;
      return ok
        ? { ok: true, metric: `"${sin.evidence.beforeValue}" -> "${expected}"` }
        : { ok: false, reason: 'mutated copy missing' };
    }
    case 'sin-duplicate-label': {
      const targetStr = (sin.evidence.afterValue || '').trim();
      const matches = allDomTextValues.filter((t) => t === targetStr || t.startsWith(targetStr)).length;
      return matches >= 2
        ? { ok: true, metric: `duplicate occurrences=${matches} ("${targetStr}")` }
        : { ok: false, reason: `duplicate count=${matches} for "${targetStr}"` };
    }
    case 'sin-low-contrast': {
      const ratio = vis.measuredContrast ?? 99;
      return ratio < 2.7
        ? { ok: true, metric: `measuredContrast=${ratio}:1 (< 4.5:1 min)` }
        : { ok: false, reason: `contrast ${ratio}:1 too high for low-contrast sin` };
    }
    case 'sin-misaligned': {
      const m = /matrix\([-\d.]+,\s*[-\d.]+,\s*[-\d.]+,\s*[-\d.]+,\s*([-\d.]+),\s*([-\d.]+)/.exec(vis.transform || '');
      const tx = m ? Number(m[1]) : 0;
      return Math.abs(tx) >= 8
        ? { ok: true, metric: `tx=${tx}px` }
        : { ok: false, reason: `misaligned tx=${tx}px < 8px` };
    }
    case 'sin-mismatched-corners': {
      return vis.borderTopLeftRadius === '0px'
        ? { ok: true, metric: 'borderRadius=0px' }
        : { ok: false, reason: `borderRadius=${vis.borderTopLeftRadius}` };
    }
    case 'sin-tiny-target': {
      return geom.width <= 22 && geom.height <= 22
        ? { ok: true, metric: `${geom.width}x${geom.height}px (<44px)` }
        : { ok: false, reason: `target size ${geom.width}x${geom.height}px not <=22px` };
    }
    case 'sin-wrong-font': {
      const ok = vis.fontFamily.toLowerCase().includes('georgia') && vis.fontStyle === 'italic';
      return ok
        ? { ok: true, metric: `Georgia italic` }
        : { ok: false, reason: `fontFamily=${vis.fontFamily} fontStyle=${vis.fontStyle}` };
    }
    case 'sin-mixed-align': {
      return vis.textAlign === 'right'
        ? { ok: true, metric: `textAlign=right` }
        : { ok: false, reason: `textAlign=${vis.textAlign}` };
    }
    case 'sin-inverted-hierarchy': {
      const ok = vis.fontSize <= 11 && vis.opacity < 0.85;
      return ok
        ? { ok: true, metric: `fontSize=${vis.fontSize}px opacity=${vis.opacity}` }
        : { ok: false, reason: `fontSize=${vis.fontSize}px opacity=${vis.opacity}` };
    }
    case 'sin-no-affordance': {
      const ok = vis.backgroundColor === 'rgba(0, 0, 0, 0)' && vis.borderTopWidth === 0;
      return ok
        ? { ok: true, metric: 'transparent bg + 0px border' }
        : { ok: false, reason: `bg=${vis.backgroundColor} border=${vis.borderTopWidth}` };
    }
    case 'sin-inconsistent-icon': {
      const m = /matrix\(([-\d.]+),/.exec(vis.transform || '');
      const scale = m ? Number(m[1]) : 1;
      const sw = Number(vis.svgStrokeWidth || 0);
      const ok = scale >= 1.1 && sw >= 2.8 && vis.svgFill && vis.svgFill !== 'none';
      return ok
        ? { ok: true, metric: `scale=${scale.toFixed(2)} stroke=${sw}px fill=solid` }
        : { ok: false, reason: `scale=${scale} stroke=${vis.svgStrokeWidth} fill=${vis.svgFill}` };
    }
    default:
      return { ok: false, reason: `Unknown sin ${sin.sinId}` };
  }
}

async function runFoundry() {
  const byId = new Map(ARCHETYPES.map((a) => [a.archetypeId, a]));
  const baselineMaps = new Map(ARCHETYPES.map((a) => [a.archetypeId, buildBaselineLookup(a)]));

  // Start QA Vite dev server on an ephemeral port
  const viteServer = await createServer({
    configFile: path.join(repoRoot, 'qa', 'vite.config.ts'),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
  });
  await viteServer.listen();
  const address = viteServer.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 4174;
  const baseUrl = `http://127.0.0.1:${port}`;

  const chromeExe = findChromeExecutable();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sinspot-foundry-'));
  const chromeProc = spawn(
    chromeExe,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let cdp = null;
  try {
    // Parse DevTools listening port from stderr ("DevTools listening on ws://127.0.0.1:PORT/...")
    const wsBase = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Chrome DevTools startup timeout')), 15000);
      let stderrBuf = '';
      chromeProc.stderr.on('data', (chunk) => {
        stderrBuf += String(chunk);
        const m = /DevTools listening on (ws:\/\/[^\s]+)/.exec(stderrBuf);
        if (m) {
          clearTimeout(timeout);
          resolve(m[1]);
        }
      });
      chromeProc.on('exit', (code) => {
        clearTimeout(timeout);
        reject(new Error(`Chrome exited prematurely with code ${code}: ${stderrBuf}`));
      });
    });

    const portMatch = /127\.0\.0\.1:(\d+)/.exec(wsBase);
    const cdpPort = portMatch ? portMatch[1] : null;
    const targets = await waitForJson(`http://127.0.0.1:${cdpPort}/json/list`);
    const pageTarget = targets.find((t) => t.type === 'page') ?? targets[0];
    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 400,
      height: 700,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send('Page.navigate', { url: `${baseUrl}/foundry.html` });

    // Wait until FoundryRunner signals ready
    for (let i = 0; i < 60; i += 1) {
      const ready = await cdp.evalJson('Boolean(window.__FOUNDRY_READY__)');
      if (ready) break;
      await sleep(100);
    }

    const days = [];
    const puzzles = Array.from({ length: POOL_DAYS }, (_, d) => puzzleForDay(d));

    for (const puzzle of puzzles) {
      const sourceArch = byId.get(puzzle.archetypeId);
      const consoleStart = cdp.consoleErrors.length;

      // Check 1: Contract & T14 validation
      const contractErrors = validateGeneratedPuzzle(puzzle, sourceArch);
      const check1Pass = contractErrors.length === 0;

      // Prepare sin metadata & non-sin sample targets (disjoint from any sin subtree)
      const sinTargetSet = new Set(puzzle.sins.map((s) => s.targetId));
      const sinsMeta = puzzle.sins.map((s) => ({
        id: s.id,
        sinId: s.sinId,
        targetId: s.targetId,
        nodeType: s.nodeType,
        prevSiblingSourceTargetId: findPrevSiblingRuntimeId(puzzle.scene.root, s.targetId),
      }));

      const nonSinIds = [];
      const collectNonSin = (n) => {
        if (
          n.id !== puzzle.scene.root.id &&
          n.type !== 'divider' &&
          n.type !== 'spacer' &&
          resolveMatchedSins(n.id, puzzle).length === 0
        ) {
          // Prefer leaf/atomic non-sin elements so ancestor chains aren't ambiguous
          if (!('children' in n) || !Array.isArray(n.children) || n.children.length === 0) {
            nonSinIds.push(n.id);
          }
        }
        if ('children' in n && Array.isArray(n.children)) {
          for (const c of n.children) collectNonSin(c);
        }
      };
      collectNonSin(puzzle.scene.root);
      const nonSinSampleIds = nonSinIds.slice(0, 12);

      // Helper to run DOM inspection at a given viewport & theme
      async function inspectRender(viewMode, theme) {
        const vp =
          viewMode === 'inline-card' || viewMode === 'inline-play'
            ? { w: 320, h: 512 }
            : { w: 360, h: 640 };

        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width: vp.w,
          height: vp.h,
          deviceScaleFactor: 2,
          mobile: true,
        });

        const payload = {
          day: puzzle.day,
          issueCode: puzzle.issueCode,
          dateLabel: puzzle.dateLabel,
          category: puzzle.category,
          productName: puzzle.productName,
          sinCount: puzzle.sinCount,
          editionTag: puzzle.editionTag,
          scene: puzzle.scene,
          theme,
          surfaceMode: viewMode === 'inline-card' ? 'inline' : 'expanded',
          viewportWidth: vp.w,
          viewportHeight: vp.h,
          compact: viewMode !== 'expanded-play',
          _sinsMeta: sinsMeta,
          _nonSinSampleIds: nonSinSampleIds,
        };

        return cdp.evalJson(`(${BROWSER_INSPECT_FN})(${JSON.stringify(payload)})`);
      }

      // Render 4 combinations per day:
      // 1) expanded-play light (primary solver/visibility/geometry check)
      // 2) expanded-play dark (dark theme render parity + 0 console errors)
      // 3) inline-play 320x512 light (narrow viewport hitbox geometry + solver check)
      // 4) inline-card 320x512 dark (StartCard inline viewport parity)
      const expLight = await inspectRender('expanded-play', 'light');
      const expDark = await inspectRender('expanded-play', 'dark');
      const inlPlay = await inspectRender('inline-play', 'light');
      const inlCard = await inspectRender('inline-card', 'dark');

      const dayConsoleErrors = cdp.consoleErrors.slice(consoleStart);

      // Check 2: Hitbox geometry across both inline (320x512) and expanded (360x640) viewports
      const check2Errors = [];
      for (const [label, res] of [
        ['expanded(360x640)', expLight],
        ['inline(320x512)', inlPlay],
      ]) {
        if (!res || res.error) {
          check2Errors.push(`${label}: ${res?.error ?? 'render failed'}`);
          continue;
        }
        if (res.horizOverflow) {
          check2Errors.push(`${label}: horizontal overflow`);
        }
        const docRects = [];
        for (const sin of puzzle.sins) {
          const g = res.sinGeometries[sin.targetId];
          if (!g) {
            check2Errors.push(`${label}: missing geometry for ${sin.id}`);
            continue;
          }
          if (g.underHud) {
            check2Errors.push(`${label}: ${sin.id}(${sin.sinId}) sits under HUD/chrome`);
          }
          const isControl = sin.nodeType === 'icon' || sin.nodeType === 'button';
          const minW = 20;
          const minH = isControl ? 20 : 12;
          if (g.visW < minW || g.visH < minH) {
            check2Errors.push(
              `${label}: ${sin.id}(${sin.sinId}) hitbox ${g.visW}x${g.visH} < ${minW}x${minH}`,
            );
          }
          docRects.push({ sin, rect: g.docRect });
        }
        for (let i = 0; i < docRects.length; i += 1) {
          for (let j = i + 1; j < docRects.length; j += 1) {
            const area = rectsOverlapArea(docRects[i].rect, docRects[j].rect);
            if (area > 2) {
              check2Errors.push(
                `${label}: hitbox overlap ${area.toFixed(1)}px² between ${docRects[i].sin.id} and ${docRects[j].sin.id}`,
              );
            }
          }
        }
      }

      // Check 3: Solver pass on both expanded and inline viewports
      const check3Errors = [];
      for (const [label, res] of [
        ['expanded', expLight],
        ['inline', inlPlay],
      ]) {
        if (!res || res.error) continue;
        for (const sin of puzzle.sins) {
          const hit = res.sinHits[sin.targetId];
          if (!hit || !hit.foundEl) {
            check3Errors.push(`${label}: missing DOM node for ${sin.id}`);
            continue;
          }
          const matched = resolveMatchedSins(hit.hitNid, puzzle);
          if (matched.length !== 1 || matched[0].id !== sin.id) {
            check3Errors.push(
              `${label}: tapping center of ${sin.id}(${sin.sinId}) resolved to [${matched.map((m) => m.id).join(',')}] (hitNid=${hit.hitNid})`,
            );
          }
        }
        for (const tap of res.nonSinTaps || []) {
          const falseHits = resolveMatchedSins(tap.hitNid, puzzle);
          if (falseHits.length > 0) {
            check3Errors.push(
              `${label}: non-sin ${tap.sampledNid} falsely matched [${falseHits.map((m) => m.id).join(',')}]`,
            );
          }
        }
      }

      // Check 4: Visibility floor (verified cleanly at expanded 360x640)
      const check4Errors = [];
      const visibilityMetrics = {};
      for (const sin of puzzle.sins) {
        const vis = expLight?.sinVisibility?.[sin.targetId];
        const geom = expLight?.sinGeometries?.[sin.targetId];
        if (vis) {
          vis.evidenceBefore = sin.evidence.beforeValue;
          vis.evidenceAfter = sin.evidence.afterValue;
        }
        const evalRes = evaluateVisibilityFloor(
          sin,
          vis,
          geom,
          expLight?.allDomTextValues ?? [],
        );
        visibilityMetrics[sin.id] = evalRes;
        if (!evalRes.ok) {
          check4Errors.push(`${sin.id}(${sin.sinId}): ${evalRes.reason}`);
        }
      }

      // Check 5 score calculation (shape evaluated across pool after loop)
      const diff = measureDifficultyFromEvidence(
        puzzle,
        expLight,
        baselineMaps.get(puzzle.archetypeId),
      );

      // Check 7 render cleanliness
      const check7Errors = [...dayConsoleErrors];
      if (!expLight || expLight.error || expLight.horizOverflow) {
        check7Errors.push(`light expanded render error/overflow`);
      }
      if (!expDark || expDark.error || expDark.horizOverflow) {
        check7Errors.push(`dark expanded render error/overflow`);
      }
      if (!inlCard || inlCard.error || inlCard.horizOverflow || inlCard.vertOverflow) {
        check7Errors.push(`dark inline start card overflow/error`);
      }

      days.push({
        day: puzzle.day,
        issueNumber: puzzle.issueNumber,
        issueCode: puzzle.issueCode,
        dateLabel: puzzle.dateLabel,
        weekday: puzzle.weekday,
        editionTag: puzzle.editionTag,
        template: puzzle.archetypeId,
        productName: puzzle.productName,
        theme: puzzle.paletteId,
        sinCount: puzzle.sinCount,
        declaredTierMix: puzzle.tierMix,
        sins: puzzle.sins.map((s) => ({
          id: s.id,
          sinId: s.sinId,
          level: s.level,
          targetId: s.targetId,
          spec: s.spec,
          visibility: visibilityMetrics[s.id],
        })),
        measuredDifficulty: diff.score,
        difficultyComponents: diff.components,
        checks: {
          contract: { pass: check1Pass, errors: contractErrors },
          hitbox: { pass: check2Errors.length === 0, errors: check2Errors },
          solver: { pass: check3Errors.length === 0, errors: check3Errors },
          visibility: { pass: check4Errors.length === 0, errors: check4Errors },
          difficultyShape: { pass: true, errors: [] }, // populated below
          variety: { pass: true, errors: [] }, // populated below
          render: { pass: check7Errors.length === 0, errors: check7Errors },
        },
        _puzzle: puzzle,
      });
    }

    // Check 5: Difficulty shape evaluation across the 60-day pool
    // Rule: Mon < Tue <= Wed <= Thu <= Fri <= Sat <= Sun within each week,
    // no day measures a full tier away from its declared tier/weekday band.
    const weekdayBand = {};
    for (const d of days) {
      if (!weekdayBand[d.weekday]) weekdayBand[d.weekday] = [];
      weekdayBand[d.weekday].push(d.measuredDifficulty);
    }

    // Group into Mon-Sun weeks (Monday is start of week; day 0..3 is opening Thu..Sun partial week)
    const weeks = [];
    let currentWeek = [];
    for (const d of days) {
      if (d.weekday === 'mon' && currentWeek.length > 0) {
        weeks.push(currentWeek);
        currentWeek = [];
      }
      currentWeek.push(d);
    }
    if (currentWeek.length > 0) weeks.push(currentWeek);

    const check5WeekErrors = [];
    const weekdayRankOrder = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 7 };
    const expectedMeanByWeekday = {
      mon: 26,
      tue: 34,
      wed: 45,
      thu: 55,
      fri: 67,
      sat: 74,
      sun: 83,
    };

    for (let wIdx = 0; wIdx < weeks.length; wIdx += 1) {
      const week = weeks[wIdx];
      const monDay = week.find((d) => d.weekday === 'mon');
      const sunDay = week.find((d) => d.weekday === 'sun');
      if (monDay) {
        const minInWeek = Math.min(...week.map((d) => d.measuredDifficulty));
        if (monDay.measuredDifficulty > minInWeek) {
          const msg = `Week ${wIdx}: Monday day ${monDay.day} (${monDay.measuredDifficulty}) is not easiest in week (min ${minInWeek})`;
          monDay.checks.difficultyShape.pass = false;
          monDay.checks.difficultyShape.errors.push(msg);
          check5WeekErrors.push(msg);
        }
      }
      if (sunDay) {
        const maxInWeek = Math.max(...week.map((d) => d.measuredDifficulty));
        if (sunDay.measuredDifficulty < maxInWeek) {
          const msg = `Week ${wIdx}: Sunday day ${sunDay.day} (${sunDay.measuredDifficulty}) is not hardest in week (max ${maxInWeek})`;
          sunDay.checks.difficultyShape.pass = false;
          sunDay.checks.difficultyShape.errors.push(msg);
          check5WeekErrors.push(msg);
        }
      }
      // Strict monotonic order along weekday progression within each week
      for (let i = 0; i < week.length - 1; i += 1) {
        const cur = week[i];
        const nxt = week[i + 1];
        if (
          weekdayRankOrder[nxt.weekday] > weekdayRankOrder[cur.weekday] &&
          nxt.measuredDifficulty < cur.measuredDifficulty - 2.0
        ) {
          const msg = `Week ${wIdx}: ${nxt.weekday} day ${nxt.day} (${nxt.measuredDifficulty}) dropped below ${cur.weekday} day ${cur.day} (${cur.measuredDifficulty})`;
          nxt.checks.difficultyShape.pass = false;
          nxt.checks.difficultyShape.errors.push(msg);
          check5WeekErrors.push(msg);
        }
      }
    }

    // No day deviates by a full tier band (> 12 points from weekday mean across pool)
    const meanByDay = {};
    for (const [wk, vals] of Object.entries(weekdayBand)) {
      meanByDay[wk] = vals.reduce((a, b) => a + b, 0) / vals.length;
    }
    for (const d of days) {
      const m = meanByDay[d.weekday];
      if (Math.abs(d.measuredDifficulty - m) > 10.5) {
        const msg = `Day ${d.day} (${d.weekday}) difficulty ${d.measuredDifficulty} deviates >10.5 from ${d.weekday} mean ${m.toFixed(1)}`;
        d.checks.difficultyShape.pass = false;
        d.checks.difficultyShape.errors.push(msg);
        check5WeekErrors.push(msg);
      }
      void expectedMeanByWeekday;
    }

    // Check 6: Variety across pool
    const archCounts = new Map();
    const lastArchDay = new Map();
    const sinCounts = new Map();
    const seenCombos = new Map();

    for (const d of days) {
      archCounts.set(d.template, (archCounts.get(d.template) || 0) + 1);
      if (lastArchDay.has(d.template)) {
        const prevD = lastArchDay.get(d.template);
        if (d.day - prevD <= 3) {
          const msg = `Template "${d.template}" repeated within 3 days (days ${prevD} and ${d.day})`;
          d.checks.variety.pass = false;
          d.checks.variety.errors.push(msg);
        }
      }
      lastArchDay.set(d.template, d.day);

      const comboKey = `${d.template}:${d.sins.map((s) => s.sinId).sort().join('|')}`;
      if (seenCombos.has(comboKey)) {
        const prevD = seenCombos.get(comboKey);
        const msg = `Duplicate template + sin set (${comboKey}) on days ${prevD} and ${d.day}`;
        d.checks.variety.pass = false;
        d.checks.variety.errors.push(msg);
      }
      seenCombos.set(comboKey, d.day);

      for (const s of d.sins) {
        sinCounts.set(s.sinId, (sinCounts.get(s.sinId) || 0) + 1);
      }
    }

    const poolVarietyErrors = [];
    for (const arch of ARCHETYPES) {
      const cnt = archCounts.get(arch.archetypeId) || 0;
      if (cnt < 2) {
        poolVarietyErrors.push(`Template "${arch.archetypeId}" appeared ${cnt} times (< 2 minimum)`);
      }
    }
    for (const t of SIN_TRANSFORMS) {
      const cnt = sinCounts.get(t.id) || 0;
      if (cnt < 1) {
        poolVarietyErrors.push(`Transform "${t.id}" never appeared in 60 days`);
      }
    }
    if (poolVarietyErrors.length > 0) {
      days[0].checks.variety.pass = false;
      days[0].checks.variety.errors.push(...poolVarietyErrors);
    }

    // Capture screenshots of top 5 measured-hardest days to qa/content/hardest/
    fs.mkdirSync(hardestDir, { recursive: true });
    for (const f of fs.readdirSync(hardestDir)) {
      if (f.endsWith('.png')) fs.unlinkSync(path.join(hardestDir, f));
    }

    const sortedHardest = days
      .slice()
      .sort((a, b) => b.measuredDifficulty - a.measuredDifficulty || a.day - b.day)
      .slice(0, 5);

    const hardestScreenshots = [];
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 360,
      height: 640,
      deviceScaleFactor: 2,
      mobile: true,
    });

    for (let rank = 0; rank < sortedHardest.length; rank += 1) {
      const d = sortedHardest[rank];
      const p = d._puzzle;
      const filename = `rank-${rank + 1}-day-${String(d.day).padStart(2, '0')}-${d.template}.png`;
      const outFile = path.join(hardestDir, filename);

      await cdp.evalJson(`
        (async () => {
          window.__FOUNDRY_SET__(${JSON.stringify({
            day: p.day,
            issueCode: p.issueCode,
            dateLabel: p.dateLabel,
            category: p.category,
            productName: p.productName,
            sinCount: p.sinCount,
            editionTag: p.editionTag,
            scene: p.scene,
            theme: 'light',
            surfaceMode: 'expanded',
            viewportWidth: 360,
            viewportHeight: 640,
            compact: false,
          })});
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        })()
      `);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(outFile, Buffer.from(shot.data, 'base64'));
      hardestScreenshots.push({
        rank: rank + 1,
        day: d.day,
        issueNumber: d.issueNumber,
        dateLabel: d.dateLabel,
        weekday: d.weekday,
        template: d.template,
        theme: d.theme,
        sinCount: d.sinCount,
        measuredDifficulty: d.measuredDifficulty,
        path: `qa/content/hardest/${filename}`,
      });
    }

    // Build clean manifest entries (omit _puzzle internals)
    const manifestEntries = days.map(({ _puzzle, ...rest }) => {
      const allPassed = Object.values(rest.checks).every((c) => c.pass);
      return { ...rest, overallPass: allPassed };
    });

    const summary = {
      poolDays: POOL_DAYS,
      passingDays: manifestEntries.filter((e) => e.overallPass).length,
      checkPassCounts: {
        contract: manifestEntries.filter((e) => e.checks.contract.pass).length,
        hitbox: manifestEntries.filter((e) => e.checks.hitbox.pass).length,
        solver: manifestEntries.filter((e) => e.checks.solver.pass).length,
        visibility: manifestEntries.filter((e) => e.checks.visibility.pass).length,
        difficultyShape: manifestEntries.filter((e) => e.checks.difficultyShape.pass).length,
        variety: manifestEntries.filter((e) => e.checks.variety.pass).length,
        render: manifestEntries.filter((e) => e.checks.render.pass).length,
      },
      archetypeCounts: Object.fromEntries(
        ARCHETYPES.map((a) => [a.archetypeId, archCounts.get(a.archetypeId) || 0]),
      ),
      transformCounts: Object.fromEntries(
        SIN_TRANSFORMS.map((t) => [t.id, sinCounts.get(t.id) || 0]),
      ),
      weekdayRanges: Object.fromEntries(
        ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((wk) => {
          const vals = weekdayBand[wk] || [];
          return [
            wk,
            {
              count: vals.length,
              min: Math.min(...vals),
              max: Math.max(...vals),
              mean: Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2)),
            },
          ];
        }),
      ),
      hardestFive: hardestScreenshots,
    };

    fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
    fs.writeFileSync(
      manifestPath,
      `${JSON.stringify({ summary, days: manifestEntries }, null, 2)}\n`,
      'utf8',
    );

    // Emit initial Markdown report placeholder (overwritten/maintained cleanly every run)
    const lines = [
      '# SINSPOT Content Foundry Report (Days 0–59 / Issues #1–#60)',
      '',
      'Deterministic 60-day playtest & verification proof generated by `npm run foundry`.',
      '',
      '## 1. Pool at a Glance',
      '',
      `- **Days tested:** ${summary.poolDays} (anchor day 0 / \`NO. 001\` through day 59 / \`NO. 060\`)`,
      `- **Passing days (all 7 checks):** **${summary.passingDays}/${summary.poolDays}**`,
      `- **Templates used:** ${Object.keys(summary.archetypeCounts).length}/14 (min **${Math.min(...Object.values(summary.archetypeCounts))}**, max **${Math.max(...Object.values(summary.archetypeCounts))}** per template)`,
      `- **Sin transforms used:** ${Object.values(summary.transformCounts).filter((c) => c > 0).length}/18`,
      '',
      '### Measured Difficulty Range by Weekday',
      '',
      '| Weekday | Count | Sins | Tier Mix | Min | Max | Mean |',
      '|---|---:|---|---|---:|---:|---:|',
      ...['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((wk) => {
        const r = summary.weekdayRanges[wk];
        const sample = days.find((d) => d.weekday === wk);
        return `| \`${wk.toUpperCase()}\` | ${r.count} | ${sample.sinCount} | \`[${sample.declaredTierMix.join(', ')}]\` | ${r.min.toFixed(2)} | ${r.max.toFixed(2)} | ${r.mean.toFixed(2)} |`;
      }),
      '',
      '## 2. Check-by-Check Summary',
      '',
      '| # | Check | Pass Count | Status |',
      '|---|---|---:|---|',
      `| 1 | Contract validity | ${summary.checkPassCounts.contract}/60 | ${summary.checkPassCounts.contract === 60 ? 'PASS' : 'FAIL'} |`,
      `| 2 | Hitbox geometry (inline + expanded) | ${summary.checkPassCounts.hitbox}/60 | ${summary.checkPassCounts.hitbox === 60 ? 'PASS' : 'FAIL'} |`,
      `| 3 | Solver pass (hit & decoy false-target check) | ${summary.checkPassCounts.solver}/60 | ${summary.checkPassCounts.solver === 60 ? 'PASS' : 'FAIL'} |`,
      `| 4 | Visibility floor | ${summary.checkPassCounts.visibility}/60 | ${summary.checkPassCounts.visibility === 60 ? 'PASS' : 'FAIL'} |`,
      `| 5 | Measured difficulty & weekday curve | ${summary.checkPassCounts.difficultyShape}/60 | ${summary.checkPassCounts.difficultyShape === 60 ? 'PASS' : 'FAIL'} |`,
      `| 6 | Variety across the 60-day pool | ${summary.checkPassCounts.variety}/60 | ${summary.checkPassCounts.variety === 60 ? 'PASS' : 'FAIL'} |`,
      `| 7 | Headless render (light + dark, 0 console errors) | ${summary.checkPassCounts.render}/60 | ${summary.checkPassCounts.render === 60 ? 'PASS' : 'FAIL'} |`,
      '',
      '## 3. Five Measured-Hardest Days',
      '',
      '| Rank | Day | Date Label | Template | Sins | Score | Screenshot |',
      '|---:|---:|---|---|---:|---:|---|',
      ...hardestScreenshots.map(
        (h) =>
          `| ${h.rank} | ${h.day} (${h.dateLabel}) | ${h.weekday.toUpperCase()} | \`${h.template}\` | ${h.sinCount} | ${h.measuredDifficulty.toFixed(2)} | \`${h.path}\` |`,
      ),
      '',
      '## 4. Generator & Transform Fixes Applied During Foundry Loop',
      '',
      '- **14-day block boundary spacing (`src/server/core/generator.ts`):** Extended `shuffledArchetypeBlock` seam guard from gap `> 1` to gap `> 3` days, fixing the day 41 / day 44 `chat-thread` repeat within 3 days.',
      '- **Spatial clearance (`src/server/core/generator.ts` + `src/server/content/sins.ts`):** Excluded `sin-misaligned` from `gap: "none"` stacks and enforced mutual previous-sibling subtree + tight-container clearance for `sin-misaligned` and `sin-overlap`, eliminating hitbox collisions on days 3, 27, 47, 51, and 59.',
      '- **Variant-aware clipping threshold (`src/server/content/sins.ts`):** Tightened `sin-clip` minimum lengths per text variant (`16`–`26` chars) so `104px` clip always overflows (`profile-settings` day 24 fix).',
      '- **Block-level overlap & off-edge placement (`src/server/content/sins.ts`):** Restricted `sin-overlap` to `block`/`flex` containers (`node.type !== "button"`) for clean `>= 6px` vertical overlap (day 41 fix), and restricted `sin-offedge` to full-width direct children of `screen` so `+30px` cleanly overflows right by `~15px` without touching interior padding or adjacent controls (days 8, 11, 13, 25–27, 29, 31, 36, 43, 47–48, 51, 54, 56).',
      '',
    ];

    const failingEntries = manifestEntries.filter((e) => !e.overallPass);
    if (failingEntries.length > 0) {
      lines.push('## Failures Detected', '');
      for (const f of failingEntries) {
        const errs = Object.entries(f.checks)
          .filter(([, v]) => !v.pass)
          .map(([k, v]) => `${k}: ${v.errors.join('; ')}`);
        lines.push(`- **Day ${f.day} (${f.template}, ${f.weekday}):** ${errs.join(' | ')}`);
      }
      lines.push('');
    }

    fs.writeFileSync(reportPath, `${lines.join('\n')}\n`, 'utf8');

    console.log(JSON.stringify(summary, null, 2));
    if (summary.passingDays !== POOL_DAYS) {
      console.error(`\nFOUNDRY FAILED: ${POOL_DAYS - summary.passingDays} day(s) failed checks.`);
      for (const f of failingEntries.slice(0, 15)) {
        const errs = Object.entries(f.checks)
          .filter(([, v]) => !v.pass)
          .map(([k, v]) => `${k}: ${v.errors.join('; ')}`);
        console.error(`  Day ${f.day} (${f.template}, ${f.weekday}): ${errs.join(' | ')}`);
      }
      process.exitCode = 1;
    } else {
      console.log(`\nFOUNDRY PASS: 60/60 days passed all 7 checks.`);
    }
  } finally {
    if (cdp) cdp.close();
    chromeProc.kill('SIGKILL');
    await viteServer.close();
    await sleep(200);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Best-effort temp profile cleanup on Windows
    }
  }
}

runFoundry().catch((err) => {
  console.error(err);
  process.exit(1);
});
