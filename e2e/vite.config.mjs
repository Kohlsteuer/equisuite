import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import base from '../vite.config.ts';

// Baut die App für die Tests gegen die lokalen Emulatoren. Der Quellcode der App bleibt unverändert;
// greift eine Ersetzung nicht mehr, bricht der Build ab, damit nie die echte Datenbank getroffen wird.
const useEmulators = {
  name: 'use-emulators',
  enforce: 'pre',
  transform(code, id) {
    if (!id.split('?')[0].endsWith('/src/lib/firebase.ts')) return;
    const replace = (from, to) => {
      if (code.split(from).length !== 2) throw new Error(`e2e: "${from}" in src/lib/firebase.ts nicht eindeutig gefunden`);
      code = code.replace(from, to);
    };
    replace('projectId: "ybis-6cb46"', 'projectId: "demo-equisuite"');
    replace('export const db = getFirestore(app);', `export const db = getFirestore(app);
connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
connectFirestoreEmulator(db, '127.0.0.1', 8080);`);
    return `import { connectAuthEmulator } from 'firebase/auth';
import { connectFirestoreEmulator } from 'firebase/firestore';
${code}`;
  }
};

export default mergeConfig(base, defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  plugins: [useEmulators],
  build: { outDir: fileURLToPath(new URL('./dist', import.meta.url)), emptyOutDir: true, sourcemap: false },
  preview: { port: 5199, strictPort: true }
}));
