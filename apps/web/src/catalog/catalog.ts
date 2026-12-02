import 'server-only';
import { createInMemoryCatalog } from './in-memory-catalog';
import products from './products.json';

/** Long enough to see each block stream in preview, where nothing is served from the cache. */
const DEMO_LATENCY_MS = process.env.NODE_ENV === 'test' ? 0 : 400;

export const catalog = createInMemoryCatalog(products, { latencyMs: DEMO_LATENCY_MS });
