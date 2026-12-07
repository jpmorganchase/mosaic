import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';
import { hasMosaicRoute } from '@jpmorganchase/mosaic-site-middleware/routes';

export async function verifyRouteExistence(cli) {
  // Loading this supported entry must not pull in an MDX compiler or page loader.
  const lightweight = spawnSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
    import { registerHooks } from 'node:module';
    registerHooks({ resolve(name, context, next) {
      if (/@mdx-js|next-mdx-remote|serializeMdxForClient|cachedLoaders/.test(name))
        throw new Error('Route entry loaded page compilation: ' + name);
      return next(name, context);
    }});
    const { hasMosaicRoute } = await import('@jpmorganchase/mosaic-site-middleware/routes');
    if (typeof hasMosaicRoute !== 'function') throw new Error('Missing route lookup export');
  `
    ],
    { encoding: 'utf8', windowsHide: true, timeout: 30_000 }
  );
  assert.ifError(lightweight.error);
  assert.equal(lightweight.status, 0, lightweight.stdout + lightweight.stderr);

  await fs.mkdir('route-content', { recursive: true });
  await fs.mkdir('other-route-content', { recursive: true });
  await fs.writeFile(
    'route-content/index.mdx',
    '---\ntitle: Inventory only\naliases: [index]\n---\n<Deliberately invalid MDX'
  );
  await fs.writeFile('other-route-content/index.mdx', 'Other namespace');
  await fs.writeFile(
    'route-existence.config.mjs',
    `const config = ${JSON.stringify({
      pageExtensions: ['.mdx'],
      serialisers: [],
      plugins: [],
      sources: [
        {
          modulePath: '@jpmorganchase/mosaic-source-local-folder',
          namespace: 'docs',
          options: { rootDir: './route-content', prefixDir: 'docs', extensions: ['.mdx'] }
        },
        {
          modulePath: '@jpmorganchase/mosaic-source-local-folder',
          namespace: 'other',
          options: { rootDir: './other-route-content', prefixDir: 'other', extensions: ['.mdx'] }
        }
      ]
    })}; config.serialisers = [{ modulePath: '@jpmorganchase/mosaic-serialisers/mdx', filter: /\\.mdx$/ }]; export default config;`
  );
  const snapshot = spawnSync(
    process.execPath,
    [
      cli,
      'build',
      '--config',
      'route-existence.config.mjs',
      '--out',
      'output',
      '--name',
      'route-existence',
      '--scope',
      'docs'
    ],
    {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 30_000,
      env: { ...process.env, NODE_ENV: 'development' }
    }
  );
  assert.ifError(snapshot.error);
  assert.equal(snapshot.status, 0, snapshot.stdout + snapshot.stderr);
  const snapshotOptions = {
    mode: 'snapshot-file',
    snapshotDir: 'output/route-existence',
    pageExtensions: ['.mdx']
  };
  for (const pathname of ['/docs', '/docs/', '/docs/index', '/docs/index.mdx'])
    assert.equal(await hasMosaicRoute(pathname, snapshotOptions), true, pathname);
  assert.equal(await hasMosaicRoute('/other/index', snapshotOptions), false);
  assert.equal(await hasMosaicRoute('/missing', snapshotOptions), false);
  await assert.rejects(fs.access('output/route-existence/sitemap.xml'), { code: 'ENOENT' });
  const reserve = createServer();
  await new Promise((resolve, reject) => {
    reserve.once('error', reject);
    reserve.listen(0, '127.0.0.1', resolve);
  });
  const port = reserve.address().port;
  await new Promise(resolve => reserve.close(resolve));
  const child = spawn(
    process.execPath,
    [
      cli,
      'serve',
      '--config',
      'route-existence.config.mjs',
      '--port',
      String(port),
      '--host',
      '127.0.0.1',
      '--scope',
      'docs'
    ],
    {
      windowsHide: true,
      env: { ...process.env, NODE_ENV: 'development', MOSAIC_CONSUMER_FAIL: 'none' },
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );
  let logs = '';
  let startError;
  child.once('error', error => {
    startError = error;
  });
  child.stdout.on('data', data => {
    logs = (logs + data).slice(-64000);
  });
  child.stderr.on('data', data => {
    logs = (logs + data).slice(-64000);
  });
  const exited = new Promise(resolve => child.once('exit', resolve));
  const options = {
    mode: 'active',
    contentUrl: `http://127.0.0.1:${port}`,
    pageExtensions: ['.mdx']
  };
  try {
    const deadline = Date.now() + 30_000;
    let ready = false;
    while (Date.now() < deadline) {
      if (startError || child.exitCode !== null || child.signalCode !== null)
        throw new Error(`Route fixture exited: ${startError ?? logs}`);
      try {
        ready = await hasMosaicRoute('/docs/index.mdx', options);
      } catch {
        /* CLI/source startup only. */
      }
      if (ready) break;
      await delay(100);
    }
    assert.ok(ready, `Active route inventory did not become ready:\n${logs}`);
    assert.equal(await hasMosaicRoute('/docs', options), true);
    assert.equal(await hasMosaicRoute('/docs/index', options), true);
    assert.equal(await hasMosaicRoute('/docs/', options), true);
    assert.equal(await hasMosaicRoute('/other/index', options), false);
    assert.equal(await hasMosaicRoute('/missing', options), false);
    const response = await fetch(`${options.contentUrl}/mosaic-routes.json`);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const inventory = await response.json();
    assert.deepEqual(Object.keys(inventory).sort(), ['routes', 'version']);
    assert.ok(inventory.routes.every(route => route.sourcePathname.startsWith('/docs/')));
    console.log(
      'Packed route lookup passed: lightweight import, active scoped inventory, invalid MDX left uncompiled'
    );
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill('SIGTERM');
      let timer;
      await Promise.race([
        exited,
        new Promise(resolve => {
          timer = setTimeout(resolve, 5_000);
        })
      ]);
      clearTimeout(timer);
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
      await exited;
    }
  }
}
