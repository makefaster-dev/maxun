#!/usr/bin/env node
/**
 * Dependency-free static server for the built frontend.
 *
 * Compared to `serve -s build` it additionally serves the pre-generated
 * .br / .gz siblings produced by scripts/precompress.mjs (maximum-quality
 * compression computed once, instead of low-quality compression on every
 * request) while keeping the same behavior otherwise: SPA fallback to
 * index.html and ETag revalidation.
 *
 * Usage: node scripts/frontend-server.mjs [buildDir] [port]
 */
import { createServer } from "node:http";
import { promises as fs, createReadStream } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";
import crypto from "node:crypto";

const ROOT = resolve(process.argv[2] || "build");
const PORT = Number(process.argv[3] || process.env.FRONTEND_PORT || 5173);

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".webmanifest": "application/manifest+json",
  ".wasm": "application/wasm",
};

function etagFor(stat) {
  return `"${crypto
    .createHash("sha1")
    .update(`${stat.size}-${stat.mtimeMs}`)
    .digest("hex")
    .slice(0, 27)}"`;
}

async function statOrNull(path) {
  try {
    const stat = await fs.stat(path);
    return stat.isFile() ? stat : null;
  } catch {
    return null;
  }
}

function pickEncoding(acceptEncoding) {
  const accepted = String(acceptEncoding || "")
    .toLowerCase()
    .split(",")
    .map((part) => part.split(";")[0].trim());
  if (accepted.includes("br")) return ["br", "gzip"];
  if (accepted.includes("gzip")) return ["gzip"];
  return [];
}

const SIBLING = { br: ".br", gzip: ".gz" };

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    let pathname = decodeURIComponent(url.pathname);
    if (pathname.endsWith("/")) pathname += "index.html";

    let filePath = normalize(join(ROOT, pathname));
    if (!filePath.startsWith(ROOT)) {
      res.writeHead(403).end();
      return;
    }

    let stat = await statOrNull(filePath);
    if (!stat) {
      // SPA fallback: unknown routes get the app shell.
      filePath = join(ROOT, "index.html");
      stat = await statOrNull(filePath);
      if (!stat) {
        res.writeHead(404).end("not found");
        return;
      }
    }

    const type = MIME[extname(filePath).toLowerCase()] || "application/octet-stream";
    const etag = etagFor(stat);
    const headers = {
      "Content-Type": type,
      ETag: etag,
      Vary: "Accept-Encoding",
    };

    // Short freshness window for the HTML document: repeat visits within the
    // window skip the revalidation round trip, while deploys still propagate
    // within a minute.
    if (filePath.endsWith(".html")) {
      headers["Cache-Control"] = "public, max-age=60";
    } else if (pathname.startsWith("/assets/")) {
      // Vite content-hashes everything under assets/, so these files can be
      // cached forever: a new build gets new URLs.
      headers["Cache-Control"] = "public, max-age=31536000, immutable";
    }

    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }

    let encoding = null;
    let sendPath = filePath;
    let sendStat = stat;
    for (const candidate of pickEncoding(req.headers["accept-encoding"])) {
      const siblingStat = await statOrNull(filePath + SIBLING[candidate]);
      if (siblingStat) {
        encoding = candidate;
        sendPath = filePath + SIBLING[candidate];
        sendStat = siblingStat;
        break;
      }
    }

    if (encoding) headers["Content-Encoding"] = encoding;
    headers["Content-Length"] = sendStat.size;

    if (req.method === "HEAD") {
      res.writeHead(200, headers);
      res.end();
      return;
    }
    res.writeHead(200, headers);
    createReadStream(sendPath).pipe(res);
  } catch (err) {
    res.writeHead(500).end("internal error");
  }
});

server.listen(PORT, () => {
  console.log(`frontend server listening on http://localhost:${PORT}, serving ${ROOT}`);
});
