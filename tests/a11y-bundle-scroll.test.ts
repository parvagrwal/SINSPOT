import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';

const CLIENT_DIR = path.resolve(process.cwd(), 'src/client');

function readClientFile(relPath: string): string {
  return fs.readFileSync(path.join(CLIENT_DIR, relPath), 'utf8');
}

function collectFiles(dir: string, exts: readonly string[]): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      out.push(full);
    }
  }
  return out;
}

function extractButtonOpenTags(src: string): string[] {
  const tags: string[] = [];
  let idx = 0;
  while ((idx = src.indexOf('<button', idx)) !== -1) {
    let braceDepth = 0;
    let quote: '"' | "'" | '`' | null = null;
    let end = idx + 7;
    while (end < src.length) {
      const ch = src[end]!;
      if (quote) {
        if (ch === '\\') {
          end += 2;
          continue;
        }
        if (ch === quote) quote = null;
      } else {
        if (ch === '"' || ch === "'" || ch === '`') quote = ch;
        else if (ch === '{') braceDepth += 1;
        else if (ch === '}' && braceDepth > 0) braceDepth -= 1;
        else if (ch === '>' && braceDepth === 0) break;
      }
      end += 1;
    }
    tags.push(src.slice(idx, end + 1));
    idx = end + 1;
  }
  return tags;
}

