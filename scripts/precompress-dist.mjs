#!/usr/bin/env node
// Precompress text assets in dist/ so the server can serve .br/.gz siblings
// instead of compressing (or worse, not compressing) multi-megabyte bundles
// at request time. Runs automatically after `vite build` (postbuild:client).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const brotli = promisify(zlib.brotliCompress);
const gzip = promisify(zlib.gzip);

const DIST = path.resolve(process.cwd(), 'dist');
const COMPRESSIBLE = /\.(js|mjs|css|html|svg|json|txt|xml|webmanifest|map)$/;
// Tiny files gain nothing and cost an extra stat on every request miss.
const MIN_BYTES = 1024;

async function* walk(dir) {
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

let files = 0;
let rawTotal = 0;
let brTotal = 0;
for await (const file of walk(DIST)) {
  if (!COMPRESSIBLE.test(file) || file.endsWith('.br') || file.endsWith('.gz')) continue;
  const raw = await fs.readFile(file);
  if (raw.length < MIN_BYTES) continue;
  const [br, gz] = await Promise.all([
    brotli(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }),
    gzip(raw, { level: 9 }),
  ]);
  await Promise.all([
    fs.writeFile(`${file}.br`, br),
    fs.writeFile(`${file}.gz`, gz),
  ]);
  files += 1;
  rawTotal += raw.length;
  brTotal += br.length;
}

console.log(`precompress: ${files} files, ${(rawTotal / 1048576).toFixed(1)}MB -> ${(brTotal / 1048576).toFixed(1)}MB brotli`);
