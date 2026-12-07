import { beforeEach, describe, expect, test, vi } from 'vitest';

const getSharedConfig = vi.fn();
const getSnapshotIdentity = vi.fn();
vi.mock('../cachedLoaders.js', () => ({ getSharedConfig }));
vi.mock('../snapshotIdentity.js', () => ({ getSnapshotIdentity }));
// React request memoization is exercised by the host; each unit call should
// reach the mocked loader so changing generations and content are observable.
vi.mock('react', async () => ({
  ...(await vi.importActual<typeof import('react')>('react')),
  cache: <T>(fn: T) => fn
}));

const { getFrameConfigBaseline } = await import('../frameConfigBaseline.js');
const frame = '/encoded%20namespace/index';
const contentUrl = 'https://private-content.invalid/service';
const generation = 'a04fef20-4068-4653-b023-5c505b26f317';

beforeEach(() => {
  getSharedConfig.mockReset().mockResolvedValue({ header: { title: 'Docs' } });
  getSnapshotIdentity
    .mockReset()
    .mockResolvedValue({ root: '/private/snapshot/root', id: generation });
});

describe('getFrameConfigBaseline', () => {
  test('loads the exact frame config and gives equal JSON values a stable opaque identity', async () => {
    const first = await getFrameConfigBaseline(frame, 'active', contentUrl);
    getSharedConfig.mockResolvedValue({ header: { title: 'Docs' } });
    const second = await getFrameConfigBaseline(frame, 'active', contentUrl);

    expect(second).toEqual(first);
    expect(first?.config).toEqual({ header: { title: 'Docs' } });
    expect(first?.id).toMatch(/^[a-f0-9]{64}$/);
    expect(first?.id).not.toContain(contentUrl);
    expect(first?.id).not.toContain('/private/snapshot/root');
    expect(getSharedConfig).toHaveBeenCalledWith(frame, 'active', contentUrl);
    expect(getSnapshotIdentity).not.toHaveBeenCalled();
  });

  test('includes config, frame path, content origin, mode and snapshot generation in the identity', async () => {
    const initial = await getFrameConfigBaseline(frame, 'active', contentUrl);
    const otherFrame = await getFrameConfigBaseline('/other/index', 'active', contentUrl);
    const otherOrigin = await getFrameConfigBaseline(frame, 'active', 'https://other.invalid');
    const snapshot = await getFrameConfigBaseline(frame, 'snapshot-file', contentUrl);
    getSnapshotIdentity.mockResolvedValue({
      root: '/private/snapshot/root',
      id: 'b04fef20-4068-4653-b023-5c505b26f317'
    });
    const otherGeneration = await getFrameConfigBaseline(frame, 'snapshot-file', contentUrl);
    getSharedConfig.mockResolvedValue({ header: { title: 'Changed' } });
    const otherConfig = await getFrameConfigBaseline(frame, 'active', contentUrl);

    expect(
      new Set(
        [initial, otherFrame, otherOrigin, snapshot, otherGeneration, otherConfig].map(
          value => value?.id
        )
      ).size
    ).toBe(6);
  });

  test('uses snapshot generation without exposing the private root', async () => {
    const first = await getFrameConfigBaseline(frame, 'snapshot-file', contentUrl);
    getSnapshotIdentity.mockResolvedValue({ root: '/another/private/root', id: generation });
    const second = await getFrameConfigBaseline(frame, 'snapshot-file', contentUrl);
    expect(second?.id).toBe(first?.id);
    expect(first?.id).toMatch(/^[a-f0-9]{64}$/);
  });

  test('declines legacy snapshots without a valid generation', async () => {
    getSnapshotIdentity.mockResolvedValue(undefined);
    expect(await getFrameConfigBaseline(frame, 'snapshot-file', contentUrl)).toBeUndefined();
    expect(getSharedConfig).not.toHaveBeenCalled();
  });

  test('active mode does not require snapshot metadata', async () => {
    getSnapshotIdentity.mockRejectedValue(new Error('snapshot metadata must not be read'));
    expect(await getFrameConfigBaseline(frame, 'active', contentUrl)).toBeDefined();
  });

  test('returns no baseline for missing config and propagates loader errors', async () => {
    getSharedConfig.mockResolvedValue(undefined);
    expect(await getFrameConfigBaseline(frame, 'active', contentUrl)).toBeUndefined();
    const error = new Error('content service unavailable');
    getSharedConfig.mockRejectedValue(error);
    await expect(getFrameConfigBaseline(frame, 'active', contentUrl)).rejects.toBe(error);
  });

  test('does not mutate or freeze cached configuration objects', async () => {
    const config = Object.freeze({
      header: Object.freeze({ title: 'Docs' }),
      sourceCapabilities: Object.freeze({ writable: false })
    });
    getSharedConfig.mockResolvedValue(config);
    expect((await getFrameConfigBaseline(frame, 'active', contentUrl))?.config).toBe(config);
    const mutable = { header: { title: 'Mutable' } };
    getSharedConfig.mockResolvedValue(mutable);
    await getFrameConfigBaseline(frame, 'active', contentUrl);
    expect(Object.isFrozen(mutable)).toBe(false);
    expect(Object.isFrozen(mutable.header)).toBe(false);
  });

  test.each([
    { value: undefined },
    { value: Number.NaN },
    { value: Infinity },
    { value: new Date(0) },
    { value: () => 'value' },
    { value: 1n },
    { value: new Map() },
    { value: Symbol('value') }
  ])(
    'declines unsupported config values instead of hashing a lossy JSON conversion: %#',
    async config => {
      getSharedConfig.mockResolvedValue(config);
      expect(await getFrameConfigBaseline(frame, 'active', contentUrl)).toBeUndefined();
    }
  );

  test('declines cycles but allows repeated JSON object values and nested arrays', async () => {
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    getSharedConfig.mockResolvedValue(cyclic);
    expect(await getFrameConfigBaseline(frame, 'active', contentUrl)).toBeUndefined();
    const shared = { title: 'Docs' };
    getSharedConfig.mockResolvedValue({
      header: shared,
      another: shared,
      values: [null, false, 3, 'text']
    });
    expect(await getFrameConfigBaseline(frame, 'active', contentUrl)).toBeDefined();
  });
});
