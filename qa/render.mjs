import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { ARCHETYPES } from '../src/server/content/archetypes/index';
import { puzzleForDay } from '../src/server/core/generator';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const ISSUE_COUNT = 30;
const OUT_DIR = path.join(repoRoot, 'qa', 'out');
const REPORT_PATH = path.join(OUT_DIR, 'report.json');

const VIEWPORTS = [
  { id: '320x568', width: 320, height: 568, surfaceMode: 'expanded', mobile: true, compact: false },
  { id: '390x844', width: 390, height: 844, surfaceMode: 'expanded', mobile: true, compact: false },
  { id: '880x512', width: 880, height: 512, surfaceMode: 'expanded', mobile: false, compact: false },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
  const macCandidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  const winFallbacks = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const fb of [...winFallbacks, ...macCandidates]) {
    if (fs.existsSync(fb)) return fb;
  }
  throw new Error(
    'Could not locate Playwright Chromium, Chrome, or Edge binary for qa/render.mjs.',
  );
}

async function waitForJson(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.ok) return await r.json();
    } catch {
      // retry until timeout
    }
    await sleep(100);
  }
  throw new Error(`Timed out waiting for Chrome CDP endpoint at ${url}`);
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
      } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        this.consoleErrors.push(JSON.stringify(msg.params.args ?? []));
      } else if (msg.method === 'Runtime.exceptionThrown') {
        this.consoleErrors.push(
          msg.params?.exceptionDetails?.text ?? 'Uncaught runtime exception',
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

const INSPECT_ISSUE_IN_BROWSER = `
(async (payload) => {
  window.__FOUNDRY_SET__(payload);
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  for (const anim of document.getAnimations({ subtree: true })) {
    try {
      anim.finish();
    } catch {
      // ignore infinite CSS loops
    }
  }
  await new Promise((r) => requestAnimationFrame(r));

  const rootEl = document.querySelector('[data-testid="foundry-root"]');
  if (!rootEl) return { error: 'Missing foundry-root' };

  function parseRgb(str) {
    const m = /rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/.exec(str || '');
    if (!m) return null;
    return {
      r: Number(m[1]),
      g: Number(m[2]),
      b: Number(m[3]),
      a: m[4] !== undefined ? Number(m[4]) : 1,
    };
  }
  function blendOver(fg, bg) {
    const a = fg.a ?? 1;
    return {
      r: Math.round(fg.r * a + bg.r * (1 - a)),
      g: Math.round(fg.g * a + bg.g * (1 - a)),
      b: Math.round(fg.b * a + bg.b * (1 - a)),
      a: 1,
    };
  }
  function lumRgb(c) {
    const ch = [c.r, c.g, c.b].map((v) => {
      const n = v / 255;
      return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  }
  function contrastRgb(a, b) {
    const l1 = lumRgb(a);
    const l2 = lumRgb(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function effectiveBgRgb(el) {
    const layers = [];
    let cur = el;
    while (cur && cur !== document.documentElement) {
      const bg = parseRgb(getComputedStyle(cur).backgroundColor);
      if (bg && bg.a > 0.02) {
        layers.push(bg);
        if (bg.a > 0.96) break;
      }
      cur = cur.parentElement;
    }
    let acc = { r: 255, g: 255, b: 255, a: 1 };
    for (let i = layers.length - 1; i >= 0; i -= 1) {
      acc = blendOver(layers[i], acc);
    }
    return acc;
  }

  if (payload.surfaceMode === 'inline') {
    const card = rootEl.firstElementChild;
    const horizOverflow =
      rootEl.scrollWidth > rootEl.clientWidth + 2 ||
      (card ? card.scrollWidth > card.clientWidth + 2 : false);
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

  main.scrollTop = 0;
  device.scrollLeft = 0;
  await new Promise((r) => requestAnimationFrame(r));

  const horizOverflow =
    rootEl.scrollWidth > rootEl.clientWidth + 2 ||
    main.scrollWidth > main.clientWidth + 2 ||
    device.scrollWidth > device.clientWidth + 2;

  const overflowCulprits = horizOverflow
    ? Array.from(device.querySelectorAll('[data-nid]'))
        .map((e) => ({
          nid: e.getAttribute('data-nid'),
          sw: e.scrollWidth,
          cw: e.clientWidth,
        }))
        .filter((x) => x.sw > x.cw + 1)
    : [];

  if (payload._mode === 'baseline') {
    let minContrast = 999;
    let lowestNodeInfo = null;
    const allNid = Array.from(device.querySelectorAll('[data-nid]'));
    for (const el of allNid) {
      const directText = Array.from(el.childNodes)
        .filter((n) => n.nodeType === 3)
        .map((n) => (n.textContent || '').trim())
        .join('');
      const cs = getComputedStyle(el);
      if (!directText && el.tagName !== 'BUTTON' && el.tagName !== 'INPUT') continue;
      if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) <= 0.05) {
        continue;
      }
      const rawFg = parseRgb(cs.color);
      if (!rawFg) continue;
      const bg = effectiveBgRgb(el);
      const fg = blendOver(rawFg, bg);
      const ratio = Number(contrastRgb(fg, bg).toFixed(2));
      if (ratio < minContrast) {
        minContrast = ratio;
        lowestNodeInfo = {
          nid: el.getAttribute('data-nid'),
          text: (el.innerText || directText || '').trim().slice(0, 32),
          ratio,
        };
      }
    }
    return { horizOverflow, overflowCulprits, minContrast, lowestNodeInfo };
  }

  async function scrollMainToTarget(el) {
    const mainR = main.getBoundingClientRect();
    const elR = el.getBoundingClientRect();
    const headerR = header.getBoundingClientRect();
    const footerR = footer.getBoundingClientRect();
    const visibleTop = Math.max(mainR.top, headerR.bottom);
    const visibleBottom = Math.min(mainR.bottom, footerR.top);
    main.scrollTop += (elR.top + elR.bottom) / 2 - (visibleTop + visibleBottom) / 2;
    device.scrollLeft = 0;
    await new Promise((r) => requestAnimationFrame(r));
  }

  const devR0 = device.getBoundingClientRect();
  const evidenceBoxes = {};
  const sinDocRects = {};
  const lowContrastResults = [];

  // Measure all sin document-space bounding rects cleanly before scrolling
  for (const s of payload._sinsMeta) {
    const el = device.querySelector('[data-nid="' + s.targetId + '"]');
    if (!el) continue;
    const r0 = el.getBoundingClientRect();
    sinDocRects[s.targetId] = {
      left: Number(r0.left.toFixed(1)),
      right: Number(Math.min(r0.right, devR0.right).toFixed(1)),
      topDoc: Number((r0.top + main.scrollTop).toFixed(1)),
      bottomDoc: Number((r0.bottom + main.scrollTop).toFixed(1)),
    };
  }

  for (const s of payload._sinsMeta) {
    const el = device.querySelector('[data-nid="' + s.targetId + '"]');
    if (!el) {
      evidenceBoxes[s.targetId] = { found: false };
      continue;
    }

    await scrollMainToTarget(el);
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
    const rawArea = Math.max(1, r.width * r.height);
    const visArea = visW * visH;
    const inFrameRatio = Number((visArea / rawArea).toFixed(3));

    const cs = getComputedStyle(el);
    const visible =
      visW > 0 &&
      visH > 0 &&
      cs.display !== 'none' &&
      cs.visibility !== 'hidden' &&
      Number(cs.opacity) > 0.05;

    const cx = clipLeft + visW / 2;
    const cy = clipTop + visH / 2;
    const hitEl = visible ? document.elementFromPoint(cx, cy) : null;
    const underHud =
      !visible ||
      (hitEl !== null && (header.contains(hitEl) || footer.contains(hitEl)));

    evidenceBoxes[s.targetId] = {
      found: true,
      visible,
      underHud,
      width: Number(r.width.toFixed(1)),
      height: Number(r.height.toFixed(1)),
      visW: Number(visW.toFixed(1)),
      visH: Number(visH.toFixed(1)),
      inFrameRatio,
    };

    if (s.sinId === 'sin-low-contrast') {
      const textBg = effectiveBgRgb(el);
      let fgNode = el;
      if (s.nodeType === 'toggle') {
        const lbl = el.querySelector('div > div');
        if (lbl) fgNode = lbl;
      }
      const rawFg = parseRgb(getComputedStyle(fgNode).color);
      const fg = rawFg ? blendOver(rawFg, textBg) : null;
      const ratio = fg ? Number(contrastRgb(fg, textBg).toFixed(2)) : 0;
      lowContrastResults.push({
        targetId: s.targetId,
        sinId: s.sinId,
        ratio,
      });
    }
  }

  main.scrollTop = 0;
  await new Promise((r) => requestAnimationFrame(r));

  return {
    horizOverflow,
    evidenceBoxes,
    sinDocRects,
    lowContrastResults,
  };
})
`;

function rectsOverlapArea(a, b) {
  if (!a || !b) return 0;
  const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const y = Math.max(0, Math.min(a.bottomDoc, b.bottomDoc) - Math.max(a.topDoc, b.topDoc));
  return x * y;
}

function buildContactSheetHtml(viewport, items) {
  const cols = viewport.id === '880x512' ? 5 : 6;
  const tileW = viewport.id === '880x512' ? 270 : 196;
  const cardsHtml = items
    .map((item) => {
      const badgeColor = item.pass ? '#15803d' : '#b91c1c';
      return `
      <div style="border:1px solid #d6d3cd;border-radius:8px;overflow:hidden;background:#ffffff;display:flex;flex-direction:column;">
        <div style="padding:5px 7px;background:#f7f5ef;border-bottom:1px solid #e6e2d8;display:flex;justify-content:space-between;align-items:center;font-family:monospace;font-size:10px;color:#1f2328;">
          <span><strong>#${String(item.day + 1).padStart(2, '0')}</strong> ${item.weekday.toUpperCase()} · ${item.template}</span>
          <span style="color:${badgeColor};font-weight:700;">${item.pass ? 'PASS' : 'FAIL'}</span>
        </div>
        <img src="data:image/png;base64,${item.screenshotBase64}" style="width:100%;height:auto;display:block;background:#fbf9f4;" />
      </div>`;
    })
    .join('\n');

  const gridWidth = cols * tileW + (cols - 1) * 12 + 32;
  return {
    gridWidth,
    html: `<!doctype html>
<html>
<body style="margin:0;padding:16px;background:#f4f1ea;font-family:system-ui,-apple-system,sans-serif;width:${gridWidth}px;box-sizing:border-box;">
  <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:12px;border-bottom:2px solid #222;padding-bottom:6px;">
    <div style="font-size:16px;font-weight:800;letter-spacing:0.03em;">SINSPOT 30-Day Visual QA Contact Sheet · ${viewport.id}</div>
    <div style="font-family:monospace;font-size:12px;color:#444;">${items.filter((i) => i.pass).length}/${items.length} issues pass</div>
  </div>
  <div style="display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:12px;align-items:start;">
    ${cardsHtml}
  </div>
</body>
</html>`,
  };
}

async function runQaRender() {
  const byId = new Map(ARCHETYPES.map((a) => [a.archetypeId, a]));

  const viteServer = await createServer({
    configFile: path.join(repoRoot, 'qa', 'vite.config.ts'),
    server: { port: 0, host: '127.0.0.1', strictPort: false },
    logLevel: 'silent',
  });
  await viteServer.listen();
  const address = viteServer.httpServer?.address();
  const port = typeof address === 'object' && address ? address.port : 4175;
  const baseUrl = `http://127.0.0.1:${port}`;

  const chromeExe = findChromeExecutable();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sinspot-qa-render-'));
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
    const wsBase = await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Chrome startup timeout')), 15000);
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
      width: 390,
      height: 844,
      deviceScaleFactor: 2,
      mobile: true,
    });
    await cdp.send('Page.navigate', { url: `${baseUrl}/foundry.html` });

    for (let i = 0; i < 60; i += 1) {
      const ready = await cdp.evalJson('Boolean(window.__FOUNDRY_READY__)');
      if (ready) break;
      await sleep(100);
    }

    const capturesByViewport = new Map(VIEWPORTS.map((v) => [v.id, []]));
    const issueReports = [];

    for (let day = 0; day < ISSUE_COUNT; day += 1) {
      const puzzle = puzzleForDay(day);
      const baselineArch = byId.get(puzzle.archetypeId);
      const sinsMeta = puzzle.sins.map((s) => ({
        id: s.id,
        sinId: s.sinId,
        targetId: s.targetId,
        nodeType: s.nodeType,
      }));

      const consoleStart = cdp.consoleErrors.length;
      const issueErrors = [];
      const viewportMetrics = {};

      for (const vp of VIEWPORTS) {
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width: vp.width,
          height: vp.height,
          deviceScaleFactor: 1,
          mobile: vp.mobile,
        });

        // 1. Inspect unmodified baseline screen (zero overflow + contrast >= 4.5:1)
        const baselineScene = {
          archetypeId: baselineArch.archetypeId,
          productName: baselineArch.productName,
          category: baselineArch.category,
          paletteId: puzzle.paletteId,
          root: baselineArch.root,
        };
        const baselineEval = await cdp.evalJson(
          `(${INSPECT_ISSUE_IN_BROWSER})(${JSON.stringify({
            day: puzzle.day,
            issueCode: puzzle.issueCode,
            dateLabel: puzzle.dateLabel,
            category: puzzle.category,
            productName: puzzle.productName,
            sinCount: puzzle.sinCount,
            editionTag: puzzle.editionTag,
            scene: baselineScene,
            theme: 'light',
            surfaceMode: vp.surfaceMode,
            viewportWidth: vp.width,
            viewportHeight: vp.height,
            compact: vp.compact,
            _mode: 'baseline',
            _sinsMeta: [],
          })})`,
        );

        if (!baselineEval || baselineEval.error) {
          issueErrors.push(`${vp.id} baseline: ${baselineEval?.error ?? 'eval failed'}`);
        } else {
          if (baselineEval.horizOverflow) {
            issueErrors.push(
              `${vp.id} baseline: horizontal overflow (${JSON.stringify(baselineEval.overflowCulprits)})`,
            );
          }
          if ((baselineEval.minContrast ?? 99) < 4.5) {
            issueErrors.push(
              `${vp.id} baseline: contrast ${baselineEval.minContrast}:1 < 4.5:1 on ${JSON.stringify(baselineEval.lowestNodeInfo)}`,
            );
          }
        }

        // At 880x512 also verify inline StartCard fits with zero overflow
        if (vp.id === '880x512') {
          const inlineStartEval = await cdp.evalJson(
            `(${INSPECT_ISSUE_IN_BROWSER})(${JSON.stringify({
              day: puzzle.day,
              issueCode: puzzle.issueCode,
              dateLabel: puzzle.dateLabel,
              category: puzzle.category,
              productName: puzzle.productName,
              sinCount: puzzle.sinCount,
              editionTag: puzzle.editionTag,
              scene: baselineScene,
              theme: 'light',
              surfaceMode: 'inline',
              viewportWidth: vp.width,
              viewportHeight: vp.height,
              compact: true,
              _mode: 'baseline',
              _sinsMeta: [],
            })})`,
          );
          if (inlineStartEval?.horizOverflow || inlineStartEval?.vertOverflow) {
            issueErrors.push(
              `${vp.id} inline StartCard overflow (h=${inlineStartEval.horizOverflow}, v=${inlineStartEval.vertOverflow})`,
            );
          }
        }

        // 2. Inspect generated puzzle at this viewport
        const puzzleEval = await cdp.evalJson(
          `(${INSPECT_ISSUE_IN_BROWSER})(${JSON.stringify({
            day: puzzle.day,
            issueCode: puzzle.issueCode,
            dateLabel: puzzle.dateLabel,
            category: puzzle.category,
            productName: puzzle.productName,
            sinCount: puzzle.sinCount,
            editionTag: puzzle.editionTag,
            scene: puzzle.scene,
            theme: 'light',
            surfaceMode: vp.surfaceMode,
            viewportWidth: vp.width,
            viewportHeight: vp.height,
            compact: vp.compact,
            _mode: 'puzzle',
            _sinsMeta: sinsMeta,
          })})`,
        );

        if (!puzzleEval || puzzleEval.error) {
          issueErrors.push(`${vp.id} puzzle: ${puzzleEval?.error ?? 'eval failed'}`);
        } else {
          // Evidence box visibility + size/frame coverage check
          for (const sin of puzzle.sins) {
            const box = puzzleEval.evidenceBoxes[sin.targetId];
            if (!box || !box.found || !box.visible || box.underHud) {
              issueErrors.push(`${vp.id}: ${sin.id}(${sin.sinId}) not visible or under HUD`);
              continue;
            }
            const bigEnough = box.visW >= 24 && box.visH >= 24;
            const wellFramed = box.inFrameRatio >= 0.6 && box.visW >= 16 && box.visH >= 12;
            if (!bigEnough && !wellFramed) {
              issueErrors.push(
                `${vp.id}: ${sin.id}(${sin.sinId}) box ${box.visW}x${box.visH} (${(box.inFrameRatio * 100).toFixed(0)}% in frame)`,
              );
            }
          }

          // Zero overlapping evidence rects
          for (let i = 0; i < puzzle.sins.length; i += 1) {
            for (let j = i + 1; j < puzzle.sins.length; j += 1) {
              const sA = puzzle.sins[i];
              const sB = puzzle.sins[j];
              const area = rectsOverlapArea(
                puzzleEval.sinDocRects[sA.targetId],
                puzzleEval.sinDocRects[sB.targetId],
              );
              if (area > 2) {
                issueErrors.push(
                  `${vp.id}: overlapping evidence rects (${area.toFixed(1)}px²) between ${sA.id} and ${sB.id}`,
                );
              }
            }
          }

          // L2 low-contrast sin >= 1.6:1
          for (const lc of puzzleEval.lowContrastResults || []) {
            if (lc.ratio < 1.6) {
              issueErrors.push(`${vp.id}: L2 sin-low-contrast ratio ${lc.ratio}:1 < 1.6:1`);
            }
          }
        }

        const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
        viewportMetrics[vp.id] = {
          baselineMinContrast: baselineEval?.minContrast ?? null,
          baselineOverflow: Boolean(baselineEval?.horizOverflow),
          lowContrastRatios: puzzleEval?.lowContrastResults ?? [],
        };
        capturesByViewport.get(vp.id).push({
          day: puzzle.day,
          weekday: puzzle.weekday,
          template: puzzle.archetypeId,
          pass: issueErrors.length === 0,
          screenshotBase64: shot.data,
        });
      }

      const dayConsoleErrors = cdp.consoleErrors.slice(consoleStart);
      if (dayConsoleErrors.length > 0) {
        issueErrors.push(`consoleErrors: ${dayConsoleErrors.join(' | ')}`);
      }

      const issuePass = issueErrors.length === 0;
      for (const vp of VIEWPORTS) {
        const list = capturesByViewport.get(vp.id);
        list[list.length - 1].pass = issuePass;
      }

      issueReports.push({
        day: puzzle.day,
        issueCode: puzzle.issueCode,
        dateLabel: puzzle.dateLabel,
        weekday: puzzle.weekday,
        template: puzzle.archetypeId,
        paletteId: puzzle.paletteId,
        sinCount: puzzle.sinCount,
        pass: issuePass,
        errors: issueErrors,
        viewports: viewportMetrics,
      });
    }

    // Export contact-sheet PNGs + report.json to qa/out/
    fs.mkdirSync(OUT_DIR, { recursive: true });
    for (const f of fs.readdirSync(OUT_DIR)) {
      if (f.endsWith('.png')) fs.unlinkSync(path.join(OUT_DIR, f));
    }

    const contactSheets = [];
    for (const vp of VIEWPORTS) {
      const sheet = buildContactSheetHtml(vp, capturesByViewport.get(vp.id));
      const { frameTree } = await cdp.send('Page.getFrameTree');
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: sheet.gridWidth,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
      await cdp.send('Page.setDocumentContent', {
        frameId: frameTree.frame.id,
        html: sheet.html,
      });
      await sleep(120);
      const docHeight = await cdp.evalJson('Math.ceil(document.body.scrollHeight)');
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: sheet.gridWidth,
        height: Math.max(400, docHeight),
        deviceScaleFactor: 1,
        mobile: false,
      });
      await sleep(50);
      const sheetShot = await cdp.send('Page.captureScreenshot', { format: 'png' });
      const filename = `contact-sheet-${vp.id}.png`;
      fs.writeFileSync(path.join(OUT_DIR, filename), Buffer.from(sheetShot.data, 'base64'));
      contactSheets.push(`qa/out/${filename}`);
    }

    const passingIssues = issueReports.filter((r) => r.pass).length;
    const report = {
      generatedAt: new Date().toISOString(),
      issueCount: ISSUE_COUNT,
      passingIssues,
      viewports: VIEWPORTS.map((v) => v.id),
      contactSheets,
      issues: issueReports,
    };
    fs.writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');

    console.log(`${passingIssues}/${ISSUE_COUNT} issues pass`);
    for (const sheet of contactSheets) {
      console.log(`Contact sheet: ${sheet}`);
    }
    console.log('Report: qa/out/report.json');

    if (passingIssues !== ISSUE_COUNT) {
      for (const r of issueReports.filter((x) => !x.pass)) {
        console.error(`FAIL Day ${r.day} (${r.template}): ${r.errors.join(' | ')}`);
      }
      process.exitCode = 1;
    }
  } finally {
    if (cdp) cdp.close();
    chromeProc.kill('SIGKILL');
    await viteServer.close();
    await sleep(200);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore Windows temp folder lock
    }
  }
}

runQaRender().catch((err) => {
  console.error(err);
  process.exit(1);
});
