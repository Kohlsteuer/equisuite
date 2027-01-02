import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Kennung der Version aus den Dateinamen (enthalten Prüfsummen) in den Service Worker schreiben
const serviceWorkerVersion = (): Plugin => ({
  name: 'service-worker-version',
  apply: 'build',
  writeBundle({ dir }, bundle) {
    const file = join(dir!, 'sw.js');
    const id = createHash('sha256').update(Object.keys(bundle).sort().join()).digest('hex').slice(0, 12);
    const source = readFileSync(file, 'utf8');
    if (source.split('__BUILD_ID__').length !== 2) throw new Error('sw.js: __BUILD_ID__ muss genau einmal vorkommen');
    writeFileSync(file, source.replace('__BUILD_ID__', id));
  }
});

export default defineConfig({
  // Steht bei Feedback dabei. COMMIT_REF setzt Netlify.
  define: { __APP_VERSION__: JSON.stringify((process.env.COMMIT_REF || 'lokal').slice(0, 7)) },
  plugins: [react(), serviceWorkerVersion()],
  build: {
    sourcemap: true,
    rollupOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor', test: /node_modules[\\/](react|react-dom|react-router|react-router-dom)[\\/]/ },
            { name: 'firebase', test: /node_modules[\\/](firebase|@firebase)[\\/]/ },
            { name: 'editor', test: /node_modules[\\/](@tiptap|prosemirror-[^\\/]+)[\\/]/ }
          ]
        }
      }
    }
  }
});