import { existsSync, readFileSync, statSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { dirname, extname, resolve as resolvePath } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CANDIDATE_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts', '.json'];

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith('./') || specifier.startsWith('../')) &&
      context.parentURL?.startsWith('file:') &&
      !context.parentURL.includes('/node_modules/') &&
      extname(specifier) === ''
    ) {
      const parentDir = dirname(fileURLToPath(context.parentURL));
      const basePath = resolvePath(parentDir, specifier);

      for (const ext of CANDIDATE_EXTENSIONS) {
        const filePath = `${basePath}${ext}`;
        if (existsSync(filePath) && statSync(filePath).isFile()) {
          return nextResolve(pathToFileURL(filePath).href, context);
        }
      }

      const indexFile = resolvePath(basePath, 'index.ts');
      if (existsSync(indexFile) && statSync(indexFile).isFile()) {
        return nextResolve(pathToFileURL(indexFile).href, context);
      }
    }

    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (
      url.startsWith('file:') &&
      url.endsWith('.json') &&
      !url.includes('/node_modules/') &&
      !context.importAttributes?.type
    ) {
      const jsonSource = readFileSync(fileURLToPath(url), 'utf8');
      return {
        format: 'module',
        shortCircuit: true,
        source: `export default ${jsonSource};`,
      };
    }
    return nextLoad(url, context);
  },
});
