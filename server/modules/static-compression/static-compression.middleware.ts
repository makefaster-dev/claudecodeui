import fs from 'fs';
import path from 'path';

import type { NextFunction, Request, Response } from 'express';

// File extensions that have precompressed siblings emitted by
// scripts/precompress-dist.mjs. Anything else falls through untouched.
const COMPRESSIBLE_EXT = /\.(js|mjs|css|html|svg|json|txt|xml|webmanifest|map)$/;

const CONTENT_TYPES: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

type EncodingCandidate = {
  encoding: 'br' | 'gzip';
  suffix: '.br' | '.gz';
};

const CANDIDATES: EncodingCandidate[] = [
  { encoding: 'br', suffix: '.br' },
  { encoding: 'gzip', suffix: '.gz' },
];

function setCacheHeaders(res: Response, filePath: string): void {
  if (filePath.endsWith('.html')) {
    // Short freshness window: repeat visits within a minute skip the
    // document round trip entirely, while a rebuild is still picked up
    // within seconds via revalidation.
    res.setHeader('Cache-Control', 'public, max-age=60, must-revalidate');
  } else {
    // Hashed build assets are immutable.
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
}

// createPrecompressedStaticMiddleware: used by the server entrypoint to serve
// .br/.gz siblings of static build assets (emitted at build time) so
// multi-megabyte bundles never travel uncompressed. Mount it before the
// uncompressed express.static for the same root.
export function createPrecompressedStaticMiddleware(root: string) {
  return function precompressedStatic(req: Request, res: Response, next: NextFunction): void {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();

    const urlPath = req.path === '/' ? '/index.html' : req.path;
    if (!COMPRESSIBLE_EXT.test(urlPath)) return next();

    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    const filePath = path.normalize(path.join(root, urlPath));
    // Never serve files outside the static root (path traversal guard).
    if (!filePath.startsWith(path.normalize(root + path.sep))) return next();

    for (const { encoding, suffix } of CANDIDATES) {
      if (!acceptEncoding.includes(encoding)) continue;
      const compressedPath = filePath + suffix;
      if (!fs.existsSync(compressedPath)) continue;

      res.setHeader('Content-Encoding', encoding);
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Type', CONTENT_TYPES[path.extname(filePath)] ?? 'application/octet-stream');
      setCacheHeaders(res, filePath);
      res.sendFile(compressedPath);
      return;
    }

    return next();
  };
}
