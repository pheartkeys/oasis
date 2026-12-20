import { buildSpatialTreemapLayout } from '../core/treemapLayout';
import { buildColumnarCatalog, type ColumnarCatalog } from '../intelligence/columnarCatalog';
import type { TreemapWorkerRequest } from '../types/oasis';

// Dedicated Lane-2 Web Worker: caches contiguous Float32Array + Uint32Array columnar catalog
// across policy updates so 2D quantile bucketing, relational cascade, MMR balancing, and
// squarified treemap tessellation run strictly off the 60-120fps main render thread.
let cachedColumnar: ColumnarCatalog | null = null;
let cachedSignature = '';

function computeItemsSignature(req: TreemapWorkerRequest): string {
  const n = req.items.length;
  if (n === 0) return '0';
  return `${n}:${req.items[0].id}:${req.items[n - 1].id}`;
}

self.onmessage = (event: MessageEvent<TreemapWorkerRequest>) => {
  const req = event.data;
  const sig = computeItemsSignature(req);
  if (!cachedColumnar || sig !== cachedSignature) {
    cachedColumnar = buildColumnarCatalog(req.items);
    cachedSignature = sig;
  }
  const result = buildSpatialTreemapLayout(req, cachedColumnar);
  self.postMessage(result);
};
