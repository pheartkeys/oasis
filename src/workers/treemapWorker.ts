import { buildSpatialTreemapLayout } from '../core/treemapLayout';
import type { TreemapWorkerRequest } from '../types/oasis';

// Dedicated Lane-2 Web Worker: keeps all 2D quantile bucketing and squarified
// treemap tessellation strictly off the 60-120fps main render thread.
self.onmessage = (event: MessageEvent<TreemapWorkerRequest>) => {
  const req = event.data;
  const result = buildSpatialTreemapLayout(req);
  self.postMessage(result);
};