test('T28 accessibility: aria-live regions, focus rings, keyboard scene taps, dialog Escape, viewport zoom, and >=44px targets', () => {
  // 1. Live regions on strike meter & margin note
  const strikeMeter = readClientFile('components/StrikeMeter.tsx');
  assert.match(strikeMeter, /role="status"/);
  assert.match(strikeMeter, /aria-live="polite"/);
  assert.match(strikeMeter, /aria-atomic="true"/);

  const marginNote = readClientFile('components/MarginNote.tsx');
  assert.match(marginNote, /role="status"/);
  assert.match(marginNote, /aria-live="polite"/);
  assert.match(marginNote, /aria-atomic="true"/);

  // 2. Viewport allows pinch zoom + splash preloads primary fonts
  const splashHtml = readClientFile('splash.html');
  const gameHtml = readClientFile('game.html');
  for (const html of [splashHtml, gameHtml]) {
    assert.equal(html.includes('user-scalable=no'), false);
    assert.equal(html.includes('maximum-scale=1.0'), false);
  }
  assert.match(splashHtml, /href="\/fonts\/Ortica-Linear\.woff2"/);
  assert.match(splashHtml, /href="\/fonts\/ApfelGrotezk-Regular\.woff2"/);

  // 3. Focus rings + reduced motion
  const indexCss = readClientFile('index.css');
  const gameEffectsCss = readClientFile('game-effects.css');
  assert.match(indexCss, /:focus-visible\s*\{/);
  assert.match(indexCss, /prefers-reduced-motion:\s*reduce/);
  assert.match(gameEffectsCss, /\.mock-screen-isolated\s+\[data-nid\]:focus-visible/);
  assert.match(gameEffectsCss, /prefers-reduced-motion:\s*reduce/);

  // 4. SceneView keyboard activation & compact preview focus exclusion
  const sceneView = readClientFile('kit/SceneView.tsx');
  const primitives = readClientFile('kit/primitives.tsx');
  assert.match(sceneView, /onKeyDown=\{handleKeyDown\}/);
  assert.match(sceneView, /'Enter'/);
  assert.match(primitives, /if \(!ctx\.interactive\) return \{\}/);
  assert.match(primitives, /tabIndex=\{ctx\.interactive \? 0 : undefined\}/);

  // 5. Dialog keyboard Escape & backdrop dismiss
  for (const dialogFile of ['components/GiveUpDialog.tsx', 'components/ArchiveModal.tsx']) {
    const src = readClientFile(dialogFile);
    assert.match(src, /role="dialog"/);
    assert.match(src, /aria-modal="true"/);
    assert.match(src, /e\.key === 'Escape'/);
    assert.match(src, /e\.target === e\.currentTarget/);
  }

  // 6. All chrome buttons enforce >= 44px touch target height (`min-h-11`)
  const chromeFiles = [
    'components/ArchiveModal.tsx',
    'components/CoachMark.tsx',
    'components/ErrorState.tsx',
    'components/GiveUpDialog.tsx',
    'components/MarginNote.tsx',
    'components/PracticeBanner.tsx',
    'components/ResultCard.tsx',
    'components/StartCard.tsx',
    'components/WorstSinVote.tsx',
  ];
  for (const rel of chromeFiles) {
    const src = readClientFile(rel);
    const matches = extractButtonOpenTags(src);
    assert.ok(matches.length > 0, `Expected chrome buttons in ${rel}`);
    for (const btnTag of matches) {
      assert.match(
        btnTag,
        /min-h-11/,
        `Chrome button in ${rel} missing >= 44px (min-h-11): ${btnTag}`,
      );
    }
  }
  const playStage = readClientFile('components/PlayStage.tsx');
  const playFooterBtns = extractButtonOpenTags(playStage.slice(playStage.indexOf('<footer')));
  assert.ok(playFooterBtns.length >= 4);
  for (const btnTag of playFooterBtns) {
    assert.match(btnTag, /min-h-11/);
  }
});

test('T28 inline feed-scroll: touch-action pan-y with zero wheel/touch scroll traps', () => {
  const inlineSources = [
    readClientFile('splash.tsx'),
    readClientFile('components/StartCard.tsx'),
    readClientFile('components/ErrorState.tsx'),
  ];
  for (const src of inlineSources) {
    assert.match(src, /touchAction:\s*'pan-y'/);
  }
  assert.equal(
    readClientFile('splash.tsx').includes('min-h-[512px]'),
    false,
    'splash.tsx should not force fixed min-h-[512px] inside shorter inline viewports',
  );

  for (const file of collectFiles(CLIENT_DIR, ['.ts', '.tsx'])) {
    const src = fs.readFileSync(file, 'utf8');
    assert.equal(/onWheel|onTouchMove|addEventListener\(['"](?:wheel|touchmove)/.test(src), false, file);
  }
});

test('T28 fonts & bundle budget: self-hosted valid .woff2 fonts and splash critical JS+CSS < 90 KiB gz', () => {
  const fontsCss = readClientFile('fonts.css');
  assert.equal(/https?:\/\/|fonts\.googleapis|fonts\.gstatic/i.test(fontsCss), false);
  const woffRefs = Array.from(fontsCss.matchAll(/url\('\/fonts\/([^']+\.woff2)'\)/g)).map(
    (m) => m[1]!,
  );
  assert.equal(woffRefs.length, 8);

  let totalFontBytes = 0;
  for (const filename of woffRefs) {
    const buf = fs.readFileSync(path.resolve(process.cwd(), 'public/fonts', filename));
    assert.equal(buf.subarray(0, 4).toString('ascii'), 'wOF2', `${filename} must be valid wOF2`);
    totalFontBytes += buf.length;
  }
  assert.ok(totalFontBytes <= 200 * 1024, `Expected total .woff2 <= 200KB, got ${totalFontBytes}`);

  const distSplashHtmlPath = path.resolve(process.cwd(), 'dist/client/splash.html');
  assert.ok(fs.existsSync(distSplashHtmlPath), 'Run npm run build before verifying bundle budget');
  const distSplashHtml = fs.readFileSync(distSplashHtmlPath, 'utf8');
  const criticalRefs = Array.from(
    distSplashHtml.matchAll(/(?:src|href)="\/([^"]+\.(?:js|css))"/g),
  ).map((m) => m[1]!);

  let totalCriticalGz = 0;
  for (const asset of criticalRefs) {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'dist/client', asset));
    totalCriticalGz += zlib.gzipSync(raw, { level: 9 }).length;
  }
  assert.ok(
    totalCriticalGz < 90 * 1024,
    `Expected splash critical JS+CSS < 90 KiB gz (92160 B), got ${totalCriticalGz} B`,
  );
});
