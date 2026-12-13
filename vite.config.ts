import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

export default defineConfig({
  plugins: [react(), {
    name: 'barbell-offline-shell',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const worker = readFileSync('service-worker.js', 'utf8');
      const files = ['manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
      const shell = Object.values(bundle)
        .filter(item => item.type === 'chunk' ? !item.isDynamicEntry :
          item.fileName === 'index.html' || item.fileName.endsWith('.css'))
        .map(item => item.fileName);
      const assets = [...shell, ...files].map(name => '/' + name);
      const hash = createHash('sha256').update(worker).update(JSON.stringify(assets));
      for (const name of files) hash.update(readFileSync('public/' + name));
      for (const item of Object.values(bundle)) if (item.type === 'asset') hash.update(item.source);
      const version = hash.digest('hex').slice(0, 16);
      this.emitFile({ type: 'asset', fileName: 'sw.js',
        source: `const VERSION='${version}', ASSETS=${JSON.stringify(assets)};\n${worker}` });
    },
  }],
  server: { host: true },
});
