#!/usr/bin/env node
/**
 * Pre-generate maximum-compression .br and .gz siblings for the static text
 * assets in the build output, so the frontend server can stream them instead
 * of compressing at request time (runtime compression uses a low quality
 * level to stay fast, which costs real bytes on the critical path).
 *
 * Runs at container start (after backend-URL placeholders are substituted
 * into the built files) or after `vite build` for local serving.
 */
import { promises as fs } from "node:fs";
import { extname, join } from "node:path";
import zlib from "node:zlib";
import { promisify } from "node:util";

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);

const ROOT = process.argv[2] || "build";
const MIN_BYTES = 1024;
const TEXT_EXTENSIONS = new Set([
  ".html", ".js", ".mjs", ".css", ".json", ".svg", ".txt", ".xml", ".map", ".webmanifest",
]);

async function* walk(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else if (entry.isFile()) yield path;
  }
}

const jobs = [];
for await (const file of walk(ROOT)) {
  const ext = extname(file);
  if (!TEXT_EXTENSIONS.has(ext)) continue;
  jobs.push(
    (async () => {
      const raw = await fs.readFile(file);
      if (raw.length < MIN_BYTES) return;
      const br = await brotli(raw, {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 11,
          [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
        },
      });
      const gz = await gzip(raw, { level: 9 });
      // Only keep siblings that actually shrink the file.
      if (br.length < raw.length) await fs.writeFile(`${file}.br`, br);
      if (gz.length < raw.length) await fs.writeFile(`${file}.gz`, gz);
    })()
  );
}
await Promise.all(jobs);
console.log(`precompressed ${jobs.length} files under ${ROOT}`);
