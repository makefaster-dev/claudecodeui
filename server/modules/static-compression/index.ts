// createPrecompressedStaticMiddleware: used by the server entrypoint to serve
// precompressed (.br/.gz) siblings of static build assets.
export { createPrecompressedStaticMiddleware } from './static-compression.middleware.js';
