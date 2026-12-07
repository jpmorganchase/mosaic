import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createPortServer } from 'node:net';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { gzipSync, brotliCompressSync } from 'node:zlib';
import { chromium } from '@playwright/test';

const fixtureRelativePath = '.tmp/config-payload-snapshot';
const marker = 'Component 0999 documentation and API reference';

async function bounded(promise, milliseconds, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out`)), milliseconds);
      })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server.address().port;
}

async function unusedPort() {
  const server = createPortServer();
  const port = await listen(server);
  await new Promise(resolve => server.close(resolve));
  return port;
}

function launch(args, cwd, env) {
  const child = spawn(process.execPath, args, {
    cwd,
    env,
    detached: process.platform !== 'win32',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const record = { child, output: '', error: undefined };
  const capture = chunk => {
    record.output = `${record.output}${chunk}`.slice(-60_000);
  };
  child.stdout.on('data', capture);
  child.stderr.on('data', capture);
  child.on('error', error => {
    record.error = error.message;
  });
  record.closed = new Promise(resolve => child.once('close', resolve));
  return record;
}

async function stop(record) {
  const { child } = record;
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    const killer = spawn('taskkill', ['/pid', String(child.pid), '/t', '/f'], {
      windowsHide: true,
      stdio: 'ignore'
    });
    await bounded(
      new Promise(resolve => {
        killer.once('error', resolve);
        killer.once('close', resolve);
      }),
      10_000,
      'Consumer process-tree termination'
    ).catch(() => killer.kill());
  } else {
    try {
      process.kill(-child.pid, 'SIGTERM');
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
    }
  }
  await bounded(record.closed, 10_000, 'Consumer server shutdown').catch(async () => {
    if (process.platform === 'win32') child.kill('SIGKILL');
    else {
      try {
        process.kill(-child.pid, 'SIGKILL');
      } catch (error) {
        if (error.code !== 'ESRCH') throw error;
      }
    }
    await bounded(record.closed, 5_000, 'Forced consumer shutdown');
  });
}

function measurements(bytes) {
  return {
    raw: bytes.length,
    gzip: gzipSync(bytes).length,
    brotli: brotliCompressSync(bytes).length,
    markerCopies: bytes.toString().split(marker).length - 1
  };
}

function documentSource({ title, route, sharedConfig, active = false }) {
  const meta = {
    title,
    route,
    fullPath: `${route}.mdx`,
    layout: 'DetailOverview',
    breadcrumbs: [],
    sidebarData: [],
    tableOfContents: [],
    sharedConfig
  };
  // Markdown links exercise Mosaic's Next Link provider. Literal JSX <a>
  // elements cause document navigation and would not test stale-layout recovery.
  return `---\n${JSON.stringify(meta)}\n---\n# ${title}\n
<span data-testid="config-count">{meta.sharedConfig.sidebar.pages.length}</span>
<span data-testid="config-header">{meta.sharedConfig.header.title}</span>
<span data-testid="config-footer-null">{String(meta.sharedConfig.footer === null)}</span>
<span data-testid="authored-capability">{String(meta.sharedConfig.sourceCapabilities.writable)}</span>

[One](/docs/one) | [Two](/docs/two) | ${
    active ? '[Alias](/other/alias) | [Missing](/docs/missing)' : '[Folder](/docs/folder/three)'
  }\n`;
}

async function writeFixture(directory) {
  const config = {
    sourceCapabilities: { writable: false },
    header: {
      title: 'Payload baseline',
      homeLink: '/docs/one',
      menu: [
        { title: 'One', link: '/docs/one' },
        { title: 'Two', link: '/docs/two' },
        { title: 'Folder', link: '/docs/folder/three' }
      ]
    },
    sidebar: {
      pages: Array.from({ length: 1000 }, (unused, index) => ({
        kind: 'data',
        id: `entry-${index}`,
        name: `Component ${String(index).padStart(4, '0')} documentation and API reference`,
        data: {
          link: `/docs/components/component-${String(index).padStart(4, '0')}`,
          status: 'stable'
        }
      }))
    },
    footer: { copyright: 'Baseline footer' }
  };
  const id = randomUUID();
  const pages = [
    { route: '/docs/one', title: 'First page', sharedConfig: config },
    {
      route: '/docs/two',
      title: 'Second page',
      sharedConfig: { ...config, header: { ...config.header, title: 'Page override' } }
    },
    { route: '/docs/folder/three', title: 'Folder page', sharedConfig: { ...config, footer: null } }
  ];
  const write = async (relative, value) => {
    const filename = path.join(directory, relative);
    await fs.mkdir(path.dirname(filename), { recursive: true });
    await fs.writeFile(filename, typeof value === 'string' ? value : JSON.stringify(value));
  };
  await write('mosaic-snapshot.json', { version: 1, id });
  await write('mosaic-routes.json', {
    version: 1,
    snapshotId: id,
    routes: pages.map(({ route }) => ({ pathname: route, sourcePathname: `${route}.mdx` }))
  });
  await write('mosaic-new-page-sources.json', {
    version: 1,
    sources: [{ prefixDir: 'docs', writable: false }]
  });
  await write('docs/shared-config.json', { config });
  await write('docs/folder/shared-config.json', {
    config: { ...config, header: { ...config.header, title: 'Folder override' } }
  });
  await write(
    'sitemap.xml',
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages
      .map(({ route }) => `<url><loc>https://fixture.example${route}</loc></url>`)
      .join('')}</urlset>`
  );
  for (const page of pages) {
    const source = documentSource(page);
    await write(`${page.route.slice(1)}.mdx`, source);
    // The file loader also reads route aliases without the MDX extension.
    await write(page.route.slice(1), source);
  }
  return config;
}

async function ready(record, origin) {
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    assert.equal(record.error, undefined, record.error);
    assert.equal(record.child.exitCode, null, record.output);
    assert.equal(record.child.signalCode, null, record.output);
    const response = await fetch(`${origin}/docs/one`, {
      signal: AbortSignal.timeout(5_000)
    }).catch(() => undefined);
    if (response?.ok) {
      await response.arrayBuffer();
      return;
    }
    await response?.body?.cancel();
    await delay(200);
  }
  throw new Error(`Packed site did not become ready:\n${record.output}`);
}

function browserErrors(page, errors) {
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /hydrat|did not match/i.test(message.text()))
      errors.push(message.text());
  });
}

async function count(page) {
  await page.getByTestId('config-count').waitFor();
  assert.equal(await page.getByTestId('config-count').textContent(), '1000');
}

async function navigate(page, name, pathname, title) {
  await page.getByRole('link', { name, exact: true }).last().click();
  await page.waitForURL(url => url.pathname === pathname);
  await page.getByRole('heading', { name: title, exact: true }).waitFor();
  await count(page);
}

export async function verifyConfigPayloadConsumer({ siteConsumer }) {
  const require = createRequire(path.join(siteConsumer, 'package.json'));
  const next = require.resolve('next/dist/bin/next');
  const fixtureDirectory = path.join(siteConsumer, fixtureRelativePath);
  const resultsDirectory = path.join(fixtureDirectory, 'results');
  const config = await writeFixture(fixtureDirectory);
  await fs.mkdir(resultsDirectory, { recursive: true });
  const processes = [];
  let browser;
  let content;
  let failure;
  const result = { fixture: { sidebarEntries: 1000 }, snapshot: {}, active: {} };
  const errors = [];
  const env = mode => ({
    ...process.env,
    NODE_ENV: 'production',
    MOSAIC_OUTPUT: '',
    MOSAIC_MODE: mode,
    MOSAIC_SNAPSHOT_DIR: fixtureRelativePath,
    MOSAIC_AUTHORING_URL: '',
    NEXT_TELEMETRY_DISABLED: '1'
  });
  const build = async environment => {
    // This must remain asynchronous: active builds can fetch the local content
    // server, whose request handlers run in this same Node process.
    const process = launch([next, 'build'], siteConsumer, environment);
    processes.push(process);
    await bounded(process.closed, 300_000, 'Packed site production build');
    assert.equal(process.error, undefined, process.error);
    assert.equal(process.child.exitCode, 0, process.output);
  };
  const start = async environment => {
    const port = await unusedPort();
    const origin = `http://127.0.0.1:${port}`;
    const process = launch(
      [next, 'start', '--hostname', '127.0.0.1', '--port', String(port)],
      siteConsumer,
      environment
    );
    processes.push(process);
    await ready(process, origin);
    return { process, origin };
  };
  try {
    const snapshotEnv = env('snapshot-file');
    await build(snapshotEnv);
    const snapshot = await start(snapshotEnv);
    browser = await chromium.launch({ headless: true });
    let page = await browser.newPage();
    page.setDefaultTimeout(20_000);
    page.setDefaultNavigationTimeout(30_000);
    browserErrors(page, errors);
    const captures = [];
    const rsc = [];
    page.on('response', response => {
      if (response.request().headers().rsc !== '1') return;
      const index = captures.length;
      captures.push(
        (async () => {
          const body = await response.body();
          await fs.writeFile(path.join(resultsDirectory, `snapshot-${index}.rsc`), body);
          rsc.push({
            pathname: new URL(response.url()).pathname,
            status: response.status(),
            prefetch: response.request().headers()['next-router-prefetch'] ?? null,
            ...measurements(body)
          });
        })().catch(error => errors.push(`RSC capture: ${error.message}`))
      );
    });
    const initial = await page.goto(`${snapshot.origin}/docs/one`);
    const html = await initial.body();
    await fs.writeFile(path.join(resultsDirectory, 'snapshot-initial.html'), html);
    result.snapshot.initial = { status: initial.status(), ...measurements(html) };
    await count(page);
    await page.waitForFunction(() => document.querySelectorAll('.mosaic-ssr').length === 0);
    await page
      .locator('header')
      .first()
      .evaluate(node => node.setAttribute('data-config-kept', 'yes'));
    await navigate(page, 'Two', '/docs/two', 'Second page');
    assert.equal(await page.getByTestId('config-header').textContent(), 'Page override');
    assert.equal(await page.locator('header[data-config-kept]').count(), 1);
    await navigate(page, 'Folder', '/docs/folder/three', 'Folder page');
    assert.equal(await page.getByTestId('config-footer-null').textContent(), 'true');
    assert.equal(await page.locator('header[data-config-kept]').count(), 1);
    await page.goBack();
    await page.getByRole('heading', { name: 'Second page', exact: true }).waitFor();
    await count(page);
    await page.goForward();
    await page.getByRole('heading', { name: 'Folder page', exact: true }).waitFor();
    await count(page);
    assert.equal(await page.locator('header[data-config-kept]').count(), 1);
    await bounded(Promise.all(captures), 20_000, 'RSC payload capture');
    const navigationPayload = rsc
      .filter(entry => entry.pathname === '/docs/two' && entry.status === 200)
      .sort((left, right) => right.raw - left.raw)[0];
    assert.ok(navigationPayload, 'Expected the browser to fetch the second page RSC payload');
    assert.equal(navigationPayload.markerCopies, 0, 'Navigation resent the baseline sidebar');
    assert.ok(
      navigationPayload.raw < Buffer.byteLength(JSON.stringify(config.sidebar)),
      'Small page overrides must not carry a full baseline sidebar'
    );
    result.snapshot.rsc = rsc;
    result.snapshot.navigationAndHistoryPassed = true;
    await page.close();
    await stop(snapshot.process);

    let generation = 0;
    const upstreamRequests = [];
    result.active.upstreamRequests = upstreamRequests;
    const sharedConfig = () => ({
      ...config,
      header: { title: `Generation ${generation}`, homeLink: '/docs/one', menu: [] },
      sourceCapabilities: { writable: generation === 0 }
    });
    content = createHttpServer((request, response) => {
      const pathname = new URL(request.url, 'http://content.invalid').pathname;
      upstreamRequests.push({ pathname, generation });
      response.setHeader('content-type', 'application/json');
      if (pathname.endsWith('/shared-config.json')) {
        // /other/alias belongs to the docs source through its authored
        // fullPath. Its URL namespace deliberately advertises a conflicting
        // writable capability, which must not authorize editing the alias.
        const resolved = pathname.startsWith('/other/')
          ? {
              ...sharedConfig(),
              header: { title: 'Other source', homeLink: '/docs/one', menu: [] },
              sourceCapabilities: { writable: true }
            }
          : sharedConfig();
        response.end(JSON.stringify({ config: resolved }));
      } else if (pathname === '/mosaic-new-page-sources.json') {
        response.end(
          JSON.stringify({
            version: 1,
            sources: [{ prefixDir: 'docs', writable: generation === 0 }]
          })
        );
      } else if (pathname === '/sitemap.xml') {
        response.setHeader('content-type', 'application/xml');
        response.end(
          '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://fixture.example/docs/one</loc></url></urlset>'
        );
      } else if (['/docs/one', '/docs/two', '/other/alias'].includes(pathname)) {
        const route = pathname === '/other/alias' ? '/docs/two' : pathname;
        response.setHeader('content-type', 'text/plain');
        response.end(
          documentSource({
            title: `${route === '/docs/one' ? 'One' : 'Two'} generation ${generation}`,
            route,
            sharedConfig: { ...sharedConfig(), sourceCapabilities: { writable: true } },
            active: true
          })
        );
      } else {
        response.statusCode = 404;
        response.end('{}');
      }
    });
    const contentPort = await listen(content);
    const activeEnv = {
      ...env('active'),
      MOSAIC_ACTIVE_MODE_URL: `http://127.0.0.1:${contentPort}`,
      MOSAIC_AUTHORING_URL: 'https://authoring.example'
    };
    await build(activeEnv);
    const active = await start(activeEnv);
    page = await browser.newPage();
    page.setDefaultTimeout(20_000);
    page.setDefaultNavigationTimeout(30_000);
    browserErrors(page, errors);
    const routerRequests = [];
    result.active.routerRequests = routerRequests;
    // Suppress prefetch only in this phase, to deliberately retain a stale
    // mounted layout until navigation forces the mismatch/recovery path.
    await page.route('**/*', route =>
      route.request().headers()['next-router-prefetch'] === '1' ? route.abort() : route.continue()
    );
    page.on('request', request => {
      const headers = request.headers();
      if (headers.rsc === '1' && !headers['next-router-prefetch'])
        routerRequests.push({ pathname: new URL(request.url()).pathname, generation });
    });
    const edit = page.getByRole('button', {
      name: 'edit this page on authoring.example',
      exact: true
    });
    await page.goto(`${active.origin}/docs/one`);
    await page.getByRole('heading', { name: 'One generation 0', exact: true }).waitFor();
    await edit.waitFor();
    await page.waitForFunction(() => document.querySelectorAll('.mosaic-ssr').length === 0);
    await page
      .locator('header')
      .first()
      .evaluate(node => node.setAttribute('data-recovery-kept', 'yes'));
    generation = 1;
    await navigate(page, 'Two', '/docs/two', 'Two generation 1');
    assert.equal(await page.getByTestId('authored-capability').textContent(), 'true');
    await edit.waitFor({ state: 'detached' });
    assert.equal(await page.locator('header[data-recovery-kept]').count(), 1);
    assert.ok(
      routerRequests.filter(request => request.pathname === '/docs/two').length >= 2,
      'Expected non-prefetch navigation and refresh RSC requests'
    );
    await page.goBack();
    await page.getByRole('heading', { name: 'One generation 1', exact: true }).waitFor();
    await edit.waitFor({ state: 'detached' });
    await page.goForward();
    await page.getByRole('heading', { name: 'Two generation 1', exact: true }).waitFor();
    assert.equal(await page.locator('header[data-recovery-kept]').count(), 1);
    await page.reload();
    await page.getByRole('heading', { name: 'Two generation 1', exact: true }).waitFor();
    await navigate(page, 'Alias', '/other/alias', 'Two generation 1');
    await edit.waitFor({ state: 'detached' });
    assert.equal(await page.getByTestId('authored-capability').textContent(), 'true');
    await page.getByRole('link', { name: 'Missing', exact: true }).last().click();
    await page.waitForURL(url => url.pathname === '/docs/missing');
    await page.getByRole('heading', { name: 'Page Not Found', exact: true }).waitFor();
    await edit.waitFor({ state: 'detached' });
    assert.equal(
      await page.getByRole('button', { name: 'create a new page', exact: true }).count(),
      0
    );
    result.active = {
      generationChangeRecovered: true,
      keptHeader: true,
      historyRecovered: true,
      refreshPassed: true,
      aliasPassed: true,
      conflictingAliasNamespaceIgnored: true,
      readonlyMissing404Passed: true,
      authoredCapabilityPreserved: true,
      resolvedCapabilityFalse: true,
      prefetch: 'aborted for controlled stale-layout exercise',
      routerRequests,
      upstreamRequests
    };
    assert.deepEqual(errors, [], `Packed consumer browser errors: ${errors.join('\n')}`);
    await fs.writeFile(
      path.join(resultsDirectory, 'receipt.json'),
      JSON.stringify(result, null, 2)
    );
    console.log(`Packed config payload consumer passed: ${JSON.stringify(result)}`);
    return result;
  } catch (error) {
    failure = error;
    await fs.writeFile(
      path.join(resultsDirectory, 'failure.json'),
      JSON.stringify(
        {
          message: error.message,
          errors,
          result,
          processes: processes.map(record => ({ error: record.error, output: record.output }))
        },
        null,
        2
      )
    );
    throw error;
  } finally {
    // Attempt every cleanup even when another one fails. In particular, a
    // failed browser/server close must not leave the content listener alive.
    const cleanup = await Promise.allSettled([
      bounded(browser?.close() ?? Promise.resolve(), 15_000, 'Browser shutdown'),
      ...processes.map(stop),
      (async () => {
        if (content?.listening) {
          content.closeAllConnections();
          await bounded(
            new Promise(resolve => content.close(resolve)),
            5_000,
            'Content server shutdown'
          );
        }
      })()
    ]);
    const cleanupErrors = cleanup
      .filter(entry => entry.status === 'rejected')
      .map(entry => entry.reason);
    if (cleanupErrors.length) {
      console.error('Packed config payload cleanup failed:', cleanupErrors);
      if (!failure) throw new AggregateError(cleanupErrors, 'Packed consumer cleanup failed');
    }
  }
}
