import { cache } from 'react';
import type { MosaicMode } from '@jpmorganchase/mosaic-types';
import { getFrameConfigBaseline } from '@jpmorganchase/mosaic-site-middleware';

/** Both layout and page use the same per-request immutable baseline. */
export const loadFrameConfigBaseline = cache(
  async (framePath: string, mode: MosaicMode, contentUrl: string) => {
    // Static exports cannot recover a stale layout with a server refresh.
    // Development retains its existing capability-bypass and live-edit path.
    if (process.env.NODE_ENV !== 'production' || process.env.MOSAIC_OUTPUT === 'export') {
      return undefined;
    }
    return getFrameConfigBaseline(framePath, mode, contentUrl).catch(() => undefined);
  }
);
