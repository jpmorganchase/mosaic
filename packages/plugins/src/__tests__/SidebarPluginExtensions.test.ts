import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createFsFromVolume, Volume } from 'memfs';
import SidebarPlugin, { type SidebarPluginOptions } from '../SidebarPlugin.js';

let directory: string;
beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'mosaic-sidebar-'));
});
afterEach(async () => {
  await fs.rm(directory, { recursive: true, force: true });
});

const page = (fullPath: string, extra = {}) => ({
  fullPath,
  route: fullPath.replace(/\.mdx$/, ''),
  title: path.posix.basename(fullPath, '.mdx'),
  ...extra
});
const pages = [
  page('/docs/index.mdx', { sidebar: { exclude: true } }),
  page('/docs/components/index.mdx', { title: 'Components', sidebar: { exclude: true } }),
  page('/docs/components/metadata.mdx', {
    sidebar: { exclude: true, groupPriority: 3 },
    data: { groupStatus: 'Release Candidate' }
  }),
  page('/docs/components/Button10.mdx'),
  page('/docs/components/button2.mdx', { data: { status: 'Release Candidate' } }),
  page('/docs/about/index.mdx', { title: 'About', sidebar: { groupPriority: 7 } })
];

async function moduleFile(source: string) {
  const file = path.join(directory, 'extension.mjs');
  await fs.writeFile(file, source);
  return file;
}

const extensionSource = `export default async ({ rootDir, pages }) => {
  const priorities = new Map();
  const statuses = new Map();
  for (const page of pages) if (page.sidebar?.groupPriority !== undefined)
    priorities.set(page.fullPath.slice(0, page.fullPath.lastIndexOf('/')), page.sidebar.groupPriority);
  for (const page of pages) if (page.data?.groupStatus)
    statuses.set(page.fullPath.slice(0, page.fullPath.lastIndexOf('/')), page.data.groupStatus);
  const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });
  return {
    transformPage: (node, page) => ({ ...node, data: { ...node.data, status: page.data?.status }, metadata: { rootDir } }),
    transformGroup: (node, { fullPath }) => ({ ...node, priority: priorities.get(fullPath) ?? node.priority, data: { status: statuses.get(fullPath) } }),
    compareNodes: (a, b) => (b.priority ?? -1) - (a.priority ?? -1) || collator.compare(a.name, b.name)
  };
};`;

async function generate(options: Record<string, unknown> = {}, input = pages, roots = ['/docs']) {
  const disk = createFsFromVolume(
    Volume.fromJSON(Object.fromEntries(input.map(p => [p.fullPath, JSON.stringify(p)])))
  );
  const setRef = vi.fn();
  const run = SidebarPlugin.$beforeSend!;
  await run(
    {
      promises: {
        ...disk.promises,
        glob: async (_pattern, settings) =>
          settings.onlyDirectories ? roots : input.map(p => p.fullPath)
      }
    } as unknown as Parameters<typeof run>[0],
    {
      config: { setRef },
      serialiser: { deserialise: (_file, bytes) => JSON.parse(String(bytes)) },
      ignorePages: [],
      pageExtensions: ['.mdx']
    } as unknown as Parameters<typeof run>[1],
    { filename: 'sidebar.json', rootDirGlob: '*', ...options } as SidebarPluginOptions
  );
  const artifact = async (file = '/docs/sidebar.json') =>
    JSON.parse(String(await disk.promises.readFile(file)));
  return { artifact, setRef };
}

