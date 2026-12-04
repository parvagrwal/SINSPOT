import path from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

function redirectRootToWorkbench(): Plugin {
  return {
    name: 'sinspot-workbench-root-redirect',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url === '/' || req.url === '/index.html') {
          res.statusCode = 302;
          res.setHeader('Location', '/workbench.html');
          res.end();
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  root: __dirname,
  publicDir: path.resolve(repoRoot, 'public'),
  plugins: [react(), tailwind(), redirectRootToWorkbench()],
  resolve: {
    alias: {
      '@client': path.resolve(repoRoot, 'src/client'),
      '@shared': path.resolve(repoRoot, 'src/shared'),
    },
  },
  server: {
    port: 4173,
    fs: {
      allow: [repoRoot],
    },
  },
});
