import Fastify from 'fastify';
import { Volume } from 'memfs';
import { Union } from 'unionfs';
import type { SnapshotRoute } from '@jpmorganchase/mosaic-types';
type LiveInventory = { version: 1; routes: SnapshotRoute[] };
import { afterEach, describe, expect, test, vi } from 'vitest';
import FileAccess from '../../../core/src/filesystems/FileAccess.js';
import MutableVolume from '../../../core/src/filesystems/MutableVolume.js';
import UnionFileAccess from '../../../core/src/filesystems/UnionFileAccess.js';
import UnionVolume from '../../../core/src/filesystems/UnionVolume.js';
import fastifyMosaic from '../plugins/mosaicFastifyPlugin.js';
import { buildLiveRouteInventory } from '../routeInventory.js';

const servers: ReturnType<typeof Fastify>[] = [];
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => server.close()));
});

async function fixture(scope?: string[]) {
  const docs = new MutableVolume(
    new FileAccess(
      Volume.fromJSON({
        '/docs/index.mdx': 'invalid < MDX that must not be compiled',
        '/docs/start.mdx': 'content',
        '/docs/space name.mdx': 'space',
        '/docs/literal%20.mdx': 'percent',
        '/docs/private.mdx': 'excluded',
        '/docs/data.json': '{}',
        '/.hidden/page.mdx': 'hidden'
      })
    ),
    'docs'
  );
  await docs.promises.symlink('/docs/index.mdx', '/docs/index');
  await docs.promises.symlink('/docs/start.mdx', '/quickstart');
  const other = new MutableVolume(
    new FileAccess(Volume.fromJSON({ '/other/page.mdx': 'other' })),
    'other'
  );
  const afterRead = vi.fn(async (_file: unknown, data: string | Buffer) => data);
  docs.__internal_do_not_use_addReadFileHook(afterRead);
  other.__internal_do_not_use_addReadFileHook(afterRead);
  const union = new Union();
  union.use(docs as never).use(other as never);
  const filesystem = new UnionVolume(new UnionFileAccess(union), '*');
  const read = vi.spyOn(filesystem.promises, 'readFile');
  const app = Fastify();
  servers.push(app);
  await app.register(fastifyMosaic, {
    config: { pageExtensions: ['.mdx'], ignorePages: ['private.mdx'] },
    mosaic: { filesystem },
    scope
  } as never);
  return { app, docs, other, union, filesystem, read, afterRead };
}

describe('live metadata-only route inventory', () => {
  test('serves validated routes for indexes, aliases and encoded paths without reading content', async () => {
    const { app, read, afterRead } = await fixture();
    const response = await app.inject('/mosaic-routes.json');
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const body = response.json<LiveInventory>();
    expect(Object.keys(body).sort()).toEqual(['routes', 'version']);
    expect(body.version).toBe(1);
    expect(body.routes).toEqual(
      expect.arrayContaining([
        { pathname: '/docs', sourcePathname: '/docs/index.mdx' },
        { pathname: '/docs/index', sourcePathname: '/docs/index.mdx' },
        { pathname: '/quickstart', sourcePathname: '/docs/start.mdx' },
        { pathname: '/docs/space%20name.mdx', sourcePathname: '/docs/space name.mdx' },
        { pathname: '/docs/literal%2520.mdx', sourcePathname: '/docs/literal%20.mdx' },
        { pathname: '/other/page.mdx', sourcePathname: '/other/page.mdx' }
      ])
    );
    expect(
      body.routes.some(
        route =>
          route.pathname.includes('private') ||
          route.pathname.includes('.hidden') ||
          route.pathname.includes('data.json')
      )
    ).toBe(false);
    expect(read).not.toHaveBeenCalled();
    expect(afterRead).not.toHaveBeenCalled();
  });

  test('applies the live namespace scope and reflects new files immediately', async () => {
    const { app, docs, read } = await fixture(['docs']);
    const before = (await app.inject('/mosaic-routes.json')).json<LiveInventory>();
    expect(before.routes.some(route => route.pathname.startsWith('/other'))).toBe(false);
    await docs.promises.writeFile('/docs/new.mdx', 'new content');
    const after = (await app.inject('/mosaic-routes.json')).json<LiveInventory>();
    expect(after.routes).toContainEqual({
      pathname: '/docs/new.mdx',
      sourcePathname: '/docs/new.mdx'
    });
    expect(read).not.toHaveBeenCalled();
  });

  test('does not retain stopped sources in a previously created scope', async () => {
    const { app, docs, union } = await fixture(['docs']);
    expect((await app.inject('/mosaic-routes.json')).json().routes.length).toBeGreaterThan(0);
    const mounts = union.fss as unknown[];
    mounts.splice(mounts.indexOf(docs), 1);
    const response = await app.inject('/mosaic-routes.json');
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ version: 1, routes: [] });
  });

  test('metadata failures are server errors, not empty inventories', async () => {
    const { app, filesystem } = await fixture();
    vi.spyOn(filesystem.promises, 'glob').mockRejectedValue(new Error('metadata unavailable'));
    expect((await app.inject('/mosaic-routes.json')).statusCode).toBe(500);
  });

  test('the live builder supports custom extensions without reading files', async () => {
    const { filesystem, read } = await fixture();
    const routes = await buildLiveRouteInventory({ filesystem, pageExtensions: ['.json'] });
    expect(routes).toEqual([{ pathname: '/docs/data.json', sourcePathname: '/docs/data.json' }]);
    expect(read).not.toHaveBeenCalled();
  });
});
