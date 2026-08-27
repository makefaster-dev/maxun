import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import dotenv from 'dotenv';
dotenv.config();

/**
 * Inline the (small) shared stylesheet into the HTML document so first paint
 * does not wait on a render-blocking CSS round trip.
 */
function inlineCssPlugin() {
  return {
    name: 'inline-css',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const htmlAsset = bundle['index.html'];
      if (!htmlAsset) return;
      for (const [fileName, asset] of Object.entries(bundle)) {
        if (!fileName.endsWith('.css') || asset.type !== 'asset') continue;
        const linkTag = new RegExp(
          `<link[^>]*rel="stylesheet"[^>]*href="[^"]*${fileName.split('/').pop()}"[^>]*>`
        );
        if (linkTag.test(htmlAsset.source)) {
          htmlAsset.source = htmlAsset.source.replace(
            linkTag,
            `<style>${asset.source}</style>`
          );
          delete bundle[fileName];
        }
      }
    },
  };
}

export default defineConfig(() => {
  const publicUrl = process.env.VITE_PUBLIC_URL || 'http://localhost:5173';

  return {
    define: {
      'import.meta.env.VITE_BACKEND_URL': JSON.stringify(process.env.VITE_BACKEND_URL),
      'import.meta.env.VITE_PUBLIC_URL': JSON.stringify(publicUrl),
    }, 
    server: {
      host: new URL(publicUrl).hostname,
      port: parseInt(new URL(publicUrl).port),
    },
    build: {
      // Every browser that runs this app understands es2022; emitting modern
      // syntax skips transpilation helpers and downlevel class rewrites.
      target: 'es2022',
      outDir: 'build',
      manifest: true,
      chunkSizeWarningLimit: 1024,
    },
    plugins: [react(), inlineCssPlugin()],
  };
});