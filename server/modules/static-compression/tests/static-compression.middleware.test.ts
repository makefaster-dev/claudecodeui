import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import type { Request, Response } from 'express';

import { createPrecompressedStaticMiddleware } from '../static-compression.middleware.js';

function createStaticRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'static-compression-'));
  fs.writeFileSync(path.join(root, 'app.js'), 'raw');
  fs.writeFileSync(path.join(root, 'app.js.br'), 'br');
  fs.writeFileSync(path.join(root, 'app.js.gz'), 'gz');
  fs.writeFileSync(path.join(root, 'index.html'), '<html></html>');
  fs.writeFileSync(path.join(root, 'index.html.br'), 'br-html');
  fs.writeFileSync(path.join(root, 'plain.css'), 'raw-css');
  return root;
}

type SentResponse = {
  headers: Record<string, string>;
  sentFile: string | null;
};

function createRequest(urlPath: string, acceptEncoding: string, method = 'GET'): Request {
  return {
    method,
    path: urlPath,
    headers: { 'accept-encoding': acceptEncoding },
  } as unknown as Request;
}

function createResponse(): { res: Response; state: SentResponse } {
  const state: SentResponse = { headers: {}, sentFile: null };
  const res = {
    setHeader: (name: string, value: string) => {
      state.headers[name.toLowerCase()] = value;
    },
    sendFile: (filePath: string) => {
      state.sentFile = filePath;
    },
  } as unknown as Response;
  return { res, state };
}

test('serves the brotli sibling with encoding, type and immutable cache headers', () => {
  const root = createStaticRoot();
  const middleware = createPrecompressedStaticMiddleware(root);
  const { res, state } = createResponse();
  let nextCalled = false;

  middleware(createRequest('/app.js', 'gzip, br'), res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, false);
  assert.equal(state.sentFile, path.join(root, 'app.js.br'));
  assert.equal(state.headers['content-encoding'], 'br');
  assert.equal(state.headers['content-type'], 'application/javascript; charset=utf-8');
  assert.equal(state.headers['vary'], 'Accept-Encoding');
  assert.match(state.headers['cache-control'], /immutable/);
});

test('falls back to gzip when brotli is not accepted', () => {
  const root = createStaticRoot();
  const middleware = createPrecompressedStaticMiddleware(root);
  const { res, state } = createResponse();

  middleware(createRequest('/app.js', 'gzip'), res, () => undefined);

  assert.equal(state.sentFile, path.join(root, 'app.js.gz'));
  assert.equal(state.headers['content-encoding'], 'gzip');
});

test('maps the root path to the compressed index document with a short freshness window', () => {
  const root = createStaticRoot();
  const middleware = createPrecompressedStaticMiddleware(root);
  const { res, state } = createResponse();

  middleware(createRequest('/', 'br'), res, () => undefined);

  assert.equal(state.sentFile, path.join(root, 'index.html.br'));
  assert.match(state.headers['cache-control'], /max-age=60/);
});

test('delegates to the next handler when no compressed sibling exists or encoding is unsupported', () => {
  const root = createStaticRoot();
  const middleware = createPrecompressedStaticMiddleware(root);

  for (const request of [
    createRequest('/plain.css', 'gzip, br'),
    createRequest('/app.js', 'identity'),
    createRequest('/app.js', 'gzip, br', 'POST'),
  ]) {
    const { res, state } = createResponse();
    let nextCalled = false;
    middleware(request, res, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
    assert.equal(state.sentFile, null);
  }
});

test('never serves files outside the static root', () => {
  const root = createStaticRoot();
  const middleware = createPrecompressedStaticMiddleware(root);
  const { res, state } = createResponse();
  let nextCalled = false;

  middleware(createRequest('/../outside.js', 'gzip, br'), res, () => {
    nextCalled = true;
  });

  assert.equal(nextCalled, true);
  assert.equal(state.sentFile, null);
});