describe('SidebarPlugin worker-loadable extensions', () => {
  test.each(['path', 'file URL'])(
    'loads a factory from an absolute %s and uses transformed ordering for navigation',
    async kind => {
      const file = await moduleFile(extensionSource);
      const { artifact, setRef } = await generate({
        extensionModulePath: kind === 'path' ? file : pathToFileURL(file).href
      });
      const tree = (await artifact()).pages;
      expect(tree.map(node => node.name)).toEqual(['About', 'Components']);
      expect(tree[1].childNodes.map(node => node.name)).toEqual(['button2', 'Button10']);
      expect(tree[1].data.status).toBe('Release Candidate');
      expect(tree[1].childNodes[0].data.status).toBe('Release Candidate');
      expect(tree[1].childNodes[0].metadata.rootDir).toBe('/docs');
      expect(setRef).toHaveBeenCalledWith(
        '/docs/about/index.mdx',
        ['navigation', 'next', 'title', '$ref'],
        '/docs/components/button2.mdx#/title'
      );
      expect(setRef).toHaveBeenCalledWith(
        '/docs/components/button2.mdx',
        ['navigation', 'next', 'route', '$ref'],
        '/docs/components/Button10.mdx#/route'
      );
      expect(
        setRef.mock.calls.some(
          ([file, keys]) => file === '/docs/index.mdx' && keys[0] === 'navigation'
        )
      ).toBe(false);
    }
  );

  test('references the published group name when a nested directory has no index', async () => {
    const input = [
      page('/docs/index.mdx', { sidebar: { exclude: true } }),
      page('/docs/before.mdx', { sidebar: { priority: 10 } }),
      page('/docs/deep/nested/leaf.mdx')
    ];
    const { artifact, setRef } = await generate({}, input);
    expect((await artifact()).pages.map(node => node.id)).toEqual(['/docs/before', '/docs/deep']);
    expect(setRef).toHaveBeenCalledWith(
      '/docs/before.mdx',
      ['navigation', 'next', 'group', '$ref'],
      '/docs/sidebar.json#/pages/1/childNodes/0/name'
    );
  });

  test('navigation group labels follow the extension-transformed tree', async () => {
    const file = await moduleFile(
      `export default () => ({transformGroup: node => ({...node,name:'Decorated'}),compareNodes:(a,b)=>a.name.localeCompare(b.name)});`
    );
    const input = [
      page('/docs/index.mdx', { sidebar: { exclude: true } }),
      page('/docs/group/index.mdx', { title: 'Original' }),
      page('/docs/group/second.mdx'),
      page('/docs/zeta.mdx')
    ];
    const { artifact, setRef } = await generate({ extensionModulePath: file }, input);
    expect((await artifact()).pages[0].name).toBe('Decorated');
    expect(setRef).toHaveBeenCalledWith(
      '/docs/zeta.mdx',
      ['navigation', 'prev', 'group', '$ref'],
      '/docs/sidebar.json#/pages/0/name'
    );
  });

  test('adds sharedConfig references while retaining legacy page references including excluded indexes', async () => {
    const { setRef } = await generate({
      additionalReferencePaths: [['sharedConfig', 'sidebar', '$ref']]
    });
    for (const p of pages) {
      expect(setRef).toHaveBeenCalledWith(
        p.fullPath,
        ['sidebarData', '$ref'],
        '/docs/sidebar.json/#/pages'
      );
      expect(setRef).toHaveBeenCalledWith(
        p.fullPath,
        ['sharedConfig', 'sidebar', '$ref'],
        '/docs/sidebar.json/#/pages'
      );
    }
  });

  test('calls the extension with independent root page sets for multiple namespaces', async () => {
    const file = await moduleFile(
      `export default ({rootDir,pages}) => ({transformPage: node => ({...node,metadata:{rootDir,count:pages.length}})});`
    );
    const input = [
      page('/docs/index.mdx'),
      page('/docs/nested/page.mdx'),
      page('/other/index.mdx')
    ];
    const { artifact } = await generate({ extensionModulePath: file }, input, ['/docs', '/other']);
    expect((await artifact()).pages[0].metadata).toEqual({ rootDir: '/docs', count: 2 });
    expect((await artifact('/other/sidebar.json')).pages[0].metadata).toEqual({
      rootDir: '/other',
      count: 1
    });
  });

  test.each([
    {
      source: 'export const factory = () => ({});',
      message: 'must default-export a factory function'
    },
    { source: 'export default {};', message: 'must default-export a factory function' },
    { source: 'export default () => null;', message: 'factory must return a tree-options object' },
    { source: 'export default () => [];', message: 'factory must return a tree-options object' },
    {
      source: 'export default () => ({ transformPage: 123 });',
      message: 'transformPage must be a function'
    },
    {
      source: 'export default () => ({ transformGroup: "bad" });',
      message: 'transformGroup must be a function'
    },
    {
      source: 'export default () => ({ compareNodes: false });',
      message: 'compareNodes must be a function'
    }
  ])('rejects invalid extension exports or callbacks: $source', async ({ source, message }) => {
    const file = await moduleFile(source);
    await expect(generate({ extensionModulePath: file })).rejects.toThrow(message);
  });

  test('propagates missing modules and factory failures', async () => {
    await expect(
      generate({ extensionModulePath: path.join(directory, 'missing.mjs') })
    ).rejects.toThrow();
    const file = await moduleFile(
      'export default () => { throw new Error("category lookup failed"); };'
    );
    await expect(generate({ extensionModulePath: file })).rejects.toThrow('category lookup failed');
  });

  test.each([
    { value: [[]] },
    { value: [['sharedConfig', 'sidebar']] },
    { value: [['sharedConfig', {}, '$ref']] },
    { value: 'invalid' }
  ])('rejects invalid publication reference paths $value', async ({ value }) => {
    await expect(generate({ additionalReferencePaths: value })).rejects.toThrow(/reference.*path/i);
  });
});
