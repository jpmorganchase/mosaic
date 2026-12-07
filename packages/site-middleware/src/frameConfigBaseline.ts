import { createHash } from 'node:crypto';
import { cache } from 'react';
import type { MosaicMode } from '@jpmorganchase/mosaic-types';

import { getSharedConfig } from './cachedLoaders.js';
import { getSnapshotIdentity } from './snapshotIdentity.js';

/** Reject values JSON would omit or change before assigning a reusable identity. */
function isJsonValue(value: unknown, ancestors = new Set<object>()): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || ancestors.has(value)) return false;
  const array = Array.isArray(value);
  const prototype = Object.getPrototypeOf(value);
  if (!array && prototype !== Object.prototype && prototype !== null) return false;
  if (array && Reflect.ownKeys(value).length !== value.length + 1) return false;
  ancestors.add(value);
  const entries = array
    ? Array.from({ length: value.length }, (_, index) =>
        Object.getOwnPropertyDescriptor(value, index)
      )
    : Reflect.ownKeys(value).map(key =>
        typeof key === 'string' ? Object.getOwnPropertyDescriptor(value, key) : undefined
      );
  const valid = entries.every(
    entry => entry?.enumerable && 'value' in entry && isJsonValue(entry.value, ancestors)
  );
  ancestors.delete(value);
  return valid;
}

/**
 * Request-scoped namespace frame data, identified without publishing its location.
 * Config remains the loader's read-only value; hosts must apply any capability
 * transform consistently to layout and page data before using delta transport.
 * Legacy snapshots and non-JSON configurations retain the full-config path.
 */
export const getFrameConfigBaseline = cache(
  async (
    framePath: string,
    mode: MosaicMode,
    contentUrl: string
  ): Promise<{ id: string; config: Record<string, unknown> } | undefined> => {
    const snapshot = mode === 'snapshot-file' ? await getSnapshotIdentity() : undefined;
    if (mode === 'snapshot-file' && snapshot === undefined) return undefined;
    const config = await getSharedConfig(framePath, mode, contentUrl);
    if (config === undefined) return undefined;
    let serialized: string;
    try {
      if (
        typeof config !== 'object' ||
        config === null ||
        Array.isArray(config) ||
        !isJsonValue(config)
      )
        return undefined;
      serialized = JSON.stringify([mode, contentUrl, framePath, snapshot?.id ?? null, config]);
    } catch {
      // Unsupported values must not collide with their lossy JSON representation.
      return undefined;
    }
    return { id: createHash('sha256').update(serialized).digest('hex'), config };
  }
);
